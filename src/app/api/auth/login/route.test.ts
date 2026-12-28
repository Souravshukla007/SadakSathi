import { describe, expect, it, vi } from "vitest";
import { hashPassword } from "@/lib/auth";

const passwordHash = await hashPassword("RightPassword1");
const staff = { id: "desk", role: "municipal", tokenVersion: 0, username: "municipal_desk", email: "municipal@sadaksathi.ai", passwordHash };
const findUnique = vi.fn(async ({ where }: { where: { email?: string; username?: string } }) =>
  where.username === staff.username || where.email === staff.email ? staff : null);
vi.mock("@/lib/prisma", () => ({ prisma: { user: { findUnique } } }));

const { POST } = await import("./route");
const login = (email: string, password: string, ip: string) => POST(new Request("http://localhost/api/auth/login", {
  method: "POST", headers: { "x-forwarded-for": ip }, body: JSON.stringify({ email, password }),
}));

describe("POST /api/auth/login", () => {
  it("a stranger's wrong guesses lock only the stranger, not the staff desk", async () => {
    for (let i = 0; i < 5; i++) expect((await login("municipal_desk", "guess", "6.6.6.6")).status).toBe(401);
    expect((await login("municipal_desk", "RightPassword1", "6.6.6.6")).status).toBe(429);
    expect((await login("municipal_desk", "RightPassword1", "10.0.0.1")).status).toBe(200);
  });

  it("looks up an email (lowercased) or a username, never both", async () => {
    await login("Municipal@SadakSathi.ai", "x", "10.0.0.2");
    expect(findUnique).toHaveBeenLastCalledWith({ where: { email: "municipal@sadaksathi.ai" } });
    await login("traffic_desk", "x", "10.0.0.2");
    expect(findUnique).toHaveBeenLastCalledWith({ where: { username: "traffic_desk" } });
  });
});
