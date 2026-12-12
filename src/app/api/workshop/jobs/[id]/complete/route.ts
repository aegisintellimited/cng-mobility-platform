import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireSessionRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { canTransition, logTransition } from "@/lib/state-machine";
import { verifyGpsTrackerPing } from "@/lib/adapters/gps";
import { sendSmsAndEmail } from "@/lib/adapters/notifications";

const photoSchema = z.object({
  url: z.string().min(3),
  lat: z.number(),
  lng: z.number(),
  capturedAt: z.string(),
});

const completeSchema = z.object({
  prePhotos: z.array(photoSchema).min(1),
  postPhotos: z.array(photoSchema).min(1),
  verifiedVin: z.string().min(8),
  kitSerialNumber: z.string().min(4),
  cylinderSerialNumber: z.string().min(4),
  gpsTrackerId: z.string().min(4),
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
    const parsed = completeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            "Verification gate failed: geo-tagged pre/post photos, VIN, SON/NADDC serials, and GPS Tracker ID are all required.",
          details: parsed.error.flatten(),
        },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const order = await prisma.conversionOrder.findUnique({
      where: { id },
      include: {
        driver: { include: { driverProfile: true } },
      },
    });
    if (!order) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }
    if (
      auth.user.role === "WORKSHOP" &&
      order.workshopId !== auth.user.workshopId
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    if (!canTransition(order.status, "AWAITING_DRIVER_CONFIRMATION")) {
      return NextResponse.json(
        { error: `Cannot complete conversion from status ${order.status}` },
        { status: 400 }
      );
    }

    // 1. VIN/Chassis match check
    const registeredVin = order.driver.driverProfile?.vinChassis?.toUpperCase();
    if (registeredVin && d.verifiedVin.toUpperCase() !== registeredVin) {
      return NextResponse.json(
        {
          error: `VIN mismatch: submitted ${d.verifiedVin.toUpperCase()} does not match registered VIN ${registeredVin}`,
        },
        { status: 400 }
      );
    }

    // 2. SON/NADDC OEM Whitelist check & duplicate rejection
    const kitSerial = await prisma.oemSerialWhitelist.findUnique({
      where: { serialNumber: d.kitSerialNumber.trim() },
    });
    if (!kitSerial || kitSerial.kitType !== "KIT") {
      return NextResponse.json(
        {
          error: `Kit serial "${d.kitSerialNumber}" is not in the approved SON/NADDC OEM whitelist`,
        },
        { status: 400 }
      );
    }
    if (kitSerial.isUsed) {
      return NextResponse.json(
        {
          error: `Duplicate Kit serial "${d.kitSerialNumber}" has already been used in another conversion`,
        },
        { status: 409 }
      );
    }

    const cylSerial = await prisma.oemSerialWhitelist.findUnique({
      where: { serialNumber: d.cylinderSerialNumber.trim() },
    });
    if (!cylSerial || cylSerial.kitType !== "CYLINDER") {
      return NextResponse.json(
        {
          error: `Cylinder serial "${d.cylinderSerialNumber}" is not in the approved SON/NADDC OEM whitelist`,
        },
        { status: 400 }
      );
    }
    if (cylSerial.isUsed) {
      return NextResponse.json(
        {
          error: `Duplicate Cylinder serial "${d.cylinderSerialNumber}" has already been used in another conversion`,
        },
        { status: 409 }
      );
    }

    // 3. Live GPS Tracker ping check
    const gpsPing = await verifyGpsTrackerPing(d.gpsTrackerId.trim());
    if (!gpsPing.online) {
      return NextResponse.json(
        {
          error: `GPS Tracker ${d.gpsTrackerId} did not respond to initial ping`,
        },
        { status: 400 }
      );
    }

    const now = new Date();
    const updated = await prisma.$transaction(async (tx) => {
      await tx.oemSerialWhitelist.updateMany({
        where: {
          serialNumber: {
            in: [kitSerial.serialNumber, cylSerial.serialNumber],
          },
        },
        data: { isUsed: true, usedOrderId: id },
      });

      return tx.conversionOrder.update({
        where: { id },
        data: {
          status: "AWAITING_DRIVER_CONFIRMATION",
          prePhotos: d.prePhotos,
          postPhotos: d.postPhotos,
          verifiedVin: d.verifiedVin.toUpperCase(),
          kitSerialNumber: kitSerial.serialNumber,
          cylinderSerialNumber: cylSerial.serialNumber,
          gpsTrackerId: d.gpsTrackerId.trim(),
          gpsInitialPingAt: now,
          gpsLastPingAt: now,
        },
      });
    });

    await logTransition({
      orderId: id,
      fromState: order.status,
      toState: "AWAITING_DRIVER_CONFIRMATION",
      actorId: auth.user.userId,
      actorRole: auth.user.role,
      metadata: {
        kitSerialNumber: kitSerial.serialNumber,
        cylinderSerialNumber: cylSerial.serialNumber,
        gpsTrackerId: d.gpsTrackerId,
      },
    });

    await sendSmsAndEmail({
      toPhone: order.driver.phone,
      toEmail: order.driver.email,
      subject: `Vehicle Ready for Pickup (${order.orderCode})`,
      message: `Your CNG conversion is complete and verified! Open the Driver PWA and enter Pickup OTP ${order.pickupOtp} to collect your vehicle.`,
    });

    return NextResponse.json({ order: updated, gpsPing });
  } catch (err) {
    return NextResponse.json(
      { error: (err as Error).message },
      { status: 500 }
    );
  }
}
