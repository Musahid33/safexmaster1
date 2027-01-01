import test from 'node:test';
import assert from 'node:assert/strict';
import { filterFeedArchive, formatFeedMonth, homeFeedMonth } from '../lib/home-content.ts';

const SITE_A = 'site-a';
const SITE_B = 'site-b';
const item = (id, type, date, siteId) => ({
  id, type, date, siteId, title: id, summary: '', details: '', location: null
});

const feed = [
  item('c1', 'Circular', '2026-11-30T18:30:00Z', SITE_A), // 2026-12-01 IST
  item('n1', 'Notice', '2026-12-05T04:00:00+05:30', SITE_B),
  item('c2', 'Circular', '2026-12-15T10:00:00+05:30', null),   // company-wide
  item('e1', 'Event', '2027-01-10T04:30:00Z', SITE_A),         // 2027-01-10 IST
  item('n2', 'Notice', '2027-01-20T10:00:00+05:30', SITE_A)
];

test('feed month uses the portal time zone and formats readable labels', () => {
  assert.equal(homeFeedMonth('2026-11-30T18:30:00Z'), '2026-12');
  assert.equal(homeFeedMonth('not-a-date'), '');
  assert.equal(formatFeedMonth('2027-01', 'en-IN'), 'January 2027');
});

test('default all locations and all months show every circular and notice', () => {
  assert.deepEqual(filterFeedArchive(feed, 'updates').map((i) => i.id), ['c1', 'n1', 'c2', 'n2']);
  assert.deepEqual(filterFeedArchive(feed, 'events').map((i) => i.id), ['e1']);
});

test('by location includes that site plus company-wide rows', () => {
  assert.deepEqual(filterFeedArchive(feed, 'updates', { locationId: SITE_A }).map((i) => i.id), ['c1', 'c2', 'n2']);
  assert.deepEqual(filterFeedArchive(feed, 'events', { locationId: SITE_B }), []);
});

test('by month filters by the visible IST month and combines with location', () => {
  assert.deepEqual(filterFeedArchive(feed, 'updates', { month: '2026-12' }).map((i) => i.id), ['c1', 'n1', 'c2']);
  assert.deepEqual(filterFeedArchive(feed, 'updates', { locationId: SITE_A, month: '2027-01' }).map((i) => i.id), ['n2']);
  assert.deepEqual(filterFeedArchive(feed, 'events', { month: '2026-12' }), []);
});
