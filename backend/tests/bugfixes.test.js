import crypto from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { env } from '../src/config/env.js';
import { User } from '../src/models/User.js';
import { Business } from '../src/models/Business.js';
import { BusinessMember } from '../src/models/BusinessMember.js';
import { Subscription } from '../src/models/Subscription.js';
import { SubscriptionPlan } from '../src/models/SubscriptionPlan.js';
import { SubscriptionPayment } from '../src/models/SubscriptionPayment.js';
import { OtpUsageLog } from '../src/models/OtpUsageLog.js';
import { Category } from '../src/models/Category.js';
import { Branch } from '../src/models/Branch.js';
import { Equipment } from '../src/models/Equipment.js';
import { EquipmentAsset } from '../src/models/EquipmentAsset.js';
import { Booking } from '../src/models/Booking.js';
import { Customer } from '../src/models/Customer.js';
import { Invoice } from '../src/models/Invoice.js';
import { Payment } from '../src/models/Payment.js';
import { MaintenanceRecord } from '../src/models/MaintenanceRecord.js';
import { Expense } from '../src/models/Expense.js';
import { StaffSalary } from '../src/models/StaffSalary.js';
import { bulkImportEquipment } from '../src/utils/equipmentImport.js';
import { sendOtpMessage } from '../src/utils/messaging.js';
import { assertPlanLimit } from '../src/utils/planLimits.js';
import { checkAvailability } from '../src/utils/availability.js';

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
    settings: { bookingPrefix: 'BK', invoicePrefix: 'INV' },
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

test('OtpUsageLog accepts phone_change and demo OTP logs zero cost', async (t) => {
  const log = new OtpUsageLog({
    phone: '9876543210',
    channel: 'sms',
    purpose: 'phone_change',
    provider: 'demo',
    status: 'sent',
    estimatedCostPaise: 0,
  });
  assert.equal(log.validateSync(), undefined);

  let created = null;
  t.mock.method(OtpUsageLog, 'create', async (doc) => {
    created = doc;
    return doc;
  });
  const savedKeys = {
    TWOFACTOR_API_KEY: process.env.TWOFACTOR_API_KEY,
    FAST2SMS_API_KEY: process.env.FAST2SMS_API_KEY,
    MSG91_AUTH_KEY: process.env.MSG91_AUTH_KEY,
    TWILIO_SMS_FROM: process.env.TWILIO_SMS_FROM,
  };
  delete process.env.TWOFACTOR_API_KEY;
  delete process.env.FAST2SMS_API_KEY;
  delete process.env.MSG91_AUTH_KEY;
  delete process.env.TWILIO_SMS_FROM;
  t.after(() => {
    for (const [k, v] of Object.entries(savedKeys)) {
      if (v !== undefined) process.env[k] = v;
    }
  });

  const res = await sendOtpMessage({
    phone: '9876543210',
    otp: '123456',
    channel: 'sms',
    purpose: 'phone_change',
  });
  assert.equal(res.provider, 'demo');
  assert.equal(created.purpose, 'phone_change');
  assert.equal(created.estimatedCostPaise, 0);
});

test('SubscriptionPayment declares partial unique indexes on payment and refund IDs', () => {
  const indexes = SubscriptionPayment.schema.indexes();
  const payIdx = indexes.find(([fields]) => fields.razorpayPaymentId === 1);
  const refIdx = indexes.find(([fields]) => fields.razorpayRefundId === 1);
  assert.ok(payIdx);
  assert.equal(payIdx[1].unique, true);
  assert.deepEqual(payIdx[1].partialFilterExpression, {
    transactionType: 'payment',
    razorpayPaymentId: { $type: 'string', $gt: '' },
  });
  assert.ok(refIdx);
  assert.equal(refIdx[1].unique, true);
  assert.deepEqual(refIdx[1].partialFilterExpression, {
    transactionType: 'refund',
    razorpayRefundId: { $type: 'string', $gt: '' },
  });
});

