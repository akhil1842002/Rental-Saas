import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { env } from '../src/config/env.js';
import { User } from '../src/models/User.js';
import { Business } from '../src/models/Business.js';
import { BusinessMember } from '../src/models/BusinessMember.js';
import { Subscription } from '../src/models/Subscription.js';
import { Booking } from '../src/models/Booking.js';
import { Customer } from '../src/models/Customer.js';
import { Equipment } from '../src/models/Equipment.js';
import { EquipmentAsset } from '../src/models/EquipmentAsset.js';
import { Invoice } from '../src/models/Invoice.js';
import { Payment } from '../src/models/Payment.js';
import { MaintenanceRecord } from '../src/models/MaintenanceRecord.js';
import { Expense } from '../src/models/Expense.js';
import { StaffSalary } from '../src/models/StaffSalary.js';
import { Counter } from '../src/models/Counter.js';
import { AuditLog } from '../src/models/AuditLog.js';
import { Notification } from '../src/models/Notification.js';
import { nextSequenceNumber } from '../src/utils/counters.js';
import {
  assertPlanFeature,
  getPlanFeaturesForSlug,
  getSubscriptionFeatures,
} from '../src/utils/planLimits.js';

process.env.NODE_ENV = 'test';
const { buildApp } = await import('../src/app.js');

function makeOwnerContext(t) {
  const userId = new mongoose.Types.ObjectId();
  const businessId = new mongoose.Types.ObjectId();
  const user = {
    _id: userId,
    name: 'Test Owner',
    phone: '9876543210',
    email: 'owner@test.com',
    userType: 'business_owner',
    status: 'active',
    preferredLanguage: 'en',
    save: async () => {},
  };
  const business = {
    _id: businessId,
    name: 'Test Rentals',
    ownerId: userId,
    status: 'active',
    settings: {
      bookingPrefix: 'BK',
      invoicePrefix: 'INV',
      toObject: () => ({ bookingPrefix: 'BK', invoicePrefix: 'INV' }),
    },
  };
  const membership = {
    _id: new mongoose.Types.ObjectId(),
    businessId,
    userId,
    isOwner: true,
    canLogin: true,
    status: 'active',
    roleIds: [],
  };
  const token = jwt.sign({ sub: String(userId), userType: 'business_owner' }, env.jwtSecret, {
    expiresIn: '1h',
  });

  t.mock.method(User, 'findById', () => ({ select: async () => user }));
  t.mock.method(BusinessMember, 'findOne', async () => membership);
  t.mock.method(Business, 'findById', async () => business);

  return {
    userId,
    businessId,
    user,
    business,
    membership,
    headers: { authorization: `Bearer ${token}`, 'x-business-id': String(businessId) },
  };
}

function mockPlanSub(t, slug, status = 'active', renewalDate = new Date(Date.now() + 86400000)) {
  return t.mock.method(Subscription, 'findOne', () => ({
    populate: async () => ({
      status,
      renewalDate,
      planId: slug ? { slug } : {},
      save: async () => {},
    }),
  }));
}

