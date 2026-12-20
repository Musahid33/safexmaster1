import test from 'node:test';
import assert from 'node:assert/strict';
import { expiryDays, expiryStatus } from '../lib/expiry-tracker.ts';

test('expiry statuses use non-overlapping calendar-day thresholds', () => {
  const today = '2026-11-14';
  for (const [date, days, status] of [
    ['2026-11-13', -1, 'Expired'], ['2026-11-14', 0, 'Critical'],
    ['2026-11-21', 7, 'Critical'], ['2026-11-22', 8, 'Due soon'],
    ['2026-12-14', 30, 'Due soon'], ['2026-12-15', 31, 'Valid']
  ]) {
    assert.equal(expiryDays(date, today), days);
    assert.equal(expiryStatus(days), status);
  }
});
