import "server-only";
import { redirect } from "next/navigation";
import { headers } from "next/headers";

/** Redirect back to a page with a one-line message shown by <Flash>. */
export function go(path: string, msg?: { ok?: string; err?: string }): never {
  const [beforeHash, hash = ""] = path.split("#");
  const [base, query = ""] = beforeHash.split("?");
  const p = new URLSearchParams(query);
  if (msg?.ok) p.set("ok", msg.ok);
  if (msg?.err) p.set("err", msg.err);
  const qs = p.toString();
  redirect(`${base}${qs ? "?" + qs : ""}${hash ? "#" + hash : ""}`);
}

export function str(fd: FormData, key: string, max = 200): string {
  return String(fd.get(key) ?? "").trim().slice(0, max);
}

export async function baseUrl(): Promise<string> {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/$/, "");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

/** WhatsApp click-to-chat link. Adds the country code to 10-digit numbers. */
export function waLink(phone: string, text: string, countryCode: string): string {
  let digits = phone.replace(/\D/g, "");
  if (digits.length === 10) digits = countryCode + digits;
  const t = encodeURIComponent(text);
  return digits ? `https://wa.me/${digits}?text=${t}` : `https://wa.me/?text=${t}`;
}

export type SP = Promise<Record<string, string | string[] | undefined>>;
export function one(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}
