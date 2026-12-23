import "server-only";
import { q, q1 } from "./db";

// Wrong-guess limits, stored in the database so they survive restarts and work across
// serverless instances. Two tiers:
//  - every `shortLimit` wrong tries locks the key for 15 minutes
//  - `dailyLimit` wrong tries within 24 hours locks it until that 24-hour window ends
export type Limits = { shortLimit: number; dailyLimit: number };

export const PIN_LIMITS: Limits = { shortLimit: 5, dailyLimit: 15 };
export const LOGIN_LIMITS: Limits = { shortLimit: 8, dailyLimit: 40 };

/** When the key is locked, the time it unlocks. Otherwise null. */
export async function lockedUntil(key: string): Promise<Date | null> {
  const row = await q1<{ locked_until: Date | string | null }>(
    "select locked_until from throttle where key = $1 and locked_until > now()",
    [key],
  );
  return row?.locked_until ? new Date(row.locked_until) : null;
}

/** Records one wrong try. Returns the unlock time if this try locked the key. */
export async function recordFailure(key: string, limits: Limits): Promise<Date | null> {
  // Count atomically; a 24-hour-old window starts over.
  const row = await q1<{ fails: number }>(
    `insert into throttle as t (key, fails, window_start) values ($1, 1, now())
     on conflict (key) do update set
       fails = case when t.window_start < now() - interval '24 hours' then 1 else t.fails + 1 end,
       window_start = case when t.window_start < now() - interval '24 hours' then now() else t.window_start end,
       locked_until = case when t.window_start < now() - interval '24 hours' then null else t.locked_until end
     returning fails`,
    [key],
  );
  const fails = row?.fails ?? 1;
  let lock: string | null = null;
  if (fails >= limits.dailyLimit) lock = "window_start + interval '24 hours'";
  else if (fails % limits.shortLimit === 0) lock = "now() + interval '15 minutes'";
  if (!lock) return null;
  const locked = await q1<{ locked_until: Date | string }>(
    `update throttle set locked_until = greatest(coalesce(locked_until, now()), ${lock}) where key = $1 returning locked_until`,
    [key],
  );
  return locked ? new Date(locked.locked_until) : null;
}

/** Clears the counter, after a right guess or when a head coach unlocks it. */
export async function clearFailures(key: string) {
  await q("delete from throttle where key = $1", [key]);
}
