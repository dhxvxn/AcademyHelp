import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { q, q1 } from "./db";
import { monthLabel, today } from "./dates";
import { feeStatus } from "./fees";
import { getSettings } from "./settings";
import { randomToken } from "./auth";

// Razorpay Payment Links: https://razorpay.com/docs/api/payments/payment-links/
// The app never trusts a redirect or webhook on its own: it always re-reads the link
// from Razorpay's API (authenticated with our secret) before marking anything paid.

const API = (process.env.RAZORPAY_API_BASE || "https://api.razorpay.com/v1").replace(/\/$/, "");

export function onlinePaymentsEnabled(): boolean {
  return !!(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);
}

type RpLink = {
  id: string;
  status: string; // created | partially_paid | paid | expired | cancelled
  amount: number; // paise
  amount_paid?: number;
  reference_id?: string;
  short_url: string;
  payments?: { payment_id: string; status?: string }[] | null;
};

async function rp<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const auth = Buffer.from(`${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`).toString("base64");
  const res = await fetch(API + path, {
    method: init.method ?? "GET",
    headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/json" },
    body: init.body ? JSON.stringify(init.body) : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  const text = await res.text();
  if (!res.ok) {
    let msg = text.slice(0, 300);
    try {
      msg = JSON.parse(text)?.error?.description ?? msg;
    } catch {}
    throw new Error(`Razorpay ${res.status}: ${msg}`);
  }
  return JSON.parse(text) as T;
}

function hmacHex(secret: string, message: string) {
  return createHmac("sha256", secret).update(message).digest("hex");
}

function safeEqualHex(a: string, b: string) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Signature Razorpay adds to the callback redirect after a Payment Link is paid. */
export function verifyCallbackSignature(p: {
  linkId: string;
  referenceId: string;
  status: string;
  paymentId: string;
  signature: string;
}) {
  const secret = process.env.RAZORPAY_KEY_SECRET;
  if (!secret || !p.signature) return false;
  const expected = hmacHex(secret, `${p.linkId}|${p.referenceId}|${p.status}|${p.paymentId}`);
  return safeEqualHex(expected, p.signature);
}

/** X-Razorpay-Signature on webhooks: HMAC-SHA256 of the raw body with the webhook secret. */
export function verifyWebhookSignature(rawBody: string, signature: string | null) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret || !signature) return false;
  return safeEqualHex(hmacHex(secret, rawBody), signature);
}

type OnlineRow = {
  id: number;
  student_id: number;
  months: string[];
  amounts: number[];
  total: number;
  link_id: string;
  short_url: string;
  status: string;
  created_at: string;
};

/**
 * The payment link for everything this student owes right now. Reuses an open link
 * if it covers exactly the same months, otherwise makes a new one and cancels the old.
 * Returns null when nothing is owed.
 */
export async function linkForStudent(studentId: number, baseUrl: string): Promise<string | null> {
  const s = await q1<{
    id: number; name: string; student_no: string; parent_name: string; parent_phone: string;
    monthly_fee: number; fees_from: string; view_token: string; active: boolean;
  }>("select id, name, student_no, parent_name, parent_phone, monthly_fee, fees_from, view_token, active from students where id = $1", [studentId]);
  if (!s || !s.active || s.monthly_fee <= 0) return null;

  // Catch a payment that went through but whose confirmation hasn't reached us yet.
  await syncOpenLinks(studentId);

  const settings = await getSettings();
  const paid = await q<{ month: string }>("select month from payments where student_id = $1", [s.id]);
  const fee = feeStatus(s.fees_from, paid.map((p) => p.month), settings.feeDueDay);
  if (fee.unpaidMonths.length === 0) return null;
  const months = fee.unpaidMonths.slice(0, 12);
  const amounts = months.map(() => s.monthly_fee);
  const total = amounts.reduce((a, b) => a + b, 0);

  const open = await q<OnlineRow>(
    "select * from online_payments where student_id = $1 and status = 'created' order by id desc",
    [s.id],
  );
  const reusable = open.find(
    (o) => o.total === total && o.months.join() === months.join() &&
      Date.now() - new Date(o.created_at).getTime() < 6 * 24 * 3600_000,
  );
  if (reusable) return reusable.short_url;

  // Different months or amount now: retire the old links so a parent can't pay twice.
  for (const o of open) await cancelLink(o);

  const reference = `S${s.id}-${randomToken(6)}`;
  let contact = s.parent_phone.replace(/\D/g, "");
  if (contact.length === 10) contact = settings.countryCode + contact;
  const link = await rp<RpLink>("/payment_links", {
    method: "POST",
    body: {
      amount: total * 100,
      currency: "INR",
      accept_partial: false,
      reference_id: reference,
      description: `${settings.academyName} fees: ${s.name} (No. ${s.student_no}), ${months.map(monthLabel).join(", ")}`.slice(0, 255),
      customer: { name: (s.parent_name || s.name).slice(0, 100), ...(contact ? { contact: "+" + contact } : {}) },
      notify: { sms: false, email: false },
      reminder_enable: false,
      notes: { student_id: String(s.id), student_no: s.student_no, months: months.join(",") },
      callback_url: `${baseUrl}/p/${s.view_token}/paid`,
      callback_method: "get",
      expire_by: Math.floor(Date.now() / 1000) + 7 * 24 * 3600,
    },
  });
  await q(
    `insert into online_payments(student_id, months, amounts, total, link_id, reference_id, short_url)
     values ($1, $2, $3, $4, $5, $6, $7)`,
    [s.id, months, amounts, total, link.id, reference, link.short_url],
  );
  return link.short_url;
}

