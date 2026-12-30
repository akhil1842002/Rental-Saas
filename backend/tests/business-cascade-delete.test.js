import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { buildApp } from '../src/app.js';
import { signTokens } from '../src/middleware/auth.js';
import { User } from '../src/models/User.js';
import { Business } from '../src/models/Business.js';
import { Branch } from '../src/models/Branch.js';
import { BusinessMember } from '../src/models/BusinessMember.js';
import { TenantRole } from '../src/models/TenantRole.js';
import { Equipment } from '../src/models/Equipment.js';
import { EquipmentAsset } from '../src/models/EquipmentAsset.js';
import { Customer } from '../src/models/Customer.js';
import { Booking } from '../src/models/Booking.js';
import { Invoice } from '../src/models/Invoice.js';
import { Payment } from '../src/models/Payment.js';
import { Expense } from '../src/models/Expense.js';
import { MaintenanceRecord } from '../src/models/MaintenanceRecord.js';
import { StaffAttendance } from '../src/models/StaffAttendance.js';
import { StaffSalary } from '../src/models/StaffSalary.js';
import { SupportTicket } from '../src/models/SupportTicket.js';
import { Notification } from '../src/models/Notification.js';
import { Subscription } from '../src/models/Subscription.js';
import { SubscriptionPayment } from '../src/models/SubscriptionPayment.js';
import { AuditLog } from '../src/models/AuditLog.js';

function makeAdminCtx(t) {
  const adminId = new mongoose.Types.ObjectId();
  const { accessToken } = signTokens({ _id: adminId, userType: 'super_admin' });
  t.mock.method(User, 'findById', () => ({
    select: async () => ({
      _id: adminId,
      name: 'Root Admin',
      userType: 'super_admin',
      status: 'active',
      platformPermissions: [],
    }),
  }));
  return { adminId, headers: { authorization: `Bearer ${accessToken}` } };
}

