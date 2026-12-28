import { NextRequest, NextResponse } from 'next/server';
import { comparePasswords, hashPassword } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { requireUser, setSessionCookie } from '@/lib/session';

export async function POST(req: NextRequest) {
    try {
        const session = await requireUser();
        if (session instanceof NextResponse) return session;

        const { currentPassword, newPassword, confirmPassword } = await req.json();

        // Non-strings would make bcrypt throw (a 500 instead of a clear 400).
        if (typeof currentPassword !== 'string' || typeof newPassword !== 'string' || !currentPassword || !newPassword || !confirmPassword) {
            return NextResponse.json({ message: 'All fields are required.' }, { status: 400 });
        }
        if (newPassword !== confirmPassword) {
            return NextResponse.json({ message: 'New passwords do not match.' }, { status: 400 });
        }
        // Same limits as sign-up.
        if (newPassword.length < 8 || newPassword.length > 200) {
            return NextResponse.json({ message: 'Password must be 8 to 200 characters.' }, { status: 400 });
        }

        const user = await prisma.user.findUnique({ where: { id: session.id } });
        if (!user) {
            return NextResponse.json({ message: 'User not found.' }, { status: 404 });
        }
        if (!user.passwordHash) {
            return NextResponse.json({ message: 'This account signs in with Google and has no password to change.' }, { status: 400 });
        }

        if (!(await comparePasswords(currentPassword, user.passwordHash))) {
            return NextResponse.json({ message: 'Current password is incorrect.' }, { status: 403 });
        }

        // Bumping tokenVersion logs out every other session (e.g. a stolen cookie).
        const updated = await prisma.user.update({
            where: { id: user.id },
            data: { passwordHash: await hashPassword(newPassword), tokenVersion: { increment: 1 } },
        });

        await prisma.userActivity.create({
            data: { userId: user.id, action: 'Password Changed', details: 'Account password was updated. Other sessions were signed out.' },
        });

        // Keep this browser signed in with a token for the new version.
        return setSessionCookie(NextResponse.json({ success: true }), updated);
    } catch (error) {
        console.error('Change password error:', error);
        return NextResponse.json({ message: 'Internal server error' }, { status: 500 });
    }
}