test('User model and PATCH /users/me/language support Malayalam (ml)', async (t) => {
  const userDoc = new User({
    name: 'ML Owner',
    phone: '9876543210',
    passwordHash: 'hash',
    preferredLanguage: 'ml',
  });
  assert.equal(userDoc.validateSync(), undefined);

  const app = await buildApp();
  t.after(() => app.close());
  const ctx = makeOwnerContext(t);
  const res = await app.inject({
    method: 'PATCH',
    url: '/api/v1/users/me/language',
    headers: ctx.headers,
    payload: { language: 'ml' },
  });
  assert.equal(res.statusCode, 200);
  assert.equal(res.json().preferredLanguage, 'ml');
  assert.equal(ctx.user.preferredLanguage, 'ml');
});

test('Trial bypass is rejected on paid plans in create-order and register, and no orphan user is created on bad payment', async (t) => {
  const app = await buildApp();
  t.after(() => app.close());

  const prevKey = process.env.RAZORPAY_KEY_ID;
  const prevSec = process.env.RAZORPAY_KEY_SECRET;
  const prevEnv = process.env.NODE_ENV;
  delete process.env.RAZORPAY_KEY_ID;
  delete process.env.RAZORPAY_KEY_SECRET;
  t.after(() => {
    if (prevKey !== undefined) process.env.RAZORPAY_KEY_ID = prevKey;
    else delete process.env.RAZORPAY_KEY_ID;
    if (prevSec !== undefined) process.env.RAZORPAY_KEY_SECRET = prevSec;
    else delete process.env.RAZORPAY_KEY_SECRET;
    process.env.NODE_ENV = prevEnv;
  });

  const paidPlanId = new mongoose.Types.ObjectId();
  t.mock.method(User, 'findOne', async () => null);
  t.mock.method(SubscriptionPlan, 'findById', async () => ({
    _id: paidPlanId,
    name: 'Pro',
    isActive: true,
    monthlyPricePaise: 49900,
    annualPricePaise: 499900,
    trialDays: 14,
    limits: { maxEquipment: 50, maxAssets: 100, maxStaff: 5, maxBranches: 2 },
  }));

  const orderRes = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/register/create-order',
    payload: { planId: String(paidPlanId), billingCycle: 'trial', phone: '9876543210' },
  });
  assert.equal(orderRes.statusCode, 200);
  assert.equal(orderRes.json().amountPaise, 49900);
  assert.equal(orderRes.json().billingCycle, 'monthly');
  assert.equal(orderRes.json().mode, 'demo');

  // Production fails closed with 503 when Razorpay keys are missing
  process.env.NODE_ENV = 'production';
  const prodOrderRes = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/register/create-order',
    payload: { planId: String(paidPlanId), billingCycle: 'trial', phone: '9876543210' },
  });
  assert.equal(prodOrderRes.statusCode, 503);
  assert.equal(prodOrderRes.json().code, 'SERVICE_UNAVAILABLE');
  process.env.NODE_ENV = 'test';

  process.env.RAZORPAY_KEY_SECRET = 'rzp_sec_test';
  let userCreated = false;
  t.mock.method(User, 'create', async () => {
    userCreated = true;
    throw new Error('Should not create user before payment verification');
  });

  const regRes = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/register',
    payload: {
      ownerName: 'Test Owner',
      phone: '9876543210',
      password: 'Password123',
      businessName: 'Paid Biz',
      planId: String(paidPlanId),
      billingCycle: 'trial',
      useFreeTrial: true,
      razorpayOrderId: 'order_123',
      razorpayPaymentId: 'pay_123',
      razorpaySignature: 'bad_sig',
    },
  });
  assert.equal(regRes.statusCode, 400);
  assert.equal(regRes.json().code, 'INVALID_PAYMENT_SIGNATURE');
  assert.equal(userCreated, false);

  // Replay protection: valid signature but already-redeemed paymentId returns 409
  const validSig = crypto.createHmac('sha256', 'rzp_sec_test').update('order_123|pay_used').digest('hex');
  t.mock.method(SubscriptionPayment, 'findOne', async () => ({ _id: new mongoose.Types.ObjectId() }));
  const replayRes = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/register',
    payload: {
      ownerName: 'Test Owner',
      phone: '9876543210',
      password: 'Password123',
      businessName: 'Paid Biz',
      planId: String(paidPlanId),
      billingCycle: 'monthly',
      razorpayOrderId: 'order_123',
      razorpayPaymentId: 'pay_used',
      razorpaySignature: validSig,
    },
  });
  assert.equal(replayRes.statusCode, 409);
  assert.equal(replayRes.json().code, 'PAYMENT_ALREADY_USED');
  assert.equal(userCreated, false);
});

