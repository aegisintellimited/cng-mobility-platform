import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireSessionRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const capacitySchema = z.object({
  dailyBayCapacity: z.coerce.number().int().min(1).max(30).optional(),
  rescheduleOrderId: z.string().optional(),
  bookedDate: z.string().optional(),
});

export async function POST(req: NextRequest) {
  const auth = await requireSessionRole(["WORKSHOP", "SUPER_ADMIN"]);
  if ("error" in auth) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const body = await req.json();
  const parsed = capacitySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }

  if (parsed.data.dailyBayCapacity && auth.user.workshopId) {
    const workshop = await prisma.workshop.update({
      where: { id: auth.user.workshopId },
      data: { dailyBayCapacity: parsed.data.dailyBayCapacity },
    });
    return NextResponse.json({ workshop });
  }

  if (parsed.data.rescheduleOrderId && parsed.data.bookedDate) {
    const order = await prisma.conversionOrder.update({
      where: { id: parsed.data.rescheduleOrderId },
      data: { bookedDate: new Date(parsed.data.bookedDate) },
    });
    return NextResponse.json({ order });
  }

  return NextResponse.json({ error: "Nothing to update" }, { status: 400 });
}
