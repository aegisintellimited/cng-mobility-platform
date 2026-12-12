import { PrismaClient } from "@prisma/client";
import { randomBytes, scryptSync } from "node:crypto";

const prisma = new PrismaClient();

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

async function main() {
  console.log("Seeding CNG Mobility Financing Platform...");

  await prisma.platformConfig.upsert({
    where: { id: "default" },
    update: {},
    create: {
      id: "default",
      milestone1Pct: 60,
      earlySettlementRebatePct: 75,
    },
  });

  const defaultPass = hashPassword("CngDemo2026!");

  // 1. Sample Workshops
  const ikejaWorkshop = await prisma.workshop.upsert({
    where: { id: "ws_ikeja_autogas" },
    update: {},
    create: {
      id: "ws_ikeja_autogas",
      name: "AutoGas Prime Conversion Centre - Ikeja",
      address: "Plot 14 Oba Akran Avenue, Ikeja, Lagos",
      city: "Lagos",
      state: "Lagos",
      latitude: 6.6018,
      longitude: 3.3515,
      phone: "+2348011112222",
      email: "ikeja@autogasprime.ng",
      rating: 4.8,
      totalJobs: 42,
      status: "ACTIVE",
      nextAuditDate: new Date(Date.now() + 21 * 24 * 60 * 60 * 1000),
      lastAuditDate: new Date(Date.now() - 69 * 24 * 60 * 60 * 1000),
      lastAuditScore: 4.9,
    },
  });

  await prisma.workshop.upsert({
    where: { id: "ws_lekki_cng" },
    update: {},
    create: {
      id: "ws_lekki_cng",
      name: "EkoGreen CNG Mobility Hub - Lekki",
      address: "Km 18 Lekki-Epe Expressway, Chevron, Lagos",
      city: "Lagos",
      state: "Lagos",
      latitude: 6.4474,
      longitude: 3.5366,
      phone: "+2348022223333",
      email: "lekki@ekogreencng.ng",
      rating: 4.5,
      totalJobs: 28,
      status: "ACTIVE",
      nextAuditDate: new Date(Date.now() + 45 * 24 * 60 * 60 * 1000),
      lastAuditDate: new Date(Date.now() - 45 * 24 * 60 * 60 * 1000),
      lastAuditScore: 4.6,
    },
  });

  await prisma.workshop.upsert({
    where: { id: "ws_abuja_kubwa" },
    update: {},
    create: {
      id: "ws_abuja_kubwa",
      name: "Pi-CNG Certified Hub - Kubwa Abuja",
      address: "Plot 88 Arab Road, Kubwa, FCT Abuja",
      city: "Abuja",
      state: "FCT",
      latitude: 9.1538,
      longitude: 7.322,
      phone: "+2348033334444",
      email: "abuja@picnghub.ng",
      rating: 4.3,
      totalJobs: 19,
      status: "ACTIVE",
      nextAuditDate: new Date(Date.now() + 12 * 24 * 60 * 60 * 1000),
    },
  });

  // 2. Approved OEM SON/NADDC Serial Whitelist
  const oemSerials = [
    { serialNumber: "SON-KIT-BRC-2026-001", kitType: "KIT", manufacturer: "BRC Gas Equipment", sonCertRef: "SON-CAP-9910", naddcRef: "NADDC-CNG-441" },
    { serialNumber: "SON-KIT-BRC-2026-002", kitType: "KIT", manufacturer: "BRC Gas Equipment", sonCertRef: "SON-CAP-9910", naddcRef: "NADDC-CNG-441" },
    { serialNumber: "SON-KIT-LOV-2026-003", kitType: "KIT", manufacturer: "Lovato Gas", sonCertRef: "SON-CAP-9918", naddcRef: "NADDC-CNG-450" },
    { serialNumber: "SON-KIT-LOV-2026-004", kitType: "KIT", manufacturer: "Lovato Gas", sonCertRef: "SON-CAP-9918", naddcRef: "NADDC-CNG-450" },
    { serialNumber: "SON-CYL-FAB-2026-101", kitType: "CYLINDER", manufacturer: "Faber Industrie", sonCertRef: "SON-ISO11439-01", naddcRef: "NADDC-CYL-801" },
    { serialNumber: "SON-CYL-FAB-2026-102", kitType: "CYLINDER", manufacturer: "Faber Industrie", sonCertRef: "SON-ISO11439-01", naddcRef: "NADDC-CYL-801" },
    { serialNumber: "SON-CYL-sin-2026-103", kitType: "CYLINDER", manufacturer: "Sinoma Type-1", sonCertRef: "SON-ISO11439-09", naddcRef: "NADDC-CYL-812" },
    { serialNumber: "SON-CYL-SIN-2026-104", kitType: "CYLINDER", manufacturer: "Sinoma Type-1", sonCertRef: "SON-ISO11439-09", naddcRef: "NADDC-CYL-812" },
  ];

  for (const item of oemSerials) {
    await prisma.oemSerialWhitelist.upsert({
      where: { serialNumber: item.serialNumber },
      update: {},
      create: item,
    });
  }

  // 3. Users (Driver, Workshop, Field Ops, Super Admin)
  const driverUser = await prisma.user.upsert({
    where: { email: "driver@cng.ng" },
    update: {},
    create: {
      email: "driver@cng.ng",
      phone: "+2348090000001",
      passwordHash: defaultPass,
      fullName: "Chinedu Okafor",
      role: "DRIVER",
    },
  });

  await prisma.driverProfile.upsert({
    where: { userId: driverUser.id },
    update: {},
    create: {
      userId: driverUser.id,
      bvn: "22334455667",
      nin: "11223344556",
      driversLicenseNo: "LSD-90812-AA",
      plateNumber: "KJA-482-XY",
      vinChassis: "1HGCM82633A004352",
      vehicleMakeModel: "Toyota Corolla 2015",
      vehicleYear: 2015,
      proofOfOwnershipRef: "LAG-POO-77821",
      guarantorName: "Emeka Okafor",
      guarantorPhone: "+2348090000099",
      guarantorEmployer: "FirstBank Nigeria Plc",
      guarantorIncomeNgn: 450000,
      guarantorRelationship: "Brother",
      screenRecordingRef: "s3://uploads/bolt-profile-chinedu.mp4",
      monoAccountId: "mono_acct_chinedu_01",
      monoAvgMonthlyInflowNgn: 540000,
      monoBoltIndriveDetected: true,
      dojahVerified: true,
      dojahNameMatchScore: 0.98,
    },
  });

  await prisma.user.upsert({
    where: { email: "workshop@cng.ng" },
    update: {},
    create: {
      email: "workshop@cng.ng",
      phone: "+2348090000002",
      passwordHash: defaultPass,
      fullName: "Ikeja AutoGas Manager",
      role: "WORKSHOP",
      workshopId: ikejaWorkshop.id,
    },
  });

  const fieldOpsUser = await prisma.user.upsert({
    where: { email: "fieldops@cng.ng" },
    update: {},
    create: {
      email: "fieldops@cng.ng",
      phone: "+2348090000003",
      passwordHash: defaultPass,
      fullName: "Tunde Bakare (Aburo Ops)",
      role: "FIELD_OPS",
    },
  });

  await prisma.user.upsert({
    where: { email: "admin@cng.ng" },
    update: {},
    create: {
      email: "admin@cng.ng",
      phone: "+2348090000004",
      passwordHash: defaultPass,
      fullName: "Amina Yusuf (Treasury & Super Admin)",
      role: "SUPER_ADMIN",
    },
  });

  // 4. Sample Active Conversion Order for Portfolio & Data Room demo
  const existingSample = await prisma.conversionOrder.findUnique({
    where: { orderCode: "CNG-2026-0001" },
  });

  if (!existingSample) {
    const sampleOrder = await prisma.conversionOrder.create({
      data: {
        orderCode: "CNG-2026-0001",
        driverId: driverUser.id,
        workshopId: ikejaWorkshop.id,
        fieldOpsId: fieldOpsUser.id,
        status: "ACTIVE_REPAYMENT",
        financedAmountNgn: 1080000,
        depositNgn: 120000,
        tenureMonths: 4,
        totalWeeks: 17,
        weeklyPaymentNgn: 70700,
        totalPayableNgn: 1200960,
        estimatedWeeklySavingsNgn: 57000,
        agreementType: "HIRE_PURCHASE",
        agreementSignature: "Chinedu Okafor",
        agreementSignedAt: new Date(Date.now() - 21 * 24 * 60 * 60 * 1000),
        paystackMandateCode: "MDT_DEMO_0001",
        paystackAuthCode: "AUTH_DEMO_0001",
        depositPaidAt: new Date(Date.now() - 21 * 24 * 60 * 60 * 1000),
        escrowAmountNgn: 1080000,
        escrowStatus: "RELEASED",
        escrowLockedAt: new Date(Date.now() - 21 * 24 * 60 * 60 * 1000),
        escrowReleasedAt: new Date(Date.now() - 18 * 24 * 60 * 60 * 1000),
        jobToken: "JOB-DEMO01",
        pickupOtp: "482910",
        verifiedVin: "1HGCM82633A004352",
        kitSerialNumber: "SON-KIT-BRC-2026-001",
        cylinderSerialNumber: "SON-CYL-FAB-2026-101",
        gpsTrackerId: "GPS-TRK-99012",
        gpsInitialPingAt: new Date(Date.now() - 18 * 24 * 60 * 60 * 1000),
        gpsLastPingAt: new Date(),
        weeksPaid: 2,
        missedWeeks: 0,
        daysPastDue: 0,
        repaymentStartDate: new Date(Date.now() - 18 * 24 * 60 * 60 * 1000),
        nextDebitDate: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000),
        priorityPassCode: "CNG-PASS-CNG-2026-0001-VIP",
      },
    });

    await prisma.oemSerialWhitelist.updateMany({
      where: {
        serialNumber: {
          in: ["SON-KIT-BRC-2026-001", "SON-CYL-FAB-2026-101"],
        },
      },
      data: { isUsed: true, usedOrderId: sampleOrder.id },
    });

    const schedules = Array.from({ length: 17 }, (_, i) => {
      const weekNum = i + 1;
      const isPaid = weekNum <= 2;
      return {
        orderId: sampleOrder.id,
        weekNumber: weekNum,
        dueDate: new Date(Date.now() + (weekNum - 2) * 7 * 24 * 60 * 60 * 1000),
        amountNgn: 70700,
        status: isPaid ? ("PAID" as const) : ("PENDING" as const),
        paystackRef: isPaid ? `PS_DEMO_W${weekNum}` : null,
        paidAt: isPaid ? new Date(Date.now() - (3 - weekNum) * 7 * 24 * 60 * 60 * 1000) : null,
      };
    });

    await prisma.repaymentSchedule.createMany({ data: schedules });
  }

  console.log("Seed completed successfully.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
