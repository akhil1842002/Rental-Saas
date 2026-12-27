import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { TENANT_PERMISSIONS } from '../src/constants/permissions.js';
import { Customer } from '../src/models/Customer.js';
import { StaffAttendance } from '../src/models/StaffAttendance.js';
import { OtpCode } from '../src/models/OtpCode.js';
import { SubscriptionPlan } from '../src/models/SubscriptionPlan.js';
import { Subscription } from '../src/models/Subscription.js';

test('TENANT_PERMISSIONS includes attendance and booking edit permissions', () => {
  assert.ok(TENANT_PERMISSIONS.includes('attendance.view'));
  assert.ok(TENANT_PERMISSIONS.includes('attendance.manage'));
  assert.ok(TENANT_PERMISSIONS.includes('bookings.edit'));
  assert.ok(TENANT_PERMISSIONS.includes('bookings.create'));
});

test('Customer defaults isWhatsappNumber to true and allows false', () => {
  const bizId = new mongoose.Types.ObjectId();
  const cDefault = new Customer({ businessId: bizId, name: 'Walk-in' });
  assert.equal(cDefault.validateSync(), undefined);
  assert.equal(cDefault.isWhatsappNumber, true);

  const cNoWa = new Customer({
    businessId: bizId,
    name: 'SMS Only Customer',
    phone: '9876543210',
    isWhatsappNumber: false,
  });
  assert.equal(cNoWa.validateSync(), undefined);
  assert.equal(cNoWa.isWhatsappNumber, false);
});

test('StaffAttendance accepts present, half_day, absent and rejects invalid status', () => {
  const base = {
    businessId: new mongoose.Types.ObjectId(),
    staffId: new mongoose.Types.ObjectId(),
    date: '2026-12-27',
  };
  for (const status of ['present', 'half_day', 'absent']) {
    const doc = new StaffAttendance({ ...base, status });
    assert.equal(doc.validateSync(), undefined, `status ${status} should be valid`);
  }
  const bad = new StaffAttendance({ ...base, status: 'leave' });
  assert.ok(bad.validateSync()?.errors?.status);
});

test('OtpCode supports phone_change purpose with sms channel', () => {
  const otp = new OtpCode({
    phone: '9876543210',
    purpose: 'phone_change',
    channel: 'sms',
    codeHash: 'abc123',
    expiresAt: new Date(Date.now() + 600000),
  });
  assert.equal(otp.validateSync(), undefined);
  assert.equal(otp.purpose, 'phone_change');
  assert.equal(otp.channel, 'sms');
});

test('SubscriptionPlan and Subscription preserve maxAssets (Serialized Units) limit', () => {
  const plan = new SubscriptionPlan({
    name: 'Starter',
    slug: 'starter',
    monthlyPricePaise: 19900,
    annualPricePaise: 199900,
    trialDays: 0,
    limits: { maxEquipment: 10, maxAssets: 25, maxStaff: 1, maxBranches: 1 },
  });
  assert.equal(plan.validateSync(), undefined);
  assert.equal(plan.limits.maxAssets, 25);

  const sub = new Subscription({
    businessId: new mongoose.Types.ObjectId(),
    planId: plan._id,
    billingCycle: 'monthly',
    status: 'active',
    startDate: new Date(),
    renewalDate: new Date(Date.now() + 86400000 * 30),
    amountPaise: 19900,
    entitlements: { maxEquipment: 10, maxAssets: 25, maxStaff: 1, maxBranches: 1 },
  });
  assert.equal(sub.validateSync(), undefined);
  assert.equal(sub.entitlements.maxAssets, 25);
});

