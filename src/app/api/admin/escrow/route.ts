import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireSessionRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { logTransition } from "@/lib/state-machine";

const escrowSchema = z.object({
  orderId: z.string().min(1),
  action: z.enum(["RELEASE", "FREEZE"]),
});

export async function POST(req: NextRequest) {
  // Strict RBAC: FIELD_OPS cannot disburse or override escrow
  const auth = await requireSessionRole(["SUPER_ADMIN"]);
  if ("error" in auth) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const body = await req.json();
  const parsed = escrowSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }

  const order = await prisma.conversionOrder.findUnique({
    where: { id: parsed.data.orderId },
  });
  if (!order) {
    return NextResponse.json({ error: "Order not found" }, { status: 404 });
  }

  const nextEscrowStatus =
    parsed.data.action === "RELEASE" ? "RELEASED" : "FROZEN";

  const updated = await prisma.conversionOrder.update({
    where: { id: order.id },
    data: {
      escrowStatus: nextEscrowStatus,
      escrowReleasedAt:
        parsed.data.action === "RELEASE" ? new Date() : order.escrowReleasedAt,
    },
  });

  await logTransition({
    orderId: order.id,
    fromState: order.status,
    toState: order.status,
    actorId: auth.user.userId,
    actorRole: auth.user.role,
    metadata: { escrowAction: parsed.data.action },
  });

  return NextResponse.json({ order: updated });
}
