"use server";

import { redirect } from "next/navigation";
import { requireHead, randomToken } from "@/lib/auth";
import { q, q1 } from "@/lib/db";
import { currentMonth, isMonth } from "@/lib/dates";
import { go, str } from "@/lib/nav";

function readStudent(fd: FormData) {
  const batch = Number(fd.get("batch_id"));
  const feesFrom = str(fd, "fees_from");
  return {
    student_no: str(fd, "student_no", 20),
    name: str(fd, "name", 100),
    batch_id: batch > 0 ? batch : null,
    parent_name: str(fd, "parent_name", 100),
    parent_phone: str(fd, "parent_phone", 20).replace(/[^\d+]/g, ""),
    monthly_fee: Math.max(0, Math.round(Number(fd.get("monthly_fee") || 0))),
    fees_from: isMonth(feesFrom) ? feesFrom : currentMonth(),
    notes: str(fd, "notes", 1000),
    active: fd.get("active") !== null,
  };
}

async function checkUnique(studentNo: string, exceptId: number | null) {
  const clash = await q1<{ name: string }>(
    "select name from students where lower(student_no) = lower($1) and id <> coalesce($2, -1)",
    [studentNo, exceptId],
  );
  return clash?.name ?? null;
}

export async function createStudent(fd: FormData) {
  await requireHead();
  const s = readStudent(fd);
  if (!s.name || !s.student_no) go("/admin/students/new", { err: "Name and student number are required." });
  const clash = await checkUnique(s.student_no, null);
  if (clash) go("/admin/students/new", { err: `Student number ${s.student_no} is already used by ${clash}.` });
  const [row] = await q<{ id: number }>(
    `insert into students(student_no, name, batch_id, parent_name, parent_phone, monthly_fee, fees_from, notes, active, view_token)
     values ($1,$2,$3,$4,$5,$6,$7,$8,true,$9) returning id`,
    [s.student_no, s.name, s.batch_id, s.parent_name, s.parent_phone, s.monthly_fee, s.fees_from, s.notes, randomToken()],
  );
  if (fd.get("another")) go("/admin/students/new", { ok: `${s.name} added as No. ${s.student_no}.` });
  redirect(`/admin/students/${row.id}?ok=${encodeURIComponent("Student added. Send the parent their link below.")}`);
}

export async function updateStudent(fd: FormData) {
  await requireHead();
  const id = Number(fd.get("id"));
  const back = `/admin/students/${id}`;
  const s = readStudent(fd);
  if (!s.name || !s.student_no) go(back, { err: "Name and student number are required." });
  const clash = await checkUnique(s.student_no, id);
  if (clash) go(back, { err: `Student number ${s.student_no} is already used by ${clash}.` });
  await q(
    `update students set student_no=$2, name=$3, batch_id=$4, parent_name=$5, parent_phone=$6,
       monthly_fee=$7, fees_from=$8, notes=$9, active=$10 where id=$1`,
    [id, s.student_no, s.name, s.batch_id, s.parent_name, s.parent_phone, s.monthly_fee, s.fees_from, s.notes, s.active],
  );
  go(back, { ok: "Saved." });
}

export async function resetParentLink(fd: FormData) {
  await requireHead();
  const id = Number(fd.get("id"));
  await q("update students set view_token = $2 where id = $1", [id, randomToken()]);
  go(`/admin/students/${id}`, { ok: "New parent link made. The old link no longer works." });
}

export async function deleteStudent(fd: FormData) {
  await requireHead();
  const id = Number(fd.get("id"));
  await q("delete from students where id = $1", [id]);
  go("/admin/students", { ok: "Student deleted with their attendance and payment history." });
}
