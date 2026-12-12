import { NextResponse } from "next/server";
import { requireSessionRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const auth = await requireSessionRole(["WORKSHOP", "SUPER_ADMIN"]);
  if ("error" in auth) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const workshopId = auth.user.workshopId;
  if (!workshopId && auth.user.role === "WORKSHOP") {
    return NextResponse.json(
      { error: "Workshop user is not linked to a workshop" },
      { status: 400 }
    );
  }

  const workshop = workshopId
    ? await prisma.workshop.findUnique({
        where: { id: workshopId },
        include: { audits: { orderBy: { auditDate: "desc" }, take: 5 } },
      })
    : null;

  const jobs = await prisma.conversionOrder.findMany({
    where: workshopId ? { workshopId } : {},
    include: {
      driver: {
        select: {
          fullName: true,
          phone: true,
          driverProfile: {
            select: {
              plateNumber: true,
              vinChassis: true,
              vehicleMakeModel: true,
              vehicleYear: true,
            },
          },
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  const availableSerials = await prisma.oemSerialWhitelist.findMany({
    where: { isUsed: false },
    orderBy: { serialNumber: "asc" },
  });

  return NextResponse.json({ workshop, jobs, availableSerials });
}
