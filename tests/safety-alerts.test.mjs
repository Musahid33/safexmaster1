import test from 'node:test';
import assert from 'node:assert/strict';
import { alertCalendarDate, currentAlertMonth, filterSafetyAlerts } from '../lib/safety-alert-filter.ts';

const alerts = [
  { id: 'a', category: 'First Aid', date: '2026-11-30T18:30:00Z' }, // 2026-12-01 in IST
  { id: 'b', category: 'LTI', date: '2026-12-05T04:00:00+05:30' },  // 2026-12-05
  { id: 'c', category: 'First Aid', date: '2026-12-15T10:00:00+05:30' }, // 2026-12-15
  { id: 'd', category: 'Red Risk', date: '2027-01-02T00:30:00Z' }   // 2027-01-02
];

test('calendar date and month use the portal time zone', () => {
  assert.deepEqual(alertCalendarDate('2026-11-30T18:30:00Z'), { day: '2026-12-01', month: '2026-12' });
  assert.equal(alertCalendarDate('not-a-date'), null);
  assert.equal(currentAlertMonth(new Date('2026-11-30T18:30:00Z')), '2026-12');
});

test('all dates and All category show every alert, newest first', () => {
  assert.deepEqual(filterSafetyAlerts(alerts, 'All', { mode: 'all' }).map((a) => a.id), ['d', 'c', 'b', 'a']);
});

test('month filter matches the visible IST calendar month', () => {
  assert.deepEqual(filterSafetyAlerts(alerts, 'All', { mode: 'month', month: '2026-12' }).map((a) => a.id), ['c', 'b', 'a']);
  assert.deepEqual(filterSafetyAlerts(alerts, 'All', { mode: 'month', month: '2027-01' }).map((a) => a.id), ['d']);
  assert.deepEqual(filterSafetyAlerts(alerts, 'All', { mode: 'month', month: '2026-11' }), []);
});

test('date range is inclusive and combines with category', () => {
  assert.deepEqual(filterSafetyAlerts(alerts, 'All', { mode: 'range', from: '2026-12-01', to: '2026-12-05' }).map((a) => a.id), ['b', 'a']);
  assert.deepEqual(filterSafetyAlerts(alerts, 'First Aid', { mode: 'range', from: '2026-12-01', to: '2026-12-15' }).map((a) => a.id), ['c', 'a']);
  assert.deepEqual(filterSafetyAlerts(alerts, 'All', { mode: 'range', from: '2027-01-01', to: '' }).map((a) => a.id), ['d']);
});

test('invalid controls and rows are ignored safely', () => {
  assert.deepEqual(filterSafetyAlerts(alerts, 'All', { mode: 'month', month: '' }).map((a) => a.id), ['d', 'c', 'b', 'a']);
  assert.deepEqual(filterSafetyAlerts(alerts, 'All', { mode: 'range', from: 'bad', to: 'also-bad' }).map((a) => a.id), ['d', 'c', 'b', 'a']);
  assert.deepEqual(filterSafetyAlerts([...alerts, { id: 'bad', category: 'All', date: 'yesterday' }], 'All', { mode: 'all' }).map((a) => a.id), ['d', 'c', 'b', 'a']);
});
