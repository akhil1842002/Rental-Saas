import test from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { buildApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { signTokens } from '../src/middleware/auth.js';
import { User } from '../src/models/User.js';
import { BusinessMember } from '../src/models/BusinessMember.js';

function chainResult(value) {
  const obj = {
    populate: () => obj,
    select: () => obj,
    lean: async () => value,
    then: (resolve, reject) => Promise.resolve(value).then(resolve, reject),
  };
  return obj;
}

test('POST /auth/refresh rotates tokens for active owner', async (t) => {
  const userId = new mongoose.Types.ObjectId();
  const userDoc = {
    _id: userId,
    name: 'Test Owner',
    phone: '9876543210',
    email: 'owner@test.com',
    userType: 'business_owner',
    status: 'active',
    platformPermissions: [],
    preferredLanguage: 'en',
    isWhatsappNumber: true,
  };
  const { refreshToken } = signTokens(userDoc);
  t.mock.method(User, 'findById', async () => userDoc);
  t.mock.method(BusinessMember, 'find', () =>
    chainResult([{ status: 'active', canLogin: true, businessId: { status: 'active' } }])
  );

  const app = await buildApp();
  t.after(() => app.close());

  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/refresh',
    payload: { refreshToken },
  });
  assert.equal(res.statusCode, 200);
  const body = res.json();
  assert.ok(body.accessToken);
  assert.ok(body.refreshToken);
  assert.equal(body.user.id, String(userId));
});

test('POST /auth/refresh rejects invalid, expired, or access tokens with 401', async (t) => {
  const userId = new mongoose.Types.ObjectId();
  const { accessToken } = signTokens({ _id: userId, userType: 'business_owner' });
  const expired = jwt.sign({ sub: String(userId), userType: 'business_owner' }, env.jwtRefreshSecret, {
    expiresIn: '-1s',
  });

  const app = await buildApp();
  t.after(() => app.close());

  for (const token of ['not-a-valid-jwt-token-at-all', accessToken, expired]) {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      payload: { refreshToken: token },
    });
    assert.equal(res.statusCode, 401);
    assert.equal(res.json().code, 'INVALID_REFRESH_TOKEN');
  }
});

test('POST /auth/refresh blocks suspended user, suspended business, and login-disabled staff', async (t) => {
  const userId = new mongoose.Types.ObjectId();
  const baseUser = { _id: userId, userType: 'business_employee', status: 'active' };
  const { refreshToken } = signTokens(baseUser);

  const app = await buildApp();
  t.after(() => app.close());

  // 1. Suspended user
  const userMock = t.mock.method(User, 'findById', async () => ({ ...baseUser, status: 'suspended' }));
  let res = await app.inject({ method: 'POST', url: '/api/v1/auth/refresh', payload: { refreshToken } });
  assert.equal(res.statusCode, 403);
  assert.equal(res.json().code, 'USER_SUSPENDED');

  // 2. Login disabled staff
  userMock.mock.mockImplementation(async () => baseUser);
  const memberMock = t.mock.method(BusinessMember, 'find', () =>
    chainResult([{ status: 'active', canLogin: false, businessId: { status: 'active' } }])
  );
  res = await app.inject({ method: 'POST', url: '/api/v1/auth/refresh', payload: { refreshToken } });
  assert.equal(res.statusCode, 403);
  assert.equal(res.json().code, 'LOGIN_DISABLED');

  // 3. Suspended business
  memberMock.mock.mockImplementation(() =>
    chainResult([{ status: 'active', canLogin: true, businessId: { status: 'suspended' } }])
  );
  res = await app.inject({ method: 'POST', url: '/api/v1/auth/refresh', payload: { refreshToken } });
  assert.equal(res.statusCode, 403);
  assert.equal(res.json().code, 'BUSINESS_SUSPENDED');
});

