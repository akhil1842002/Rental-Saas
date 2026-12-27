import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeIndianPhone,
  indianPhoneRequired,
  indianPhoneOptional,
} from '../src/utils/validators.js';

test('normalizeIndianPhone strips punctuation and leading 91 country code', () => {
  assert.equal(normalizeIndianPhone('9876543210'), '9876543210');
  assert.equal(normalizeIndianPhone('+91 98765-43210'), '9876543210');
  assert.equal(normalizeIndianPhone('919876543210'), '9876543210');
  assert.equal(normalizeIndianPhone('  6123 456 789 '), '6123456789');
});

test('indianPhoneRequired accepts valid 10-digit numbers starting with 6-9', () => {
  for (const num of ['6000000000', '7123456789', '8989898989', '9876543210', '+91-9876543210']) {
    const res = indianPhoneRequired.safeParse(num);
    assert.equal(res.success, true, `expected ${num} to pass`);
    assert.equal(res.data.length, 10);
  }
});

test('indianPhoneRequired rejects invalid prefixes, lengths, and empty strings', () => {
  for (const bad of ['', '   ', '5876543210', '0987654321', '987654321', '98765432101', 'abcdefghij']) {
    const res = indianPhoneRequired.safeParse(bad);
    assert.equal(res.success, false, `expected ${JSON.stringify(bad)} to fail`);
  }
});

test('indianPhoneOptional allows empty or undefined but validates when entered', () => {
  assert.equal(indianPhoneOptional.parse(undefined), '');
  assert.equal(indianPhoneOptional.parse(''), '');
  assert.equal(indianPhoneOptional.parse('   '), '');
  assert.equal(indianPhoneOptional.parse('+91 8123456789'), '8123456789');
  assert.equal(indianPhoneOptional.safeParse('4123456789').success, false);
  assert.equal(indianPhoneOptional.safeParse('98765').success, false);
});

