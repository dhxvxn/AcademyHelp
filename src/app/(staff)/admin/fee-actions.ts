"use server";

import { requireHead } from "@/lib/auth";
import { q, q1 } from "@/lib/db";
import { isDate, isMonth, monthLabel, today } from "@/lib/dates";
import { go, str } from "@/lib/nav";

const METHODS = ["UPI", "Cash", "Bank transfer", "Waived"];

function safeBack(fd: FormData, fallback: string) {
  const b = str(fd, "back", 300);
  return b.startsWith("/admin/") ? b : fallback;
}

export async function markPaid(fd: FormData) {
  const u = await requireHead();
  const back = safeBack(fd, "/admin/fees");
  const studentId = Number(fd.get("student_id"));
  const month = str(fd, "month");
  const method = METHODS.includes(str(fd, "method")) ? str(fd, "method") : "UPI";
  const amount = method === "Waived" ? 0 : Math.max(0, Math.round(Number(fd.get("amount") || 0)));
  const reference = str(fd, "reference", 120);
  const paidOn = isDate(str(fd, "paid_on")) ? str(fd, "paid_on") : today();
  if (!isMonth(month)) go(back, { err: "Invalid month." });
  const st = await q1<{ name: string }>("select name from students where id = $1", [studentId]);
  if (!st) go(back, { err: "Student not found." });
  await q(
    `insert into payments(student_id, month, amount, method, reference, paid_on, recorded_by)
     values ($1,$2,$3,$4,$5,$6,$7)
     on conflict (student_id, month) do update set amount = excluded.amount, method = excluded.method,
       reference = excluded.reference, paid_on = excluded.paid_on, recorded_by = excluded.recorded_by, recorded_at = now()`,
    [studentId, month, amount, method, reference, paidOn, u.id],
  );
  go(back, { ok: `${st.name}: ${monthLabel(month)} marked ${method === "Waived" ? "waived" : "paid"}.` });
}

export async function undoPayment(fd: FormData) {
  await requireHead();
  const back = safeBack(fd, "/admin/fees");
  const studentId = Number(fd.get("student_id"));
  const month = str(fd, "month");
  await q("delete from payments where student_id = $1 and month = $2", [studentId, month]);
  go(back, { ok: `Payment for ${isMonth(month) ? monthLabel(month) : month} removed.` });
}

export async function checkOnlinePayments(fd: FormData) {
  await requireHead();
  const back = safeBack(fd, "/admin/fees");
  const { onlinePaymentsEnabled, syncOpenLinks } = await import("@/lib/razorpay");
  if (!onlinePaymentsEnabled()) go(back, { err: "Online payments aren't set up." });
  const before = await q1<{ n: number }>("select count(*)::int as n from online_payments where status = 'paid'");
  await syncOpenLinks();
  const after = await q1<{ n: number }>("select count(*)::int as n from online_payments where status = 'paid'");
  const found = (after?.n ?? 0) - (before?.n ?? 0);
  go(back, { ok: found ? `Found ${found} new online payment${found > 1 ? "s" : ""}.` : "Checked with Razorpay: no new payments." });
}

export async function dismissConflict(fd: FormData) {
  await requireHead();
  await q("update online_payments set conflict_months = '{}' where id = $1", [Number(fd.get("id"))]);
  go(safeBack(fd, "/admin/fees"), { ok: "Dismissed." });
}