test('getPlanFeaturesForSlug and assertPlanFeature enforce Starter, Business, Professional, and Free Trial gates', async (t) => {
  const starter = getPlanFeaturesForSlug('starter');
  assert.equal(starter.attendance, false);
  assert.equal(starter.reports, false);
  assert.equal(starter.bulkImport, false);
  assert.equal(starter.maintenance, false);

  const business = getPlanFeaturesForSlug('business');
  assert.equal(business.attendance, true);
  assert.equal(business.salaries, true);
  assert.equal(business.expenses, true);
  assert.equal(business.maintenance, true);
  assert.equal(business.roles, true);
  assert.equal(business.branches, true);
  assert.equal(business.netProfit, true);
  assert.equal(business.reports, false);
  assert.equal(business.bulkImport, false);

  const pro = getPlanFeaturesForSlug('professional');
  const trial = getPlanFeaturesForSlug('free-trial');
  assert.ok(Object.values(pro).every(Boolean));
  assert.ok(Object.values(trial).every(Boolean));
  assert.deepEqual(getSubscriptionFeatures(null), trial);

  const businessId = new mongoose.Types.ObjectId();

  // Starter blocked from attendance, reports, bulkImport
  const subMock = mockPlanSub(t, 'starter');
  for (const [feature, label, minPlan] of [
    ['attendance', 'Staff attendance', 'Business'],
    ['reports', 'Advanced reports', 'Professional'],
    ['bulkImport', 'CSV bulk import', 'Professional'],
  ]) {
    await assert.rejects(
      () => assertPlanFeature({ businessId, feature, label }),
      (err) =>
        err.statusCode === 403 &&
        err.code === 'PLAN_FEATURE_LOCKED' &&
        err.message.includes(minPlan)
    );
  }

  // Business allows attendance, blocks reports and bulkImport
  subMock.mock.mockImplementation(() => ({
    populate: async () => ({
      status: 'active',
      renewalDate: new Date(Date.now() + 86400000),
      planId: { slug: 'business' },
      save: async () => {},
    }),
  }));
  await assert.doesNotReject(() =>
    assertPlanFeature({ businessId, feature: 'attendance', label: 'Staff attendance' })
  );
  await assert.rejects(
    () => assertPlanFeature({ businessId, feature: 'reports', label: 'Advanced reports' }),
    (err) => err.statusCode === 403 && err.code === 'PLAN_FEATURE_LOCKED'
  );
  await assert.rejects(
    () => assertPlanFeature({ businessId, feature: 'bulkImport', label: 'CSV bulk import' }),
    (err) => err.statusCode === 403 && err.code === 'PLAN_FEATURE_LOCKED'
  );

  // Professional and free-trial allow all
  for (const slug of ['professional', 'free-trial']) {
    subMock.mock.mockImplementation(() => ({
      populate: async () => ({
        status: 'active',
        renewalDate: new Date(Date.now() + 86400000),
        planId: { slug },
        save: async () => {},
      }),
    }));
    for (const feature of Object.keys(pro)) {
      await assert.doesNotReject(() =>
        assertPlanFeature({ businessId, feature, label: feature })
      );
    }
  }

  // Route-level smoke check: starter blocked on GET /attendance, GET /reports/summary, POST /equipment/bulk-import
  const app = await buildApp();
  t.after(() => app.close());
  const ctx = makeOwnerContext(t);
  subMock.mock.mockImplementation(() => ({
    populate: async () => ({
      status: 'active',
      renewalDate: new Date(Date.now() + 86400000),
      planId: { slug: 'starter' },
      save: async () => {},
    }),
  }));
  const attRes = await app.inject({ method: 'GET', url: '/api/v1/attendance?date=2026-12-30', headers: ctx.headers });
  assert.equal(attRes.statusCode, 403);
  assert.equal(attRes.json().code, 'PLAN_FEATURE_LOCKED');

  const repRes = await app.inject({ method: 'GET', url: '/api/v1/reports/summary?period=month', headers: ctx.headers });
  assert.equal(repRes.statusCode, 403);
  assert.equal(repRes.json().code, 'PLAN_FEATURE_LOCKED');

  const impRes = await app.inject({
    method: 'POST',
    url: '/api/v1/equipment/bulk-import',
    headers: ctx.headers,
    payload: { categorySlug: 'construction-equipment', csvText: '' },
  });
  assert.equal(impRes.statusCode, 403);
  assert.equal(impRes.json().code, 'PLAN_FEATURE_LOCKED');
});

