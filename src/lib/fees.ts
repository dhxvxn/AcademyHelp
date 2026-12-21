import { currentMonth, monthLabel, monthRange, today } from "./dates";

export type FeeStatus = {
  state: "cleared" | "upcoming" | "due";
  unpaidMonths: string[]; // 'YYYY-MM', oldest first
  label: string; // safe to show parents: no amounts
};

/**
 * A month is owed from the student's `fees_from` month up to the current month.
 * The current month only counts as overdue once the due day has passed.
 */
export function feeStatus(feesFrom: string, paidMonths: Iterable<string>, dueDay: number): FeeStatus {
  const now = currentMonth();
  const paid = new Set(paidMonths);
  const unpaid = feesFrom > now ? [] : monthRange(feesFrom, now).filter((m) => !paid.has(m));
  if (unpaid.length === 0) return { state: "cleared", unpaidMonths: [], label: "Fees cleared" };

  const day = Number(today().slice(8, 10));
  if (unpaid.length === 1 && unpaid[0] === now && day <= dueDay) {
    return { state: "upcoming", unpaidMonths: unpaid, label: `${monthLabel(now)} fee due by ${dueDay}${ordinal(dueDay)}` };
  }
  return {
    state: "due",
    unpaidMonths: unpaid,
    label: `Fees due: ${unpaid.map(monthLabel).join(", ")}`,
  };
}

function ordinal(n: number) {
  if (n % 100 >= 11 && n % 100 <= 13) return "th";
  return ["th", "st", "nd", "rd"][n % 10] ?? "th";
}

export function rupees(n: number): string {
  return "₹" + n.toLocaleString("en-IN");
}
