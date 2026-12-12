import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireSessionRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { triggerRemoteImmobilizer } from "@/lib/adapters/gps";
import { logTransition } from "@/lib/state-machine";
import { sendSmsAndEmail } from "@/lib/adapters/notifications";

const immobilizeSchema = z.object({
  orderId: z.string().min(1),
  action: z.enum(["IMMOBILIZE", "RESTORE"]),
  reason: z.string().min(3).default("14+ days past due"),
});

export async function POST(req: NextRequest) {
  // Strict RBAC: Only SUPER_ADMIN can trigger remote GPS engine cut-off
  const auth = await requireSessionRole(["SUPER_ADMIN"]);
  if ("error" in auth) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const body = await req.json();
  const parsed = immobilizeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }

  const order = await prisma.conversionOrder.findUnique({
    where: { id: parsed.data.orderId },
    include: { driver: true },
  });
  if (!order) {
    return NextResponse.json({ error: "Order not found" }, { status: 404 });
  }
  if (!order.gpsTrackerId) {
    return NextResponse.json(
      { error: "No GPS tracker linked to this vehicle" },
      { status: 400 }
    );
  }

  const gpsRes = await triggerRemoteImmobilizer({
    trackerId: order.gpsTrackerId,
    action: parsed.data.action,
    reason: parsed.data.reason,
  });

  const nextStatus =
    parsed.data.action === "IMMOBILIZE"
      ? "IMMOBILIZED"
      : order.missedWeeks > 0
      ? "ARREARS"
      : "ACTIVE_REPAYMENT";

  const updated = await prisma.conversionOrder.update({
    where: { id: order.id },
    data: {
      gpsImmobilized: gpsRes.immobilized,
      status: nextStatus,
    },
  });

  await logTransition({
    orderId: order.id,
    fromState: order.status,
    toState: nextStatus,
    actorId: auth.user.userId,
    actorRole: auth.user.role,
    metadata: {
      gpsCommandId: gpsRes.commandId,
      action: parsed.data.action,
      reason: parsed.data.reason,
    },
  });

  await sendSmsAndEmail({
    toPhone: order.driver.phone,
    toEmail: order.driver.email,
    subject:
      parsed.data.action === "IMMOBILIZE"
        ? `URGENT: Vehicle Immobilized (${order.orderCode})`
        : `Vehicle Restored (${order.orderCode})`,
    message:
      parsed.data.action === "IMMOBILIZE"
        ? `Your vehicle (${order.orderCode}) has been remotely immobilized due to ${parsed.data.reason}. Clear arrears to restore ignition.`
        : `Your vehicle (${order.orderCode}) ignition has been restored.`,
  });

  return NextResponse.json({ order: updated, gpsRes });
}
