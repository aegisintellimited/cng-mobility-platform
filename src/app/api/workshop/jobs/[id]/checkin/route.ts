import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireSessionRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { processBayCheckIn } from "@/lib/state-machine";

const checkInSchema = z.object({
  jobToken: z.string().min(4),
  mechanicalPreCheckPassed: z.boolean(),
  notes: z.string().min(3),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireSessionRole(["WORKSHOP", "SUPER_ADMIN"]);
  if ("error" in auth) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const { id } = await context.params;
    const body = await req.json();
    const parsed = checkInSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Job QR Token and mechanical pre-check result are required" },
        { status: 400 }
      );
    }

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

    const result = await processBayCheckIn({
      orderId: id,
      workshopUserId: auth.user.userId,
      actorRole: auth.user.role,
      jobToken: parsed.data.jobToken,
      mechanicalPreCheckPassed: parsed.data.mechanicalPreCheckPassed,
      notes: parsed.data.notes,
    });

    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: (err as Error).message },
      { status: 400 }
    );
  }
}
