import Link from "next/link";
import { requireHead } from "@/lib/auth";
import { q } from "@/lib/db";
import { addMonths, currentMonth, isMonth, monthLabel, today } from "@/lib/dates";
import { rupees } from "@/lib/fees";
import { studentsWithFees, feeChipClass, feeChipText } from "@/lib/students";
import { baseUrl, one, waLink, type SP } from "@/lib/nav";
import { parentPinHint } from "@/lib/parentPin";
import { getSettings } from "@/lib/settings";
import { onlinePaymentsEnabled } from "@/lib/razorpay";
import { OnlinePanel } from "../OnlinePanel";
import { Flash } from "@/components/Flash";
import { ConfirmButton } from "@/components/ClientBits";
import { markPaid, undoPayment } from "../fee-actions";

export default async function FeesPage({ searchParams }: { searchParams: SP }) {
  await requireHead();
  const sp = await searchParams;
  const now = currentMonth();
  const month = isMonth(one(sp.month)) ? one(sp.month)! : now;
  const show = one(sp.show) ?? "all";
  const search = (one(sp.q) ?? "").trim().toLowerCase();

  const [all, pays, settings, base] = await Promise.all([
    studentsWithFees({ activeOnly: true }),
    q<{ student_id: number; amount: number; method: string; reference: string; paid_on: string }>(
      "select student_id, amount, method, reference, paid_on from payments where month = $1",
      [month],
    ),
    getSettings(),
    baseUrl(),
  ]);
  const online = onlinePaymentsEnabled();
  const reminder = (s: (typeof all)[number]) =>
    waLink(
      s.parent_phone,
      `Hello${s.parent_name ? " " + s.parent_name : ""}, a gentle reminder from ${settings.academyName}: ${s.name}'s fees are due (${s.fee.unpaidMonths.map(monthLabel).join(", ")}). ` +
        (online
          ? `You can pay online here and it updates automatically: ${base}/p/${s.view_token}`
          : settings.upiId
            ? `You can pay with the "Pay by UPI" button here (it adds "No. ${s.student_no}" to the note): ${base}/p/${s.view_token} Please share the screenshot in the group after paying.`
            : `Please write "No. ${s.student_no}" in the UPI note and share the screenshot in the group. Status: ${base}/p/${s.view_token}`) +
        (settings.parentPin && parentPinHint(s) ? " " + parentPinHint(s) : ""),
      settings.countryCode,
    );
  const paidMap = new Map(pays.map((p) => [p.student_id, p]));
  const enrolled = all.filter((s) => s.fees_from <= month);

  // A search for a student number matches it exactly first, so "7" finds No. 7 and not No. 17.
  let rows = enrolled.filter((s) => {
    if (show === "paid" && !paidMap.has(s.id)) return false;
    if (show === "due" && (paidMap.has(s.id) || s.fee.state === "cleared")) return false;
    if (show === "unpaid" && paidMap.has(s.id)) return false;
    if (!search) return true;
    return s.student_no.toLowerCase() === search || s.name.toLowerCase().includes(search) || s.parent_phone.includes(search);
  });
  const exact = rows.filter((s) => s.student_no.toLowerCase() === search);
  if (exact.length) rows = exact;

  const expected = enrolled.reduce((a, s) => a + s.monthly_fee, 0);
  const collected = pays.reduce((a, p) => a + p.amount, 0);
  const paidCount = enrolled.filter((s) => paidMap.has(s.id)).length;
  const back = `/admin/fees?month=${month}&show=${show}${search ? `&q=${encodeURIComponent(search)}` : ""}`;
  const link = (o: Record<string, string>) =>
    "/admin/fees?" + new URLSearchParams({ month, show, ...(search ? { q: search } : {}), ...o }).toString();

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Fees · {monthLabel(month)}</h1>
          <div className="muted">Only you (head coaches) see amounts. Parents only see “Cleared” or “Due”.</div>
        </div>
        <div className="row">
          <Link className="btn btn-sm" href={link({ month: addMonths(month, -1) })}>← Prev</Link>
          {month !== now && <Link className="btn btn-sm" href={link({ month: now })}>This month</Link>}
          <Link className="btn btn-sm" href={link({ month: addMonths(month, 1) })}>Next →</Link>
        </div>
      </div>
      <Flash ok={sp.ok} err={sp.err} />

      <div className="grid grid-4" style={{ marginBottom: 16 }}>
        <div className="stat"><div className="n">{paidCount}/{enrolled.length}</div><div className="l">Students paid</div></div>
        <div className="stat"><div className="n">{rupees(collected)}</div><div className="l">Collected</div></div>
        <div className="stat"><div className="n">{rupees(Math.max(0, expected - collected))}</div><div className="l">Still expected</div></div>
      </div>

      <OnlinePanel back={back} />

      <div className="card">
        <form method="get" className="row" style={{ marginBottom: 12 }}>
          <input type="hidden" name="month" value={month} />
          <input type="hidden" name="show" value={show} />
          <input type="search" name="q" defaultValue={search} placeholder="Student no., name or phone (from the screenshot)" style={{ flex: 1, minWidth: 200 }} autoFocus />
          <button className="btn" type="submit">Find</button>
          {search && <Link className="btn" href={link({ q: "" })}>Clear</Link>}
        </form>
        <div className="pills" style={{ marginBottom: 10 }}>
          {[["all", "All"], ["unpaid", `Not paid for ${monthLabel(month)}`], ["due", "Overdue"], ["paid", "Paid"]].map(([k, l]) => (
            <Link key={k} className={`pill${show === k ? " on" : ""}`} href={link({ show: k })}>{l}</Link>
          ))}
        </div>

        {rows.length === 0 ? (
          <p className="muted">No students match.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>No.</th><th>Student</th><th className="hide-sm">Overall</th><th>{monthLabel(month)}</th><th></th></tr>
              </thead>
              <tbody>
                {rows.map((s) => {
                  const p = paidMap.get(s.id);
                  return (
                    <tr key={s.id}>
                      <td><b>{s.student_no}</b></td>
                      <td><Link href={`/admin/students/${s.id}`}>{s.name}</Link><br /><small>{s.batch_name ?? "No batch"} · fee {rupees(s.monthly_fee)}</small></td>
                      <td className="hide-sm"><span className={feeChipClass(s.fee.state)}>{feeChipText(s.fee)}</span></td>
                      <td>
                        {p ? (
                          <>
                            <span className="chip chip-ok">{p.method === "Waived" ? "Waived" : rupees(p.amount)}</span>
                            {p.method === "Online" && <> <span className="chip chip-muted">auto</span></>}
                            <br /><small>{p.method}{p.reference ? ` · ${p.reference}` : ""} · {p.paid_on}</small>
                          </>
                        ) : (
                          <span className="chip chip-muted">Not paid</span>
                        )}
                      </td>
                      <td className="num">
                        {p ? (
                          <form action={undoPayment}>
                            <input type="hidden" name="student_id" value={s.id} />
                            <input type="hidden" name="month" value={month} />
                            <input type="hidden" name="back" value={back} />
                            <ConfirmButton message={`Remove ${monthLabel(month)} payment for ${s.name}?`}>Undo</ConfirmButton>
                          </form>
                        ) : (
                          <form action={markPaid} className="row" style={{ justifyContent: "flex-end" }}>
                            <input type="hidden" name="student_id" value={s.id} />
                            <input type="hidden" name="month" value={month} />
                            <input type="hidden" name="amount" value={s.monthly_fee} />
                            <input type="hidden" name="method" value="UPI" />
                            <input type="hidden" name="paid_on" value={today()} />
                            <input type="hidden" name="back" value={back} />
                            <button className="btn btn-sm btn-ok" type="submit" title={`Record ${rupees(s.monthly_fee)} by UPI today`}>Mark paid</button>
                            <Link className="btn btn-sm" href={`/admin/students/${s.id}#fees`}>Other…</Link>
                            {s.fee.state !== "cleared" && (
                              <a className="btn btn-sm btn-wa" href={reminder(s)} target="_blank" rel="noopener noreferrer" title="Send a fee reminder on WhatsApp">Remind</a>
                            )}
                          </form>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="muted" style={{ fontSize: ".85rem", marginTop: 10 }}>
          “Mark paid” records the student&apos;s monthly fee by UPI, dated today. For cash, a different amount, a UPI reference, or a waiver, use “Other…”.
        </p>
      </div>
    </>
  );
}
