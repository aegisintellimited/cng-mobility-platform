import { Queue } from "bullmq";
import IORedis from "ioredis";

const globalForQueue = globalThis as unknown as {
  redisConn?: IORedis;
  weeklyDebitQueue?: Queue;
  slaMonitorQueue?: Queue;
  workshopAuditQueue?: Queue;
};

export function getRedisConnection(): IORedis {
  if (!globalForQueue.redisConn) {
    globalForQueue.redisConn = new IORedis(
      process.env.REDIS_URL || "redis://localhost:6379",
      {
        maxRetriesPerRequest: null,
        lazyConnect: true,
      }
    );
  }
  return globalForQueue.redisConn;
}

export function getWeeklyDebitQueue(): Queue {
  if (!globalForQueue.weeklyDebitQueue) {
    globalForQueue.weeklyDebitQueue = new Queue("weekly-debits", {
      connection: getRedisConnection(),
    });
  }
  return globalForQueue.weeklyDebitQueue;
}

export function getSlaMonitorQueue(): Queue {
  if (!globalForQueue.slaMonitorQueue) {
    globalForQueue.slaMonitorQueue = new Queue("sla-timers", {
      connection: getRedisConnection(),
    });
  }
  return globalForQueue.slaMonitorQueue;
}

export function getWorkshopAuditQueue(): Queue {
  if (!globalForQueue.workshopAuditQueue) {
    globalForQueue.workshopAuditQueue = new Queue("workshop-audits", {
      connection: getRedisConnection(),
    });
  }
  return globalForQueue.workshopAuditQueue;
}
