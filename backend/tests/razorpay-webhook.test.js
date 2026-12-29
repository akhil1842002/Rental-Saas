import crypto from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { Subscription } from '../src/models/Subscription.js';
import { SubscriptionPlan } from '../src/models/SubscriptionPlan.js';
import { SubscriptionPayment } from '../src/models/SubscriptionPayment.js';
import { Notification } from '../src/models/Notification.js';
import { BusinessMember } from '../src/models/BusinessMember.js';

process.env.NODE_ENV = 'test';
const { buildApp } = await import('../src/app.js');

function signRaw(secret, raw) {
  return crypto.createHmac('sha256', secret).update(raw).digest('hex');
}

test('Razorpay webhook rejects invalid signature with 400', async (t) => {
  const app = await buildApp();
  t.after(() => app.close());

  process.env.RAZORPAY_WEBHOOK_SECRET = 'whsec_test_123';
  t.after(() => {
    delete process.env.RAZORPAY_WEBHOOK_SECRET;
  });

  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/webhooks/razorpay',
    headers: {
      'content-type': 'application/json',
      'x-razorpay-signature': 'deadbeef',
    },
    payload: JSON.stringify({ event: 'payment.captured' }),
  });
  assert.equal(res.statusCode, 400);
});

test('Razorpay webhook refuses unverified requests in production when secret missing', async (t) => {
  const app = await buildApp();
  t.after(() => app.close());

  const prevEnv = process.env.NODE_ENV;
  delete process.env.RAZORPAY_WEBHOOK_SECRET;
  process.env.NODE_ENV = 'production';
  t.after(() => {
    process.env.NODE_ENV = prevEnv;
  });

  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/webhooks/razorpay',
    headers: { 'content-type': 'application/json' },
    payload: JSON.stringify({ event: 'payment.captured' }),
  });
  assert.equal(res.statusCode, 503);
});

test('Razorpay webhook verifies raw body formatting, locks entitlements, and writes valid succeeded payment', async (t) => {
  const app = await buildApp();
  t.after(() => app.close());

  const secret = 'whsec_raw_test_secret';
  process.env.RAZORPAY_WEBHOOK_SECRET = secret;
  t.after(() => {
    delete process.env.RAZORPAY_WEBHOOK_SECRET;
  });

  const businessId = new mongoose.Types.ObjectId();
  const planId = new mongoose.Types.ObjectId();
  const subId = new mongoose.Types.ObjectId();

  let capturedSubUpdate = null;
  let capturedPayment = null;

  t.mock.method(SubscriptionPayment, 'findOne', async () => null);
  t.mock.method(Subscription, 'findOne', async () => null);
  t.mock.method(SubscriptionPlan, 'findById', async () => ({
    _id: planId,
    name: 'Business',
    limits: { maxEquipment: 100, maxAssets: 300, maxStaff: 10, maxBranches: 3 },
  }));
  t.mock.method(Subscription, 'findOneAndUpdate', async (_filter, update) => {
    capturedSubUpdate = update;
    return { _id: subId };
  });
  t.mock.method(SubscriptionPayment, 'create', async (doc) => {
    const modelDoc = new SubscriptionPayment(doc);
    const validationErr = modelDoc.validateSync();
    assert.equal(validationErr, undefined, 'SubscriptionPayment schema validation must pass');
    capturedPayment = doc;
    return modelDoc;
  });

  // Intentionally non-canonical whitespace so JSON.stringify(req.body) would produce a different HMAC
  const rawBody = `{  "event" : "payment.captured", "payload": { "payment": { "entity": { "id": "pay_live_1", "order_id": "order_1", "amount": 39900, "method": "upi", "notes": { "businessId": "${businessId}", "planId": "${planId}", "billingCycle": "monthly" } } } } }`;
  const sig = signRaw(secret, rawBody);

  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/webhooks/razorpay',
    headers: {
      'content-type': 'application/json',
      'x-razorpay-signature': sig,
    },
    payload: rawBody,
  });

  assert.equal(res.statusCode, 200);
  assert.equal(res.json().received, true);
  assert.equal(capturedSubUpdate.$set.status, 'active');
  assert.equal(capturedSubUpdate.$set.amountPaise, 39900);
  assert.deepEqual(capturedSubUpdate.$set.entitlements, {
    maxEquipment: 100,
    maxAssets: 300,
    maxStaff: 10,
    maxBranches: 3,
  });
  assert.equal(capturedPayment.status, 'succeeded');
  assert.equal(capturedPayment.method, 'upi');
  assert.equal(capturedPayment.transactionType, 'payment');
  assert.equal(capturedPayment.gateway, 'razorpay_live');
});

