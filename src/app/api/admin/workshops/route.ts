import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireSessionRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const actionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("ADD_OEM_SERIAL"),
    serialNumber: z.string().min(4),
    kitType: z.enum(["KIT", "CYLINDER"]),
    manufacturer: z.string().min(2),
    sonCertRef: z.string().min(3),
    naddcRef: z.string().min(3),
  }),
  z.object({
    action: z.literal("LOG_AUDIT"),
    workshopId: z.string().min(1),
    score: z.coerce.number().min(1).max(5),
    findings: z.string().min(5),
    passed: z.boolean(),
  }),
  z.object({
    action: z.literal("BLACKLIST_WORKSHOP"),
    workshopId: z.string().min(1),
    reason: z.string().min(5),
  }),
]);

export async function POST(req: NextRequest) {
  // Strict RBAC: FIELD_OPS cannot edit OEM whitelist, audits, or blacklist workshops
  const auth = await requireSessionRole(["SUPER_ADMIN"]);
  if ("error" in auth) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const body = await req.json();
    const parsed = actionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid workshop governance payload", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const d = parsed.data;

    if (d.action === "ADD_OEM_SERIAL") {
      const serial = await prisma.oemSerialWhitelist.create({
        data: {
          serialNumber: d.serialNumber.trim(),
          kitType: d.kitType,
          manufacturer: d.manufacturer,
          sonCertRef: d.sonCertRef,
          naddcRef: d.naddcRef,
        },
      });
      return NextResponse.json({ serial });
    }

    if (d.action === "LOG_AUDIT") {
      const now = new Date();
      const nextQuarter = new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000);
      const audit = await prisma.workshopAudit.create({
        data: {
          workshopId: d.workshopId,
          auditorId: auth.user.userId,
          score: d.score,
          findings: d.findings,
          passed: d.passed,
        },
      });
      await prisma.workshop.update({
        where: { id: d.workshopId },
        data: {
          lastAuditDate: now,
          lastAuditScore: d.score,
          nextAuditDate: nextQuarter,
          rating: d.score,
          status: d.passed ? "ACTIVE" : "SUSPENDED",
        },
      });
      return NextResponse.json({ audit });
    }

    if (d.action === "BLACKLIST_WORKSHOP") {
      const workshop = await prisma.workshop.update({
        where: { id: d.workshopId },
        data: {
          status: "BLACKLISTED",
          blacklistReason: d.reason,
        },
      });
      const regulatoryReport = {
        reportId: `REG-PICNG-${Date.now()}`,
        generatedAt: new Date().toISOString(),
        recipients: ["SON (Standards Organisation of Nigeria)", "NADDC", "Pi-CNG"],
        workshopName: workshop.name,
        address: workshop.address,
        state: workshop.state,
        status: "BLACKLISTED",
        reason: d.reason,
        actionTaken: "Immediate suspension of escrow disbursements and job routing",
      };
      return NextResponse.json({ workshop, regulatoryReport });
    }

    return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: (err as Error).message },
      { status: 500 }
    );
  }
}
