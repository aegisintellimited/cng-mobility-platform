import { NextResponse } from "next/server";
import { requireSessionRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const auth = await requireSessionRole(["SUPER_ADMIN", "FIELD_OPS"]);
  if ("error" in auth) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const orders = await prisma.conversionOrder.findMany({
    include: {
      driver: {
        select: {
          id: true,
          fullName: true,
          email: true,
          phone: true,
          driverProfile: true,
        },
      },
      workshop: true,
      repayments: { orderBy: { weekNumber: "asc" } },
      fieldOpsLogs: { orderBy: { createdAt: "desc" } },
    },
    orderBy: { createdAt: "desc" },
  });

  const workshops = await prisma.workshop.findMany({
    include: { audits: { orderBy: { auditDate: "desc" }, take: 3 } },
    orderBy: { rating: "desc" },
  });

  const oemWhitelist = await prisma.oemSerialWhitelist.findMany({
    orderBy: { createdAt: "desc" },
  });

  // Compute Data Room KPIs
  const activePortfolioOrders = orders.filter((o) =>
    ["ACTIVE_REPAYMENT", "ARREARS", "IMMOBILIZED", "COMPLETED"].includes(o.status)
  );
  const totalFinancedNgn = activePortfolioOrders.reduce(
    (sum, o) => sum + o.financedAmountNgn,
    0
  );
  const totalPayableNgn = activePortfolioOrders.reduce(
    (sum, o) => sum + o.totalPayableNgn,
    0
  );
  const totalCollectedNgn = activePortfolioOrders.reduce(
    (sum, o) =>
      sum +
      o.repayments
        .filter((r) => r.status === "PAID")
        .reduce((s, r) => s + r.amountNgn, 0),
    0
  );
  const escrowLockedNgn = orders
    .filter((o) => o.escrowStatus === "LOCKED")
    .reduce((sum, o) => sum + o.escrowAmountNgn, 0);

  const par7Principal = activePortfolioOrders
    .filter((o) => o.daysPastDue >= 7)
    .reduce((sum, o) => sum + (o.totalPayableNgn - o.weeksPaid * o.weeklyPaymentNgn), 0);
  const par30Principal = activePortfolioOrders
    .filter((o) => o.daysPastDue >= 30)
    .reduce((sum, o) => sum + (o.totalPayableNgn - o.weeksPaid * o.weeklyPaymentNgn), 0);
  const nplPrincipal = activePortfolioOrders
    .filter((o) => o.daysPastDue >= 90 || o.status === "IMMOBILIZED")
    .reduce((sum, o) => sum + (o.totalPayableNgn - o.weeksPaid * o.weeklyPaymentNgn), 0);

  const denom = Math.max(totalPayableNgn, 1);
  const par7Pct = Number(((par7Principal / denom) * 100).toFixed(2));
  const par30Pct = Number(((par30Principal / denom) * 100).toFixed(2));
  const nplPct = Number(((nplPrincipal / denom) * 100).toFixed(2));
  const totalYieldPct =
    totalFinancedNgn > 0
      ? Number((((totalPayableNgn - totalFinancedNgn) / totalFinancedNgn) * 100).toFixed(2))
      : 0;

  const config = (await prisma.platformConfig.findUnique({
    where: { id: "default" },
  })) ?? { id: "default", milestone1Pct: 60, earlySettlementRebatePct: 75 };

  return NextResponse.json({
    role: auth.user.role,
    config,
    kpis: {
      totalOrders: orders.length,
      activeLoans: activePortfolioOrders.length,
      totalFinancedNgn,
      totalCollectedNgn,
      escrowLockedNgn,
      par7Pct,
      par30Pct,
      nplPct,
      totalYieldPct,
    },
    orders,
    workshops,
    oemWhitelist,
  });
}
