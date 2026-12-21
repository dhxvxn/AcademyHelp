import Link from "next/link";
import { requireHead } from "@/lib/auth";
import { q } from "@/lib/db";
import { studentsWithFees, feeChipClass, feeChipText } from "@/lib/students";
import { one, type SP } from "@/lib/nav";
import { Flash } from "@/components/Flash";

export default async function StudentsPage({ searchParams }: { searchParams: SP }) {
  await requireHead();
  const sp = await searchParams;
  const search = (one(sp.q) ?? "").trim().toLowerCase();
  const batch = one(sp.batch) ?? "";
  const showInactive = one(sp.inactive) === "1";
  const [all, batches] = await Promise.all([
    studentsWithFees(),
    q<{ id: number; name: string }>("select id, name from batches order by name"),
  ]);
  const rows = all.filter(
    (s) =>
      (showInactive || s.active) &&
      (!batch || String(s.batch_id ?? "none") === batch) &&
      (!search ||
        s.name.toLowerCase().includes(search) ||
        s.student_no.toLowerCase() === search ||
        s.parent_name.toLowerCase().includes(search) ||
        s.parent_phone.includes(search)),
  );
  return (
    <>
      <div className="page-head">
        <h1>Students <span className="muted" style={{ fontWeight: 400 }}>({rows.length})</span></h1>
        <Link className="btn btn-primary" href="/admin/students/new">+ Add student</Link>
      </div>
      <Flash ok={sp.ok} err={sp.err} />
      <div className="card">
        <form method="get" className="row" style={{ marginBottom: 12 }}>
          <input type="search" name="q" defaultValue={search} placeholder="Name, number or phone" style={{ flex: 1, minWidth: 160 }} />
          <select name="batch" defaultValue={batch} style={{ width: "auto" }}>
            <option value="">All batches</option>
            {batches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            <option value="none">No batch</option>
          </select>
          <label className="check"><input type="checkbox" name="inactive" value="1" defaultChecked={showInactive} /> Show inactive</label>
          <button className="btn" type="submit">Filter</button>
        </form>
        {rows.length === 0 ? (
          <p className="muted">No students{all.length === 0 ? " yet" : " match"}.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>No.</th><th>Name</th><th className="hide-sm">Batch</th><th className="hide-sm">This month</th><th>Fees</th></tr></thead>
              <tbody>
                {rows.map((s) => (
                  <tr key={s.id} style={s.active ? undefined : { opacity: 0.55 }}>
                    <td><b>{s.student_no}</b></td>
                    <td>
                      <Link href={`/admin/students/${s.id}`}>{s.name}</Link>
                      {!s.active && <> <span className="chip chip-muted">Inactive</span></>}
                      {s.parent_name && <><br /><small>{s.parent_name}</small></>}
                    </td>
                    <td className="hide-sm">{s.batch_name ?? <span className="muted">—</span>}</td>
                    <td className="hide-sm">{s.monthMarked ? `${s.monthPresent}/${s.monthMarked} present` : <span className="muted">—</span>}</td>
                    <td><span className={feeChipClass(s.fee.state)}>{feeChipText(s.fee)}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
