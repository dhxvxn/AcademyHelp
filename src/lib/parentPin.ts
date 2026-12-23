import "server-only";
import { cookies } from "next/headers";
import { SignJWT, jwtVerify } from "jose";
import { createHmac, timingSafeEqual } from "node:crypto";
import { secret } from "./auth";

// Parent page PIN. By default it is the last 4 digits of the parent's WhatsApp number, so it
// never travels inside the WhatsApp message with the link. A head coach can switch one
// family to the child's birthday as DDMM instead. Once a phone enters the right PIN it is
// remembered for that link only; resetting the link or changing the PIN asks again.

export type PinType = "phone" | "birthday";
export type PinStudent = { id: number; name: string; parent_phone: string; pin_type: string; birthday_ddmm: string };

export const PASS_COOKIE = "parent_pass";
const PASS_DAYS = 180;

/** "15/08", "15-8", "1508" or "5.8" -> "1508". Null if it isn't a real day and month. */
export function normalizeDdmm(input: string): string | null {
  const t = input.trim();
  if (!t) return null;
  const m = /^(\d{1,2})\s*[/.\- ]\s*(\d{1,2})$/.exec(t) ?? /^(\d{2})(\d{2})$/.exec(t);
  if (!m) return null;
  const d = Number(m[1]);
  const mo = Number(m[2]);
  const maxDay = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mo - 1];
  if (!maxDay || d < 1 || d > maxDay) return null;
  return String(d).padStart(2, "0") + String(mo).padStart(2, "0");
}

export function pinTypeOf(s: Pick<PinStudent, "pin_type">): PinType {
  return s.pin_type === "birthday" ? "birthday" : "phone";
}

/** The family's PIN, or null when there is nothing to make one from (no number saved). */
export function pinFor(s: Pick<PinStudent, "pin_type" | "birthday_ddmm" | "parent_phone">): string | null {
  if (pinTypeOf(s) === "birthday") return /^\d{4}$/.test(s.birthday_ddmm) ? s.birthday_ddmm : null;
  const digits = s.parent_phone.replace(/\D/g, "");
  return digits.length >= 4 ? digits.slice(-4) : null;
}

export function pinMatches(expected: string, typed: string): boolean {
  const a = Buffer.from(expected);
  const b = Buffer.from(typed.replace(/\D/g, ""));
  return a.length === b.length && timingSafeEqual(a, b);
}

/** For the head coach: what the PIN is and where it comes from. */
export function describePin(s: PinStudent): string {
  const pin = pinFor(s);
  if (pinTypeOf(s) === "birthday") return pin ? `${s.name}'s birthday as DDMM: ${pin}` : "";
  return pin ? `last 4 digits of the parent's number: ${pin}` : "";
}

// A worked example for the birthday format that is never the family's real PIN.
function birthdayExample(pin: string | null): { date: string; digits: string } {
  return pin === "1508" ? { date: "5 March", digits: "0503" } : { date: "15 August", digits: "1508" };
}

/** One line for the WhatsApp message that tells the parent how to open the link. */
export function parentPinHint(s: PinStudent): string {
  const pin = pinFor(s);
  if (!pin) return "";
  if (pinTypeOf(s) === "phone") return "Open it with the last 4 digits of this WhatsApp number.";
  const ex = birthdayExample(pin);
  return `Open it with ${s.name}'s birthday as 4 digits, day then month (for example, ${ex.date} = ${ex.digits}).`;
}

/** Shown on the PIN screen. No child's name: whoever holds a forwarded link sees this. */
export function gateHint(s: PinStudent): string {
  if (pinTypeOf(s) === "phone") return "Enter the last 4 digits of the WhatsApp number the academy has for you.";
  const ex = birthdayExample(pinFor(s));
  return `Enter your child's birthday as 4 digits, day then month. For example, ${ex.date} is ${ex.digits}.`;
}

export function throttleKey(studentId: number) {
  return `pin:${studentId}`;
}

// The pass is tied to the student, this exact link and the current PIN, so a reset link or a
// changed PIN (new number, or a switch to birthday) asks every phone for the PIN again.
function fingerprint(studentId: number, token: string, pin: string) {
  return createHmac("sha256", Buffer.from(secret())).update(`${studentId}:${token}:${pin}`).digest("base64url").slice(0, 22);
}

export async function givePass(studentId: number, token: string, pin: string) {
  const jwt = await new SignJWT({ sid: studentId, f: fingerprint(studentId, token, pin) })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${PASS_DAYS}d`)
    .sign(secret());
  (await cookies()).set(PASS_COOKIE, jwt, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: `/p/${token}`,
    maxAge: PASS_DAYS * 24 * 60 * 60,
  });
}

export async function hasPass(cookieValue: string | undefined, s: PinStudent, token: string): Promise<boolean> {
  const pin = pinFor(s);
  if (!pin) return true;
  if (!cookieValue) return false;
  try {
    const { payload } = await jwtVerify(cookieValue, secret());
    return payload.sid === s.id && payload.f === fingerprint(s.id, token, pin);
  } catch {
    return false;
  }
}
