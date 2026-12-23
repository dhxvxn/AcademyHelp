// "Pay by UPI" on the parent page: a upi:// link that opens the parent's UPI app with the
// academy's UPI ID and the student number already in the note. No amount is filled in, so
// the parent page still never shows fee amounts.

/** name@bank, e.g. sunriseacademy@okaxis or 9876543210@ybl. */
export function isUpiId(v: string): boolean {
  return /^[A-Za-z0-9._-]{2,256}@[A-Za-z][A-Za-z0-9]{1,63}$/.test(v);
}

/** The note parents' UPI apps will carry, so the coach can match the payment. */
export function upiNote(studentNo: string, name: string): string {
  return `No. ${studentNo} ${name} fees`.slice(0, 50);
}

export function upiPayLink(upiId: string, payeeName: string, note: string): string {
  const p = new URLSearchParams({ pa: upiId, pn: payeeName.slice(0, 50), tn: note, cu: "INR" });
  // URLSearchParams writes spaces as "+", which some UPI apps show literally, and "@" as
  // "%40"; standard UPI links keep the "@" in the UPI ID plain.
  return `upi://pay?${p.toString().replace(/\+/g, "%20").replace(/%40/g, "@")}`;
}

/** One line for WhatsApp messages when the button is on. */
export function upiMessageLine(studentNo: string): string {
  return `You can pay by UPI with the "Pay by UPI" button on that page: it puts "No. ${studentNo}" in the payment note for you. Please share the screenshot in the group after paying.`;
}
