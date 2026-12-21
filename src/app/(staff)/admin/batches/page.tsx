import Link from "next/link";
import { requireHead } from "@/lib/auth";
import { q } from "@/lib/db";
import { go, str, type SP } from "@/lib/nav";
import { Flash } from "@/components/Flash";
import { ConfirmButton } from "@/components/ClientBits";

async function addBatch(fd: FormData) {
  "use server";
  await requireHead();
  const name = str(fd, "name", 80);
  if (!name) go("/admin/batches", { err: "Give the batch a name." });
  await q("insert into batches(name, schedule) values ($1, $2)", [name, str(fd, "schedule", 120)]);
  go("/admin/batches", { ok: `Batch “${name}” added.` });
}

async function updateBatch(fd: FormData) {
  "use server";
  await requireHead();
  const name = str(fd, "name", 80);
  if (!name) go("/admin/batches", { err: "Batch name can't be empty." });
  await q("update batches set name = $2, schedule = $3, active = $4 where id = $1", [
    Number(fd.get("id")),
    name,
    str(fd, "schedule", 120),
    fd.get("active") !== null,
  ]);
  go("/admin/batches", { ok: "Batch saved." });
}

async function deleteBatch(fd: FormData) {
  "use server";
  await requireHead();
  await q("delete from batches where id = $1", [Number(fd.get("id"))]);
  go("/admin/batches", { ok: "Batch deleted. Its students now have no batch." });
}

export default async function BatchesPage({ searchParams }: { searchParams: SP }) {
  await requireHead();
  const sp = await searchParams;
  const batches = await q<{ id: number; name: string; schedule: string; active: boolean; students: number; coaches: string | null }>(
    `select b.id, b.name, b.schedule, b.active,
            (select count(*)::int from students s where s.batch_id = b.id and s.active) as students,
            (select string_agg(u.name, ', ' order by u.name) from coach_batches cb join users u on u.id = cb.user_id
              where cb.batch_id = b.id and u.active) as coaches
       from batches b order by b.active desc, b.name`,
  );
  return (
    <>
      <div className="page-head"><h1>Batches</h1></div>
      <Flash ok={sp.ok} err={sp.err} />

      <form action={addBatch} className="card">
        <h2>Add a batch</h2>
        <div className="grid grid-2">
          <div className="field"><label>Name</label><input name="name" type="text" required placeholder="e.g. Under-12 Evening" /></div>
          <div className="field"><label>Schedule (optional)</label><input name="schedule" type="text" placeholder="e.g. Mon/Wed/Fri 5–6:30 pm" /></div>
        </div>
        <button className="btn btn-primary" type="submit">Add batch</button>
      </form>

      {batches.map((b) => (
        <div className="card" key={b.id} style={b.active ? undefined : { opacity: 0.7 }}>
          <form action={updateBatch}>
            <input type="hidden" name="id" value={b.id} />
            <div className="grid grid-2">
              <div className="field"><label>Name</label><input name="name" type="text" defaultValue={b.name} required /></div>
              <div className="field"><label>Schedule</label><input name="schedule" type="text" defaultValue={b.schedule} /></div>
            </div>
            <div className="row spread">
              <div className="row">
                <label className="check"><input type="checkbox" name="active" defaultChecked={b.active} /> Active</label>
                <span className="muted" style={{ fontSize: ".9rem" }}>
                  · <Link href={`/admin/students?batch=${b.id}`}>{b.students} students</Link> · Coaches: {b.coaches ?? "none assigned"}
                </span>
              </div>
              <button className="btn btn-sm" type="submit">Save</button>
            </div>
          </form>
          <form action={deleteBatch} style={{ marginTop: 8 }}>
            <input type="hidden" name="id" value={b.id} />
            <ConfirmButton message={`Delete batch “${b.name}”? Its ${b.students} students will be left without a batch (their history is kept).`}>Delete batch</ConfirmButton>
          </form>
        </div>
      ))}
    </>
  );
}
