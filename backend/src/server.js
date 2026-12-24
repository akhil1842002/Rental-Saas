import mongoose from 'mongoose';
import { env } from './config/env.js';
import { connectDB } from './config/db.js';
import { buildApp } from './app.js';
import { runBookingRemindersJob, runPlatformBillRemindersJob } from './utils/notifications.js';
import { SubscriptionPlan } from './models/SubscriptionPlan.js';
import { AuditLog } from './models/AuditLog.js';

async function ensureFreeTrialPlanOnce() {
  const already = await AuditLog.findOne({ action: 'system.seed_free_trial' }).select('_id');
  if (already) return;
  const existingFree = await SubscriptionPlan.findOne({ monthlyPricePaise: 0 }).select('_id');
  if (!existingFree) {
    await SubscriptionPlan.create({
      name: 'Free Trial',
      slug: 'free-trial',
      monthlyPricePaise: 0,
      annualPricePaise: 0,
      trialDays: 14,
      limits: { maxEquipment: 10, maxAssets: 50, maxStaff: 2, maxBranches: 1 },
      features: ['14 Days Free Trial', 'Fast Phone Bookings', 'WhatsApp Bills', 'Tamil & English'],
      displayOrder: 0,
      isActive: true,
    });
  }
  await SubscriptionPlan.updateMany({ monthlyPricePaise: { $gt: 0 } }, { $set: { trialDays: 0 } });
  await AuditLog.create({
    scope: 'platform',
    actorId: new mongoose.Types.ObjectId('000000000000000000000000'),
    actorName: 'System',
    action: 'system.seed_free_trial',
    targetType: 'SubscriptionPlan',
    details: { seeded: true },
  });
}

async function start() {
  await connectDB();
  await ensureFreeTrialPlanOnce().catch((err) => console.error('Free trial init error:', err.message));
  const app = await buildApp();
  await app.listen({ port: env.port, host: '0.0.0.0' });
  console.log(`Rental SaaS API listening on http://localhost:${env.port}`);

  setTimeout(() => {
    runBookingRemindersJob().catch((err) => console.error('Reminder job error:', err.message));
    runPlatformBillRemindersJob().catch((err) => console.error('Platform bill reminder error:', err.message));
  }, 10000);
  setInterval(() => {
    runBookingRemindersJob().catch((err) => console.error('Reminder job error:', err.message));
    runPlatformBillRemindersJob().catch((err) => console.error('Platform bill reminder error:', err.message));
  }, 15 * 60 * 1000);

  const keepAliveBase = (process.env.KEEP_ALIVE_URL || process.env.RENDER_EXTERNAL_URL || '').replace(/\/+$/, '');
  if (keepAliveBase) {
    setInterval(() => {
      fetch(`${keepAliveBase}/health`).catch(() => {});
    }, 10 * 60 * 1000);
  }
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

