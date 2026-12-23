import { redirect } from "next/navigation";
import { currentUser, startSession, verifyLogin } from "@/lib/auth";
import { LOGIN_LIMITS, clearFailures, lockedUntil, recordFailure } from "@/lib/throttle";
import { q1 } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { go, str, type SP } from "@/lib/nav";
import { Flash } from "@/components/Flash";

async function login(fd: FormData) {
  "use server";
  const username = str(fd, "username", 60).toLowerCase();
  const password = String(fd.get("password") ?? "");
  const key = `login:${username}`;
  if (await lockedUntil(key)) go("/login", { err: "Too many wrong tries. Try again later." });
  const user = await verifyLogin(username, password);
  if (!user) {
    const locked = await recordFailure(key, LOGIN_LIMITS);
    go("/login", { err: locked ? "Too many wrong tries. Try again later." : "Wrong user ID or password." });
  }
  await clearFailures(key);
  await startSession(user);
  redirect("/");
}

export default async function LoginPage({ searchParams }: { searchParams: SP }) {
  if (await currentUser()) redirect("/");
  const anyUser = await q1("select 1 from users limit 1");
  if (!anyUser) redirect("/setup");
  const sp = await searchParams;
  const s = await getSettings();
  return (
    <main className="wrap narrow">
      <div style={{ height: "8vh" }} />
      <h1>{s.academyName}</h1>
      <p className="muted">Coach sign-in</p>
      <div className="card">
        <Flash ok={sp.ok} err={sp.err} />
        <form action={login}>
          <div className="field">
            <label htmlFor="username">User ID</label>
            <input id="username" name="username" type="text" autoComplete="username" autoCapitalize="none" required />
          </div>
          <div className="field">
            <label htmlFor="password">Password</label>
            <input id="password" name="password" type="password" autoComplete="current-password" required />
          </div>
          <button className="btn btn-primary btn-block" type="submit">Sign in</button>
        </form>
      </div>
      <p className="muted" style={{ fontSize: ".85rem" }}>
        Parents: open the link the academy sent you on WhatsApp. You don&apos;t need to sign in.
      </p>
    </main>
  );
}
