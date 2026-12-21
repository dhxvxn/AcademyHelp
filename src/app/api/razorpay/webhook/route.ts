import { NextResponse, type NextRequest } from "next/server";
import { syncLink, verifyWebhookSignature } from "@/lib/razorpay";

// Razorpay → Settings → Webhooks: point it at /api/razorpay/webhook with the
// "payment_link.paid" event and the same secret as RAZORPAY_WEBHOOK_SECRET.
export async function POST(req: NextRequest) {
  const raw = await req.text();
  if (!verifyWebhookSignature(raw, req.headers.get("x-razorpay-signature"))) {
    return NextResponse.json({ error: "bad signature" }, { status: 401 });
  }
  let body: { event?: string; payload?: { payment_link?: { entity?: { id?: string } }; payment?: { entity?: { id?: string } } } };
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "bad json" }, { status: 400 });
  }
  const linkId = body.payload?.payment_link?.entity?.id;
  if (body.event?.startsWith("payment_link.") && linkId) {
    try {
      await syncLink(linkId, body.payload?.payment?.entity?.id);
    } catch (e) {
      console.error("webhook sync failed", e);
      // 500 makes Razorpay retry later.
      return NextResponse.json({ error: "sync failed" }, { status: 500 });
    }
  }
  return NextResponse.json({ ok: true });
}
