import { requireHead } from "@/lib/auth";
import { clampInt, getSettings, saveSettings } from "@/lib/settings";
import { go, str, type SP } from "@/lib/nav";
import { Flash } from "@/components/Flash";
import { baseUrl } from "@/lib/nav";
import { onlinePaymentsEnabled } from "@/lib/razorpay";
import { isUpiId } from "@/lib/upi";

async function save(fd: FormData) {
  "use server";
  await requireHead();
  const upiId = str(fd, "upiId", 120).replace(/\s/g, "");
  if (upiId && !isUpiId(upiId)) go("/admin/settings", { err: `“${upiId}” doesn't look like a UPI ID. It should look like name@bank, e.g. sunriseacademy@okaxis.` });
  await saveSettings({
    upiId,
    academyName: str(fd, "academyName", 80) || "Academy",
    feeDueDay: String(clampInt(fd.get("feeDueDay"), 1, 28, 10)),
    assistantEditDays: String(clampInt(fd.get("assistantEditDays"), 1, 60, 3)),
    countryCode: str(fd, "countryCode", 4).replace(/\D/g, "") || "91",
    parentPin: fd.get("parentPin") === "off" ? "off" : "on",
  });
  go("/admin/settings", { ok: "Settings saved." });
}

export default async function SettingsPage({ searchParams }: { searchParams: SP }) {
  await requireHead();
  const sp = await searchParams;
  const s = await getSettings();
  const online = onlinePaymentsEnabled();
  const webhook = !!process.env.RAZORPAY_WEBHOOK_SECRET;
  const base = await baseUrl();
  return (
    <div className="narrow">
      <div className="page-head"><h1>Settings</h1></div>
      <Flash ok={sp.ok} err={sp.err} />
      <form action={save} className="card">
        <div className="field"><label>Academy name (shown to parents)</label><input name="academyName" type="text" defaultValue={s.academyName} /></div>
        <div className="field">
          <label>Fee due day of the month (1–28)</label>
          <input name="feeDueDay" type="number" min={1} max={28} defaultValue={s.feeDueDay} />
          <small>Until this day an unpaid current month shows as “due by the {s.feeDueDay}th”. After it, it shows as overdue.</small>
        </div>
        <div className="field">
          <label>How many days back assistants can mark attendance</label>
          <input name="assistantEditDays" type="number" min={1} max={60} defaultValue={s.assistantEditDays} />
          <small>1 = today only. Head coaches can always change any date.</small>
        </div>
        <div className="field">
          <label>Country code for WhatsApp links</label>
          <input name="countryCode" type="text" inputMode="numeric" defaultValue={s.countryCode} />
          <small>Added in front of 10-digit phone numbers. India is 91.</small>
        </div>
        <div className="field">
          <label htmlFor="parentPin">PIN on parent pages</label>
          <select id="parentPin" name="parentPin" defaultValue={s.parentPin ? "on" : "off"}>
            <option value="on">On: parents enter a 4-digit PIN once per phone</option>
            <option value="off">Off: anyone with the link can open it</option>
          </select>
          <small>The PIN is the last 4 digits of the parent&apos;s WhatsApp number, or the child&apos;s birthday (DDMM) if you choose that on the student&apos;s page. A forwarded link alone then isn&apos;t enough.</small>
        </div>
        <div className="field">
          <label htmlFor="upiId">Academy UPI ID for the “Pay by UPI” button (optional)</label>
          <input id="upiId" name="upiId" type="text" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="e.g. sunriseacademy@okaxis" defaultValue={s.upiId} />
          <small>
            Parents whose fees are due get a button that opens their UPI app with this ID and their student number already in the note. The amount is left for them to type, so the page still never shows amounts.
            Use a business (merchant) UPI ID: some UPI apps refuse payments started from a link to a personal UPI ID. Leave empty to hide the button.
          </small>
        </div>
        <button className="btn btn-primary" type="submit">Save</button>
      </form>

      <div className="card">
        <h2>Online payments (Razorpay)</h2>
        <p>
          Payment links: {online ? <span className="chip chip-ok">On</span> : <span className="chip chip-muted">Off</span>}{" "}
          Webhook: {webhook ? <span className="chip chip-ok">On</span> : <span className="chip chip-warn">Not set</span>}
        </p>
        {!online && (
          <p className="muted" style={{ fontSize: ".9rem" }}>
            To turn on, add <code>RAZORPAY_KEY_ID</code> and <code>RAZORPAY_KEY_SECRET</code> (Razorpay dashboard → Account &amp; Settings → API Keys) to the hosting settings and redeploy.
          </p>
        )}
        <p className="muted" style={{ fontSize: ".9rem" }}>
          {webhook ? "Razorpay tells the app the moment a parent pays." : "Without the webhook, payments still clear when the parent returns to their page, or when you tap “Check with Razorpay now” on the Fees page. The webhook makes it instant and reliable."}
          {" "}In Razorpay → Account &amp; Settings → Webhooks, add this URL with the <b>payment_link.paid</b> event, and put the same secret in <code>RAZORPAY_WEBHOOK_SECRET</code>:
        </p>
        <div className="linkbox">{base}/api/razorpay/webhook</div>
      </div>
    </div>
  );
}
