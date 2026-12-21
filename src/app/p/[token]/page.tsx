import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { q, q1 } from "@/lib/db";
import { addMonths, currentMonth, daysInMonth, isMonth, monthLabel, today, weekday } from "@/lib/dates";
import { feeStatus } from "@/lib/fees";
import { getSettings } from "@/lib/settings";
import { one, type SP } from "@/lib/nav";
import { onlinePaymentsEnabled, syncOpenLinks } from "@/lib/razorpay";

export const metadata: Metadata = {
  title: "Attendance",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

// Parent view: read-only, no sign-in. Shows attendance and Cleared/Due, never amounts or payment details.
export default async function ParentView({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: SP }) {
  const { token } = await params;
  const sp = await searchParams;
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) notFound();

  const s = await q1<{ id: number; name: string; student_no: string; fees_from: string; active: boolean; monthly_fee: number; batch_name: string | null; schedule: string | null; created: string }>(
    `select s.id, s.name, s.student_no, s.fees_from, s.active, s.monthly_fee, b.name as batch_name, b.schedule,
            to_char(s.created_at, 'YYYY-MM') as created
       from students s left join batches b on b.id = s.batch_id where s.view_token = $1`,
    [token],
  );
  if (!s) notFound();

  const settings = await getSettings();
  const online = onlinePaymentsEnabled();
  // A payment may have gone through without its confirmation reaching us yet: check open links.
  if (online) await syncOpenLinks(s.id, 48);
  const paidFlag = one(sp.paid);
  const payErr = one(sp.payerr) === "1";
  const now = currentMonth();
  const reqMonth = one(sp.m);
  const month = isMonth(reqMonth) && reqMonth <= now ? reqMonth : now;

  const [paid, att, first] = await Promise.all([
    q<{ month: string }>("select month from payments where student_id = $1", [s.id]),
    q<{ date: string; status: string }>(
      "select date, status from attendance where student_id = $1 and to_char(date, 'YYYY-MM') = $2",
      [s.id, month],
    ),
    q1<{ m: string | null }>("select to_char(min(date), 'YYYY-MM') as m from attendance where student_id = $1", [s.id]),
  ]);
  const fee = feeStatus(s.fees_from, paid.map((p) => p.month), settings.feeDueDay);
  const byDate = new Map(att.map((a) => [a.date, a.status]));
  const present = att.filter((a) => a.status === "present").length;
  const absent = att.filter((a) => a.status === "absent").length;
  const excused = att.filter((a) => a.status === "excused").length;
  const pct = present + absent > 0 ? Math.round((present / (present + absent)) * 100) : null;

  const earliest = [first?.m, s.created, s.fees_from].filter(Boolean).sort()[0] as string;
  const days = daysInMonth(month);
  const lead = (weekday(days[0]) + 6) % 7; // Monday-first calendar
  const t = today();
  const bannerStyle =
    fee.state === "cleared"
      ? { background: "var(--ok-bg)", color: "var(--ok)" }
      : fee.state === "upcoming"
        ? { background: "var(--warn-bg)", color: "var(--warn)" }
        : { background: "var(--bad-bg)", color: "var(--bad)" };

  return (
    <main className="wrap narrow">
      <p className="muted" style={{ margin: "8px 0 2px" }}>{settings.academyName}</p>
      <h1>{s.name}</h1>
      <p className="muted">
        No. {s.student_no}
        {s.batch_name ? ` · ${s.batch_name}` : ""}
        {s.schedule ? ` · ${s.schedule}` : ""}
      </p>

      {!s.active && <div className="flash flash-info">This student is no longer active at the academy.</div>}

      {paidFlag === "1" && fee.state === "cleared" && (
        <div className="flash flash-ok" role="status">Payment received. Thank you!</div>
      )}
      {paidFlag === "pending" && fee.state !== "cleared" && (
        <div className="flash flash-info" role="status">
          We haven&apos;t received confirmation of your payment yet. It usually takes a minute: refresh this page shortly. If money was taken from your account, it will show here automatically.
        </div>
      )}
      {payErr && <div className="flash flash-bad" role="alert">Online payment isn&apos;t available right now. Please try again later or pay the usual way.</div>}

      <div className="fee-banner" style={bannerStyle}>
        {fee.label}
        {fee.state !== "cleared" && online && s.active && s.monthly_fee > 0 ? (
          <form method="post" action={`/p/${token}/pay`} style={{ marginTop: 10 }}>
            <button className="btn btn-primary btn-block" type="submit">Pay fees online (UPI, GPay, PhonePe, card)</button>
            <small style={{ marginTop: 6 }}>Paid online? This page updates to “Fees cleared” by itself. No screenshot needed.</small>
          </form>
        ) : fee.state !== "cleared" ? (
          <small>When paying, write “No. {s.student_no}” in the UPI note and share the screenshot in the academy group.</small>
        ) : null}
      </div>

      <div className="card">
        <div className="row spread" style={{ marginBottom: 10 }}>
          {month > earliest ? <Link className="btn btn-sm" href={`?m=${addMonths(month, -1)}`} aria-label="Previous month">←</Link> : <span />}
          <h2 style={{ margin: 0 }}>{monthLabel(month)}</h2>
          {month < now ? <Link className="btn btn-sm" href={`?m=${addMonths(month, 1)}`} aria-label="Next month">→</Link> : <span />}
        </div>

        <div className="grid grid-4" style={{ marginBottom: 14, gridTemplateColumns: "repeat(3, 1fr)" }}>
          <div className="stat"><div className="n" style={{ color: "var(--ok)" }}>{present}</div><div className="l">Present</div></div>
          <div className="stat"><div className="n" style={{ color: "var(--bad)" }}>{absent}</div><div className="l">Absent</div></div>
          <div className="stat"><div className="n">{pct === null ? "—" : `${pct}%`}</div><div className="l">Attendance</div></div>
        </div>

        <div className="cal" role="grid" aria-label={`Attendance for ${monthLabel(month)}`}>
          {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => <div key={i} className="h">{d}</div>)}
          {Array.from({ length: lead }, (_, i) => <div key={"x" + i} />)}
          {days.map((d) => {
            const st = byDate.get(d);
            return (
              <div key={d} className={`d${st ? " " + st : ""}${d === t ? " today" : ""}`} title={st ? `${d}: ${st}` : d}>
                {Number(d.slice(8))}
              </div>
            );
          })}
        </div>
        <div className="legend">
          <span><i style={{ background: "var(--ok)" }} />Present</span>
          <span><i style={{ background: "var(--bad)" }} />Absent</span>
          <span><i style={{ background: "var(--warn)" }} />Excused{excused ? ` (${excused})` : ""}</span>
        </div>
      </div>

      <p className="muted" style={{ fontSize: ".8rem", textAlign: "center" }}>
        This page is private to your family. Please don&apos;t forward the link.
      </p>
    </main>
  );
}
