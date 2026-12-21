import { requireHead, hashPassword, type Role } from "@/lib/auth";
import { q, q1 } from "@/lib/db";
import { go, str, type SP } from "@/lib/nav";
import { Flash } from "@/components/Flash";
import { ConfirmButton } from "@/components/ClientBits";

const P = "/admin/coaches";

function batchIds(fd: FormData): number[] {
  return fd.getAll("batch").map(Number).filter((n) => n > 0);
}

async function setBatches(userId: number, ids: number[]) {
  await q("delete from coach_batches where user_id = $1", [userId]);
  if (ids.length)
    await q(
      "insert into coach_batches(user_id, batch_id) select $1, b from unnest($2::int[]) as b on conflict do nothing",
      [userId, ids],
    );
}

async function headCount(exceptId: number) {
  const r = await q1<{ n: number }>("select count(*)::int as n from users where role = 'head' and active and id <> $1", [exceptId]);
  return r?.n ?? 0;
}

async function addCoach(fd: FormData) {
  "use server";
  await requireHead();
  const name = str(fd, "name", 80);
  const username = str(fd, "username", 40).toLowerCase();
  const password = String(fd.get("password") ?? "");
  const role: Role = fd.get("role") === "head" ? "head" : "assistant";
  if (!name || !/^[a-z0-9._-]{3,40}$/.test(username)) go(P, { err: "Enter a name and a user ID of 3+ letters/numbers (no spaces)." });
  if (password.length < 8) go(P, { err: "Password must be at least 8 characters." });
  if (await q1("select 1 from users where lower(username) = $1", [username])) go(P, { err: `User ID “${username}” is taken.` });
  const [u] = await q<{ id: number }>(
    "insert into users(name, username, password_hash, role) values ($1,$2,$3,$4) returning id",
    [name, username, await hashPassword(password), role],
  );
  await setBatches(u.id, batchIds(fd));
  go(P, { ok: `${name} added. Send them their user ID “${username}” and the password you set.` });
}

async function updateCoach(fd: FormData) {
  "use server";
  const me = await requireHead();
  const id = Number(fd.get("id"));
  const role: Role = fd.get("role") === "head" ? "head" : "assistant";
  const active = fd.get("active") !== null;
  if ((role !== "head" || !active) && (await headCount(id)) === 0)
    go(P, { err: "There must always be at least one active head coach." });
  if (id === me.id && !active) go(P, { err: "You can't deactivate yourself." });
  await q("update users set name = $2, role = $3, active = $4 where id = $1", [id, str(fd, "name", 80) || "Coach", role, active]);
  await setBatches(id, batchIds(fd));
  go(P, { ok: "Coach saved." });
}

async function resetPassword(fd: FormData) {
  "use server";
  await requireHead();
  const password = String(fd.get("password") ?? "");
  if (password.length < 8) go(P, { err: "New password must be at least 8 characters." });
  await q("update users set password_hash = $2 where id = $1", [Number(fd.get("id")), await hashPassword(password)]);
  go(P, { ok: "Password reset. They've been signed out everywhere; send them the new password." });
}

export default async function CoachesPage({ searchParams }: { searchParams: SP }) {
  const me = await requireHead();
  const sp = await searchParams;
  const [users, batches, links] = await Promise.all([
    q<{ id: number; name: string; username: string; role: Role; active: boolean }>(
      "select id, name, username, role, active from users order by active desc, role, name",
    ),
    q<{ id: number; name: string }>("select id, name from batches where active order by name"),
    q<{ user_id: number; batch_id: number }>("select user_id, batch_id from coach_batches"),
  ]);
  const has = (u: number, b: number) => links.some((l) => l.user_id === u && l.batch_id === b);

  const BatchChecks = ({ userId }: { userId?: number }) =>
    batches.length === 0 ? (
      <p className="muted" style={{ fontSize: ".9rem" }}>No batches yet.</p>
    ) : (
      <div className="row" style={{ gap: 14 }}>
        {batches.map((b) => (
          <label className="check" key={b.id}>
            <input type="checkbox" name="batch" value={b.id} defaultChecked={userId ? has(userId, b.id) : false} /> {b.name}
          </label>
        ))}
      </div>
    );

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Coaches</h1>
          <div className="muted">Assistant coaches can only mark attendance for their batches. Head coaches can do everything.</div>
        </div>
      </div>
      <Flash ok={sp.ok} err={sp.err} />

      <form action={addCoach} className="card">
        <h2>Add a coach</h2>
        <div className="grid grid-2">
          <div className="field"><label>Name</label><input name="name" type="text" required /></div>
          <div className="field"><label>User ID (they sign in with this)</label><input name="username" type="text" required autoCapitalize="none" pattern="[A-Za-z0-9._\-]{3,40}" /></div>
          <div className="field"><label>Password (8+ characters)</label><input name="password" type="text" minLength={8} required autoComplete="off" /></div>
          <div className="field">
            <label>Role</label>
            <select name="role" defaultValue="assistant">
              <option value="assistant">Assistant coach (attendance only)</option>
              <option value="head">Head coach (full access)</option>
            </select>
          </div>
        </div>
        <div className="field"><label>Batches they can mark</label><BatchChecks /></div>
        <button className="btn btn-primary" type="submit">Add coach</button>
      </form>

      {users.map((u) => (
        <div className="card" key={u.id} style={u.active ? undefined : { opacity: 0.7 }}>
          <form action={updateCoach}>
            <input type="hidden" name="id" value={u.id} />
            <div className="row spread" style={{ marginBottom: 8 }}>
              <div>
                <b>{u.name}</b> <span className="muted">· {u.username}{u.id === me.id ? " (you)" : ""}</span>
              </div>
              <span className={u.role === "head" ? "chip chip-ok" : "chip chip-muted"}>{u.role === "head" ? "Head coach" : "Assistant"}</span>
            </div>
            <div className="grid grid-2">
              <div className="field"><label>Name</label><input name="name" type="text" defaultValue={u.name} /></div>
              <div className="field">
                <label>Role</label>
                <select name="role" defaultValue={u.role}>
                  <option value="assistant">Assistant coach</option>
                  <option value="head">Head coach</option>
                </select>
              </div>
            </div>
            {u.role === "assistant" && <div className="field"><label>Batches</label><BatchChecks userId={u.id} /></div>}
            {u.role === "head" && batches.map((b) => has(u.id, b.id) && <input key={b.id} type="hidden" name="batch" value={b.id} />)}
            <div className="row spread">
              <label className="check"><input type="checkbox" name="active" defaultChecked={u.active} /> Active (untick to block sign-in)</label>
              <button className="btn btn-sm" type="submit">Save</button>
            </div>
          </form>
          <details style={{ marginTop: 6 }}>
            <summary>Reset password</summary>
            <form action={resetPassword} className="row">
              <input type="hidden" name="id" value={u.id} />
              <input name="password" type="text" minLength={8} required placeholder="New password" autoComplete="off" style={{ flex: 1, minWidth: 160 }} />
              <ConfirmButton className="btn btn-sm" message={`Reset ${u.name}'s password? They'll be signed out.`}>Set password</ConfirmButton>
            </form>
          </details>
        </div>
      ))}
    </>
  );
}
