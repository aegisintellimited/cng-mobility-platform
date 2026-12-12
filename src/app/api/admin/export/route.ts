import { NextResponse } from "next/server";
import { requireSessionRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const auth = await requireSessionRole(["SUPER_ADMIN"]);
  if ("error" in auth) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const orders = await prisma.conversionOrder.findMany({
    include: {
      driver: { select: { fullName: true, phone: true, email: true } },
      workshop: { select: { name: true, city: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  const headers = [
    "OrderCode",
    "DriverName",
    "Phone",
    "Status",
    "FinancedNGN",
    "DepositNGN",
    "WeeklyPaymentNGN",
    "WeeksPaid",
    "TotalWeeks",
    "DaysPastDue",
    "EscrowStatus",
    "Workshop",
    "KitSerial",
    "CylinderSerial",
    "GPSTrackerID",
  ];

  const rows = orders.map((o) => [
    o.orderCode,
    `"${o.driver.fullName.replace(/"/g, '""')}"`,
    o.driver.phone,
    o.status,
    o.financedAmountNgn,
    o.depositNgn,
    o.weeklyPaymentNgn,
    o.weeksPaid,
    o.totalWeeks,
    o.daysPastDue,
    o.escrowStatus,
    `"${(o.workshop?.name || "Unassigned").replace(/"/g, '""')}"`,
    o.kitSerialNumber || "",
    o.cylinderSerialNumber || "",
    o.gpsTrackerId || "",
  ]);

  const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");

  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="cng-data-room-export-${new Date()
        .toISOString()
        .slice(0, 10)}.csv"`,
    },
  });
}
