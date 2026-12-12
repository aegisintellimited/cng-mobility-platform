import { NextRequest, NextResponse } from "next/server";
import { createHmac } from "node:crypto";
import { prisma } from "@/lib/prisma";

export async function POST(req: NextRequest) {
  const rawBody = await req.text();
  const mode = process.env.ADAPTER_MODE || "sandbox";

  if (mode === "live" && process.env.PAYSTACK_WEBHOOK_SECRET) {
    const signature = req.headers.get("x-paystack-signature") || "";
    const hash = createHmac("sha512", process.env.PAYSTACK_WEBHOOK_SECRET)
      .update(rawBody)
      .digest("hex");
    if (hash !== signature) {
      return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
    }
  }

  const event = JSON.parse(rawBody) as {
    event?: string;
    data?: { reference?: string; status?: string };
  };

  if (event.event === "charge.success" && event.data?.reference) {
    await prisma.repaymentSchedule.updateMany({
      where: { paystackRef: event.data.reference },
      data: { status: "PAID", paidAt: new Date() },
    });
  }

  return NextResponse.json({ received: true });
}
