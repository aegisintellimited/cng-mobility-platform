import { OrderStatus, UserRole } from "@prisma/client";
import { prisma } from "./prisma";
import { sendSmsAndEmail } from "./adapters/notifications";
import { verifyGpsTrackerPing } from "./adapters/gps";

const ALLOWED_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  APPLIED: ["KYC_VERIFIED", "CANCELLED"],
  KYC_VERIFIED: ["APPROVED_ESCROW_LOCKED", "CANCELLED"],
  APPROVED_ESCROW_LOCKED: ["IN_CONVERSION", "CANCELLED"],
  IN_CONVERSION: ["AWAITING_DRIVER_CONFIRMATION"],
  AWAITING_DRIVER_CONFIRMATION: ["DUAL_CONFIRMED"],
  DUAL_CONFIRMED: ["ACTIVE_REPAYMENT"],
  ACTIVE_REPAYMENT: ["ARREARS", "COMPLETED"],
  ARREARS: ["ACTIVE_REPAYMENT", "IMMOBILIZED", "COMPLETED"],
  IMMOBILIZED: ["ACTIVE_REPAYMENT", "ARREARS", "COMPLETED"],
  COMPLETED: [],
  CANCELLED: [],
};

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return ALLOWED_TRANSITIONS[from]?.includes(to) ?? false;
}

export async function logTransition(params: {
  orderId: string;
  fromState: OrderStatus;
  toState: OrderStatus;
  actorId?: string | null;
  actorRole: UserRole | "SYSTEM";
  metadata?: Record<string, unknown>;
}) {
  await prisma.stateTransitionLog.create({
    data: {
      orderId: params.orderId,
      fromState: params.fromState,
      toState: params.toState,
      actorId: params.actorId ?? null,
      actorRole: params.actorRole,
      metadata: (params.metadata ?? {}) as object,
    },
  });
}

/**
 * Step 2: Lock escrow, auto-assign nearest top-rated (4.2★+) active workshop,
 * set 24h & 72h SLAs, and notify driver + workshop.
 */
