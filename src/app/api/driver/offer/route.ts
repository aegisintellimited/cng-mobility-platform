import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireSessionRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { setupPaystackMandateAndDeposit } from "@/lib/adapters/paystack";
import { lockDepositAndBookWorkshopBay } from "@/lib/state-machine";

const offerSchema = z.object({
  orderId: z.string().min(1),
  agreementType: z.enum(["HIRE_PURCHASE", "MURABAHA"]),
  signature: z.string().min(3),
  paymentChannel: z.enum(["NIBSS_E_MANDATE", "CARD_TOKENIZATION"]),
  depositMethod: z
    .enum(["ESCROW_VIRTUAL_ACCOUNT", "PAY_AT_BAY_QR"])
    .default("ESCROW_VIRTUAL_ACCOUNT"),
  bookedDate: z.string().optional(),
});

export async function POST(req: NextRequest) {
  const auth = await requireSessionRole(["DRIVER"]);
  if ("error" in auth) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const body = await req.json();
    const parsed = offerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid offer acceptance payload" },
        { status: 400 }
      );
    }

    const order = await prisma.conversionOrder.findUnique({
      where: { id: parsed.data.orderId },
    });
    if (!order || order.driverId !== auth.user.userId) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }
    if (order.status !== "PRE_APPROVED") {
      return NextResponse.json(
        { error: `Order must be PRE_APPROVED (current: ${order.status})` },
        { status: 400 }
      );
    }

    await prisma.conversionOrder.update({
      where: { id: order.id },
      data: {
        agreementType: parsed.data.agreementType,
        agreementSignature: parsed.data.signature,
        agreementSignedAt: new Date(),
      },
    });

    const mandate = await setupPaystackMandateAndDeposit({
      email: auth.user.email,
      depositNgn: order.depositNgn,
      channel: parsed.data.paymentChannel,
    });

    const updatedOrder = await lockDepositAndBookWorkshopBay({
      orderId: order.id,
      actorId: auth.user.userId,
      actorRole: auth.user.role,
      depositMethod: parsed.data.depositMethod,
      mandateCode: mandate.mandateCode,
      authCode: mandate.authCode,
      bookedDate: parsed.data.bookedDate
        ? new Date(parsed.data.bookedDate)
        : undefined,
    });

    return NextResponse.json({ order: updatedOrder, mandate });
  } catch (err) {
    return NextResponse.json(
      { error: (err as Error).message },
      { status: 500 }
    );
  }
}
