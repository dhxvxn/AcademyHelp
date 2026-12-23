# Academy Attendance

Attendance and fee tracking for a coaching academy, built for sharing on WhatsApp.

| Who | How they get in | What they can do |
|---|---|---|
| **Head coach** | User ID + password | Everything: students, batches, coaches, attendance for any date, fees with amounts, settings |
| **Assistant coach** | User ID + password (made by a head coach) | Mark attendance for their own batches only, for today and the last few days (set in Settings). No fee information at all. |
| **Parent** | A private link per child, sent on WhatsApp, opened with a 4-digit PIN once per phone. No account. | See their own child's attendance calendar and "Fees cleared" / "Fees due: Nov, Dec". Never amounts. |

## Daily use

- **Attendance:** Coach opens the site → *Attendance* → picks the batch → taps P / A / E (or "Mark unmarked as present") → *Save*.
- **Fees:** A parent posts a UPI screenshot in the group with the student number in the note. The head coach opens *Fees*, types the number, checks the money arrived in the bank app, and taps **Mark paid**. The parent's page shows "Fees cleared" right away. Use *Other…* for cash, a different amount, a UPI reference or a waiver.
- **Sending parent links:** *Students* → open a student → **Send on WhatsApp**. This opens WhatsApp with the parent's number and a message that has the link in it. If a link gets forwarded, tap **Reset link** to stop the old one working and send the new one.
- **Parent PIN:** The first time a phone opens a parent link, it asks for a 4-digit PIN: the last 4 digits of the parent's WhatsApp number. The WhatsApp message tells the parent this, but never contains the PIN itself, so a forwarded link alone isn't enough. If other parents in the group might know a family's number, choose **Child's birthday (DDMM)** in that student's details instead (only day and month are kept). The student's page shows each family's PIN. Five wrong tries pause the link for 15 minutes, and 15 in a day pause it for the rest of that day; a head coach can **Unlock** it from the student's page. Resetting the link or changing the PIN asks every phone again. Turn the PIN off in *Settings* if you don't want it. A signed-in head coach can open any parent page without the PIN.

## Pay by UPI button (optional, free)

Put the academy's UPI ID in *Settings* (a business/merchant UPI ID works best: some UPI apps refuse link-started payments to personal UPI IDs). Parents whose fees are due then see a **Pay by UPI** button. It opens their UPI app with the academy's UPI ID and "No. 12 Ravi Kumar fees" already in the note, so the student number is never forgotten. The parent types the amount (the page still never shows amounts), pays, and shares the screenshot as usual; the head coach checks the bank and taps **Mark paid**. The UPI ID is also shown with a *Copy* button for phones where the button can't open an app. There's no charge from the app for this: the money goes straight to the academy's account.

## Online payments (optional, Razorpay)

When this is switched on, a parent whose fees are due sees a **Pay fees online** button on their page. It opens a Razorpay payment page for everything owed (UPI, GPay, PhonePe, cards). When the payment goes through, the months are marked paid automatically and the page says "Fees cleared". No screenshot, no typing.

- **Nothing is trusted blindly.** Whichever way news of a payment arrives (the parent coming back, Razorpay's webhook, or the head coach's *Check with Razorpay now* button), the app asks Razorpay's API whether the link is really paid, in full, before recording anything.
- **Amounts stay off the parent page.** The amount appears only on Razorpay's own checkout, which the parent needs in order to pay.
- **Double payments are flagged.** If a coach marks a month paid by hand and the parent also pays online, the Fees page shows a red "Possible double payment" note so you can refund through Razorpay.
- Payments recorded this way show as method **Online**, tagged *auto*, with the Razorpay payment ID.
- The *Remind* button on the Fees page, and *Send fee reminder* on a student's page, open WhatsApp with a reminder message and the parent's link.

**Turning it on:**
1. Create a [Razorpay](https://razorpay.com) account and complete KYC (PAN and bank account). Check their current fees for UPI and cards on their pricing page.
2. Razorpay dashboard → *Account & Settings* → *API Keys*: generate keys. Add `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` to your hosting environment variables. Use **Test mode** keys first. Test payments don't move real money.
3. Razorpay → *Account & Settings* → *Webhooks*: add `https://<your-site>/api/razorpay/webhook`, tick the **payment_link.paid** event, choose a secret, and put the same secret in `RAZORPAY_WEBHOOK_SECRET`. The app works without the webhook, but payments then only clear when the parent returns to their page or you tap *Check with Razorpay now*.
4. Redeploy. *Settings* in the app shows whether payment links and the webhook are on.

If the keys aren't set, the button doesn't appear and everything works as before: screenshots plus one-tap *Mark paid*.

## Fee rules

- Every student owes one payment per month, from their "Fees count from" month onwards.
- Until the **due day** (Settings, default the 10th), an unpaid current month shows as "due by the 10th". After that it shows as overdue.
- A month counts as paid once any payment, or a waiver, is recorded for it. Amounts are for the head coach's own records.

## Put it online (free tier, about 15 minutes)

You need a GitHub account, a [Neon](https://neon.tech) account (free Postgres database) and a [Vercel](https://vercel.com) account (free hosting).

1. **Database:** In Neon, create a project and copy its connection string (`postgresql://…`).
2. **Code:** Push this folder to a GitHub repository.
3. **Hosting:** In Vercel, choose *Add New → Project*, import the repository, and add these **Environment Variables**:
   - `DATABASE_URL`: the Neon connection string
   - `SESSION_SECRET`: a long random string, for example the output of
     `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`
   - `SETUP_CODE`: any secret word. You type it once to create the first head coach.
   - `APP_URL` (optional): your final address, e.g. `https://sunrise-academy.vercel.app`. Parent links use it.
4. Deploy, open the site, and fill in the **first-time setup** form. The tables are created automatically.
5. In the app: add **Batches** → **Coaches** (assistants, with their batches) → **Students** → send parent links.

Any host that runs Node.js 20+ and Postgres works too (Railway, Render, a VPS): `npm install && npm run build && npm start`.

## Try it on your computer

```bash
npm install
npm run dev
```

Open http://localhost:3000. With no `DATABASE_URL`, data is kept in a local `.data/` folder. This is for trying it out only, not for hosting.

## Security notes

- Passwords are hashed with bcrypt. Sign-in cookies are signed and http-only. Changing or resetting a password signs that person out everywhere, and so does deactivating a coach.
- Every server action checks the role again, so an assistant can't record fees or mark another batch even with a hand-made request.
- Parent links are random 22-character tokens that can't be guessed. With the PIN on (the default), someone holding a forwarded link also needs the PIN. The PIN is only 4 digits, so it keeps out strangers, not someone who knows the parent's number or the child's birthday. Wrong tries are counted in the database, so the limits hold on Vercel too. Pages carry `noindex` and `no-referrer`.
- Coach sign-in also locks after repeated wrong passwords (8 tries: 15 minutes), counted in the database.
- Children's data: in India the DPDP Act 2023 requires parents' consent before processing a child's data. Tell parents what is stored (name, attendance, fee status) when you share their link.

## Not built yet

- Monthly attendance report export (CSV or PDF).
- Bulk WhatsApp reminders for overdue fees.