test('POST /auth/register/create-order checks duplicate phone before creating order', async (t) => {
  const app = await buildApp();
  t.after(() => app.close());

  t.mock.method(User, 'findOne', async () => ({ _id: new mongoose.Types.ObjectId() }));
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/register/create-order',
    payload: { planId: String(new mongoose.Types.ObjectId()), billingCycle: 'monthly', phone: '9876543210' },
  });
  assert.equal(res.statusCode, 409);
  assert.equal(res.json().code, 'PHONE_EXISTS');
});

test('bulkImportEquipment handles subcategorySlug CSV column and rejects foreign branchId', async (t) => {
  const bizId = new mongoose.Types.ObjectId();
  const validBranchId = new mongoose.Types.ObjectId();
  const foreignBranchId = new mongoose.Types.ObjectId();

  t.mock.method(Category, 'findOne', async () => ({
    slug: 'construction-equipment',
    name: 'Construction',
    enabledRentalUnits: ['day'],
    subcategories: [],
    attributes: [{ key: 'equipmentName', label: 'Name', type: 'text', required: true }],
  }));
  t.mock.method(Branch, 'find', () => ({
    select: async () => [{ _id: validBranchId, name: 'Main' }],
  }));
  t.mock.method(EquipmentAsset, 'findOne', () => ({ select: async () => null }));
  t.mock.method(Equipment, 'create', async (doc) => ({ _id: new mongoose.Types.ObjectId(), ...doc }));
  t.mock.method(EquipmentAsset, 'create', async (doc) => doc);

  const okResult = await bulkImportEquipment({
    businessId: bizId,
    categorySlug: 'construction-equipment',
    csvText: 'subcategorySlug,branchName,equipmentName\nexcavators,Main,JCB 3DX\n',
    enforcePlanLimit: false,
  });
  assert.equal(okResult.importedCount, 1);
  assert.equal(okResult.failedCount, 0);
  assert.equal(okResult.equipment[0].subcategorySlug, 'excavators');
  assert.equal(String(okResult.equipment[0].branchId), String(validBranchId));

  const badBranchResult = await bulkImportEquipment({
    businessId: bizId,
    categorySlug: 'construction-equipment',
    rows: [{ equipmentName: 'Mixer', branchId: String(foreignBranchId) }],
    enforcePlanLimit: false,
  });
  assert.equal(badBranchResult.importedCount, 0);
  assert.equal(badBranchResult.failedCount, 1);
  assert.match(badBranchResult.errors[0].message, /Branch not found/);
});

test('assertPlanLimit checks expiry before missing limits and allows additional=0', async (t) => {
  const businessId = new mongoose.Types.ObjectId();
  let saved = false;
  t.mock.method(Subscription, 'findOne', () => ({
    populate: async () => ({
      status: 'active',
      renewalDate: new Date(Date.now() - 86400000),
      entitlements: undefined,
      planId: null,
      save: async () => {
        saved = true;
      },
    }),
  }));
  await assert.rejects(
    () => assertPlanLimit({ businessId, resource: 'equipment', additional: 0 }),
    (err) => err.code === 'SUBSCRIPTION_INACTIVE'
  );
  assert.equal(saved, true);

  t.mock.restoreAll();
  t.mock.method(Subscription, 'findOne', () => ({
    populate: async () => ({
      status: 'active',
      renewalDate: new Date(Date.now() + 86400000),
      entitlements: { maxEquipment: 5, maxAssets: 5, maxStaff: 5, maxBranches: 5 },
    }),
  }));
  t.mock.method(Equipment, 'countDocuments', async () => 5);
  await assert.doesNotReject(() =>
    assertPlanLimit({ businessId, resource: 'equipment', additional: 0 })
  );
});

