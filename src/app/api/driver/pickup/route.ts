import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireSessionRole } from "@/lib/auth";
import { confirmPickupAndReleaseEscrow } from "@/lib/state-machine";

const pickupSchema = z.object({
  orderId: z.string().min(1),
  otp: z.string().length(6),
});

export async function POST(req: NextRequest) {
  const auth = await requireSessionRole(["DRIVER"]);
  if ("error" in auth) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const body = await req.json();
    const parsed = pickupSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Valid 6-digit Pickup OTP is required" },
        { status: 400 }
      );
    }

    const updatedOrder = await confirmPickupAndReleaseEscrow({
      orderId: parsed.data.orderId,
      driverId: auth.user.userId,
      otp: parsed.data.otp,
    });

    return NextResponse.json({ order: updatedOrder });
  } catch (err) {
    return NextResponse.json(
      { error: (err as Error).message },
      { status: 400 }
    );
  }
}
