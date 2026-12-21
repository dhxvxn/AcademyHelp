import { NextResponse, type NextRequest } from "next/server";
import { q1 } from "@/lib/db";
import { baseUrl } from "@/lib/nav";
import { syncLink, syncOpenLinks, verifyCallbackSignature } from "@/lib/razorpay";

// Razorpay sends the parent back here after paying. The signature proves the redirect is
// genuine; syncLink then confirms with Razorpay's API before anything is recorded.
export async function GET(req: NextRequest, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  const base = await baseUrl();
  const sp = req.nextUrl.searchParams;
  const s = /^[A-Za-z0-9_-]{16,64}$/.test(token)
    ? await q1<{ id: number }>("select id from students where view_token = $1", [token])
    : undefined;
  if (!s) return NextResponse.redirect(`${base}/`, 303);
  const page = `${base}/p/${encodeURIComponent(token)}`;

  const p = {
    linkId: sp.get("razorpay_payment_link_id") ?? "",
    referenceId: sp.get("razorpay_payment_link_reference_id") ?? "",
    status: sp.get("razorpay_payment_link_status") ?? "",
    paymentId: sp.get("razorpay_payment_id") ?? "",
    signature: sp.get("razorpay_signature") ?? "",
  };
  let result = "pending";
  try {
    if (p.linkId && verifyCallbackSignature(p)) {
      const own = await q1("select 1 from online_payments where link_id = $1 and student_id = $2", [p.linkId, s.id]);
      if (own) result = await syncLink(p.linkId, p.paymentId);
    } else {
      await syncOpenLinks(s.id);
    }
  } catch (e) {
    console.error("payment callback check failed", e);
  }
  return NextResponse.redirect(`${page}?paid=${result === "paid" ? "1" : "pending"}`, 303);
}
