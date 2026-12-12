import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  getSessionUser,
  hashPassword,
  SESSION_COOKIE_NAME,
  signSessionToken,
} from "@/lib/auth";
import { calculateFinancingQuote } from "@/lib/financing";
import { verifyDriverKycWithDojah } from "@/lib/adapters/dojah";
import { scanBankInflowsWithMono } from "@/lib/adapters/mono";
import { logTransition } from "@/lib/state-machine";

const applySchema = z.object({
  fullName: z.string().min(3),
  email: z.string().email(),
  phone: z.string().min(10),
  password: z.string().min(6).optional(),
  bvn: z.string().length(11),
  nin: z.string().length(11),
  driversLicenseNo: z.string().min(5),
  plateNumber: z.string().min(5),
  vinChassis: z.string().min(8),
  vehicleMakeModel: z.string().min(3),
  vehicleYear: z.coerce.number().int().min(1990).max(2027),
  proofOfOwnershipRef: z.string().min(3),
  guarantorName: z.string().min(3),
  guarantorPhone: z.string().min(10),
  guarantorEmployer: z.string().min(2),
  guarantorIncomeNgn: z.coerce.number().int().min(100000),
  guarantorRelationship: z.string().min(2),
  screenRecordingRef: z.string().min(3),
  monoCodeOrAccountId: z.string().min(3),
  kitCostNgn: z.coerce.number().int().min(1050000).max(1300000).default(1200000),
  tenureMonths: z.coerce.number().int().default(4),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = applySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }
    const d = parsed.data;

    let session = await getSessionUser();
    let userId = session?.userId;

    if (!userId) {
      const existing = await prisma.user.findFirst({
        where: { OR: [{ email: d.email.toLowerCase() }, { phone: d.phone }] },
      });
      if (existing) {
        return NextResponse.json(
          { error: "Account with this email or phone already exists. Please log in first." },
          { status: 409 }
        );
      }
      const created = await prisma.user.create({
        data: {
          email: d.email.toLowerCase(),
          phone: d.phone,
          fullName: d.fullName,
          passwordHash: hashPassword(d.password || "CngDriver2026!"),
          role: "DRIVER",
        },
      });
      userId = created.id;
      session = {
        userId: created.id,
        email: created.email,
        fullName: created.fullName,
        role: created.role,
      };
    }

    // 1. Run Dojah KYC & Vehicle Ownership match
    const dojah = await verifyDriverKycWithDojah({
      fullName: d.fullName,
      bvn: d.bvn,
      nin: d.nin,
      driversLicenseNo: d.driversLicenseNo,
      plateNumber: d.plateNumber,
      vinChassis: d.vinChassis,
    });

    // 2. Run Mono 6-month inflow scan
    const mono = await scanBankInflowsWithMono(d.monoCodeOrAccountId);

    await prisma.driverProfile.upsert({
      where: { userId },
      update: {
        bvn: d.bvn,
        nin: d.nin,
        driversLicenseNo: d.driversLicenseNo,
        plateNumber: d.plateNumber.toUpperCase(),
        vinChassis: d.vinChassis.toUpperCase(),
        vehicleMakeModel: d.vehicleMakeModel,
        vehicleYear: d.vehicleYear,
        proofOfOwnershipRef: d.proofOfOwnershipRef,
        guarantorName: d.guarantorName,
        guarantorPhone: d.guarantorPhone,
        guarantorEmployer: d.guarantorEmployer,
        guarantorIncomeNgn: d.guarantorIncomeNgn,
        guarantorRelationship: d.guarantorRelationship,
        screenRecordingRef: d.screenRecordingRef,
        monoAccountId: mono.accountId,
        monoAvgMonthlyInflowNgn: mono.avgMonthlyInflowNgn,
        monoTenureMonths: mono.tenureMonths,
        monoBoltIndriveDetected: mono.boltIndriveDetected,
        dojahVerified: dojah.verified,
        dojahNameMatchScore: dojah.nameMatchScore,
      },
      create: {
        userId,
        bvn: d.bvn,
        nin: d.nin,
        driversLicenseNo: d.driversLicenseNo,
        plateNumber: d.plateNumber.toUpperCase(),
        vinChassis: d.vinChassis.toUpperCase(),
        vehicleMakeModel: d.vehicleMakeModel,
        vehicleYear: d.vehicleYear,
        proofOfOwnershipRef: d.proofOfOwnershipRef,
        guarantorName: d.guarantorName,
        guarantorPhone: d.guarantorPhone,
        guarantorEmployer: d.guarantorEmployer,
        guarantorIncomeNgn: d.guarantorIncomeNgn,
        guarantorRelationship: d.guarantorRelationship,
        screenRecordingRef: d.screenRecordingRef,
        monoAccountId: mono.accountId,
        monoAvgMonthlyInflowNgn: mono.avgMonthlyInflowNgn,
        monoTenureMonths: mono.tenureMonths,
        monoBoltIndriveDetected: mono.boltIndriveDetected,
        dojahVerified: dojah.verified,
        dojahNameMatchScore: dojah.nameMatchScore,
      },
    });

    const vehicleAgeOk = d.vehicleYear >= 2008;
    const tenureOk = mono.tenureMonths >= 6 && mono.eligible;
    const ownerMatchOk = dojah.verified && dojah.vehicleOwnerMatch;

    if (!vehicleAgeOk) {
      return NextResponse.json(
        {
          error: `Underwriting rejected: Vehicle model year ${d.vehicleYear} is older than 2008 minimum.`,
        },
        { status: 400 }
      );
    }

    const quote = calculateFinancingQuote(d.kitCostNgn, d.tenureMonths);
    const kycPassed = vehicleAgeOk && tenureOk && ownerMatchOk;

    const orderCode = `CNG-${new Date().getFullYear()}-${Math.floor(
      1000 + Math.random() * 9000
    )}`;

    const order = await prisma.conversionOrder.create({
      data: {
        orderCode,
        driverId: userId,
        status: kycPassed ? "PRE_APPROVED" : "PRE_SCREENING",
        financedAmountNgn: quote.financedAmountNgn,
        depositNgn: quote.depositNgn,
        tenureMonths: quote.tenureMonths,
        totalWeeks: quote.totalWeeks,
        weeklyPaymentNgn: quote.weeklyPaymentNgn,
        totalPayableNgn: quote.totalPayableNgn,
        estimatedWeeklySavingsNgn: quote.estimatedWeeklyFuelSavingsNgn,
      },
    });

    await logTransition({
      orderId: order.id,
      fromState: "PRE_SCREENING",
      toState: order.status,
      actorId: userId,
      actorRole: "DRIVER",
      metadata: {
        vehicleYear: d.vehicleYear,
        dojahVerified: dojah.verified,
        nameMatchScore: dojah.nameMatchScore,
        monoTenureMonths: mono.tenureMonths,
        monoEligible: mono.eligible,
      },
    });

    const res = NextResponse.json({
      order,
      quote,
      verification: { dojah, mono, kycPassed },
    });

    // Auto-issue session cookie if newly registered
    if (session) {
      const token = await signSessionToken(session);
      res.cookies.set(SESSION_COOKIE_NAME, token, {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: 60 * 60 * 24 * 7,
      });
    }

    return res;
  } catch (err) {
    return NextResponse.json(
      { error: (err as Error).message },
      { status: 500 }
    );
  }
}