test('Razorpay webhook is idempotent for duplicate payment IDs', async (t) => {
  const app = await buildApp();
  t.after(() => app.close());

  const secret = 'whsec_idem_secret';
  process.env.RAZORPAY_WEBHOOK_SECRET = secret;
  t.after(() => {
    delete process.env.RAZORPAY_WEBHOOK_SECRET;
  });

  let createCalls = 0;
  t.mock.method(SubscriptionPayment, 'findOne', async () => ({ _id: new mongoose.Types.ObjectId() }));
  t.mock.method(SubscriptionPayment, 'create', async () => {
    createCalls += 1;
  });

  const rawBody = JSON.stringify({
    event: 'payment.captured',
    payload: {
      payment: {
        entity: {
          id: 'pay_dup_1',
          order_id: 'order_dup_1',
          amount: 19900,
          method: 'upi',
          notes: {
            businessId: String(new mongoose.Types.ObjectId()),
            planId: String(new mongoose.Types.ObjectId()),
            billingCycle: 'monthly',
          },
        },
      },
    },
  });

  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/webhooks/razorpay',
    headers: {
      'content-type': 'application/json',
      'x-razorpay-signature': signRaw(secret, rawBody),
    },
    payload: rawBody,
  });

  assert.equal(res.statusCode, 200);
  assert.equal(createCalls, 0);
});

test('Razorpay webhook logs payment.failed cleanly without activating subscription', async (t) => {
  const app = await buildApp();
  t.after(() => app.close());

  const secret = 'whsec_fail_secret';
  process.env.RAZORPAY_WEBHOOK_SECRET = secret;
  t.after(() => {
    delete process.env.RAZORPAY_WEBHOOK_SECRET;
  });

  const businessId = new mongoose.Types.ObjectId();
  const planId = new mongoose.Types.ObjectId();
  const subId = new mongoose.Types.ObjectId();
  let capturedDoc = null;

  t.mock.method(SubscriptionPayment, 'findOne', async () => null);
  t.mock.method(Subscription, 'findOne', async () => ({ _id: subId, planId }));
  t.mock.method(SubscriptionPlan, 'findById', async () => ({ _id: planId, name: 'Starter' }));
  t.mock.method(Notification, 'create', async (doc) => doc);
  t.mock.method(BusinessMember, 'find', () => ({ select: async () => [] }));
  t.mock.method(SubscriptionPayment, 'create', async (doc) => {
    const modelDoc = new SubscriptionPayment(doc);
    assert.equal(modelDoc.validateSync(), undefined);
    capturedDoc = doc;
    return modelDoc;
  });

  const rawBody = JSON.stringify({
    event: 'payment.failed',
    payload: {
      payment: {
        entity: {
          id: 'pay_fail_1',
          order_id: 'order_fail_1',
          amount: 19900,
          method: 'upi',
          error_description: 'UPI PIN incorrect',
          notes: { businessId: String(businessId), planId: String(planId) },
        },
      },
    },
  });

  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/webhooks/razorpay',
    headers: {
      'content-type': 'application/json',
      'x-razorpay-signature': signRaw(secret, rawBody),
    },
    payload: rawBody,
  });

  assert.equal(res.statusCode, 200);
  assert.equal(capturedDoc.status, 'failed');
  assert.equal(capturedDoc.transactionType, 'payment');
  assert.equal(capturedDoc.notes, 'UPI PIN incorrect');
});

