import Link from "next/link";
import { requireUser, endSession } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { redirect } from "next/navigation";

async function logout() {
  "use server";
  await endSession();
  redirect("/login");
}

export default async function StaffLayout({ children }: { children: React.ReactNode }) {
  const u = await requireUser();
  const s = await getSettings();
  return (
    <>
      <header className="topbar">
        <div className="wrap">
          <Link href="/" className="brand">{s.academyName}</Link>
          <nav className="nav">
            {u.role === "head" && <Link href="/admin">Dashboard</Link>}
            <Link href="/attendance">Attendance</Link>
            {u.role === "head" && (
              <>
                <Link href="/admin/fees">Fees</Link>
                <Link href="/admin/students">Students</Link>
                <Link href="/admin/batches">Batches</Link>
                <Link href="/admin/coaches">Coaches</Link>
                <Link href="/admin/settings">Settings</Link>
              </>
            )}
          </nav>
          <form action={logout} className="row">
            <Link href="/account" className="who">{u.name}{u.role === "head" ? " · Head coach" : " · Assistant"}</Link>
            <button className="btn btn-sm" type="submit">Sign out</button>
          </form>
        </div>
      </header>
      <main className="wrap">{children}</main>
    </>
  );
}
