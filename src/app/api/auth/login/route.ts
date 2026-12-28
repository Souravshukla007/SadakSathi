import { NextResponse } from 'next/server';
import { comparePasswords } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { setSessionCookie } from '@/lib/session';
import { allow, clientIp, forget } from '@/lib/rateLimit';

const ROLE_REDIRECTS: Record<string, string> = { municipal: '/Municipal', traffic: '/Traffic' };
const MAX_FAILED_LOGINS = 5;
const LOCK_MINUTES = 15;
// Compared against when the account doesn't exist, so unknown emails take as long as known ones.
const DUMMY_HASH = '$2a$10$vHD7C.zQCddlVKenSp/IGeQOUcMLV.96N8w15IexSddO5dPzeyGD6';
const INVALID = () => NextResponse.json({ message: 'Invalid email or password' }, { status: 401 });

export async function POST(req: Request) {
    try {
        const ip = clientIp(req);
        // Each attempt costs a slow bcrypt check on the one Node process: cap attempts per visitor.
        if (!allow(`login:${ip}`, 20, 60_000)) {
            return NextResponse.json({ message: 'Too many login attempts. Wait a minute and try again.' }, { status: 429 });
        }
        const body = await req.json();
        // Authority logins may send a username in the `email` field.
        const { email, password } = body;

        if (typeof email !== 'string' || typeof password !== 'string' || !email || !password) {
            return NextResponse.json({ message: 'Missing required fields' }, { status: 400 });
        }

        // An "@" means an email (stored lowercase), anything else a username: one row can never match both.
        const user = await prisma.user.findUnique({
            where: email.includes('@') ? { email: email.trim().toLowerCase() } : { username: email.trim() },
        });
        if (!user) {
            await comparePasswords(password, DUMMY_HASH);
            return INVALID();
        }

        // Wrong-password limit per account AND visitor: the staff login names are public, so a per-account
        // lock would let anyone keep the desks locked out. Counted before the slow check (and synchronously),
        // so parallel guesses can't slip past it; a correct password clears the count.
        const attemptsKey = `login-fail:${user.id}:${ip}`;
        if (!allow(attemptsKey, MAX_FAILED_LOGINS, LOCK_MINUTES * 60_000)) {
            return NextResponse.json({ message: `Too many wrong passwords. Try again in ${LOCK_MINUTES} minutes.` }, { status: 429 });
        }

        // Google-only accounts have no password; answer exactly like a wrong password (no account hints).
        if (!user.passwordHash) {
            await comparePasswords(password, DUMMY_HASH);
            return INVALID();
        }
        if (!(await comparePasswords(password, user.passwordHash))) return INVALID();
        forget(attemptsKey);

        const response = NextResponse.json({
            message: 'Login successful',
            role: user.role,
            redirectUrl: ROLE_REDIRECTS[user.role],
        }, { status: 200 });
        return setSessionCookie(response, user);
    } catch (error) {
        console.error('Login error:', error);
        return NextResponse.json({ message: 'Internal server error' }, { status: 500 });
    }
}
