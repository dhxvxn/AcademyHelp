import Link from "next/link";
import { notFound } from "next/navigation";
import { requireHead } from "@/lib/auth";
import { q, q1 } from "@/lib/db";
import { addMonths, currentMonth, dateLabel, monthLabel, monthRange, today } from "@/lib/dates";
import { feeStatus, rupees } from "@/lib/fees";
import { getSettings } from "@/lib/settings";
import { feeChipClass, feeChipText, type StudentRow } from "@/lib/students";
import { baseUrl, waLink, type SP } from "@/lib/nav";
import { onlinePaymentsEnabled } from "@/lib/razorpay";
import { Flash } from "@/components/Flash";
import { ConfirmButton, CopyButton } from "@/components/ClientBits";
import { StudentFields } from "../StudentForm";
import { deleteStudent, resetParentLink, unlockParentPin, updateStudent } from "../../student-actions";
import { describePin, parentPinHint, pinFor, throttleKey } from "@/lib/parentPin";
import { lockedUntil } from "@/lib/throttle";
import { upiMessageLine } from "@/lib/upi";
import { markPaid, undoPayment } from "../../fee-actions";

type Pay = { month: string; amount: number; method: string; reference: string; paid_on: string; by: string | null };

export default async function StudentPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  await requireHead();
  const { id } = await params;
  const sp = await searchParams;
  const s = await q1<StudentRow>(
    "select s.*, b.name as batch_name from students s left join batches b on b.id = s.batch_id where s.id = $1",
    [Number(id) || 0],
  );
  if (!s) notFound();

  const [settings, batches, pays, att, links] = await Promise.all([
    getSettings(),
    q<{ id: number; name: string }>("select id, name from batches order by name"),
    q<Pay>(
      `select p.month, p.amount, p.method, p.reference, p.paid_on, u.name as by
         from payments p left join users u on u.id = p.recorded_by where p.student_id = $1 order by p.month desc`,
      [s.id],
    ),
    q<{ date: string; status: string; by: string | null }>(
      `select a.date, a.status, u.name as by from attendance a left join users u on u.id = a.marked_by
        where a.student_id = $1 order by a.date desc limit 60`,
      [s.id],
    ),
    q<{ id: number; months: string[]; total: number; status: string; payment_id: string | null; short_url: string; created: string }>(
      `select id, months, total, status, payment_id, short_url, to_char(created_at, 'YYYY-MM-DD') as created
         from online_payments where student_id = $1 order by id desc limit 10`,
      [s.id],
    ),
  ]);
  const online = onlinePaymentsEnabled();
  const pin = settings.parentPin ? pinFor(s) : null;
  const pinHint = pin ? " " + parentPinHint(s) : "";
  const pinLocked = pin ? await lockedUntil(throttleKey(s.id)) : null;

  const fee = feeStatus(s.fees_from, pays.map((p) => p.month), settings.feeDueDay);
  const now = currentMonth();
  const payBy = new Map(pays.map((p) => [p.month, p]));
  // Owed months, plus next month so an advance payment can be recorded. Newest first.
  const months = [...monthRange(s.fees_from <= now ? s.fees_from : now, addMonths(now, 1))].reverse();
  for (const p of pays) if (!months.includes(p.month)) months.push(p.month);

  const url = `${await baseUrl()}/p/${s.view_token}`;
  const waText =
    `Hello${s.parent_name ? " " + s.parent_name : ""}, this is ${settings.academyName}. ` +
    `You can see ${s.name}'s attendance and fee status any time here: ${url}${pinHint}\n` +
    (online
      ? `You can also pay fees online from that page, and it updates automatically.`
      : settings.upiId
        ? upiMessageLine(s.student_no)
        : `When paying fees, please write "No. ${s.student_no}" in the UPI note and share the screenshot in the group.`);
  const remindText =
    `Hello${s.parent_name ? " " + s.parent_name : ""}, a gentle reminder from ${settings.academyName}: ${s.name}'s fees are due (${fee.unpaidMonths.map(monthLabel).join(", ")}). ` +
    (online
      ? `You can pay online here: ${url}`
      : settings.upiId
        ? `You can pay with the "Pay by UPI" button here (it adds "No. ${s.student_no}" to the note): ${url} Please share the screenshot in the group after paying.`
        : `Please write "No. ${s.student_no}" in the UPI note and share the screenshot in the group. Status: ${url}`) +
    pinHint;
  const presentCount = att.filter((a) => a.status === "present").length;
  const back = `/admin/students/${s.id}`;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{s.name} <span className="muted" style={{ fontWeight: 400 }}>· No. {s.student_no}</span></h1>
          <div className="row">
            <span className={feeChipClass(fee.state)}>{feeChipText(fee)}</span>
            <span className="muted">{s.batch_name ?? "No batch"}</span>
            {!s.active && <span className="chip chip-muted">Inactive</span>}
          </div>
        </div>
        <Link href="/admin/students">← All students</Link>
      </div>
      <Flash ok={sp.ok} err={sp.err} />

      <div className="card">
        <h2>Parent link</h2>
        <p className="muted" style={{ fontSize: ".9rem" }}>
          The link shows {s.name}&apos;s attendance and whether fees are cleared or due (never amounts).{" "}
          {pin
            ? <>Parents open it with a PIN, once per phone: <b>{describePin(s)}</b>.</>
            : settings.parentPin
              ? null
              : <>PIN is off in Settings, so anyone with the link can open it.</>}
        </p>
        {settings.parentPin && !pin && (
          <div className="flash flash-bad" role="alert">
            No PIN for this family: anyone with the link can open it. Add the parent&apos;s WhatsApp number{s.pin_type === "birthday" ? " or the child's birthday" : ""} in Details below.
          </div>
        )}
        {pinLocked && (
          <div className="flash flash-bad" role="alert">
            <div className="row spread">
              <span>Locked after too many wrong PIN tries, until {pinLocked.toLocaleString("en-IN", { timeZone: process.env.APP_TIMEZONE || "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" })}. If the parent didn&apos;t do this, someone else may have the link: consider Reset link.</span>
              <form action={unlockParentPin}>
                <input type="hidden" name="id" value={s.id} />
                <button className="btn btn-sm" type="submit">Unlock</button>
              </form>
            </div>
          </div>
        )}
        <div className="linkbox" style={{ marginBottom: 10 }}>{url}</div>
        <div className="row">
          <a className="btn btn-sm btn-wa" href={waLink(s.parent_phone, waText, settings.countryCode)} target="_blank" rel="noopener noreferrer">
            Send on WhatsApp{s.parent_phone ? "" : " (choose chat)"}
          </a>
          <CopyButton text={url} />
          <a className="btn btn-sm" href={url} target="_blank" rel="noopener">Open parent view</a>
          <form action={resetParentLink}>
            <input type="hidden" name="id" value={s.id} />
            <ConfirmButton message="Make a new link? The old link will stop working, so you'll need to send the new one.">Reset link</ConfirmButton>
          </form>
        </div>
      </div>

      <div className="card" id="fees">
        <h2>Fees <span className="muted" style={{ fontWeight: 400, fontSize: ".9rem" }}>· monthly {rupees(s.monthly_fee)}</span></h2>
        <div className="row spread" style={{ marginBottom: 10 }}>
          <span style={{ fontSize: ".9rem" }}>Parents see: <b>{fee.label}</b></span>
          {fee.state !== "cleared" && (
            <a className="btn btn-sm btn-wa" href={waLink(s.parent_phone, remindText, settings.countryCode)} target="_blank" rel="noopener noreferrer">Send fee reminder</a>
          )}
        </div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Month</th><th>Status</th><th></th></tr></thead>
            <tbody>
              {months.map((m) => {
                const p = payBy.get(m);
                return (
                  <tr key={m}>
                    <td><b>{monthLabel(m)}</b>{m > now && <><br /><small>advance</small></>}</td>
                    <td>
                      {p ? (
                        <>
                          <span className="chip chip-ok">{p.method === "Waived" ? "Waived" : `Paid ${rupees(p.amount)}`}</span>
                          <br /><small>{p.method}{p.reference ? ` · ${p.reference}` : ""} · {p.paid_on}{p.by ? ` · by ${p.by}` : ""}</small>
                        </>
                      ) : m > now ? (
                        <span className="chip chip-muted">Not yet</span>
                      ) : (
                        <span className={fee.unpaidMonths.includes(m) && (fee.state === "due") ? "chip chip-bad" : "chip chip-warn"}>Unpaid</span>
                      )}
                    </td>
                    <td className="num">
                      {p ? (
                        <form action={undoPayment}>
                          <input type="hidden" name="student_id" value={s.id} />
                          <input type="hidden" name="month" value={m} />
                          <input type="hidden" name="back" value={back + "#fees"} />
                          <ConfirmButton message={`Remove ${monthLabel(m)} payment?`}>Undo</ConfirmButton>
                        </form>
                      ) : (
                        <details>
                          <summary>Record payment</summary>
                          <form action={markPaid} className="stack" style={{ textAlign: "left", minWidth: 220 }}>
                            <input type="hidden" name="student_id" value={s.id} />
                            <input type="hidden" name="month" value={m} />
                            <input type="hidden" name="back" value={back + "#fees"} />
                            <div><label>Amount (₹)</label><input name="amount" type="number" min={0} defaultValue={s.monthly_fee} /></div>
                            <div>
                              <label>Method</label>
                              <select name="method" defaultValue="UPI">
                                <option>UPI</option><option>Cash</option><option>Bank transfer</option><option>Waived</option>
                              </select>
                            </div>
                            <div><label>UPI / transaction ref (optional)</label><input name="reference" type="text" /></div>
                            <div><label>Paid on</label><input name="paid_on" type="date" defaultValue={today()} max={today()} /></div>
                            <button className="btn btn-ok btn-sm" type="submit">Save payment</button>
                          </form>
                        </details>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {links.length > 0 && (
        <div className="card">
          <h2>Online payment links</h2>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Made</th><th>Months</th><th className="num">Amount</th><th>Status</th></tr></thead>
              <tbody>
                {links.map((l) => (
                  <tr key={l.id}>
                    <td>{l.created}</td>
                    <td>{l.months.map(monthLabel).join(", ")}</td>
                    <td className="num">{rupees(l.total)}</td>
                    <td>
                      <span className={l.status === "paid" ? "chip chip-ok" : l.status === "created" ? "chip chip-warn" : "chip chip-muted"}>
                        {l.status === "created" ? "waiting" : l.status}
                      </span>
                      {l.payment_id && <><br /><small>{l.payment_id}</small></>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="card">
        <h2>Recent attendance <span className="muted" style={{ fontWeight: 400, fontSize: ".9rem" }}>· {presentCount}/{att.length} present in last {att.length} marked sessions</span></h2>
        {att.length === 0 ? (
          <p className="muted">No attendance marked yet.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <tbody>
                {att.slice(0, 20).map((a) => (
                  <tr key={a.date}>
                    <td>{dateLabel(a.date)}</td>
                    <td><span className={a.status === "present" ? "chip chip-ok" : a.status === "absent" ? "chip chip-bad" : "chip chip-warn"}>{a.status}</span></td>
                    <td className="muted" style={{ fontSize: ".85rem" }}>{a.by ? `by ${a.by}` : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <form action={updateStudent} className="card">
        <h2>Details</h2>
        <input type="hidden" name="id" value={s.id} />
        <StudentFields s={s} batches={batches} />
        <button className="btn btn-primary" type="submit">Save changes</button>
      </form>

      <form action={deleteStudent} className="card">
        <input type="hidden" name="id" value={s.id} />
        <h3>Delete student</h3>
        <p className="muted" style={{ fontSize: ".9rem" }}>Deletes all their attendance and payment history. If they just left, untick “Active” above instead.</p>
        <ConfirmButton message={`Delete ${s.name} and all their history? This can't be undone.`}>Delete permanently</ConfirmButton>
      </form>
    </>
  );
}
