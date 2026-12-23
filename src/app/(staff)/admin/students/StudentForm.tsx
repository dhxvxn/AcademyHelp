import { currentMonth } from "@/lib/dates";
import type { StudentRow } from "@/lib/students";

export function StudentFields({
  s,
  batches,
  defaultNo,
}: {
  s?: StudentRow;
  batches: { id: number; name: string }[];
  defaultNo?: string;
}) {
  return (
    <>
      <div className="grid grid-2">
        <div className="field">
          <label htmlFor="name">Student name *</label>
          <input id="name" name="name" type="text" required defaultValue={s?.name} />
        </div>
        <div className="field">
          <label htmlFor="student_no">Student number * (parents put this in the payment note)</label>
          <input id="student_no" name="student_no" type="text" required defaultValue={s?.student_no ?? defaultNo} />
        </div>
        <div className="field">
          <label htmlFor="batch_id">Batch</label>
          <select id="batch_id" name="batch_id" defaultValue={s?.batch_id ?? batches[0]?.id ?? ""}>
            <option value="">— No batch —</option>
            {batches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="monthly_fee">Monthly fee (₹, only head coaches see this)</label>
          <input id="monthly_fee" name="monthly_fee" type="number" min={0} step={1} defaultValue={s?.monthly_fee ?? ""} />
        </div>
        <div className="field">
          <label htmlFor="parent_name">Parent name</label>
          <input id="parent_name" name="parent_name" type="text" defaultValue={s?.parent_name} />
        </div>
        <div className="field">
          <label htmlFor="parent_phone">Parent WhatsApp number</label>
          <input id="parent_phone" name="parent_phone" type="tel" inputMode="tel" placeholder="10-digit mobile" defaultValue={s?.parent_phone} />
        </div>
        <div className="field">
          <label htmlFor="fees_from">Fees count from (month)</label>
          <input id="fees_from" name="fees_from" type="month" defaultValue={s?.fees_from ?? currentMonth()} />
        </div>
        <div className="field">
          <label htmlFor="pin_type">Parent page PIN</label>
          <select id="pin_type" name="pin_type" defaultValue={s?.pin_type === "birthday" ? "birthday" : "phone"}>
            <option value="phone">Last 4 digits of the parent&apos;s number</option>
            <option value="birthday">Child&apos;s birthday (DDMM)</option>
          </select>
          <small>Use the birthday if other parents in the group might know this family&apos;s number.</small>
        </div>
        <div className="field">
          <label htmlFor="birthday">Child&apos;s birthday, day and month (only for the birthday PIN)</label>
          <input id="birthday" name="birthday" type="text" inputMode="numeric" placeholder="DD/MM, e.g. 15/08" maxLength={5}
            defaultValue={s?.birthday_ddmm ? `${s.birthday_ddmm.slice(0, 2)}/${s.birthday_ddmm.slice(2)}` : ""} />
          <small>No birth year is needed or kept.</small>
        </div>
        <div className="field">
          <label htmlFor="notes">Notes (only coaches see)</label>
          <textarea id="notes" name="notes" defaultValue={s?.notes} />
        </div>
      </div>
      {s && (
        <div className="field">
          <label className="check"><input type="checkbox" name="active" defaultChecked={s.active} /> Active (untick when a student leaves: keeps history, hides them from attendance and fees)</label>
        </div>
      )}
      {!s && <input type="hidden" name="active" value="on" />}
    </>
  );
}
