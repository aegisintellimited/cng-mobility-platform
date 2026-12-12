import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireSessionRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const fieldOpsSchema = z.object({
  orderId: z.string().min(1),
  actionType: z.enum(["HOME_VERIFICATION", "SLA_CHECK", "ARREARS_FOLLOWUP"]),
  notes: z.string().min(3),
  photoUrl: z.string().optional(),
});

export async function POST(req: NextRequest) {
  const auth = await requireSessionRole(["FIELD_OPS", "SUPER_ADMIN"]);
  if ("error" in auth) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const body = await req.json();
  const parsed = fieldOpsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }

  const log = await prisma.fieldOpsLog.create({
    data: {
      orderId: parsed.data.orderId,
      agentId: auth.user.userId,
      actionType: parsed.data.actionType,
      notes: parsed.data.notes,
      photoUrl: parsed.data.photoUrl || null,
    },
  });

  if (parsed.data.actionType === "HOME_VERIFICATION" && parsed.data.photoUrl) {
    const order = await prisma.conversionOrder.findUnique({
      where: { id: parsed.data.orderId },
    });
    if (order) {
      await prisma.driverProfile.updateMany({
        where: { userId: order.driverId },
        data: { homeVerificationPhotoUrl: parsed.data.photoUrl },
      });
    }
  }

  return NextResponse.json({ log });
}
