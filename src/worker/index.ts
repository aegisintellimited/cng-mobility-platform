import { Worker } from "bullmq";
import IORedis from "ioredis";
import { PrismaClient } from "@prisma/client";
import { chargeWeeklyMandate } from "../lib/adapters/paystack";
import { sendSmsAndEmail } from "../lib/adapters/notifications";
import {
  getSlaMonitorQueue,
  getWeeklyDebitQueue,
  getWorkshopAuditQueue,
} from "../lib/queue";

const prisma = new PrismaClient();
const connection = new IORedis(
  process.env.REDIS_URL || "redis://localhost:6379",
  { maxRetriesPerRequest: null }
);

export async function runWeeklyDebitsSweep() {
  const now = new Date();
  const dueSchedules = await prisma.repaymentSchedule.findMany({
    where: {
      status: { in: ["PENDING", "FAILED"] },
      dueDate: { lte: now },
      order: {
        status: { in: ["ACTIVE_REPAYMENT", "ARREARS"] },
      },
    },
    include: {
      order: { include: { driver: true } },
    },
  });

  console.log(`[Worker:weekly-debits] Found ${dueSchedules.length} due installments`);

  for (const item of dueSchedules) {
    const { order } = item;
    if (!order.paystackAuthCode) continue;

    const debit = await chargeWeeklyMandate({
      email: order.driver.email,
      authCode: order.paystackAuthCode,
      amountNgn: item.amountNgn,
      orderCode: order.orderCode,
      weekNumber: item.weekNumber,
    });

    if (debit.success) {
      await prisma.repaymentSchedule.update({
        where: { id: item.id },
        data: {
          status: "PAID",
          paystackRef: debit.reference,
          paidAt: new Date(),
          failureReason: null,
        },
      });

      const newWeeksPaid = order.weeksPaid + 1;
      const isCompleted = newWeeksPaid >= order.totalWeeks;
      const lienCode = isCompleted
        ? `LIEN-REL-${order.orderCode}-${Date.now().toString().slice(-4)}`
        : null;

      await prisma.conversionOrder.update({
        where: { id: order.id },
        data: {
          weeksPaid: newWeeksPaid,
          missedWeeks: 0,
          daysPastDue: 0,
          status: isCompleted ? "COMPLETED" : "ACTIVE_REPAYMENT",
          ...(lienCode ? { lienReleaseCertCode: lienCode } : {}),
        },
      });

      if (isCompleted) {
        await sendSmsAndEmail({
          toPhone: order.driver.phone,
          toEmail: order.driver.email,
          subject: `Congratulations! CNG Loan Completed (${order.orderCode})`,
          message: `All ${order.totalWeeks} installments cleared! Your Lien Release & Title Handover Certificate is ${lienCode}.`,
        });
      }
    } else {
      await prisma.repaymentSchedule.update({
        where: { id: item.id },
        data: {
          status: "FAILED",
          paystackRef: debit.reference,
          failureReason: debit.failureReason,
        },
      });

      const newMissed = order.missedWeeks + 1;
      const newDpd = order.daysPastDue + 7;

      await prisma.conversionOrder.update({
        where: { id: order.id },
        data: {
          missedWeeks: newMissed,
          daysPastDue: newDpd,
          status: "ARREARS",
        },
      });

      if (newMissed >= 2) {
        await sendSmsAndEmail({
          toPhone: order.driver.phone,
          toEmail: order.driver.email,
          subject: `ARREARS ALERT: 2+ Missed Weeks (${order.orderCode})`,
          message: `Your account is ${newDpd} days past due. Clear arrears immediately to avoid remote GPS engine immobilization.`,
        });
      }
    }
  }
}

export async function runSlaMonitorSweep() {
  const now = new Date();
  const overdueOrders = await prisma.conversionOrder.findMany({
    where: {
      OR: [
        { status: "DEPOSIT_ESCROWED_BOOKED", sla24hDeadline: { lt: now } },
        { status: { in: ["BAY_CHECKED_IN", "IN_CONVERSION"] }, sla72hDeadline: { lt: now } },
      ],
    },
    include: { workshop: true },
  });

  for (const o of overdueOrders) {
    console.warn(
      `[Worker:sla-timers] SLA Breach on ${o.orderCode} (${o.status}) at workshop ${o.workshop?.name ?? "N/A"}`
    );
  }
}

export async function runWorkshopAuditAlerts() {
  const in14Days = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
  const dueWorkshops = await prisma.workshop.findMany({
    where: {
      status: "ACTIVE",
      nextAuditDate: { lte: in14Days },
    },
  });

  for (const ws of dueWorkshops) {
    await sendSmsAndEmail({
      toPhone: ws.phone,
      toEmail: ws.email,
      subject: `Quarterly Physical Audit Due Soon — ${ws.name}`,
      message: `Reminder: Your quarterly SON/NADDC quality audit is scheduled by ${ws.nextAuditDate.toDateString()}.`,
    });
  }
}

async function startWorker() {
  console.log("Starting CNG Mobility BullMQ Worker...");

  // Register repeatable schedules using BullMQ v6 Job Schedulers
  const weeklyQueue = getWeeklyDebitQueue();
  await weeklyQueue.upsertJobScheduler(
    "monday-debit-sweep",
    { pattern: "0 7 * * 1" },
    { name: "monday-debit-sweep", data: {} }
  );

  const slaQueue = getSlaMonitorQueue();
  await slaQueue.upsertJobScheduler(
    "hourly-sla-check",
    { pattern: "0 * * * *" },
    { name: "hourly-sla-check", data: {} }
  );

  const auditQueue = getWorkshopAuditQueue();
  await auditQueue.upsertJobScheduler(
    "daily-audit-alert",
    { pattern: "0 8 * * *" },
    { name: "daily-audit-alert", data: {} }
  );

  new Worker(
    "weekly-debits",
    async () => {
      await runWeeklyDebitsSweep();
    },
    { connection }
  );

  new Worker(
    "sla-timers",
    async () => {
      await runSlaMonitorSweep();
    },
    { connection }
  );

  new Worker(
    "workshop-audits",
    async () => {
      await runWorkshopAuditAlerts();
    },
    { connection }
  );
}

if (require.main === module) {
  startWorker().catch((err) => {
    console.error("Worker fatal error:", err);
    process.exit(1);
  });
}
