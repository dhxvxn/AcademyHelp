import { NextResponse, type NextRequest } from "next/server";
import { q1 } from "@/lib/db";
import { baseUrl } from "@/lib/nav";
import { linkForStudent, onlinePaymentsEnabled } from "@/lib/razorpay";
import { getSettings } from "@/lib/settings";
import { PASS_COOKIE, hasPass, type PinStudent } from "@/lib/parentPin";

// Parent taps "Pay fees online": make (or reuse) a Razorpay payment link and send them there.
export async function POST(req: NextRequest, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  const base = await baseUrl();
  const back = (qs: string) => NextResponse.redirect(`${base}/p/${encodeURIComponent(token)}${qs}`, 303);
  if (!onlinePaymentsEnabled() || !/^[A-Za-z0-9_-]{16,64}$/.test(token)) return back("");
  const s = await q1<PinStudent>(
    "select id, name, parent_phone, pin_type, birthday_ddmm from students where view_token = $1",
    [token],
  );
  if (!s) return back("");
  // Same PIN rule as the page itself: without the pass, send them back to the PIN screen.
  if ((await getSettings()).parentPin && !(await hasPass(req.cookies.get(PASS_COOKIE)?.value, s, token))) return back("");
  try {
    const url = await linkForStudent(s.id, base);
    if (!url) return back("?paid=1");
    if (!/^https:\/\//.test(url) && !process.env.RAZORPAY_API_BASE) return back("?payerr=1");
    return NextResponse.redirect(url, 303);
  } catch (e) {
    console.error("payment link failed", e);
    return back("?payerr=1");
  }
}
