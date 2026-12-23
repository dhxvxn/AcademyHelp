import "server-only";
import { q } from "./db";
import { currentMonth } from "./dates";
import { feeStatus, type FeeStatus } from "./fees";
import { getSettings } from "./settings";

export type StudentRow = {
  id: number;
  student_no: string;
  name: string;
  batch_id: number | null;
  batch_name: string | null;
  parent_name: string;
  parent_phone: string;
  monthly_fee: number;
  fees_from: string;
  active: boolean;
  view_token: string;
  notes: string;
  pin_type: string;
  birthday_ddmm: string;
};

export type StudentWithFees = StudentRow & {
  fee: FeeStatus;
  paidThisMonth: { amount: number; method: string } | null;
  monthPresent: number;
  monthMarked: number;
};

/** Every student with fee status and this month's attendance, in one round of queries. */
export async function studentsWithFees(opts: { activeOnly?: boolean } = {}): Promise<StudentWithFees[]> {
  const s = await getSettings();
  const month = currentMonth();
  const [students, payments, att] = await Promise.all([
    q<StudentRow>(
      `select s.*, b.name as batch_name from students s left join batches b on b.id = s.batch_id
       ${opts.activeOnly ? "where s.active" : ""}
       order by s.active desc, s.name`,
    ),
    q<{ student_id: number; month: string; amount: number; method: string }>(
      "select student_id, month, amount, method from payments",
    ),
    q<{ student_id: number; present: number; marked: number }>(
      `select student_id, count(*) filter (where status = 'present')::int as present, count(*)::int as marked
         from attendance where to_char(date, 'YYYY-MM') = $1 group by student_id`,
      [month],
    ),
  ]);
  const paidBy = new Map<number, string[]>();
  const thisMonth = new Map<number, { amount: number; method: string }>();
  for (const p of payments) {
    (paidBy.get(p.student_id) ?? paidBy.set(p.student_id, []).get(p.student_id)!).push(p.month);
    if (p.month === month) thisMonth.set(p.student_id, { amount: p.amount, method: p.method });
  }
  const attBy = new Map(att.map((a) => [a.student_id, a]));
  return students.map((st) => ({
    ...st,
    fee: feeStatus(st.fees_from, paidBy.get(st.id) ?? [], s.feeDueDay),
    paidThisMonth: thisMonth.get(st.id) ?? null,
    monthPresent: attBy.get(st.id)?.present ?? 0,
    monthMarked: attBy.get(st.id)?.marked ?? 0,
  }));
}

export function feeChipClass(state: FeeStatus["state"]) {
  return state === "cleared" ? "chip chip-ok" : state === "upcoming" ? "chip chip-warn" : "chip chip-bad";
}

export function feeChipText(f: FeeStatus) {
  if (f.state === "cleared") return "Cleared";
  if (f.state === "upcoming") return "Due soon";
  return f.unpaidMonths.length > 1 ? `Due · ${f.unpaidMonths.length} months` : "Due";
}

export async function nextStudentNo(): Promise<string> {
  const rows = await q<{ n: number | null }>(
    "select max(student_no::int) as n from students where student_no ~ '^[0-9]{1,9}$'",
  );
  return String((rows[0]?.n ?? 0) + 1);
}
