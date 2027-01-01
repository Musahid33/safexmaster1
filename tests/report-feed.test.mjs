import test from 'node:test';
import assert from 'node:assert/strict';
import { FEED_TYPES, feedReference, feedSummary, parseReportFeed, parseStoredFeed } from '../lib/report-feed.ts';
import { PRIVATE_REPORT_TYPES, SAFETY_FEED_TYPES } from '../lib/report-visibility.ts';
import { createPortalReportFeed } from '../lib/portal-client.ts';

const COMPANY = '11111111-1111-4111-8111-111111111111';
const SITE = '22222222-2222-4222-8222-222222222222';
const OTHER_SITE = '33333333-3333-4333-8333-333333333333';
const ID = '3f2a9c1b-0000-4000-8000-000000000001';

const stored = (extra = {}) => ({
  id: ID, type: 'Near Miss', category: 'Slip & Fall', description: 'Oil on the walkway near bay 3', area: 'Bay 3',
  department: 'Maintenance', severity: '3', incidentAt: '2026-12-01T08:00:00+00:00', createdAt: '2026-12-01T09:00:00+00:00',
  status: 'in_progress', immediateAction: 'Cleaned', reporterName: 'Asha', photoPath: `${COMPANY}/abc.jpg`,
  siteId: SITE, siteName: 'Site A', ...extra
});

test('the feed carries exactly the shared safety types', () => {
  assert.deepEqual([...FEED_TYPES].sort(), [...SAFETY_FEED_TYPES].sort());
  for (const type of PRIVATE_REPORT_TYPES) assert.ok(!FEED_TYPES.includes(type));
});

test('a stored report becomes a feed row without its photo path', () => {
  const feed = parseStoredFeed({ companyId: COMPANY, total: 7, reports: [stored()] }, COMPANY, [SITE]);
  assert.equal(feed.total, 7);
  assert.equal(feed.reports[0].photoPath, `${COMPANY}/abc.jpg`);
  assert.deepEqual(feed.reports[0].report, {
    reference: 'NM-3F2A9C1B', type: 'Near Miss', category: 'Slip & Fall', area: 'Bay 3', department: 'Maintenance',
    severity: '3', occurredAt: '2026-12-01T08:00:00+00:00', filedAt: '2026-12-01T09:00:00+00:00', status: 'In Progress',
    summary: 'Oil on the walkway near bay 3', description: 'Oil on the walkway near bay 3', immediateAction: 'Cleaned',
    reporterName: 'Asha', hasPhoto: true, photoUrl: null, siteId: SITE, siteName: 'Site A'
  });
  assert.ok(!JSON.stringify(feed.reports[0].report).includes('abc.jpg'));
});

test('private types, other companies, unknown sites and foreign photos never pass the server check', () => {
  assert.equal(parseStoredFeed({ companyId: 'someone-else', total: 1, reports: [stored()] }, COMPANY, [SITE]), null);
  assert.equal(parseStoredFeed(null, COMPANY, [SITE]), null);
  const feed = parseStoredFeed({
    companyId: COMPANY, total: 9,
    reports: [
      ...PRIVATE_REPORT_TYPES.map((type) => stored({ type })),
      stored({ siteId: OTHER_SITE }),
      stored({ status: 'deleted' }),
      stored({ id: 'not-a-uuid' }),
      stored({ description: '   ' }),
      stored({ photoPath: 'another-company/abc.jpg', reporterName: null })
    ]
  }, COMPANY, [SITE]);
  assert.equal(feed.reports.length, 1);
  assert.equal(feed.reports[0].photoPath, null);
  assert.equal(feed.reports[0].report.hasPhoto, false);
  assert.equal(feed.reports[0].report.reporterName, null);
});

test('references and summaries are stable and short', () => {
  assert.equal(feedReference('Unsafe Act', ID), 'UA-3F2A9C1B');
  assert.equal(feedReference('Hazard', ID), 'HZ-3F2A9C1B');
  assert.equal(feedSummary('  two\n lines  '), 'two lines');
  const long = feedSummary('word '.repeat(80));
  assert.ok(long.length <= 141 && long.endsWith('…'));
});

test('the browser rejects a malformed answer and drops rows it must not show', () => {
  const row = {
    reference: 'NM-3F2A9C1B', type: 'Near Miss', description: 'Oil on the walkway', filedAt: '2026-12-01T09:00:00+00:00',
    status: 'Open', siteId: SITE, siteName: 'Site A', hasPhoto: true, photoUrl: 'https://files.example/signed?token=1', reporterName: 'Asha'
  };
  assert.equal(parseReportFeed({ error: 'unavailable' }, [SITE]), null);
  assert.equal(parseReportFeed('nope', [SITE]), null);
  const feed = parseReportFeed({
    total: 5,
    reports: [row, { ...row, type: 'Grievance' }, { ...row, siteId: OTHER_SITE }, { ...row, status: 'open' }, { ...row, reference: 'NM-2', photoUrl: 'javascript:alert(1)' }]
  }, [SITE]);
  assert.equal(feed.total, 5);
  assert.deepEqual(feed.reports.map((report) => [report.reference, report.photoUrl]), [
    ['NM-3F2A9C1B', 'https://files.example/signed?token=1'],
    ['NM-2', null]
  ]);
  assert.equal(feed.reports[0].summary, 'Oil on the walkway');
});

test('the feed loader asks for all locations by default and one site on request', async () => {
  const calls = [];
  const fetcher = async (url) => { calls.push(url); return { ok: true, json: async () => ({ total: 0, reports: [] }) }; };
  const load = createPortalReportFeed('company-a', (value) => parseReportFeed(value, [SITE]), fetcher);
  assert.deepEqual(await load('', 0), { reports: [], total: 0 });
  await load(SITE, 100);
  assert.deepEqual(calls, ['/api/portal/company-a/reports?offset=0', `/api/portal/company-a/reports?offset=100&site=${SITE}`]);

  const failing = createPortalReportFeed('company-a', (value) => parseReportFeed(value, [SITE]), async () => ({ ok: false, json: async () => ({}) }));
  await assert.rejects(failing('', 0), /could not be loaded/i);
  const garbled = createPortalReportFeed('company-a', (value) => parseReportFeed(value, [SITE]), async () => ({ ok: true, json: async () => ({ error: 'x' }) }));
  await assert.rejects(garbled('', 0), /could not be loaded/i);
  assert.throws(() => createPortalReportFeed('../etc', () => null), /invalid company/i);
});