export async function lockEscrowAndAssignWorkshop(params: {
  orderId: string;
  actorId: string;
  actorRole: UserRole;
  mandateCode: string;
  authCode: string;
}) {
  const order = await prisma.conversionOrder.findUnique({
    where: { id: params.orderId },
    include: { driver: true },
  });
  if (!order) throw new Error("Order not found");
  if (!canTransition(order.status, "APPROVED_ESCROW_LOCKED")) {
    throw new Error(
      `Invalid transition from ${order.status} to APPROVED_ESCROW_LOCKED`
    );
  }
  if (!order.agreementSignedAt) {
    throw new Error("Hire-Purchase / Murabaha agreement must be signed first");
  }

  // Prioritize active workshops with rating >= 4.2
  const workshop =
    (await prisma.workshop.findFirst({
      where: { status: "ACTIVE", rating: { gte: 4.2 } },
      orderBy: [{ rating: "desc" }, { totalJobs: "asc" }],
    })) ||
    (await prisma.workshop.findFirst({
      where: { status: "ACTIVE" },
      orderBy: { rating: "desc" },
    }));

  if (!workshop) {
    throw new Error("No active approved workshop available for assignment");
  }

  const now = new Date();
  const sla24h = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const sla72h = new Date(now.getTime() + 72 * 60 * 60 * 1000);
  const jobToken = `JOB-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
  const pickupOtp = String(Math.floor(100000 + Math.random() * 900000));

  const updated = await prisma.conversionOrder.update({
    where: { id: order.id },
    data: {
      status: "APPROVED_ESCROW_LOCKED",
      workshopId: workshop.id,
      paystackMandateCode: params.mandateCode,
      paystackAuthCode: params.authCode,
      depositPaidAt: now,
      escrowAmountNgn: order.financedAmountNgn,
      escrowStatus: "LOCKED",
      escrowLockedAt: now,
      sla24hDeadline: sla24h,
      sla72hDeadline: sla72h,
      jobToken,
      pickupOtp,
    },
    include: { workshop: true, driver: true },
  });

  await logTransition({
    orderId: order.id,
    fromState: order.status,
    toState: "APPROVED_ESCROW_LOCKED",
    actorId: params.actorId,
    actorRole: params.actorRole,
    metadata: { workshopId: workshop.id, jobToken },
  });

  await sendSmsAndEmail({
    toPhone: order.driver.phone,
    toEmail: order.driver.email,
    subject: `CNG Booking Confirmed: ${jobToken}`,
    message: `Your escrow of ₦${order.financedAmountNgn.toLocaleString()} is locked. Drop off your vehicle at ${workshop.name} (${workshop.address}). Job Token: ${jobToken}. Pickup OTP: ${pickupOtp}.`,
  });

  return updated;
}

/**
 * Step 3 -> 4: Dual confirmation by Driver (Pickup OTP) + system validation of
 * SON/NADDC serials & live GPS heartbeat -> Release Escrow -> Start Day 0 Repayment.
 */
export async function confirmPickupAndReleaseEscrow(params: {
  orderId: string;
  driverId: string;
  otp: string;
}) {
  const order = await prisma.conversionOrder.findUnique({
    where: { id: params.orderId },
    include: { driver: true, workshop: true },
  });
  if (!order) throw new Error("Order not found");
  if (order.driverId !== params.driverId) {
    throw new Error("Forbidden: order does not belong to this driver");
  }
  if (order.status !== "AWAITING_DRIVER_CONFIRMATION") {
    throw new Error(
      `Order must be AWAITING_DRIVER_CONFIRMATION (current: ${order.status})`
    );
  }
  if (!order.pickupOtp || order.pickupOtp !== params.otp.trim()) {
    throw new Error("Invalid Pickup OTP");
  }
  if (!order.kitSerialNumber || !order.cylinderSerialNumber || !order.gpsTrackerId) {
    throw new Error("Missing verified OEM serials or GPS tracker ID");
  }

  // Verify live GPS heartbeat before releasing funds
  const gpsPing = await verifyGpsTrackerPing(order.gpsTrackerId);
  if (!gpsPing.online) {
    throw new Error(
      `GPS tracker ${order.gpsTrackerId} is offline. Cannot release escrow.`
    );
  }

  const now = new Date();
  const priorityPassCode = `CNG-PASS-${order.orderCode}-${Math.random()
    .toString(36)
    .slice(2, 6)
    .toUpperCase()}`;

  // Calculate next Monday for weekly debit schedule
  const nextMonday = getNextMonday(now);

  const scheduleRows = Array.from({ length: order.totalWeeks }, (_, idx) => {
    const dueDate = new Date(nextMonday.getTime() + idx * 7 * 24 * 60 * 60 * 1000);
    return {
      orderId: order.id,
      weekNumber: idx + 1,
      dueDate,
      amountNgn: order.weeklyPaymentNgn,
      status: "PENDING" as const,
    };
  });

  await prisma.$transaction(async (tx) => {
    await tx.conversionOrder.update({
      where: { id: order.id },
      data: {
        status: "DUAL_CONFIRMED",
        escrowStatus: "RELEASED",
        escrowReleasedAt: now,
        gpsLastPingAt: now,
      },
    });

    await tx.stateTransitionLog.create({
      data: {
        orderId: order.id,
        fromState: "AWAITING_DRIVER_CONFIRMATION",
        toState: "DUAL_CONFIRMED",
        actorId: params.driverId,
        actorRole: "DRIVER",
        metadata: { otpVerified: true, gpsOnline: true },
      },
    });

    await tx.conversionOrder.update({
      where: { id: order.id },
      data: {
        status: "ACTIVE_REPAYMENT",
        repaymentStartDate: now,
        nextDebitDate: nextMonday,
        priorityPassCode,
      },
    });

    await tx.stateTransitionLog.create({
      data: {
        orderId: order.id,
        fromState: "DUAL_CONFIRMED",
        toState: "ACTIVE_REPAYMENT",
        actorId: null,
        actorRole: "SYSTEM",
        metadata: { priorityPassCode, totalWeeks: order.totalWeeks },
      },
    });

    await tx.repaymentSchedule.createMany({
      data: scheduleRows,
      skipDuplicates: true,
    });

    if (order.workshopId) {
      await tx.workshop.update({
        where: { id: order.workshopId },
        data: { totalJobs: { increment: 1 } },
      });
    }
  });

  await sendSmsAndEmail({
    toPhone: order.driver.phone,
    toEmail: order.driver.email,
    subject: `Vehicle Pickup Confirmed & Priority Pass Issued (${order.orderCode})`,
    message: `Dual confirmation complete! Your CNG Priority Pass is ${priorityPassCode}. Weekly debit of ₦${order.weeklyPaymentNgn.toLocaleString()} starts ${nextMonday.toDateString()}.`,
  });

  return prisma.conversionOrder.findUnique({
    where: { id: order.id },
    include: { repayments: { orderBy: { weekNumber: "asc" } }, workshop: true },
  });
}

function getNextMonday(from: Date): Date {
  const d = new Date(from);
  const day = d.getUTCDay();
  const diff = day === 1 ? 7 : (8 - day) % 7 || 7;
  d.setUTCDate(d.getUTCDate() + diff);
  d.setUTCHours(7, 0, 0, 0);
  return d;
}