test('checkAvailability rejects archived equipment and skips returned serialized booking lines', async (t) => {
  const businessId = new mongoose.Types.ObjectId();
  const eqId = new mongoose.Types.ObjectId();
  const assetId = new mongoose.Types.ObjectId();

  t.mock.method(Equipment, 'findOne', async () => ({
    _id: eqId,
    name: 'Old JCB',
    status: 'archived',
    trackingType: 'serialized',
  }));
  await assert.rejects(
    () =>
      checkAvailability({
        businessId,
        equipmentId: eqId,
        assetId,
        startDate: '2026-12-30',
        endDate: '2026-12-31',
      }),
    (err) => err.code === 'EQUIPMENT_ARCHIVED'
  );

  t.mock.restoreAll();
  t.mock.method(Equipment, 'findOne', async () => ({
    _id: eqId,
    name: 'JCB 3DX',
    status: 'active',
    trackingType: 'serialized',
  }));
  t.mock.method(EquipmentAsset, 'findOne', async () => ({
    _id: assetId,
    assetCode: 'JCB-01',
    status: 'available',
  }));
  t.mock.method(Booking, 'find', () => ({
    select: async () => [
      {
        bookingNumber: 'BK-1001',
        items: [{ assetId, quantity: 1, returnedQuantity: 1 }],
      },
    ],
  }));

  const res = await checkAvailability({
    businessId,
    equipmentId: eqId,
    assetId,
    startDate: '2026-12-30',
    endDate: '2026-12-31',
  });
  assert.equal(res.available, true);
});

test('GET /equipment/:id/availability returns remaining quantity and PATCH /equipment/:id preserves unsent rates', async (t) => {
  const app = await buildApp();
  t.after(() => app.close());
  const ctx = makeOwnerContext(t);
  const eqId = new mongoose.Types.ObjectId();

  t.mock.method(Booking, 'find', (filter) => {
    if (filter.endDate?.$gte) {
      return {
        sort: () => ({ limit: () => ({ select: () => ({ lean: async () => [] }) }) }),
      };
    }
    return {
      select: async () => [{ items: [{ equipmentId: eqId, quantity: 4, returnedQuantity: 0 }] }],
    };
  });
  t.mock.method(Equipment, 'findOne', async () => ({
    _id: eqId,
    name: 'Scaffold',
    status: 'active',
    trackingType: 'quantity',
    totalQuantity: 10,
    rates: {
      toObject: () => ({ hourlyPaise: 10000, dailyPaise: 50000, weeklyPaise: 250000, monthlyPaise: 0, acrePaise: 0, quantityPaise: 0, customPaise: 0 }),
    },
  }));

  const availRes = await app.inject({
    method: 'GET',
    url: `/api/v1/equipment/${eqId}/availability?quantity=3&startDate=2026-12-30&endDate=2026-12-31`,
    headers: ctx.headers,
  });
  assert.equal(availRes.statusCode, 200);
  assert.equal(availRes.json().availableQuantity, 6);

  let updatedSet = null;
  t.mock.method(Equipment, 'findOneAndUpdate', async (_f, upd) => {
    updatedSet = upd.$set;
    return { _id: eqId, ...upd.$set };
  });
  const patchRes = await app.inject({
    method: 'PATCH',
    url: `/api/v1/equipment/${eqId}`,
    headers: ctx.headers,
    payload: { rates: { dailyPaise: 60000 } },
  });
  assert.equal(patchRes.statusCode, 200);
  assert.equal(updatedSet.rates.dailyPaise, 60000);
  assert.equal(updatedSet.rates.hourlyPaise, 10000);
  assert.equal(updatedSet.rates.weeklyPaise, 250000);
});

