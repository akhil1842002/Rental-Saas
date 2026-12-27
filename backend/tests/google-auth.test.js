import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { User } from '../src/models/User.js';
import { BusinessMember } from '../src/models/BusinessMember.js';

process.env.NODE_ENV = 'test';
const { buildApp } = await import('../src/app.js');

test('User model stores optional googleId cleanly', () => {
  const user = new User({
    name: 'Google Owner',
    phone: '9876543210',
    email: 'owner@gmail.com',
    googleId: 'google-sub-12345',
    passwordHash: 'hashed-pw',
    userType: 'business_owner',
  });
  assert.equal(user.validateSync(), undefined);
  assert.equal(user.googleId, 'google-sub-12345');
});

test('POST /auth/google rejects missing or short idToken with 400', async (t) => {
  const app = await buildApp();
  t.after(() => app.close());

  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/google',
    payload: { idToken: 'short' },
  });
  assert.equal(res.statusCode, 400);
});

test('POST /auth/google returns needsBusiness for verified new Google account', async (t) => {
  const app = await buildApp();
  t.after(() => app.close());

  process.env.GOOGLE_CLIENT_ID = 'test-web-client-id.apps.googleusercontent.com';
  t.after(() => {
    delete process.env.GOOGLE_CLIENT_ID;
  });

  t.mock.method(globalThis, 'fetch', async () => ({
    ok: true,
    json: async () => ({
      sub: 'sub-new-user-1',
      email: 'newowner@gmail.com',
      email_verified: 'true',
      name: 'New Owner',
      aud: 'test-web-client-id.apps.googleusercontent.com',
    }),
  }));
  t.mock.method(User, 'findOne', async () => null);

  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/google',
    payload: { idToken: 'valid-dummy-google-id-token-123456' },
  });
  assert.equal(res.statusCode, 200);
  const body = res.json();
  assert.equal(body.needsBusiness, true);
  assert.equal(body.googleProfile.email, 'newowner@gmail.com');
  assert.equal(body.googleProfile.name, 'New Owner');
});

test('POST /auth/google rejects unverified email or wrong audience with 401', async (t) => {
  const app = await buildApp();
  t.after(() => app.close());

  process.env.GOOGLE_CLIENT_ID = 'expected-client-id';
  t.after(() => {
    delete process.env.GOOGLE_CLIENT_ID;
  });

  t.mock.method(globalThis, 'fetch', async () => ({
    ok: true,
    json: async () => ({
      sub: 'sub-1',
      email: 'bad@gmail.com',
      email_verified: 'true',
      aud: 'other-app-client-id',
    }),
  }));

  const resAud = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/google',
    payload: { idToken: 'valid-dummy-google-id-token-123456' },
  });
  assert.equal(resAud.statusCode, 401);
  assert.equal(resAud.json().code, 'GOOGLE_AUDIENCE_MISMATCH');
});

test('POST /auth/google signs in existing user and links googleId', async (t) => {
  const app = await buildApp();
  t.after(() => app.close());

  process.env.GOOGLE_CLIENT_ID = 'test-web-client-id';
  t.after(() => {
    delete process.env.GOOGLE_CLIENT_ID;
  });

  let saved = false;
  const fakeUser = {
    _id: new mongoose.Types.ObjectId(),
    name: 'Existing Owner',
    phone: '9876543210',
    email: 'existing@gmail.com',
    userType: 'business_owner',
    status: 'active',
    platformPermissions: [],
    preferredLanguage: 'en',
    isWhatsappNumber: true,
    googleId: undefined,
    save: async function save() {
      saved = true;
    },
  };

  t.mock.method(globalThis, 'fetch', async () => ({
    ok: true,
    json: async () => ({
      sub: 'sub-existing-99',
      email: 'existing@gmail.com',
      email_verified: 'true',
      name: 'Existing Owner',
      aud: 'test-web-client-id',
    }),
  }));
  t.mock.method(User, 'findOne', async () => fakeUser);
  t.mock.method(BusinessMember, 'find', () => ({
    populate: () => ({
      populate: async () => [],
    }),
  }));

  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/google',
    payload: { idToken: 'valid-dummy-google-id-token-123456' },
  });
  assert.equal(res.statusCode, 200);
  const body = res.json();
  assert.equal(body.needsBusiness, false);
  assert.ok(body.accessToken);
  assert.equal(fakeUser.googleId, 'sub-existing-99');
  assert.equal(saved, true);
});