test('DELETE /admin/businesses/:id requires exact business name and hard-deletes all child collections + orphan users only', async (t) => {
  const ctx = makeAdminCtx(t);
  const bizId = new mongoose.Types.ObjectId();
  const ownerId = new mongoose.Types.ObjectId();
  const orphanStaffId = new mongoose.Types.ObjectId();
  const sharedStaffId = new mongoose.Types.ObjectId();

  const bizDoc = { _id: bizId, name: 'Kumari Rentals', ownerId };
  t.mock.method(Business, 'findById', async () => bizDoc);

  const deletedModels = [];
  const childModels = [
    ['Booking', Booking],
    ['Invoice', Invoice],
    ['Payment', Payment],
    ['Expense', Expense],
    ['MaintenanceRecord', MaintenanceRecord],
    ['Customer', Customer],
    ['EquipmentAsset', EquipmentAsset],
    ['Equipment', Equipment],
    ['StaffAttendance', StaffAttendance],
    ['StaffSalary', StaffSalary],
    ['Branch', Branch],
    ['TenantRole', TenantRole],
    ['BusinessMember', BusinessMember],
    ['SupportTicket', SupportTicket],
    ['Notification', Notification],
    ['SubscriptionPayment', SubscriptionPayment],
    ['Subscription', Subscription],
  ];

  for (const [name, Model] of childModels) {
    t.mock.method(Model, 'deleteMany', async (filter) => {
      deletedModels.push({ name, filter });
      return { deletedCount: 2 };
    });
  }

  t.mock.method(AuditLog, 'deleteMany', async (filter) => {
    deletedModels.push({ name: 'AuditLog', filter });
    return { deletedCount: 3 };
  });
  t.mock.method(AuditLog, 'create', async () => ({}));
  t.mock.method(Business, 'deleteMany', async (filter) => {
    deletedModels.push({ name: 'Business', filter });
    return { deletedCount: 1 };
  });

  t.mock.method(BusinessMember, 'find', (filter) => ({
    select: async () => {
      if (filter.businessId) {
        return [{ userId: ownerId }, { userId: orphanStaffId }, { userId: sharedStaffId }];
      }
      // sharedStaffId still belongs to another business!
      return [{ userId: sharedStaffId }];
    },
  }));
  t.mock.method(Business, 'find', () => ({
    select: async () => [],
  }));

  let userDeleteFilter = null;
  t.mock.method(User, 'deleteMany', async (filter) => {
    userDeleteFilter = filter;
    return { deletedCount: 2 };
  });

  const app = await buildApp();
  t.after(() => app.close());

  // 1. Missing or wrong name rejected with 400 and deletes nothing
  let res = await app.inject({
    method: 'DELETE',
    url: `/api/v1/admin/businesses/${bizId}`,
    headers: ctx.headers,
  });
  assert.equal(res.statusCode, 400);
  assert.equal(res.json().code, 'CONFIRM_NAME_MISMATCH');
  assert.equal(deletedModels.length, 0);

  res = await app.inject({
    method: 'DELETE',
    url: `/api/v1/admin/businesses/${bizId}?confirmName=Wrong%20Name`,
    headers: ctx.headers,
  });
  assert.equal(res.statusCode, 400);
  assert.equal(res.json().code, 'CONFIRM_NAME_MISMATCH');
  assert.equal(deletedModels.length, 0);

  // 2. Exact name cascades across all 19 collections + orphan users only
  res = await app.inject({
    method: 'DELETE',
    url: `/api/v1/admin/businesses/${bizId}?confirmName=Kumari%20Rentals`,
    headers: ctx.headers,
  });
  assert.equal(res.statusCode, 200);
  const body = res.json();
  assert.equal(body.deleted, true);
  assert.equal(body.deletedCounts.businesses, 1);
  assert.equal(body.deletedCounts.orphanUsers, 2);

  const deletedNames = new Set(deletedModels.map((m) => m.name));
  for (const expected of [
    'Booking', 'Invoice', 'Payment', 'Expense', 'MaintenanceRecord',
    'Customer', 'EquipmentAsset', 'Equipment', 'StaffAttendance', 'StaffSalary',
    'Branch', 'TenantRole', 'BusinessMember', 'SupportTicket', 'Notification',
    'SubscriptionPayment', 'Subscription', 'AuditLog', 'Business',
  ]) {
    assert.ok(deletedNames.has(expected), `Expected ${expected} to be deleted`);
  }

  // Tenant AuditLog deleted with scope: 'tenant' (keeps platform audit trail)
  const auditEntry = deletedModels.find((m) => m.name === 'AuditLog');
  assert.equal(auditEntry.filter.scope, 'tenant');

  // Only orphan business_owner/business_employee deleted; sharedStaffId & super_admin untouched
  assert.deepEqual(userDeleteFilter.userType, { $in: ['business_owner', 'business_employee'] });
  assert.deepEqual(userDeleteFilter._id.$in.sort(), [String(ownerId), String(orphanStaffId)].sort());
});

test('POST /admin/businesses/bulk-action delete requires confirmText DELETE and cascades', async (t) => {
  const ctx = makeAdminCtx(t);
  const bizId = new mongoose.Types.ObjectId();

  t.mock.method(Business, 'find', async (filter) => (filter._id ? [{ _id: bizId, name: 'Bulk Biz' }] : []));
  t.mock.method(Business, 'deleteMany', async () => ({ deletedCount: 1 }));
  t.mock.method(BusinessMember, 'find', () => ({ select: async () => [] }));
  t.mock.method(AuditLog, 'create', async () => ({}));
  for (const Model of [
    Booking, Invoice, Payment, Expense, MaintenanceRecord, Customer,
    EquipmentAsset, Equipment, StaffAttendance, StaffSalary, Branch,
    TenantRole, BusinessMember, SupportTicket, Notification,
    SubscriptionPayment, Subscription, AuditLog,
  ]) {
    t.mock.method(Model, 'deleteMany', async () => ({ deletedCount: 0 }));
  }

  const app = await buildApp();
  t.after(() => app.close());

  let res = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/businesses/bulk-action',
    headers: ctx.headers,
    payload: { ids: [String(bizId)], action: 'delete' },
  });
  assert.equal(res.statusCode, 400);
  assert.equal(res.json().code, 'CONFIRM_TEXT_MISMATCH');

  res = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/businesses/bulk-action',
    headers: ctx.headers,
    payload: { ids: [String(bizId)], action: 'delete', confirmText: 'DELETE' },
  });
  assert.equal(res.statusCode, 200);
  assert.equal(res.json().deletedCounts.businesses, 1);
});