test('POST /bookings/:id/cancel refunds deposit and advance (rental_refund) and reports net -rental_refund', async (t) => {
  const app = await buildApp();
  t.after(() => app.close());
  const ctx = makeOwnerContext(t);
  const bookingId = new mongoose.Types.ObjectId();
  const invoiceId = new mongoose.Types.ObjectId();
  const customerId = new mongoose.Types.ObjectId();
  const assetId = new mongoose.Types.ObjectId();

  const fakeBooking = {
    _id: bookingId,
    businessId: ctx.businessId,
    customerId,
    status: 'confirmed',
    items: [{ equipmentId: new mongoose.Types.ObjectId(), assetId, quantity: 1, returnedQuantity: 0 }],
    pricing: {
      securityDepositPaise: 50000,
      paidAmountPaise: 30000,
      balancePaise: 70000,
    },
    returnInfo: { depositDeductedPaise: 10000 },
    save: async () => {},
  };
  const createdPayments = [];
  let invoiceUpdate = null;

  t.mock.method(Booking, 'findOne', async () => fakeBooking);
  t.mock.method(Booking, 'find', () => ({ select: () => ({ lean: async () => [] }) }));
  t.mock.method(EquipmentAsset, 'updateOne', async () => {});
  t.mock.method(Invoice, 'findOne', async () => ({ _id: invoiceId }));
  t.mock.method(Invoice, 'updateOne', async (_f, upd) => {
    invoiceUpdate = upd.$set;
  });
  t.mock.method(Customer, 'updateOne', async () => {});
  t.mock.method(Payment, 'find', (filter) => ({
    select: async () => {
      if (filter.paymentType === 'deposit_refund') return [{ amountPaise: 5000 }];
      if (filter.paymentType === 'rental_refund') return [{ amountPaise: 5000 }];
      return [];
    },
  }));
  t.mock.method(Payment, 'create', async (doc) => {
    createdPayments.push(doc);
    return doc;
  });

  const cancelRes = await app.inject({
    method: 'POST',
    url: `/api/v1/bookings/${bookingId}/cancel`,
    headers: ctx.headers,
    payload: { refundDeposit: true, refundAdvance: true, refundMethod: 'upi' },
  });
  assert.equal(cancelRes.statusCode, 200);
  const cancelBody = cancelRes.json();
  // Remaining deposit: 50000 - 10000 - 5000 = 35000
  // paidAmountPaise (30000) is already decremented on prior rental_refunds, so remaining advance is 30000
  assert.equal(cancelBody.refundedDepositPaise, 35000);
  assert.equal(cancelBody.refundedAdvancePaise, 30000);
  assert.equal(fakeBooking.pricing.paidAmountPaise, 0);
  assert.equal(fakeBooking.pricing.balancePaise, 0);
  assert.equal(invoiceUpdate.status, 'cancelled');
  assert.equal(invoiceUpdate.paidPaise, 0);
  assert.equal(createdPayments.length, 2);
  assert.equal(createdPayments[0].paymentType, 'deposit_refund');
  assert.equal(createdPayments[0].amountPaise, 35000);
  assert.equal(createdPayments[0].method, 'upi');
  assert.equal(createdPayments[1].paymentType, 'rental_refund');
  assert.equal(createdPayments[1].amountPaise, 30000);
  assert.equal(createdPayments[1].method, 'upi');

  // Verify Payment enum accepts rental_refund
  const sampleRefund = new Payment({
    businessId: ctx.businessId,
    bookingId,
    customerId,
    amountPaise: 25000,
    paymentType: 'rental_refund',
    method: 'upi',
  });
  assert.equal(sampleRefund.validateSync(), undefined);

  // Verify reports.routes.js nets rental_refund negatively
  t.mock.restoreAll();
  const ctx2 = makeOwnerContext(t);
  const today = new Date();
  mockPlanSub(t, 'professional');
  t.mock.method(Booking, 'find', () => ({ select: async () => [] }));
  t.mock.method(Payment, 'find', () => ({
    select: async () => [
      { amountPaise: 100000, method: 'upi', paymentType: 'rental', paidAt: today },
      { amountPaise: 25000, method: 'upi', paymentType: 'rental_refund', paidAt: today },
      { amountPaise: 35000, method: 'upi', paymentType: 'deposit_refund', paidAt: today },
    ],
  }));
  t.mock.method(Equipment, 'find', () => ({ select: async () => [] }));
  t.mock.method(Customer, 'find', () => ({ sort: () => ({ limit: () => ({ select: async () => [] }) }) }));
  t.mock.method(MaintenanceRecord, 'find', () => ({ select: async () => [] }));
  t.mock.method(StaffSalary, 'find', () => ({ select: async () => [] }));
  t.mock.method(Expense, 'find', () => ({ select: async () => [] }));

  const repRes = await app.inject({
    method: 'GET',
    url: '/api/v1/reports/summary?period=month',
    headers: ctx2.headers,
  });
  assert.equal(repRes.statusCode, 200);
  const rep = repRes.json();
  assert.equal(rep.summary.collectedPaise, 75000);
  assert.equal(rep.paymentMethods.upi, 75000);
  assert.equal(rep.summary.netProfitPaise, 75000);
  assert.equal(rep.periodBreakdown[0].collectedPaise, 75000);
  assert.equal(rep.periodBreakdown[0].netPaise, 75000);
});

