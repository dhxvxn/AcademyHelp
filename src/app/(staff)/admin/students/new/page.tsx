import Link from "next/link";
import { requireHead } from "@/lib/auth";
import { q } from "@/lib/db";
import { nextStudentNo } from "@/lib/students";
import { type SP } from "@/lib/nav";
import { Flash } from "@/components/Flash";
import { StudentFields } from "../StudentForm";
import { createStudent } from "../../student-actions";

export default async function NewStudent({ searchParams }: { searchParams: SP }) {
  await requireHead();
  const sp = await searchParams;
  const batches = await q<{ id: number; name: string }>("select id, name from batches where active order by name");
  return (
    <>
      <div className="page-head">
        <h1>Add student</h1>
        <Link href="/admin/students">← All students</Link>
      </div>
      <Flash ok={sp.ok} err={sp.err} />
      <form action={createStudent} className="card">
        <StudentFields batches={batches} defaultNo={await nextStudentNo()} />
        <div className="row">
          <button className="btn btn-primary" type="submit">Add student</button>
          <button className="btn" type="submit" name="another" value="1">Add and add another</button>
        </div>
      </form>
    </>
  );
}
