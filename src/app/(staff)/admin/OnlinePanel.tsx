import Link from "next/link";
import { q } from "@/lib/db";
import { monthLabel } from "@/lib/dates";
import { rupees } from "@/lib/fees";
import { onlinePaymentsEnabled } from "@/lib/razorpay";
import { ConfirmButton } from "@/components/ClientBits";
import { checkOnlinePayments, dismissConflict } from "./fee-actions";

/** Head coach's view of Razorpay payments: open links, recent ones, and possible double payments. */
export async function OnlinePanel({ back }: { back: string }) {
  if (!onlinePaymentsEnabled()) {
    return (
      <div className="card">
        <h2>Online payments</h2>
        <p className="muted" style={{ fontSize: ".9rem", margin: 0 }}>
          Off. Parents can pay through Razorpay and have fees clear automatically once the Razorpay keys are added. See <Link href="/admin/settings">Settings</Link>.
        </p>
      </div>
    );
  }
  const [waiting, recent, conflicts] = await Promise.all([
    q<{ n: number }>("select count(*)::int as n from online_payments where status = 'created' and created_at > now() - interval '8 days'"),
    q<{ id: number; student_id: number; name: string; student_no: string; months: string[]; total: number; payment_id: string | null }>(
      `select o.id, o.student_id, s.name, s.student_no, o.months, o.total, o.payment_id
         from online_payments o join students s on s.id = o.student_id
        where o.status = 'paid' order by o.paid_at desc limit 5`,
    ),
    q<{ id: number; student_id: number; name: string; student_no: string; conflict_months: string[]; payment_id: string | null; total: number }>(
      `select o.id, o.student_id, s.name, s.student_no, o.conflict_months, o.payment_id, o.total
         from online_payments o join students s on s.id = o.student_id
        where cardinality(o.conflict_months) > 0 order by o.paid_at desc`,
    ),
  ]);
  return (
    <div className="card">
      <div className="row spread">
        <h2 style={{ margin: 0 }}>Online payments</h2>
        <form action={checkOnlinePayments}>
          <input type="hidden" name="back" value={back} />
          <button className="btn btn-sm" type="submit">Check with Razorpay now</button>
        </form>
      </div>
      <p className="muted" style={{ fontSize: ".9rem", margin: "6px 0 10px" }}>
        On. Online payments clear fees by themselves. {waiting[0]?.n ?? 0} payment link{waiting[0]?.n === 1 ? " is" : "s are"} open and not yet paid.
      </p>

      {conflicts.map((c) => (
        <div key={c.id} className="flash flash-bad">
          <b>Possible double payment:</b> <Link href={`/admin/students/${c.student_id}#fees`}>{c.name} (No. {c.student_no})</Link> paid online
          ({rupees(c.total)}, {c.payment_id || "Razorpay"}) for {c.conflict_months.map(monthLabel).join(", ")}, which was already marked paid.
          Check whether a refund is due (Razorpay dashboard → Payments).
          <form action={dismissConflict} style={{ marginTop: 6 }}>
            <input type="hidden" name="id" value={c.id} />
            <input type="hidden" name="back" value={back} />
            <ConfirmButton className="btn btn-sm" message="Mark this as sorted out?">Sorted, dismiss</ConfirmButton>
          </form>
        </div>
      ))}

      {recent.length > 0 && (
        <table>
          <tbody>
            {recent.map((r) => (
              <tr key={r.id}>
                <td><Link href={`/admin/students/${r.student_id}`}>{r.name}</Link> <small>No. {r.student_no}</small></td>
                <td><small>{r.months.map(monthLabel).join(", ")}</small></td>
                <td className="num"><span className="chip chip-ok">{rupees(r.total)}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