test('nextSequenceNumber generates strictly unique sequential numbers under concurrency', async (t) => {
  const store = new Map();
  let seedCalls = 0;

  t.mock.method(Counter, 'findOne', async ({ _id }) => (store.has(_id) ? { _id, seq: store.get(_id) } : null));
  t.mock.method(Counter, 'updateOne', async ({ _id }, update) => {
    if (!store.has(_id) && update?.$setOnInsert?.seq !== undefined) {
      store.set(_id, update.$setOnInsert.seq);
    }
  });
  t.mock.method(Counter, 'findOneAndUpdate', async ({ _id }, update) => {
    // Yield microtask to interleave concurrent callers
    await Promise.resolve();
    const cur = store.get(_id) ?? 1000;
    const next = cur + (update?.$inc?.seq || 0);
    store.set(_id, next);
    return { _id, seq: next };
  });

  const results = await Promise.all(
    Array.from({ length: 10 }, () =>
      nextSequenceNumber({
        key: 'booking:biz-test',
        seedCountFn: async () => {
          seedCalls += 1;
          return 4;
        },
      })
    )
  );
  const unique = new Set(results);
  assert.equal(unique.size, 10);
  assert.deepEqual([...results].sort((a, b) => a - b), [1005, 1006, 1007, 1008, 1009, 1010, 1011, 1012, 1013, 1014]);
  assert.ok(seedCalls >= 1);

  const prevSeedCalls = seedCalls;
  const nextOne = await nextSequenceNumber({
    key: 'booking:biz-test',
    seedCountFn: async () => {
      seedCalls += 1;
      return 999;
    },
  });
  assert.equal(nextOne, 1015);
  assert.equal(seedCalls, prevSeedCalls);
});

test('CastError returns 400 INVALID_ID', async (t) => {
  const app = await buildApp();
  t.after(() => app.close());
  const ctx = makeOwnerContext(t);

  const castErr = new Error('Cast to ObjectId failed');
  castErr.name = 'CastError';
  t.mock.method(Booking, 'findOne', () => ({
    populate: () => ({
      populate: async () => {
        throw castErr;
      },
    }),
  }));

  const res = await app.inject({
    method: 'GET',
    url: '/api/v1/bookings/not-an-object-id',
    headers: ctx.headers,
  });
  assert.equal(res.statusCode, 400);
  assert.equal(res.json().code, 'INVALID_ID');
});

test('POST /bookings/:id/return applies independent itemHours to multiple hourly machines', async (t) => {
  const app = await buildApp();
  t.after(() => app.close());
  const ctx = makeOwnerContext(t);
  const eqId = new mongoose.Types.ObjectId();
  const asset1 = new mongoose.Types.ObjectId();
  const asset2 = new mongoose.Types.ObjectId();
  const bookingId = new mongoose.Types.ObjectId();

  const fakeBooking = {
    _id: bookingId,
    businessId: ctx.businessId,
    customerId: new mongoose.Types.ObjectId(),
    status: 'active',
    items: [
      { equipmentId: eqId, equipmentName: 'JCB', assetId: asset1, assetCode: 'JCB-01', quantity: 1, returnedQuantity: 0, rentalUnit: 'hour', duration: 2, unitRatePaise: 100000, lineTotalPaise: 200000 },
      { equipmentId: eqId, equipmentName: 'JCB', assetId: asset2, assetCode: 'JCB-02', quantity: 1, returnedQuantity: 0, rentalUnit: 'hour', duration: 2, unitRatePaise: 100000, lineTotalPaise: 200000 },
    ],
    pricing: {
      rentalSubtotalPaise: 400000,
      deliveryChargePaise: 0,
      operatorChargePaise: 0,
      discountPaise: 0,
      taxPaise: 0,
      extraChargesPaise: 0,
      totalAmountPaise: 400000,
      securityDepositPaise: 0,
      paidAmountPaise: 0,
      balancePaise: 400000,
    },
    dispatchInfo: {},
    partialReturns: [],
    save: async () => {},
  };

  t.mock.method(Booking, 'findOne', async () => fakeBooking);
  t.mock.method(EquipmentAsset, 'updateOne', async () => {});
  t.mock.method(Customer, 'updateOne', async () => {});
  t.mock.method(Invoice, 'findOne', async () => null);

  const res = await app.inject({
    method: 'POST',
    url: `/api/v1/bookings/${bookingId}/return`,
    headers: ctx.headers,
    payload: {
      condition: 'good',
      itemHours: [
        { equipmentId: String(eqId), assetId: String(asset1), hours: 3.5 },
        { equipmentId: String(eqId), assetId: String(asset2), hours: 7 },
      ],
    },
  });
  assert.equal(res.statusCode, 200);
  assert.equal(fakeBooking.status, 'completed');
  assert.equal(fakeBooking.items[0].duration, 3.5);
  assert.equal(fakeBooking.items[0].lineTotalPaise, 350000);
  assert.equal(fakeBooking.items[1].duration, 7);
  assert.equal(fakeBooking.items[1].lineTotalPaise, 700000);
  assert.equal(fakeBooking.pricing.rentalSubtotalPaise, 1050000);
  assert.equal(fakeBooking.pricing.totalAmountPaise, 1050000);
  assert.equal(fakeBooking.pricing.balancePaise, 1050000);
});

