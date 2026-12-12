import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireSessionRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { logTransition } from "@/lib/state-machine";

const cancelSchema = z.object({
  orderId: z.string().min(1),
  reason: z.string().min(3).default("Cancelled before bay check-in"),
});

export async function POST(req: NextRequest) {
  const auth = await requireSessionRole(["DRIVER", "SUPER_ADMIN"]);
  if ("error" in auth) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const body = await req.json();
  const parsed = cancelSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "orderId required" }, { status: 400 });
  }

  const order = await prisma.conversionOrder.findUnique({
    where: { id: parsed.data.orderId },
  });
  if (!order) {
    return NextResponse.json({ error: "Order not found" }, { status: 404 });
  }
  if (auth.user.role === "DRIVER" && order.driverId !== auth.user.userId) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (order.status !== "DEPOSIT_ESCROWED_BOOKED") {
    return NextResponse.json(
      {
        error: `24-hour deposit refund is only available before bay check-in (current: ${order.status})`,
      },
      { status: 400 }
    );
  }

  const updated = await prisma.conversionOrder.update({
    where: { id: order.id },
    data: {
      status: "REFUNDED_24H",
      escrowStatus: "REFUNDED",
      refundedAt: new Date(),
    },
  });

  await logTransition({
    orderId: order.id,
    fromState: order.status,
    toState: "REFUNDED_24H",
    actorId: auth.user.userId,
    actorRole: auth.user.role,
    metadata: { reason: parsed.data.reason },
  });

  return NextResponse.json({ order: updated });
}
