import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import {
  addIstDays,
  endOfIstDay,
  formatIstDate,
  getIstDateParts,
  getIstDayKey,
  getIstMonthKey,
  parseIstDateEnd,
  parseIstDateStart,
  startOfIstDay,
  startOfIstMonth,
  startOfIstYear,
} from '../src/utils/timezone.js';
import { buildApp } from '../src/app.js';
import { signTokens } from '../src/middleware/auth.js';
import { User } from '../src/models/User.js';
import { Business } from '../src/models/Business.js';
import { BusinessMember } from '../src/models/BusinessMember.js';
import { Booking } from '../src/models/Booking.js';
import { Customer } from '../src/models/Customer.js';
import { Equipment } from '../src/models/Equipment.js';
import { MaintenanceRecord } from '../src/models/MaintenanceRecord.js';
import { Payment } from '../src/models/Payment.js';
import { Subscription } from '../src/models/Subscription.js';
import { StaffSalary } from '../src/models/StaffSalary.js';
import { Expense } from '../src/models/Expense.js';

function chainResult(value) {
  const obj = {
    select: () => obj,
    populate: () => obj,
    sort: () => obj,
    limit: () => obj,
    skip: () => obj,
    lean: async () => value,
    then: (resolve, reject) => Promise.resolve(value).then(resolve, reject),
  };
  return obj;
}

test('IST helpers map 00:30 AM IST (previous day 19:00 UTC) to the correct IST day, month, and year', () => {
  // 2026-12-31T19:00:00.000Z === 2027-01-01 00:30:00 IST
  const lateNightIst = new Date('2026-12-31T19:00:00.000Z');

  assert.deepEqual(getIstDateParts(lateNightIst), { year: 2027, month: 0, day: 1 });
  assert.equal(getIstDayKey(lateNightIst), '2027-01-01');
  assert.equal(getIstMonthKey(lateNightIst), '2027-01');
  assert.equal(startOfIstDay(lateNightIst).toISOString(), '2026-12-31T18:30:00.000Z');
  assert.equal(endOfIstDay(lateNightIst).toISOString(), '2027-01-01T18:29:59.999Z');
  assert.equal(startOfIstMonth(lateNightIst).toISOString(), '2026-12-31T18:30:00.000Z');
  assert.equal(startOfIstYear(lateNightIst).toISOString(), '2026-12-31T18:30:00.000Z');
  assert.equal(addIstDays(lateNightIst, -6).toISOString(), '2026-12-25T18:30:00.000Z');
  assert.equal(parseIstDateStart('2027-01-01').toISOString(), '2026-12-31T18:30:00.000Z');
  assert.equal(parseIstDateEnd('2027-01-01').toISOString(), '2027-01-01T18:29:59.999Z');
  assert.match(formatIstDate(lateNightIst, { day: '2-digit', month: 'short', year: 'numeric' }), /01 Jan 2027/);
});

test('IST helpers map 05:29:59 AM IST (23:59:59 UTC) vs 11:30 PM IST (18:00 UTC) accurately', () => {
  const beforeCutoff = new Date('2026-04-30T23:59:59.000Z'); // 2026-05-01 05:29:59 IST
  assert.equal(getIstDayKey(beforeCutoff), '2026-05-01');
  assert.equal(getIstMonthKey(beforeCutoff), '2026-05');

  const lateEvening = new Date('2026-04-30T18:00:00.000Z'); // 2026-04-30 23:30:00 IST
  assert.equal(getIstDayKey(lateEvening), '2026-04-30');
  assert.equal(getIstMonthKey(lateEvening), '2026-04');
});

test('GET /reports/summary buckets 00:30 AM IST payment into 2027-01-01 (not 2026-12-31)', async (t) => {
  const userId = new mongoose.Types.ObjectId();
  const businessId = new mongoose.Types.ObjectId();
  const { accessToken: token } = signTokens({ _id: userId, userType: 'owner' });

  t.mock.method(User, 'findById', () => chainResult({ _id: userId, userType: 'owner', status: 'active', name: 'Owner' }));
  t.mock.method(Business, 'findById', () => chainResult({ _id: businessId, name: 'Test Lodge', status: 'active', ownerId: userId }));
  t.mock.method(BusinessMember, 'findOne', () => chainResult({ _id: new mongoose.Types.ObjectId(), businessId, userId, isOwner: true, status: 'active', roleIds: [] }));
  t.mock.method(Subscription, 'findOne', () => chainResult(null));

  const paymentTime = new Date('2026-12-31T19:00:00.000Z'); // 2027-01-01 00:30 IST
  t.mock.method(Booking, 'find', () => chainResult([]));
  t.mock.method(Customer, 'find', () => chainResult([]));
  t.mock.method(Equipment, 'find', () => chainResult([]));
  t.mock.method(MaintenanceRecord, 'find', () => chainResult([]));
  t.mock.method(Payment, 'find', () =>
    chainResult([
      {
        _id: new mongoose.Types.ObjectId(),
        amountPaise: 200000,
        method: 'upi',
        paymentType: 'rental',
        paidAt: paymentTime,
      },
    ])
  );
  t.mock.method(StaffSalary, 'find', () => chainResult([]));
  t.mock.method(Expense, 'find', () => chainResult([]));

  const app = await buildApp();
  t.after(() => app.close());

  const res = await app.inject({
    method: 'GET',
    url: '/api/v1/reports/summary?period=custom&fromDate=2027-01-01&toDate=2027-01-01',
    headers: {
      authorization: `Bearer ${token}`,
      'x-business-id': String(businessId),
    },
  });

  assert.equal(res.statusCode, 200);
  const body = res.json();
  assert.equal(body.summary.collectedPaise, 200000);
  assert.equal(body.periodBreakdown.length, 1);
  assert.equal(body.periodBreakdown[0].key, '2027-01-01');
  assert.equal(body.periodBreakdown[0].collectedPaise, 200000);
});
