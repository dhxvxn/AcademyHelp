import { redirect } from "next/navigation";
import { hashPassword, startSession } from "@/lib/auth";
import { q, q1 } from "@/lib/db";
import { saveSettings } from "@/lib/settings";
import { go, str, type SP } from "@/lib/nav";
import { Flash } from "@/components/Flash";
import { timingSafeEqual } from "node:crypto";

function codeMatches(given: string) {
  const want = process.env.SETUP_CODE ?? "";
  if (!want) return process.env.NODE_ENV !== "production"; // local trial: no code needed
  const a = Buffer.from(given), b = Buffer.from(want);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function setup(fd: FormData) {
  "use server";
  if (await q1("select 1 from users limit 1")) redirect("/login");
  if (!codeMatches(str(fd, "code"))) go("/setup", { err: "Setup code is wrong." });
  const name = str(fd, "name", 80);
  const username = str(fd, "username", 40).toLowerCase();
  const password = String(fd.get("password") ?? "");
  const academy = str(fd, "academy", 80);
  if (!name || !/^[a-z0-9._-]{3,40}$/.test(username)) go("/setup", { err: "Enter a name and a user ID of 3+ letters/numbers." });
  if (password.length < 8) go("/setup", { err: "Password must be at least 8 characters." });
  const [u] = await q<{ id: number; password_hash: string }>(
    "insert into users(name, username, password_hash, role) values ($1,$2,$3,'head') returning id, password_hash",
    [name, username, await hashPassword(password)],
  );
  if (academy) await saveSettings({ academyName: academy });
  await startSession(u);
  redirect("/admin?ok=" + encodeURIComponent("Welcome! Start by adding your batches."));
}

export default async function SetupPage({ searchParams }: { searchParams: SP }) {
  if (await q1("select 1 from users limit 1")) redirect("/login");
  const sp = await searchParams;
  const needsCode = !!process.env.SETUP_CODE || process.env.NODE_ENV === "production";
  return (
    <main className="wrap narrow">
      <div style={{ height: "5vh" }} />
      <h1>First-time setup</h1>
      <p className="muted">Create the head coach account. This page disappears once it&apos;s done.</p>
      <div className="card">
        <Flash err={sp.err} />
        <form action={setup}>
          <div className="field">
            <label htmlFor="academy">Academy name</label>
            <input id="academy" name="academy" type="text" placeholder="e.g. Sunrise Football Academy" />
          </div>
          <div className="field">
            <label htmlFor="name">Your name</label>
            <input id="name" name="name" type="text" required />
          </div>
          <div className="field">
            <label htmlFor="username">User ID (for signing in)</label>
            <input id="username" name="username" type="text" autoCapitalize="none" required pattern="[A-Za-z0-9._\-]{3,40}" />
          </div>
          <div className="field">
            <label htmlFor="password">Password (8+ characters)</label>
            <input id="password" name="password" type="password" minLength={8} required autoComplete="new-password" />
          </div>
          {needsCode && (
            <div className="field">
              <label htmlFor="code">Setup code (the SETUP_CODE you set when deploying)</label>
              <input id="code" name="code" type="password" required />
            </div>
          )}
          <button className="btn btn-primary btn-block" type="submit">Create head coach</button>
        </form>
      </div>
    </main>
  );
}
