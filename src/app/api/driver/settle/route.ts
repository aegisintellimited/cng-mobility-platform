import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireSessionRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { calculateEarlySettlementQuote } from "@/lib/financing";
import { chargeWeeklyMandate } from "@/lib/adapters/paystack";
import { logTransition } from "@/lib/state-machine";
import { sendSmsAndEmail } from "@/lib/adapters/notifications";

const settleSchema = z.object({
  orderId: z.string().min(1),
});

export async function POST(req: NextRequest) {
  const auth = await requireSessionRole(["DRIVER"]);
  if ("error" in auth) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const body = await req.json();
    const parsed = settleSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "orderId required" }, { status: 400 });
    }

    const order = await prisma.conversionOrder.findUnique({
      where: { id: parsed.data.orderId },
      include: { driver: true },
    });
    if (!order || order.driverId !== auth.user.userId) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }
    if (!["ACTIVE_REPAYMENT", "ARREARS", "IMMOBILIZED"].includes(order.status)) {
      return NextResponse.json(
        { error: `Order cannot be settled from status ${order.status}` },
        { status: 400 }
      );
    }

    const config = await prisma.platformConfig.findUnique({
      where: { id: "default" },
    });

    const quote = calculateEarlySettlementQuote({
      financedAmountNgn: order.financedAmountNgn,
      totalPayableNgn: order.totalPayableNgn,
      totalWeeks: order.totalWeeks,
      weeklyPaymentNgn: order.weeklyPaymentNgn,
      weeksPaid: order.weeksPaid,
      rebatePct: config?.earlySettlementRebatePct ?? 75,
    });

    const charge = await chargeWeeklyMandate({
      email: order.driver.email,
      authCode: order.paystackAuthCode || "AUTH_SETTLE",
      amountNgn: quote.netPayoffNgn,
      orderCode: order.orderCode,
      weekNumber: 999,
    });

    if (!charge.success) {
      return NextResponse.json(
        { error: charge.failureReason || "Early settlement charge failed" },
        { status: 400 }
      );
    }

    const lienCode = `LIEN-REL-${order.orderCode}-${Date.now().toString().slice(-4)}`;

    const updated = await prisma.$transaction(async (tx) => {
      await tx.repaymentSchedule.updateMany({
        where: { orderId: order.id, status: { in: ["PENDING", "FAILED"] } },
        data: { status: "WAIVED", paystackRef: charge.reference },
      });

      return tx.conversionOrder.update({
        where: { id: order.id },
        data: {
          status: "COMPLETED",
          weeksPaid: order.totalWeeks,
          missedWeeks: 0,
          daysPastDue: 0,
          gpsImmobilized: false,
          earlySettledAt: new Date(),
          earlyRebateNgn: quote.rebateAmountNgn,
          lienReleaseCertCode: lienCode,
        },
        include: { repayments: { orderBy: { weekNumber: "asc" } }, workshop: true },
      });
    });

    await logTransition({
      orderId: order.id,
      fromState: order.status,
      toState: "COMPLETED",
      actorId: auth.user.userId,
      actorRole: "DRIVER",
      metadata: {
        earlySettlement: true,
        netPayoffNgn: quote.netPayoffNgn,
        rebateAmountNgn: quote.rebateAmountNgn,
        rebatePct: quote.rebatePct,
        lienCode,
      },
    });

    await sendSmsAndEmail({
      toPhone: order.driver.phone,
      toEmail: order.driver.email,
      subject: `Early Settlement Complete & Lien Released (${order.orderCode})`,
      message: `Zero-penalty early settlement processed! You saved ₦${quote.rebateAmountNgn.toLocaleString()} (${quote.rebatePct}% unearned markup rebate). Lien Release Certificate: ${lienCode}.`,
    });

    return NextResponse.json({ order: updated, quote });
  } catch (err) {
    return NextResponse.json(
      { error: (err as Error).message },
      { status: 500 }
    );
  }
}
