import Link from "next/link";
import { requireHead } from "@/lib/auth";
import { q } from "@/lib/db";
import { currentMonth, dateLabel, monthLabel, today } from "@/lib/dates";
import { rupees } from "@/lib/fees";
import { studentsWithFees, feeChipClass, feeChipText } from "@/lib/students";
import { type SP } from "@/lib/nav";
import { Flash } from "@/components/Flash";

export default async function Dashboard({ searchParams }: { searchParams: SP }) {
  await requireHead();
  const sp = await searchParams;
  const t = today();
  const month = currentMonth();
  const [students, batches, collected] = await Promise.all([
    studentsWithFees({ activeOnly: true }),
    q<{ id: number; name: string; schedule: string; total: number; marked: number; present: number }>(
      `select b.id, b.name, b.schedule,
              count(s.id)::int as total,
              count(a.student_id)::int as marked,
              count(a.student_id) filter (where a.status = 'present')::int as present
         from batches b
         left join students s on s.batch_id = b.id and s.active
         left join attendance a on a.student_id = s.id and a.date = $1
        where b.active
        group by b.id order by b.name`,
      [t],
    ),
    q<{ total: number }>("select coalesce(sum(amount),0)::int as total from payments where month = $1", [month]),
  ]);

  const cleared = students.filter((s) => s.fee.state === "cleared").length;
  const upcoming = students.filter((s) => s.fee.state === "upcoming").length;
  const due = students.filter((s) => s.fee.state === "due");

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Dashboard</h1>
          <div className="muted">{dateLabel(t)}</div>
        </div>
        <Link className="btn btn-primary" href="/attendance">Mark attendance</Link>
      </div>
      <Flash ok={sp.ok} err={sp.err} />

      <div className="grid grid-4" style={{ marginBottom: 16 }}>
        <div className="stat"><div className="n">{students.length}</div><div className="l">Active students</div></div>
        <div className="stat"><div className="n">{cleared}</div><div className="l">Fees cleared ({monthLabel(month)})</div></div>
        <div className="stat"><div className="n" style={{ color: "var(--bad)" }}>{due.length}</div><div className="l">Overdue</div></div>
        <div className="stat"><div className="n">{rupees(collected[0]?.total ?? 0)}</div><div className="l">Collected for {monthLabel(month)}</div></div>
      </div>

      <div className="grid grid-2">
        <div className="card">
          <h2>Today&apos;s attendance</h2>
          {batches.length === 0 ? (
            <p className="muted">No batches yet. <Link href="/admin/batches">Add one</Link>.</p>
          ) : (
            <table>
              <thead><tr><th>Batch</th><th className="num">Present</th><th className="num">Marked</th></tr></thead>
              <tbody>
                {batches.map((b) => (
                  <tr key={b.id}>
                    <td><Link href={`/attendance?batch=${b.id}`}>{b.name}</Link>{b.schedule && <><br /><small>{b.schedule}</small></>}</td>
                    <td className="num">{b.present}</td>
                    <td className="num">
                      {b.marked === 0 && b.total > 0 ? <span className="chip chip-warn">Not marked</span> : `${b.marked}/${b.total}`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="card">
          <div className="row spread"><h2>Fees overdue</h2><Link href="/admin/fees?show=due">See all</Link></div>
          {upcoming > 0 && <p className="muted" style={{ fontSize: ".9rem" }}>{upcoming} more not yet paid for {monthLabel(month)}, but not past the due day.</p>}
          {due.length === 0 ? (
            <p className="muted">Nobody is overdue.</p>
          ) : (
            <table>
              <tbody>
                {due.slice(0, 10).map((s) => (
                  <tr key={s.id}>
                    <td><Link href={`/admin/students/${s.id}`}>{s.name}</Link><br /><small>No. {s.student_no} · {s.batch_name ?? "No batch"}</small></td>
                    <td className="num"><span className={feeChipClass(s.fee.state)}>{feeChipText(s.fee)}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {due.length > 10 && <p className="muted">…and {due.length - 10} more.</p>}
        </div>
      </div>
    </>
  );
}
