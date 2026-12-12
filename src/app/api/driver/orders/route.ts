import { NextResponse } from "next/server";
import { requireSessionRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const auth = await requireSessionRole(["DRIVER", "SUPER_ADMIN"]);
  if ("error" in auth) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const profile = await prisma.driverProfile.findUnique({
    where: { userId: auth.user.userId },
  });

  const orders = await prisma.conversionOrder.findMany({
    where: { driverId: auth.user.userId },
    include: {
      workshop: true,
      repayments: { orderBy: { weekNumber: "asc" } },
      transitionLogs: { orderBy: { createdAt: "desc" }, take: 10 },
    },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({ profile, orders });
}
