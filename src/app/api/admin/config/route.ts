import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireSessionRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const configSchema = z.object({
  milestone1Pct: z.coerce.number().int().min(50).max(70),
  earlySettlementRebatePct: z.coerce.number().int().min(50).max(100),
});

export async function POST(req: NextRequest) {
  const auth = await requireSessionRole(["SUPER_ADMIN"]);
  if ("error" in auth) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const body = await req.json();
  const parsed = configSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Milestone 1 must be 50-70% and Early Rebate must be 50-100%" },
      { status: 400 }
    );
  }

  const config = await prisma.platformConfig.upsert({
    where: { id: "default" },
    update: {
      milestone1Pct: parsed.data.milestone1Pct,
      earlySettlementRebatePct: parsed.data.earlySettlementRebatePct,
    },
    create: {
      id: "default",
      milestone1Pct: parsed.data.milestone1Pct,
      earlySettlementRebatePct: parsed.data.earlySettlementRebatePct,
    },
  });

  return NextResponse.json({ config });
}
