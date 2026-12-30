import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { Subscription } from '../src/models/Subscription.js';
import { Equipment } from '../src/models/Equipment.js';
import { EquipmentAsset } from '../src/models/EquipmentAsset.js';
import { BusinessMember } from '../src/models/BusinessMember.js';
import { Branch } from '../src/models/Branch.js';
import { assertPlanLimit } from '../src/utils/planLimits.js';

function mockSub(t, subDoc) {
  t.mock.method(Subscription, 'findOne', () => ({
    populate: async () => subDoc,
  }));
}

test('assertPlanLimit blocks serialized assets when count + additional exceeds maxAssets', async (t) => {
  const businessId = new mongoose.Types.ObjectId();
  mockSub(t, {
    status: 'active',
    renewalDate: new Date(Date.now() + 86400000),
    entitlements: { maxEquipment: 10, maxAssets: 25, maxStaff: 1, maxBranches: 1 },
    planId: { limits: { maxEquipment: 10, maxAssets: 25, maxStaff: 1, maxBranches: 1 } },
  });
  t.mock.method(EquipmentAsset, 'countDocuments', async () => 23);

  await assert.doesNotReject(() => assertPlanLimit({ businessId, resource: 'assets', additional: 2 }));

  await assert.rejects(
    () => assertPlanLimit({ businessId, resource: 'assets', additional: 5 }),
    (err) => {
      assert.equal(err.statusCode, 403);
      assert.equal(err.code, 'PLAN_LIMIT_REACHED');
      assert.match(err.message, /23\/25 serialized units/);
      assert.match(err.message, /trying to add 5/);
      return true;
    }
  );
});

test('assertPlanLimit falls back to planId.limits.maxAssets if entitlements.maxAssets is missing', async (t) => {
  const businessId = new mongoose.Types.ObjectId();
  mockSub(t, {
    status: 'active',
    renewalDate: new Date(Date.now() + 86400000),
    entitlements: { maxEquipment: 10, maxStaff: 1, maxBranches: 1 },
    planId: { limits: { maxEquipment: 10, maxAssets: 25, maxStaff: 1, maxBranches: 1 } },
  });
  t.mock.method(EquipmentAsset, 'countDocuments', async () => 25);

  await assert.rejects(
    () => assertPlanLimit({ businessId, resource: 'assets' }),
    (err) => err.code === 'PLAN_LIMIT_REACHED' && err.statusCode === 403
  );
});

test('assertPlanLimit enforces equipment, staff, and branch limits', async (t) => {
  const businessId = new mongoose.Types.ObjectId();
  mockSub(t, {
    status: 'active',
    renewalDate: new Date(Date.now() + 86400000),
    entitlements: { maxEquipment: 10, maxAssets: 25, maxStaff: 1, maxBranches: 1 },
  });
  t.mock.method(Equipment, 'countDocuments', async () => 10);
  t.mock.method(BusinessMember, 'countDocuments', async () => 1);
  t.mock.method(Branch, 'countDocuments', async () => 1);

  for (const resource of ['equipment', 'staff', 'branches']) {
    await assert.rejects(
      () => assertPlanLimit({ businessId, resource }),
      (err) => err.code === 'PLAN_LIMIT_REACHED' && err.statusCode === 403
    );
  }
});

test('assertPlanLimit marks past-due active subscription as expired and blocks writes', async (t) => {
  const businessId = new mongoose.Types.ObjectId();
  let saved = false;
  mockSub(t, {
    status: 'active',
    renewalDate: new Date(Date.now() - 86400000),
    entitlements: { maxEquipment: 10, maxAssets: 25, maxStaff: 1, maxBranches: 1 },
    save: async function save() {
      saved = true;
    },
  });

  await assert.rejects(
    () => assertPlanLimit({ businessId, resource: 'equipment' }),
    (err) => err.code === 'SUBSCRIPTION_INACTIVE' && err.statusCode === 403
  );
  assert.equal(saved, true);
});

test('assertPlanLimit excludes business owner when counting staff members', async (t) => {
  const businessId = new mongoose.Types.ObjectId();
  mockSub(t, {
    status: 'active',
    renewalDate: new Date(Date.now() + 86400000),
    entitlements: { maxEquipment: 10, maxAssets: 25, maxStaff: 1, maxBranches: 1 },
  });
  let receivedFilter = null;
  t.mock.method(BusinessMember, 'countDocuments', async (filter) => {
    receivedFilter = filter;
    return 0;
  });

  await assert.doesNotReject(() => assertPlanLimit({ businessId, resource: 'staff', additional: 1 }));
  assert.deepEqual(receivedFilter, {
    businessId,
    status: 'active',
    isOwner: { $ne: true },
  });
});

test('assertPlanLimit skips enforcement when no subscription document exists', async (t) => {
  mockSub(t, null);
  await assert.doesNotReject(() =>
    assertPlanLimit({ businessId: new mongoose.Types.ObjectId(), resource: 'equipment' })
  );
});