async function cancelLink(o: OnlineRow) {
  // Re-check first: it may have been paid a moment ago.
  if ((await syncLink(o.link_id)) === "paid") return;
  try {
    await rp(`/payment_links/${o.link_id}/cancel`, { method: "POST" });
  } catch {
    // Already expired or cancelled on Razorpay's side: fine.
  }
  await q("update online_payments set status = 'cancelled' where id = $1 and status = 'created'", [o.id]);
}

/** Re-checks every still-open link for a student (or all students). */
export async function syncOpenLinks(studentId?: number, maxAgeHours = 24 * 8) {
  if (!onlinePaymentsEnabled()) return;
  const open = await q<{ link_id: string }>(
    `select link_id from online_payments
      where status = 'created' and created_at > now() - make_interval(hours => $1)
      ${studentId ? "and student_id = $2" : ""}
      order by id desc limit 50`,
    studentId ? [maxAgeHours, studentId] : [maxAgeHours],
  );
  for (const o of open) {
    try {
      await syncLink(o.link_id);
    } catch {
      // Razorpay unreachable: leave it for the webhook or the next check.
    }
  }
}

/**
 * Reads the link from Razorpay. If it is paid, records a payment for each month it covered.
 * Safe to call any number of times, from the callback, the webhook, or a manual check.
 */
export async function syncLink(linkId: string, hintPaymentId?: string): Promise<string> {
  const row = await q1<OnlineRow>("select * from online_payments where link_id = $1", [linkId]);
  if (!row) return "unknown";
  if (row.status === "paid") return "paid";

  const link = await rp<RpLink>(`/payment_links/${encodeURIComponent(linkId)}`);
  if (link.id !== linkId) throw new Error("Razorpay returned a different link");

  if (link.status === "expired" || link.status === "cancelled") {
    await q("update online_payments set status = $2 where id = $1 and status = 'created'", [row.id, link.status]);
    return link.status;
  }
  const fullyPaid = link.status === "paid" && (link.amount_paid ?? link.amount) >= row.total * 100;
  if (!fullyPaid) return link.status;

  const paymentId =
    link.payments?.find((p) => !p.status || p.status === "captured")?.payment_id ?? hintPaymentId ?? "";
  // Only one caller wins this update, so months are recorded exactly once.
  const won = await q1<{ id: number }>(
    "update online_payments set status = 'paid', payment_id = $2, paid_at = now() where id = $1 and status <> 'paid' returning id",
    [row.id, paymentId],
  );
  if (!won) return "paid";

  const inserted = await q<{ month: string }>(
    `insert into payments(student_id, month, amount, method, reference, paid_on)
     select $1, m, a, 'Online', $4, $5::date from unnest($2::text[], $3::int[]) as t(m, a)
     on conflict (student_id, month) do nothing
     returning month`,
    [row.student_id, row.months, row.amounts, paymentId, today()],
  );
  // Months a coach had already marked paid by hand: flag them so a double payment is noticed.
  const got = new Set(inserted.map((r) => r.month));
  const conflicts = row.months.filter((m) => !got.has(m));
  if (conflicts.length) {
    await q("update online_payments set conflict_months = $2 where id = $1", [row.id, conflicts]);
  }
  return "paid";
}
