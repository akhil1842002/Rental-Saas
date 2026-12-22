import test from 'node:test';
import assert from 'node:assert/strict';
import { AppError } from '../src/utils/errors.js';
import { TENANT_PERMISSIONS, PLATFORM_PERMISSIONS } from '../src/constants/permissions.js';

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