test('GET /reports/summary excludes deposit & deposit_refund, populates staffPaise, and preserves partial return fees', async (t) => {
  const app = await buildApp();
  t.after(() => app.close());
  const ctx = makeOwnerContext(t);
  const today = new Date();
  t.mock.method(Subscription, 'findOne', () => ({ populate: async () => null }));

  t.mock.method(Booking, 'find', () => ({
    select: async () => [
      {
        customerId: 'c1',
        customerName: 'A',
        customerPhone: '9999999999',
        status: 'completed',
        startDate: today,
        endDate: today,
        createdAt: today,
        pricing: { totalAmountPaise: 100000, paidAmountPaise: 100000, balancePaise: 0, discountPaise: 0, extraChargesPaise: 15000 },
        returnInfo: { damageChargePaise: 5000, lateFeePaise: 0, returnedAt: today },
        partialReturns: [
          { damageChargePaise: 10000, lateFeePaise: 2000 },
          { damageChargePaise: 5000, lateFeePaise: 0 },
        ],
        additionalCharges: [],
        items: [],
      },
    ],
  }));
  let paymentFilter = null;
  t.mock.method(Payment, 'find', (filter) => {
    paymentFilter = filter;
    return {
      select: async () => [
        { amountPaise: 100000, method: 'upi', paymentType: 'rental', paidAt: today },
        { amountPaise: 50000, method: 'cash', paymentType: 'deposit', paidAt: today },
        { amountPaise: 20000, method: 'cash', paymentType: 'deposit_refund', paidAt: today },
      ],
    };
  });
  t.mock.method(Equipment, 'find', () => ({ select: async () => [] }));
  t.mock.method(Customer, 'find', () => ({ sort: () => ({ limit: () => ({ select: async () => [] }) }) }));
  t.mock.method(MaintenanceRecord, 'find', () => ({ select: async () => [] }));
  t.mock.method(StaffSalary, 'find', () => ({ select: async () => [] }));
  t.mock.method(Expense, 'find', () => ({
    select: async () => [
      { category: 'staff', staffId: 's1', staffName: 'Driver', title: 'Bata', amountPaise: 15000, expenseDate: today },
    ],
  }));

  const res = await app.inject({
    method: 'GET',
    url: '/api/v1/reports/summary?period=month',
    headers: ctx.headers,
  });
  assert.equal(res.statusCode, 200);
  const body = res.json();
  assert.deepEqual(paymentFilter.paymentType, { $nin: ['deposit', 'deposit_refund'] });
  assert.equal(body.summary.collectedPaise, 100000);
  assert.equal(body.paymentMethods.upi, 100000);
  assert.equal(body.paymentMethods.cash, 0);
  assert.equal(body.summary.damageChargesPaise, 15000);
  assert.equal(body.summary.lateChargesPaise, 2000);
  assert.equal(body.summary.netProfitPaise, 85000);
  assert.equal(body.periodBreakdown[0].staffPaise, 15000);
  assert.equal(body.periodBreakdown[0].collectedPaise, 100000);
});

test('POST /payments rejects quotation bookings with 400 QUOTATION_PAYMENT_NOT_ALLOWED', async (t) => {
  const app = await buildApp();
  t.after(() => app.close());
  const ctx = makeOwnerContext(t);

  t.mock.method(Booking, 'findOne', async () => ({
    _id: new mongoose.Types.ObjectId(),
    businessId: ctx.businessId,
    status: 'quotation',
    pricing: { totalAmountPaise: 10000, paidAmountPaise: 0, balancePaise: 10000 },
  }));

  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/payments',
    headers: ctx.headers,
    payload: {
      bookingId: String(new mongoose.Types.ObjectId()),
      amountPaise: 5000,
      paymentType: 'rental',
      method: 'upi',
    },
  });
  assert.equal(res.statusCode, 400);
  assert.equal(res.json().code, 'QUOTATION_PAYMENT_NOT_ALLOWED');
});