test('User schema declares partial unique index on non-empty email strings', () => {
  const emailPath = User.schema.path('email');
  assert.equal(emailPath.options.sparse, undefined);
  const indexes = User.schema.indexes();
  const emailIdx = indexes.find(([fields]) => fields.email === 1);
  assert.ok(emailIdx);
  assert.equal(emailIdx[1].unique, true);
  assert.deepEqual(emailIdx[1].partialFilterExpression, {
    email: { $type: 'string', $gt: '' },
  });
});

test('PATCH /business/settings records audit log and security_alert notification on owner phone change', async (t) => {
  const app = await buildApp();
  t.after(() => app.close());
  const ctx = makeOwnerContext(t);

  let auditDoc = null;
  let notifDoc = null;
  t.mock.method(User, 'findOne', async () => null);
  t.mock.method(Business, 'findByIdAndUpdate', async (_id, upd) => ({
    ...ctx.business,
    ...upd.$set,
  }));
  t.mock.method(User, 'findByIdAndUpdate', () => ({
    select: async () => ({ ...ctx.user, phone: '9988776655' }),
  }));
  t.mock.method(AuditLog, 'create', async (doc) => {
    auditDoc = doc;
    return doc;
  });
  t.mock.method(Notification, 'create', async (doc) => {
    notifDoc = doc;
    return doc;
  });
  t.mock.method(BusinessMember, 'find', () => ({
    select: async () => [],
  }));

  const res = await app.inject({
    method: 'PATCH',
    url: '/api/v1/business/settings',
    headers: ctx.headers,
    payload: { phone: '9988776655' },
  });
  assert.equal(res.statusCode, 200);
  assert.ok(auditDoc);
  assert.equal(auditDoc.action, 'owner.phone_changed');
  assert.deepEqual(auditDoc.details, { oldPhone: '9876543210', newPhone: '9988776655' });
  assert.ok(notifDoc);
  assert.equal(notifDoc.type, 'security_alert');
  assert.equal(notifDoc.title, 'Registered Phone Number Updated');
  assert.match(notifDoc.body, /9876543210.*9988776655/);
});

test('POST /auth/forgot-password returns 503 SMS_OTP_UNAVAILABLE in production without SMS provider', async (t) => {
  const app = await buildApp();
  t.after(() => app.close());

  const prevEnv = process.env.NODE_ENV;
  const prevAllow = process.env.ALLOW_DEMO_OTP;
  const savedKeys = {
    TWOFACTOR_API_KEY: process.env.TWOFACTOR_API_KEY,
    FAST2SMS_API_KEY: process.env.FAST2SMS_API_KEY,
    MSG91_AUTH_KEY: process.env.MSG91_AUTH_KEY,
    MSG91_TEMPLATE_ID: process.env.MSG91_TEMPLATE_ID,
    TWILIO_SMS_FROM: process.env.TWILIO_SMS_FROM,
  };
  process.env.NODE_ENV = 'production';
  delete process.env.ALLOW_DEMO_OTP;
  for (const k of Object.keys(savedKeys)) delete process.env[k];
  t.after(() => {
    process.env.NODE_ENV = prevEnv;
    if (prevAllow !== undefined) process.env.ALLOW_DEMO_OTP = prevAllow;
    else delete process.env.ALLOW_DEMO_OTP;
    for (const [k, v] of Object.entries(savedKeys)) {
      if (v !== undefined) process.env[k] = v;
      else delete process.env[k];
    }
  });

  t.mock.method(User, 'findOne', async () => ({
    _id: new mongoose.Types.ObjectId(),
    phone: '9876543210',
    email: 'admin@test.com',
    save: async () => {
      throw new Error('Must not mutate resetOtp when SMS is unavailable');
    },
  }));
  const { OtpUsageLog } = await import('../src/models/OtpUsageLog.js');
  t.mock.method(OtpUsageLog, 'findOne', () => ({
    sort: () => ({ lean: async () => null }),
  }));
  t.mock.method(OtpUsageLog, 'countDocuments', async () => 0);

  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/forgot-password',
    payload: { phoneOrEmail: 'admin@test.com' },
  });
  assert.equal(res.statusCode, 503);
  assert.equal(res.json().code, 'SMS_OTP_UNAVAILABLE');
});
