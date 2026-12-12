import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function POST(req: NextRequest) {
  const body = (await req.json()) as {
    trackerId?: string;
    immobilized?: boolean;
  };

  if (!body.trackerId) {
    return NextResponse.json({ error: "trackerId required" }, { status: 400 });
  }

  await prisma.conversionOrder.updateMany({
    where: { gpsTrackerId: body.trackerId },
    data: {
      gpsLastPingAt: new Date(),
      ...(typeof body.immobilized === "boolean"
        ? { gpsImmobilized: body.immobilized }
        : {}),
    },
  });

  return NextResponse.json({ ok: true });
}
