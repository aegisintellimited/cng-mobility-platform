import { NextRequest, NextResponse } from "next/server";
import { requireSessionRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { canTransition, logTransition } from "@/lib/state-machine";

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireSessionRole(["WORKSHOP", "SUPER_ADMIN"]);
  if ("error" in auth) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id } = await context.params;
  const order = await prisma.conversionOrder.findUnique({ where: { id } });
  if (!order) {
    return NextResponse.json({ error: "Order not found" }, { status: 404 });
  }
  if (
    auth.user.role === "WORKSHOP" &&
    order.workshopId !== auth.user.workshopId
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (!canTransition(order.status, "IN_CONVERSION")) {
    return NextResponse.json(
      { error: `Cannot start conversion from status ${order.status}` },
      { status: 400 }
    );
  }

  const updated = await prisma.conversionOrder.update({
    where: { id },
    data: { status: "IN_CONVERSION" },
  });

  await logTransition({
    orderId: id,
    fromState: order.status,
    toState: "IN_CONVERSION",
    actorId: auth.user.userId,
    actorRole: auth.user.role,
  });

  return NextResponse.json({ order: updated });
}
