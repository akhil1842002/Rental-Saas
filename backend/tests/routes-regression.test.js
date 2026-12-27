import test from 'node:test';
import assert from 'node:assert/strict';
import { parsePageParams, buildPaginationMeta } from '../src/utils/pagination.js';

process.env.NODE_ENV = 'test';
const { buildApp } = await import('../src/app.js');

test('parsePageParams clamps negative pages and caps limit at 100', () => {
  assert.deepEqual(parsePageParams({}, 20), { hasPaging: false, page: 1, limit: 20, skip: 0 });
  assert.deepEqual(parsePageParams({ page: '-3', limit: '500' }), {
    hasPaging: true,
    page: 1,
    limit: 100,
    skip: 0,
  });
  assert.deepEqual(parsePageParams({ page: '3', limit: '15' }), {
    hasPaging: true,
    page: 3,
    limit: 15,
    skip: 30,
  });
});

test('buildPaginationMeta computes hasMore accurately', () => {
  assert.deepEqual(buildPaginationMeta(1, 20, 45, 20), { page: 1, limit: 20, total: 45, hasMore: true });
  assert.deepEqual(buildPaginationMeta(3, 20, 45, 5), { page: 3, limit: 20, total: 45, hasMore: false });
});

test('public health and legal endpoints return 200', async (t) => {
  const app = await buildApp();
  t.after(() => app.close());

  for (const url of ['/', '/health', '/privacy-policy', '/account-deletion', '/terms']) {
    const res = await app.inject({ method: 'GET', url });
    assert.equal(res.statusCode, 200, `${url} should return 200`);
  }
});

test('protected tenant and admin routes reject unauthenticated requests with 401', async (t) => {
  const app = await buildApp();
  t.after(() => app.close());

  const protectedEndpoints = [
    ['GET', '/api/v1/attendance'],
    ['POST', '/api/v1/attendance'],
    ['GET', '/api/v1/subscriptions/current'],
    ['POST', '/api/v1/subscriptions/change-plan'],
    ['GET', '/api/v1/invoices'],
    ['GET', '/api/v1/admin/plans'],
    ['GET', '/api/v1/admin/subscriptions'],
    ['POST', '/api/v1/admin/subscriptions/manual-payment'],
    ['GET', '/api/v1/admin/businesses'],
    ['GET', '/api/v1/admin/refunds'],
  ];

  for (const [method, url] of protectedEndpoints) {
    const res = await app.inject({ method, url });
    assert.equal(res.statusCode, 401, `${method} ${url} should return 401 without token`);
  }
});

