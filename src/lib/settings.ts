import "server-only";
import { q } from "./db";

export type Settings = {
  academyName: string;
  feeDueDay: number; // day of month after which an unpaid month counts as overdue
  assistantEditDays: number; // how many days back an assistant may mark (1 = today only)
  countryCode: string; // for WhatsApp links, e.g. 91
  parentPin: boolean; // parents enter a 4-digit PIN before their child's page opens
  upiId: string; // academy's UPI ID for the parent page's "Pay by UPI" button; empty = no button
};

const DEFAULTS: Settings = {
  academyName: "Academy",
  feeDueDay: 10,
  assistantEditDays: 3,
  countryCode: "91",
  parentPin: true,
  upiId: "",
};

export async function getSettings(): Promise<Settings> {
  const rows = await q<{ key: string; value: string }>("select key, value from settings");
  const map = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return {
    academyName: map.academyName || DEFAULTS.academyName,
    feeDueDay: clampInt(map.feeDueDay, 1, 28, DEFAULTS.feeDueDay),
    assistantEditDays: clampInt(map.assistantEditDays, 1, 60, DEFAULTS.assistantEditDays),
    countryCode: (map.countryCode || DEFAULTS.countryCode).replace(/\D/g, "") || DEFAULTS.countryCode,
    parentPin: map.parentPin ? map.parentPin !== "off" : DEFAULTS.parentPin,
    upiId: map.upiId || DEFAULTS.upiId,
  };
}

export async function saveSettings(s: Partial<Record<keyof Settings, string>>) {
  for (const [key, value] of Object.entries(s)) {
    if (value === undefined) continue;
    await q(
      "insert into settings(key, value) values ($1, $2) on conflict (key) do update set value = excluded.value",
      [key, value],
    );
  }
}

export function clampInt(v: unknown, min: number, max: number, fallback: number): number {
  const n = parseInt(String(v ?? ""), 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}
