import { OrderStatus, UserRole } from "@prisma/client";
import { prisma } from "./prisma";
import { sendSmsAndEmail } from "./adapters/notifications";
import { verifyGpsTrackerPing } from "./adapters/gps";

const ALLOWED_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  PRE_SCREENING: ["PRE_APPROVED", "CANCELLED"],
  PRE_APPROVED: ["DEPOSIT_ESCROWED_BOOKED", "CANCELLED"],
  DEPOSIT_ESCROWED_BOOKED: ["BAY_CHECKED_IN", "REFUNDED_24H", "CANCELLED"],
  REFUNDED_24H: [],
  BAY_CHECKED_IN: ["IN_CONVERSION", "REFUNDED_24H"],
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
 * Step 2: Deposit Paid into Escrow Virtual Account (or Pay-at-Bay QR selected)
 * + Paystack Mandate active -> auto-book available 4.2★+ workshop bay -> send Job QR.
 */
export async function lockDepositAndBookWorkshopBay(params: {
  orderId: string;
  actorId: string;
  actorRole: UserRole;
  depositMethod: "ESCROW_VIRTUAL_ACCOUNT" | "PAY_AT_BAY_QR";
  mandateCode: string;
  authCode: string;
  bookedDate?: Date;
}) {
  const order = await prisma.conversionOrder.findUnique({
    where: { id: params.orderId },
    include: { driver: true },
  });
  if (!order) throw new Error("Order not found");
  if (!canTransition(order.status, "DEPOSIT_ESCROWED_BOOKED")) {
    throw new Error(
      `Invalid transition from ${order.status} to DEPOSIT_ESCROWED_BOOKED`
    );
  }
  if (!order.agreementSignedAt) {
    throw new Error("Hire-Purchase / Murabaha agreement must be signed first");
  }

  const config = await prisma.platformConfig.findUnique({
    where: { id: "default" },
  });
  const milestone1Pct = config?.milestone1Pct ?? 60;

  // Prioritize active workshops with rating >= 4.2 and available bay capacity
  const workshop =
    (await prisma.workshop.findFirst({
      where: { status: "ACTIVE", rating: { gte: 4.2 }, dailyBayCapacity: { gte: 1 } },
      orderBy: [{ rating: "desc" }, { totalJobs: "asc" }],
    })) ||
    (await prisma.workshop.findFirst({
      where: { status: "ACTIVE" },
      orderBy: { rating: "desc" },
    }));

  if (!workshop) {
    throw new Error("No active approved workshop available for booking");
  }

  const now = new Date();
  const sla24h = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const sla72h = new Date(now.getTime() + 72 * 60 * 60 * 1000);
  const bookedDate = params.bookedDate || new Date(now.getTime() + 18 * 60 * 60 * 1000);
  const jobToken = `JOB-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
  const pickupOtp = String(Math.floor(100000 + Math.random() * 900000));
  const escrowVirtualAccount =
    params.depositMethod === "ESCROW_VIRTUAL_ACCOUNT"
      ? `998${Math.floor(1000000 + Math.random() * 9000000)} (Paystack-Titan Escrow)`
      : `PAY-AT-BAY-QR-${jobToken}`;

  const updated = await prisma.conversionOrder.update({
    where: { id: order.id },
    data: {
      status: "DEPOSIT_ESCROWED_BOOKED",
      workshopId: workshop.id,
      depositMethod: params.depositMethod,
      escrowVirtualAccount,
      paystackMandateCode: params.mandateCode,
      paystackAuthCode: params.authCode,
      depositPaidAt: params.depositMethod === "ESCROW_VIRTUAL_ACCOUNT" ? now : null,
      escrowAmountNgn: order.financedAmountNgn,
      escrowStatus: "LOCKED",
      escrowLockedAt: now,
      milestone1Pct,
      sla24hDeadline: sla24h,
      sla72hDeadline: sla72h,
      bookedDate,
      jobToken,
      pickupOtp,
    },
    include: { workshop: true, driver: true },
  });

  await logTransition({
    orderId: order.id,
    fromState: order.status,
    toState: "DEPOSIT_ESCROWED_BOOKED",
    actorId: params.actorId,
    actorRole: params.actorRole,
    metadata: {
      workshopId: workshop.id,
      jobToken,
      depositMethod: params.depositMethod,
      milestone1Pct,
    },
  });

  await sendSmsAndEmail({
    toPhone: order.driver.phone,
    toEmail: order.driver.email,
    subject: `CNG Bay Booked: ${jobToken}`,
    message: `Escrow locked (${escrowVirtualAccount}). Bay booked at ${workshop.name} (${workshop.address}) for ${bookedDate.toDateString()}. Present Job Check-In QR (${jobToken}). Pickup OTP: ${pickupOtp}.`,
  });

  return updated;
}

/**
 * Step 3: Workshop scans Driver Job QR + logs mechanical/compression pre-check.
 * - If PASS: BAY_CHECKED_IN -> releases 50%-70% Milestone 1 upfront payout to workshop.
 * - If FAIL: REFUNDED_24H -> triggers automated 24h full deposit refund to driver.
 */
export async function processBayCheckIn(params: {
  orderId: string;
  workshopUserId: string;
  actorRole: UserRole;
  jobToken: string;
  mechanicalPreCheckPassed: boolean;
  notes: string;
}) {
  const order = await prisma.conversionOrder.findUnique({
    where: { id: params.orderId },
    include: { driver: true, workshop: true },
  });
  if (!order) throw new Error("Order not found");
  if (order.status !== "DEPOSIT_ESCROWED_BOOKED") {
    throw new Error(`Order must be DEPOSIT_ESCROWED_BOOKED (current: ${order.status})`);
  }
  if (!order.jobToken || order.jobToken !== params.jobToken.trim().toUpperCase()) {
    throw new Error("Invalid Job Check-In QR Token");
  }

  const now = new Date();

  if (!params.mechanicalPreCheckPassed) {
    const refunded = await prisma.conversionOrder.update({
      where: { id: order.id },
      data: {
        status: "REFUNDED_24H",
        escrowStatus: "REFUNDED",
        mechanicalPreCheckPassed: false,
        mechanicalPreCheckNotes: params.notes,
        refundedAt: now,
      },
    });

    await logTransition({
      orderId: order.id,
      fromState: order.status,
      toState: "REFUNDED_24H",
      actorId: params.workshopUserId,
      actorRole: params.actorRole,
      metadata: { reason: "Failed mechanical/compression pre-check", notes: params.notes },
    });

    await sendSmsAndEmail({
      toPhone: order.driver.phone,
      toEmail: order.driver.email,
      subject: `24h Deposit Refund Initiated (${order.orderCode})`,
      message: `Your vehicle did not pass the workshop mechanical pre-check (${params.notes}). Your full deposit of ₦${order.depositNgn.toLocaleString()} is queued for 24-hour refund.`,
    });

    return { order: refunded, milestone1ReleasedNgn: 0 };
  }

  const milestone1ReleasedNgn = Math.round(
    (order.escrowAmountNgn * order.milestone1Pct) / 100
  );

  const checkedIn = await prisma.conversionOrder.update({
    where: { id: order.id },
    data: {
      status: "BAY_CHECKED_IN",
      escrowStatus: "MILESTONE_1_RELEASED",
      mechanicalPreCheckPassed: true,
      mechanicalPreCheckNotes: params.notes,
      depositPaidAt: order.depositPaidAt || now,
      milestone1ReleasedNgn,
      milestone1ReleasedAt: now,
    },
  });

  await logTransition({
    orderId: order.id,
    fromState: order.status,
    toState: "BAY_CHECKED_IN",
    actorId: params.workshopUserId,
    actorRole: params.actorRole,
    metadata: {
      milestone1Pct: order.milestone1Pct,
      milestone1ReleasedNgn,
    },
  });

  return { order: checkedIn, milestone1ReleasedNgn };
}

/**
 * Step 4 -> 5: Dual confirmation by Driver (Pickup OTP) + system validation of
 * SON/NADDC serials & live GPS heartbeat -> Release Final 30%-50% Milestone 2 -> Start Day 0 Repayment.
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

  const gpsPing = await verifyGpsTrackerPing(order.gpsTrackerId);
  if (!gpsPing.online) {
    throw new Error(
      `GPS tracker ${order.gpsTrackerId} is offline. Cannot release final escrow.`
    );
  }

  const now = new Date();
  const milestone2ReleasedNgn = Math.max(
    0,
    order.escrowAmountNgn - order.milestone1ReleasedNgn
  );
  const priorityPassCode = `CNG-PASS-${order.orderCode}-${Math.random()
    .toString(36)
    .slice(2, 6)
    .toUpperCase()}`;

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
        milestone2ReleasedNgn,
        milestone2ReleasedAt: now,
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
        metadata: {
          otpVerified: true,
          gpsOnline: true,
          milestone2ReleasedNgn,
        },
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
    message: `Dual confirmation complete! Final escrow (₦${milestone2ReleasedNgn.toLocaleString()}) released. Your CNG Priority Pass is ${priorityPassCode}.`,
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
