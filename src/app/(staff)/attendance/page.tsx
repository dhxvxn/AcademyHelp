import { Fragment } from "react";
import Link from "next/link";
import { allowedBatchIds, requireUser, type User } from "@/lib/auth";
import { q } from "@/lib/db";
import { addDays, dateLabel, isDate, today } from "@/lib/dates";
import { getSettings } from "@/lib/settings";
import { go, one, type SP } from "@/lib/nav";
import { Flash } from "@/components/Flash";
import { MarkAllPresent } from "@/components/ClientBits";

type Status = "present" | "absent" | "excused";
const STATUSES: Status[] = ["present", "absent", "excused"];

async function editWindow(u: User): Promise<{ min: string | null; max: string }> {
  const max = today();
  if (u.role === "head") return { min: null, max };
  const s = await getSettings();
  return { min: addDays(max, -(s.assistantEditDays - 1)), max };
}

async function save(fd: FormData) {
  "use server";
  const u = await requireUser();
  const batchId = Number(fd.get("batch"));
  const date = String(fd.get("date") ?? "");
  const back = `/attendance?batch=${batchId}&date=${date}`;

  if (!isDate(date)) go("/attendance", { err: "Invalid date." });
  if (!(await allowedBatchIds(u)).includes(batchId)) go("/attendance", { err: "You can't mark this batch." });
  const w = await editWindow(u);
  if (date > w.max || (w.min && date < w.min)) go(back, { err: "You can't change attendance for this date." });

  const inBatch = new Set(
    (await q<{ id: number }>("select id from students where batch_id = $1 and active", [batchId])).map((r) => r.id),
  );
  const ids: number[] = [];
  const statuses: string[] = [];
  for (const [k, v] of fd.entries()) {
    const m = /^s_(\d+)$/.exec(k);
    if (!m) continue;
    const id = Number(m[1]);
    if (inBatch.has(id) && STATUSES.includes(v as Status)) {
      ids.push(id);
      statuses.push(String(v));
    }
  }
  if (ids.length === 0) go(back, { err: "Nothing to save: mark at least one student." });

  await q(
    `insert into attendance(student_id, date, status, marked_by, marked_at)
     select sid, $3::date, st, $4, now() from unnest($1::int[], $2::text[]) as t(sid, st)
     on conflict (student_id, date) do update
       set status = excluded.status, marked_by = excluded.marked_by, marked_at = now()
       where attendance.status is distinct from excluded.status`,
    [ids, statuses, date, u.id],
  );
  const present = statuses.filter((s) => s === "present").length;
  go(back, { ok: `Saved: ${present} present, ${ids.length - present} absent/excused.` });
}

export default async function AttendancePage({ searchParams }: { searchParams: SP }) {
  const u = await requireUser();
  const sp = await searchParams;
  const allowed = await allowedBatchIds(u);
  const batches = allowed.length
    ? await q<{ id: number; name: string; schedule: string }>(
        "select id, name, schedule from batches where active and id = any($1::int[]) order by name",
        [allowed],
      )
    : [];

  if (batches.length === 0) {
    return (
      <div className="card">
        <h1>Attendance</h1>
        <p className="muted">
          {u.role === "head"
            ? <>No batches yet. <Link href="/admin/batches">Add a batch</Link> first.</>
            : "You haven't been given any batches yet. Ask the head coach to assign you one."}
        </p>
      </div>
    );
  }

  const batchId = Number(one(sp.batch)) || batches[0].id;
  const batch = batches.find((b) => b.id === batchId) ?? batches[0];
  const t = today();
  const reqDate = one(sp.date);
  const date = isDate(reqDate) && reqDate <= t ? reqDate : t;
  const w = await editWindow(u);
  const editable = date <= w.max && (!w.min || date >= w.min);

  const students = await q<{ id: number; student_no: string; name: string; status: Status | null; marker: string | null }>(
    `select s.id, s.student_no, s.name, a.status, m.name as marker
       from students s
       left join attendance a on a.student_id = s.id and a.date = $2
       left join users m on m.id = a.marked_by
      where s.batch_id = $1 and s.active
      order by s.name`,
    [batch.id, date],
  );
  const marked = students.filter((s) => s.status).length;
  const present = students.filter((s) => s.status === "present").length;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Attendance</h1>
          <div className="muted">{dateLabel(date)}{date === t ? " · today" : ""}</div>
        </div>
        <form className="row" method="get">
          <input type="hidden" name="batch" value={batch.id} />
          <input type="date" name="date" defaultValue={date} max={t} min={w.min ?? undefined} style={{ width: "auto" }} />
          <button className="btn btn-sm" type="submit">Go</button>
        </form>
      </div>

      <Flash ok={sp.ok} err={sp.err} />

      <div className="pills" style={{ marginBottom: 14 }}>
        {batches.map((b) => (
          <Link key={b.id} href={`/attendance?batch=${b.id}&date=${date}`} className={`pill${b.id === batch.id ? " on" : ""}`}>
            {b.name}
          </Link>
        ))}
      </div>

      <div className="card">
        <div className="row spread" style={{ marginBottom: 6 }}>
          <div>
            <h2 style={{ margin: 0 }}>{batch.name}</h2>
            {batch.schedule && <small>{batch.schedule}</small>}
          </div>
          <div className="row">
            <span className="chip chip-ok">{present} present</span>
            <span className="chip chip-muted">{marked}/{students.length} marked</span>
          </div>
        </div>

        {students.length === 0 ? (
          <p className="muted">No students in this batch.</p>
        ) : (
          <form action={save} id="roster">
            <input type="hidden" name="batch" value={batch.id} />
            <input type="hidden" name="date" value={date} />
            {editable && (
              <div className="row" style={{ margin: "6px 0" }}>
                <MarkAllPresent formId="roster" />
                <span className="muted" style={{ fontSize: ".85rem" }}>P = present, A = absent, E = excused</span>
              </div>
            )}
            {!editable && <div className="flash flash-info">You can view this date but not change it.</div>}
            <ul className="roster">
              {students.map((s) => (
                <li key={s.id}>
                  <div className="who">
                    {s.name}
                    <small>No. {s.student_no}{s.marker ? ` · marked by ${s.marker}` : ""}</small>
                  </div>
                  <div className="seg" role="radiogroup" aria-label={`Attendance for ${s.name}`}>
                    {STATUSES.map((st) => {
                      const id = `s_${s.id}_${st}`;
                      return (
                        <Fragment key={st}>
                          <input
                            type="radio"
                            id={id}
                            name={`s_${s.id}`}
                            value={st}
                            className={st[0]}
                            defaultChecked={s.status === st}
                            disabled={!editable}
                          />
                          <label htmlFor={id} title={st}>{st[0].toUpperCase()}</label>
                        </Fragment>
                      );
                    })}
                  </div>
                </li>
              ))}
            </ul>
            {editable && (
              <div className="savebar">
                <button className="btn btn-primary btn-block" type="submit">Save attendance</button>
              </div>
            )}
          </form>
        )}
      </div>
    </>
  );
}