test('PATCH /bookings/:id/total rejects totals below paidAmountPaise with TOTAL_BELOW_PAID', async (t) => {
  const app = await buildApp();
  t.after(() => app.close());
  const ctx = makeOwnerContext(t);

  let paymentMutated = false;
  t.mock.method(Payment, 'find', () => {
    paymentMutated = true;
    throw new Error('Must not touch Payment documents');
  });
  t.mock.method(Booking, 'findOne', async () => ({
    _id: new mongoose.Types.ObjectId(),
    businessId: ctx.businessId,
    status: 'confirmed',
    pricing: {
      rentalSubtotalPaise: 100000,
      totalAmountPaise: 100000,
      paidAmountPaise: 60000,
      balancePaise: 40000,
    },
  }));

  const res = await app.inject({
    method: 'PATCH',
    url: `/api/v1/bookings/${new mongoose.Types.ObjectId()}/total`,
    headers: ctx.headers,
    payload: { totalAmountPaise: 50000 },
  });
  assert.equal(res.statusCode, 400);
  assert.equal(res.json().code, 'TOTAL_BELOW_PAID');
  assert.equal(paymentMutated, false);
});

test('POST /bookings/:id/return matches by assetId, releases asset immediately, accumulates fees, and caps deposit deduction', async (t) => {
  const app = await buildApp();
  t.after(() => app.close());
  const ctx = makeOwnerContext(t);
  const eqId = new mongoose.Types.ObjectId();
  const asset1 = new mongoose.Types.ObjectId();
  const asset2 = new mongoose.Types.ObjectId();
  const bookingId = new mongoose.Types.ObjectId();

  const released = [];
  const fakeBooking = {
    _id: bookingId,
    businessId: ctx.businessId,
    customerId: new mongoose.Types.ObjectId(),
    status: 'active',
    items: [
      { equipmentId: eqId, equipmentName: 'JCB', assetId: asset1, assetCode: 'JCB-01', quantity: 1, returnedQuantity: 0, rentalUnit: 'day', unitRatePaise: 50000, lineTotalPaise: 50000 },
      { equipmentId: eqId, equipmentName: 'JCB', assetId: asset2, assetCode: 'JCB-02', quantity: 1, returnedQuantity: 0, rentalUnit: 'day', unitRatePaise: 50000, lineTotalPaise: 50000 },
    ],
    pricing: {
      rentalSubtotalPaise: 100000,
      deliveryChargePaise: 0,
      operatorChargePaise: 0,
      discountPaise: 0,
      taxPaise: 0,
      extraChargesPaise: 0,
      totalAmountPaise: 100000,
      securityDepositPaise: 50000,
      paidAmountPaise: 80000,
      balancePaise: 20000,
    },
    dispatchInfo: {},
    partialReturns: [],
    save: async () => {},
  };

  const createdPayments = [];
  t.mock.method(Booking, 'findOne', async () => fakeBooking);
  t.mock.method(EquipmentAsset, 'updateOne', async (filter, upd) => {
    released.push({ assetId: String(filter._id), status: upd.$set.status });
  });
  t.mock.method(Customer, 'updateOne', async () => {});
  t.mock.method(Invoice, 'findOne', async () => null);
  t.mock.method(Payment, 'findOne', () => ({
    sort: () => ({
      select: async () => ({ method: 'upi' }),
    }),
  }));
  t.mock.method(Payment, 'create', async (doc) => {
    createdPayments.push(doc);
    return doc;
  });

  const partialRes = await app.inject({
    method: 'POST',
    url: `/api/v1/bookings/${bookingId}/return`,
    headers: ctx.headers,
    payload: {
      condition: 'good',
      damageChargePaise: 5000,
      lateFeePaise: 1000,
      itemReturns: [{ equipmentId: String(eqId), assetId: String(asset2), quantityReturned: 1 }],
    },
  });
  assert.equal(partialRes.statusCode, 200);
  assert.equal(fakeBooking.items[0].returnedQuantity, 0);
  assert.equal(fakeBooking.items[1].returnedQuantity, 1);
  assert.deepEqual(released, [{ assetId: String(asset2), status: 'available' }]);

  const finalRes = await app.inject({
    method: 'POST',
    url: `/api/v1/bookings/${bookingId}/return`,
    headers: ctx.headers,
    payload: {
      condition: 'good',
      damageChargePaise: 4000,
      lateFeePaise: 2000,
      depositDeductedPaise: 50000,
      itemReturns: [{ equipmentId: String(eqId), assetId: String(asset1), quantityReturned: 1 }],
    },
  });
  assert.equal(finalRes.statusCode, 200);
  assert.equal(fakeBooking.status, 'completed');
  // total = 100000 + 6000 + 6000 = 112000; paid = 80000; rental balance remains 32000
  // deposit deduction is tracked separately from rental payments (capped only at heldDepositPaise = 50000)
  assert.equal(fakeBooking.returnInfo.damageChargePaise, 9000);
  assert.equal(fakeBooking.returnInfo.lateFeePaise, 3000);
  assert.equal(fakeBooking.returnInfo.depositDeductedPaise, 50000);
  assert.equal(fakeBooking.returnInfo.depositRefundedPaise, 0);
  assert.equal(fakeBooking.pricing.balancePaise, 32000);
  assert.equal(createdPayments.length, 1);
  assert.equal(createdPayments[0].paymentType, 'deposit_adjustment');
  assert.equal(createdPayments[0].amountPaise, 50000);
  assert.equal(createdPayments[0].method, 'upi');
  // Validate enum acceptance on Payment schema
  const sampleAdj = new Payment({
    businessId: ctx.businessId,
    bookingId,
    customerId: fakeBooking.customerId,
    amountPaise: 50000,
    paymentType: 'deposit_adjustment',
    method: 'upi',
  });
  assert.equal(sampleAdj.validateSync(), undefined);
});

