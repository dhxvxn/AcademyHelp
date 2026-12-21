import { requireUser, hashPassword, verifyLogin, startSession } from "@/lib/auth";
import { q } from "@/lib/db";
import { go, type SP } from "@/lib/nav";
import { Flash } from "@/components/Flash";

async function changePassword(fd: FormData) {
  "use server";
  const u = await requireUser();
  const current = String(fd.get("current") ?? "");
  const next = String(fd.get("next") ?? "");
  if (!(await verifyLogin(u.username, current))) go("/account", { err: "Current password is wrong." });
  if (next.length < 8) go("/account", { err: "New password must be at least 8 characters." });
  const [row] = await q<{ id: number; password_hash: string }>(
    "update users set password_hash = $1 where id = $2 returning id, password_hash",
    [await hashPassword(next), u.id],
  );
  await startSession(row); // stay signed in here; other devices are signed out
  go("/account", { ok: "Password changed. Other devices have been signed out." });
}

export default async function AccountPage({ searchParams }: { searchParams: SP }) {
  const u = await requireUser();
  const sp = await searchParams;
  return (
    <div className="narrow">
      <div className="page-head"><h1>My account</h1></div>
      <Flash ok={sp.ok} err={sp.err} />
      <div className="card">
        <p><b>{u.name}</b> <span className="muted">· user ID {u.username}</span></p>
        <h2>Change password</h2>
        <form action={changePassword}>
          <div className="field"><label>Current password</label><input name="current" type="password" required autoComplete="current-password" /></div>
          <div className="field"><label>New password (8+ characters)</label><input name="next" type="password" minLength={8} required autoComplete="new-password" /></div>
          <button className="btn btn-primary" type="submit">Change password</button>
        </form>
      </div>
    </div>
  );
}
