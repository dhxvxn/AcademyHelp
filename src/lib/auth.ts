import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SignJWT, jwtVerify } from "jose";
import bcrypt from "bcryptjs";
import { randomBytes } from "node:crypto";
import { q, q1 } from "./db";

export type Role = "head" | "assistant";
export type User = { id: number; name: string; username: string; role: Role };

const COOKIE = "academy_session";
const MAX_AGE = 60 * 60 * 24 * 30; // 30 days

function secret(): Uint8Array {
  const s = process.env.SESSION_SECRET;
  if (s && s.length >= 16) return new TextEncoder().encode(s);
  if (process.env.NODE_ENV === "production") {
    throw new Error("SESSION_SECRET must be set (at least 16 characters).");
  }
  return new TextEncoder().encode("dev-only-secret-change-me-please");
}

export async function hashPassword(pw: string) {
  return bcrypt.hash(pw, 10);
}

export function randomToken(bytes = 16) {
  return randomBytes(bytes).toString("base64url");
}

/** Signs the user in. `ver` ties the cookie to the password hash, so a password reset logs out old sessions. */
export async function startSession(user: { id: number; password_hash: string }) {
  const jwt = await new SignJWT({ uid: user.id, ver: user.password_hash.slice(-10) })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE}s`)
    .sign(secret());
  (await cookies()).set(COOKIE, jwt, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: MAX_AGE,
  });
}

export async function endSession() {
  (await cookies()).delete(COOKIE);
}

export async function currentUser(): Promise<User | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    const row = await q1<User & { password_hash: string; active: boolean }>(
      "select id, name, username, role, active, password_hash from users where id = $1",
      [payload.uid],
    );
    if (!row || !row.active || row.password_hash.slice(-10) !== payload.ver) return null;
    return { id: row.id, name: row.name, username: row.username, role: row.role };
  } catch {
    return null;
  }
}

export async function requireUser(): Promise<User> {
  const u = await currentUser();
  if (!u) redirect("/login");
  return u;
}

export async function requireHead(): Promise<User> {
  const u = await requireUser();
  if (u.role !== "head") redirect("/attendance");
  return u;
}

/** Batches this coach may mark. Head coaches get every batch. */
export async function allowedBatchIds(u: User): Promise<number[]> {
  const rows =
    u.role === "head"
      ? await q<{ id: number }>("select id from batches")
      : await q<{ id: number }>("select batch_id as id from coach_batches where user_id = $1", [u.id]);
  return rows.map((r) => r.id);
}

// Simple login throttle: 8 failed tries per username per 15 minutes (per server instance).
const failures = new Map<string, { n: number; until: number }>();
export function loginBlocked(username: string) {
  const f = failures.get(username);
  return !!f && f.n >= 8 && f.until > Date.now();
}
export function loginFailed(username: string) {
  const f = failures.get(username);
  const fresh = !f || f.until < Date.now();
  failures.set(username, { n: fresh ? 1 : f!.n + 1, until: Date.now() + 15 * 60_000 });
}
export function loginSucceeded(username: string) {
  failures.delete(username);
}

export async function verifyLogin(username: string, password: string) {
  const row = await q1<{ id: number; password_hash: string; active: boolean }>(
    "select id, password_hash, active from users where lower(username) = lower($1)",
    [username],
  );
  // Compare against a dummy hash when the user doesn't exist, so timing doesn't reveal usernames.
  const hash = row?.password_hash ?? "$2b$10$CwTycUXWue0Thq9StjUM0uJ8.vHd2jY0Yl2l7Yx1bG5r7bZ8bZ8bW";
  const ok = await bcrypt.compare(password, hash);
  return ok && row && row.active ? row : null;
}