test('attendance rejects impossible calendar dates and months', async (t) => {
  const app = await buildApp();
  t.after(() => app.close());
  const ctx = makeOwnerContext(t);
  t.mock.method(Subscription, 'findOne', () => ({ populate: async () => null }));

  const badDate = await app.inject({
    method: 'GET',
    url: '/api/v1/attendance?date=2026-13-99',
    headers: ctx.headers,
  });
  assert.equal(badDate.statusCode, 400);

  const badFeb = await app.inject({
    method: 'POST',
    url: '/api/v1/attendance',
    headers: ctx.headers,
    payload: { staffId: String(new mongoose.Types.ObjectId()), date: '2026-02-30', status: 'present' },
  });
  assert.equal(badFeb.statusCode, 400);

  const badMonth = await app.inject({
    method: 'GET',
    url: '/api/v1/attendance/summary?month=2026-13',
    headers: ctx.headers,
  });
  assert.equal(badMonth.statusCode, 400);
});

test('POST /maintenance rejects insufficient bulk stock and DELETE /customers/:id blocks unpaid balance', async (t) => {
  const app = await buildApp();
  t.after(() => app.close());
  const ctx = makeOwnerContext(t);
  t.mock.method(Subscription, 'findOne', () => ({ populate: async () => null }));

  t.mock.method(Equipment, 'findOne', async () => ({
    _id: new mongoose.Types.ObjectId(),
    name: 'Plastic Chair',
    trackingType: 'quantity',
    totalQuantity: 2,
  }));
  const maintRes = await app.inject({
    method: 'POST',
    url: '/api/v1/maintenance',
    headers: ctx.headers,
    payload: { equipmentId: String(new mongoose.Types.ObjectId()), quantity: 5, title: 'Repair legs' },
  });
  assert.equal(maintRes.statusCode, 400);
  assert.equal(maintRes.json().code, 'INSUFFICIENT_STOCK');

  t.mock.method(Customer, 'findOne', async () => ({
    _id: new mongoose.Types.ObjectId(),
    outstandingPaise: 5000,
  }));
  t.mock.method(Booking, 'countDocuments', async () => 0);
  const custRes = await app.inject({
    method: 'DELETE',
    url: `/api/v1/customers/${new mongoose.Types.ObjectId()}`,
    headers: ctx.headers,
  });
  assert.equal(custRes.statusCode, 400);
  assert.equal(custRes.json().code, 'CUSTOMER_HAS_OUTSTANDING_BALANCE');
});

