import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CLEARED_ATTEMPTS, MAX_PIN_ATTEMPTS, PIN_LOCKOUT_MS, attemptsStorageKey, createStoredPin,
  isLockedOut, isValidPinFormat, lockoutMinutesLeft, pinFormatError, pinStorageKey,
  registerFailedAttempt, verifyPin
} from '../lib/passport-pin.ts';

test('PIN format is 4–6 digits and every rejection has a reason', () => {
  assert.equal(isValidPinFormat('1234'), true);
  assert.equal(isValidPinFormat('123456'), true);
  assert.equal(isValidPinFormat('123'), false);       // too short
  assert.equal(isValidPinFormat('1234567'), false);   // too long
  assert.equal(isValidPinFormat('12a4'), false);      // not digits
  assert.equal(isValidPinFormat(''), false);
  // A user must never be told only "invalid".
  assert.match(pinFormatError('12'), /at least 4/);
  assert.match(pinFormatError('1234567'), /at most 6/);
  assert.match(pinFormatError('abcd'), /digits/);
  assert.equal(pinFormatError('1234'), null);
});

test('the PIN is stored as a salted hash, never in clear text', async () => {
  const stored = await createStoredPin('2468');
  assert.ok(stored, 'WebCrypto must be available in Node 22');
  assert.equal(stored.version, 1);
  assert.ok(stored.salt.length > 0);
  assert.ok(stored.hash.length > 0);
  // The PIN itself must not be recoverable from the record.
  assert.ok(!JSON.stringify(stored).includes('2468'), 'plain PIN leaked into storage');
  // Two employees with the same PIN get different hashes because the salt is random.
  const second = await createStoredPin('2468');
  assert.notEqual(stored.hash, second.hash, 'salt must be random per employee');
  assert.notEqual(stored.salt, second.salt);
});

test('verification accepts the right PIN and rejects everything else', async () => {
  const stored = await createStoredPin('135790');
  assert.equal(await verifyPin('135790', stored), true);
  assert.equal(await verifyPin('135791', stored), false);
  assert.equal(await verifyPin('1234', stored), false);
  assert.equal(await verifyPin('', stored), false);
  // No stored PIN means fail closed, never open.
  assert.equal(await verifyPin('135790', null), false);
  // A record from a future schema version is not trusted.
  assert.equal(await verifyPin('135790', { ...stored, version: 99 }), false);
  // A corrupted salt cannot crash the check.
  assert.equal(await verifyPin('135790', { ...stored, salt: '!!!not-base64!!!' }), false);
});

test('repeated wrong PINs lock the card out for a fixed window', () => {
  const now = 1_700_000_000_000;
  let state = { failed: 0 };
  for (let attempt = 1; attempt < MAX_PIN_ATTEMPTS; attempt += 1) {
    state = registerFailedAttempt(state, now);
    assert.equal(state.failed, attempt);
    assert.equal(isLockedOut(state, now), false, 'must not lock before the limit');
  }
  // The attempt that reaches the limit starts the lockout and resets the counter.
  state = registerFailedAttempt(state, now);
  assert.equal(state.failed, 0);
  assert.equal(isLockedOut(state, now), true);
  assert.equal(lockoutMinutesLeft(state, now), PIN_LOCKOUT_MS / 60_000);
  // The lockout expires by itself; no permanent lock that support must undo.
  assert.equal(isLockedOut(state, now + PIN_LOCKOUT_MS + 1), false);
  assert.equal(lockoutMinutesLeft(state, now + PIN_LOCKOUT_MS + 1), 0);
  // A correct PIN clears everything.
  assert.deepEqual(CLEARED_ATTEMPTS, { failed: 0 });
});

test('PIN keys are scoped per tenant and per employee', () => {
  assert.notEqual(pinStorageKey('tenant-a', 'DEMO-3001'), pinStorageKey('tenant-b', 'DEMO-3001'));
  assert.notEqual(pinStorageKey('tenant-a', 'DEMO-3001'), pinStorageKey('tenant-a', 'DEMO-3002'));
  // Employee numbers are normalised to upper case: a lower-case ID must not create a second slot.
  assert.equal(pinStorageKey('t', 'demo-3001'), pinStorageKey('t', 'DEMO-3001'));
  assert.notEqual(attemptsStorageKey('t', 'DEMO-3001'), pinStorageKey('t', 'DEMO-3001'));
});
