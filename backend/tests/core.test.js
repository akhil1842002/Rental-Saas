import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { AppError } from '../src/utils/errors.js';
import { TENANT_PERMISSIONS, PLATFORM_PERMISSIONS } from '../src/constants/permissions.js';
import { Equipment } from '../src/models/Equipment.js';
import { Booking } from '../src/models/Booking.js';

test('AppError sets statusCode and code', () => {
  const err = new AppError('Conflict', 409, 'ASSET_CONFLICT');
  assert.equal(err.statusCode, 409);
  assert.equal(err.code, 'ASSET_CONFLICT');
  assert.equal(err.message, 'Conflict');
});

test('Permission catalogues include core tenant and platform keys', () => {
  assert.ok(TENANT_PERMISSIONS.includes('bookings.create'));
  assert.ok(TENANT_PERMISSIONS.includes('dispatch.manage'));
  assert.ok(TENANT_PERMISSIONS.includes('returns.manage'));
  assert.ok(PLATFORM_PERMISSIONS.includes('business.verify'));
});

test('Equipment supports customPaise rate for custom rental units', () => {
  const eq = new Equipment({
    businessId: new mongoose.Types.ObjectId(),
    name: 'DJ Sound Package',
    categorySlug: 'events',
    trackingType: 'quantity',
    totalQuantity: 10,
    defaultUnit: 'custom',
    rates: { customPaise: 450000 },
  });
  const err = eq.validateSync();
  assert.equal(err, undefined);
  assert.equal(eq.rates.customPaise, 450000);
});

test('Equipment toObject with flattenMaps preserves dynamic attributes in JSON', () => {
  const eq = new Equipment({
    businessId: new mongoose.Types.ObjectId(),
    name: 'JCB 3DX',
    categorySlug: 'construction-equipment',
    attributes: { fuelType: 'Diesel', enginePowerHp: '76', operatorIncluded: true },
  });
  const serialized = JSON.parse(JSON.stringify(eq.toObject({ flattenMaps: true })));
  assert.equal(serialized.attributes.fuelType, 'Diesel');
  assert.equal(serialized.attributes.enginePowerHp, '76');
  assert.equal(serialized.attributes.operatorIncluded, true);
});

test('Booking supports fractional duration and partial-quantity returns', () => {
  const bizId = new mongoose.Types.ObjectId();
  const custId = new mongoose.Types.ObjectId();
  const eqId = new mongoose.Types.ObjectId();

  const booking = new Booking({
    businessId: bizId,
    bookingNumber: 'BK-2001',
    customerId: custId,
    customerName: 'Karthik',
    customerPhone: '9876543210',
    startDate: new Date('2026-12-22T09:00:00Z'),
    endDate: new Date('2026-12-23T09:00:00Z'),
    items: [
      {
        equipmentId: eqId,
        equipmentName: 'Plastic Chairs',
        quantity: 100,
        returnedQuantity: 60,
        rentalUnit: 'acre',
        duration: 0.5,
        unitRatePaise: 10000,
        lineTotalPaise: 500000,
      },
    ],
    partialReturns: [
      {
        items: [{ equipmentId: eqId, equipmentName: 'Plastic Chairs', quantityReturned: 60 }],
        condition: 'good',
      },
    ],
  });

  const err = booking.validateSync();
  assert.equal(err, undefined);
  assert.equal(booking.items[0].duration, 0.5);
  assert.equal(booking.items[0].returnedQuantity, 60);
  assert.equal(booking.partialReturns.length, 1);
});