test('Razorpay webhook updates existing pending refund on refund.processed', async (t) => {
  const app = await buildApp();
  t.after(() => app.close());

  const secret = 'whsec_refund_secret';
  process.env.RAZORPAY_WEBHOOK_SECRET = secret;
  t.after(() => {
    delete process.env.RAZORPAY_WEBHOOK_SECRET;
  });

  let saved = false;
  const refundDoc = {
    _id: new mongoose.Types.ObjectId(),
    businessId: new mongoose.Types.ObjectId(),
    amountPaise: 39900,
    status: 'processing',
    razorpayRefundId: '',
    refundHistory: [],
    save: async function save() {
      saved = true;
    },
  };
  t.mock.method(SubscriptionPayment, 'findOne', async () => refundDoc);
  t.mock.method(Notification, 'create', async (doc) => doc);
  t.mock.method(BusinessMember, 'find', () => ({ select: async () => [] }));

  const rawBody = JSON.stringify({
    event: 'refund.processed',
    payload: {
      refund: {
        entity: {
          id: 'rfnd_live_1',
          payment_id: 'pay_live_1',
          amount: 39900,
        },
      },
    },
  });

  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/webhooks/razorpay',
    headers: {
      'content-type': 'application/json',
      'x-razorpay-signature': signRaw(secret, rawBody),
    },
    payload: rawBody,
  });

  assert.equal(res.statusCode, 200);
  assert.equal(refundDoc.status, 'refunded');
  assert.equal(refundDoc.razorpayRefundId, 'rfnd_live_1');
  assert.equal(refundDoc.refundHistory.length, 1);
  assert.equal(saved, true);
});

test('Razorpay webhook handles duplicate key 11000, amount mismatch, and early renewal extension', async (t) => {
  const app = await buildApp();
  t.after(() => app.close());

  const secret = 'whsec_extra_secret';
  process.env.RAZORPAY_WEBHOOK_SECRET = secret;
  t.after(() => {
    delete process.env.RAZORPAY_WEBHOOK_SECRET;
  });

  const businessId = new mongoose.Types.ObjectId();
  const planId = new mongoose.Types.ObjectId();
  const subId = new mongoose.Types.ObjectId();
  const futureRenewal = new Date(Date.now() + 10 * 86400000);
  let capturedUpdate = null;

  t.mock.method(SubscriptionPayment, 'findOne', async () => null);
  t.mock.method(SubscriptionPlan, 'findById', async () => ({
    _id: planId,
    name: 'Starter',
    monthlyPricePaise: 19900,
    annualPricePaise: 199900,
    limits: { maxEquipment: 10, maxAssets: 25, maxStaff: 1, maxBranches: 1 },
  }));
  t.mock.method(Subscription, 'findOne', async () => ({
    _id: subId,
    planId,
    status: 'active',
    renewalDate: futureRenewal,
  }));
  t.mock.method(Subscription, 'findOneAndUpdate', async (_f, upd) => {
    capturedUpdate = upd;
    return { _id: subId };
  });
  t.mock.method(SubscriptionPayment, 'create', async () => {
    const err = new Error('dup');
    err.code = 11000;
    throw err;
  });

  const mismatchRaw = JSON.stringify({
    event: 'payment.captured',
    payload: {
      payment: {
        entity: {
          id: 'pay_bad_amt',
          order_id: 'order_1',
          amount: 100,
          method: 'upi',
          notes: { businessId: String(businessId), planId: String(planId), billingCycle: 'monthly' },
        },
      },
    },
  });
  const resMismatch = await app.inject({
    method: 'POST',
    url: '/api/v1/webhooks/razorpay',
    headers: { 'content-type': 'application/json', 'x-razorpay-signature': signRaw(secret, mismatchRaw) },
    payload: mismatchRaw,
  });
  assert.equal(resMismatch.statusCode, 200);
  assert.equal(resMismatch.json().ignored, 'amount_mismatch');
  assert.equal(capturedUpdate, null);

  const dupRaw = JSON.stringify({
    event: 'payment.captured',
    payload: {
      payment: {
        entity: {
          id: 'pay_race_dup',
          order_id: 'order_2',
          amount: 19900,
          method: 'upi',
          notes: { businessId: String(businessId), planId: String(planId), billingCycle: 'monthly' },
        },
      },
    },
  });
  const resDup = await app.inject({
    method: 'POST',
    url: '/api/v1/webhooks/razorpay',
    headers: { 'content-type': 'application/json', 'x-razorpay-signature': signRaw(secret, dupRaw) },
    payload: dupRaw,
  });
  assert.equal(resDup.statusCode, 200);
  assert.equal(resDup.json().duplicate, true);
  assert.ok(
    capturedUpdate.$set.renewalDate.getTime() >= futureRenewal.getTime() + 29 * 86400000,
    'early renewal should extend from existing renewalDate'
  );
});