test('POST /bookings/:id/return keeps security deposit deduction separate from rental payment and balance', async (t) => {
  const app = await buildApp();
  t.after(() => app.close());
  const ctx = makeOwnerContext(t);
  const bookingId = new mongoose.Types.ObjectId();
  const eqId = new mongoose.Types.ObjectId();
  const customerId = new mongoose.Types.ObjectId();

  // Example: Rental ₹11,000, Security deposit ₹200 collected separately, Rental unpaid initially
  const fakeBooking = {
    _id: bookingId,
    businessId: ctx.businessId,
    customerId,
    status: 'active',
    items: [{ equipmentId: eqId, equipmentName: 'Chair', quantity: 100, returnedQuantity: 0 }],
    pricing: {
      rentalSubtotalPaise: 1100000,
      deliveryChargePaise: 0,
      operatorChargePaise: 0,
      discountPaise: 0,
      taxPaise: 0,
      extraChargesPaise: 0,
      totalAmountPaise: 1100000,
      securityDepositPaise: 20000,
      paidAmountPaise: 0,
      balancePaise: 1100000,
    },
    dispatchInfo: {},
    partialReturns: [],
    save: async () => {},
  };

  const paymentsLedger = [
    { paymentType: 'deposit', amountPaise: 20000, method: 'upi' },
  ];
  t.mock.method(Booking, 'findOne', async () => fakeBooking);
  t.mock.method(EquipmentAsset, 'updateOne', async () => {});
  t.mock.method(Customer, 'updateOne', async () => {});
  t.mock.method(Invoice, 'findOne', async () => null);
  t.mock.method(Payment, 'findOne', () => ({
    sort: () => ({
      select: async () => ({ method: 'upi' }),
    }),
  }));
  t.mock.method(Payment, 'create', async (doc) => {
    paymentsLedger.push(doc);
    return doc;
  });

  // Deduct ₹100 from ₹200 deposit; ₹100 should be refunded, rental balance must stay ₹11,000
  const retRes = await app.inject({
    method: 'POST',
    url: `/api/v1/bookings/${bookingId}/return`,
    headers: ctx.headers,
    payload: { condition: 'good', damageChargePaise: 0, lateFeePaise: 0, depositDeductedPaise: 10000 },
  });
  assert.equal(retRes.statusCode, 200);
  assert.equal(fakeBooking.pricing.balancePaise, 1100000);
  assert.equal(fakeBooking.returnInfo.depositDeductedPaise, 10000);
  assert.equal(fakeBooking.returnInfo.depositRefundedPaise, 10000);

  // Customer pays full ₹11,000 rental bill separately
  const payRes = await app.inject({
    method: 'POST',
    url: '/api/v1/payments',
    headers: ctx.headers,
    payload: { bookingId: String(bookingId), amountPaise: 1100000, paymentType: 'final', method: 'upi' },
  });
  assert.equal(payRes.statusCode, 201);
  assert.equal(fakeBooking.pricing.paidAmountPaise, 1100000);
  assert.equal(fakeBooking.pricing.balancePaise, 0);

  // Verify no double-counting in settlement totals
  const totalCollected = paymentsLedger
    .filter((p) => ['advance', 'rental', 'final', 'deposit'].includes(p.paymentType))
    .reduce((sum, p) => sum + p.amountPaise, 0);
  const totalRefunded = paymentsLedger
    .filter((p) => ['deposit_refund', 'rental_refund'].includes(p.paymentType))
    .reduce((sum, p) => sum + p.amountPaise, 0);
  const revenuePayments = paymentsLedger
    .filter((p) => !['deposit', 'deposit_refund'].includes(p.paymentType))
    .reduce((sum, p) => sum + (p.paymentType === 'rental_refund' ? -p.amountPaise : p.amountPaise), 0);

  assert.equal(totalCollected, 1120000); // ₹11,000 rental + ₹200 deposit
  assert.equal(totalRefunded, 10000); // ₹100 deposit refund
  assert.equal(totalCollected - totalRefunded, 1110000); // ₹11,100 net amount retained
  assert.equal(revenuePayments, 1110000); // ₹11,000 rental + ₹100 deposit_adjustment (no double-count)
});
