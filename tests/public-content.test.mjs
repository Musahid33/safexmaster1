import test from 'node:test';
import assert from 'node:assert/strict';
import { forSite, parsePublicContent } from '../lib/public-content.ts';

const COMPANY = 'f7bd5225-6bf6-49ec-a9d0-92bbc8f974c3';
const OTHER_COMPANY = '11111111-2222-4333-8444-555555555555';
const SITE_A = 'c825bc68-6300-48b0-bf69-7858587d19bc';
const SITE_B = '2b2f0c6d-2d5f-4a1d-9b6a-3f5a3c6f9a01';
const FOREIGN_SITE = '8c2a7e1c-9a8d-4bd2-8c4f-0b19ef21a002';
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const AT = '2026-12-01T09:30:00+00:00';

const payload = (overrides = {}) => ({
  companyId: COMPANY, companySlug: 'company-a',
  events: [], circulars: [], documents: [], rewards: [], training: [], alerts: [], lifeSavingRules: [],
  ...overrides
});
const parse = (value, sites = [SITE_A, SITE_B]) => parsePublicContent(value, COMPANY, 'company-a', sites);

test('content for a different company or slug is rejected outright', () => {
  assert.ok(parse(payload()));
  assert.equal(parse(payload({ companyId: OTHER_COMPANY })), null);
  assert.equal(parse(payload({ companySlug: 'company-b' })), null);
  assert.equal(parsePublicContent(payload(), 'not-a-uuid', 'company-a', [SITE_A]), null);
  for (const bad of [null, undefined, 'text', [], 42]) assert.equal(parse(bad), null);
});

test('rows tagged to a site the portal does not publish are dropped', () => {
  const result = parse(payload({ circulars: [
    { id: id(1), siteId: null, kind: 'circular', title: 'Company-wide', body: 'b', attachmentUrl: null, publishedAt: AT },
    { id: id(2), siteId: SITE_A, kind: 'notice', title: 'Site A only', body: null, attachmentUrl: null, publishedAt: AT },
    { id: id(3), siteId: FOREIGN_SITE, kind: 'circular', title: 'Another tenant site', body: null, attachmentUrl: null, publishedAt: AT },
    { id: id(4), siteId: 'not-a-uuid', kind: 'circular', title: 'Malformed tag', body: null, attachmentUrl: null, publishedAt: AT }
  ] }));
  assert.deepEqual(result.circulars.map((row) => row.title), ['Company-wide', 'Site A only']);
  assert.deepEqual(forSite(result.circulars, SITE_A).map((row) => row.title), ['Company-wide', 'Site A only']);
  assert.deepEqual(forSite(result.circulars, SITE_B).map((row) => row.title), ['Company-wide']);
  assert.deepEqual(forSite(result.circulars, null).map((row) => row.title), ['Company-wide']);
});

test('a malformed row is dropped without discarding the rest of the list', () => {
  const result = parse(payload({
    events: [
      { id: id(1), siteId: SITE_A, siteName: 'Site A', title: 'Safety week', description: 'Opening', startsAt: AT },
      { id: id(1), siteId: SITE_A, siteName: 'Site A', title: 'Duplicate id', description: null, startsAt: AT },
      { id: id(2), siteId: SITE_A, siteName: 'Site A', title: '   ', description: null, startsAt: AT },
      { id: id(3), siteId: SITE_A, siteName: 'Site A', title: 'Bad date', description: null, startsAt: 'yesterday' },
      { id: 'x', siteId: SITE_A, siteName: 'Site A', title: 'Bad id', description: null, startsAt: AT },
      'not-a-row'
    ],
    circulars: [{ id: id(4), siteId: null, kind: 'memo', title: 'Unknown kind', body: null, attachmentUrl: null, publishedAt: AT }],
    training: 'not-a-list'
  }));
  assert.deepEqual(result.events, [{ id: id(1), siteId: SITE_A, siteName: 'Site A', title: 'Safety week', description: 'Opening', startsAt: AT }]);
  assert.deepEqual(result.circulars, []);
  assert.deepEqual(result.training, []);
});

test('only https links are published and optional fields default safely', () => {
  const doc = { id: id(1), siteId: null, categoryKey: 'sop_swp', title: 'Lockout SOP', documentType: 'sop', validUpto: '2027-03-31', effectiveDate: '31-03-2026' };
  const result = parse(payload({
    documents: [
      { ...doc, externalUrl: 'https://files.example/sop.pdf' },
      { ...doc, id: id(2), externalUrl: 'javascript:alert(1)' },
      { ...doc, id: id(3), externalUrl: 'http://files.example/sop.pdf' },
      { ...doc, id: id(4), categoryKey: null }
    ],
    circulars: [{ id: id(5), siteId: null, kind: 'notice', title: 'N', body: null, attachmentUrl: '//evil.example/x', publishedAt: AT }],
    alerts: [{ id: id(6), siteId: SITE_B, siteName: 'Site B', categoryKey: 'first_aid', title: 'Cut finger', occurredAt: AT,
      immediateActions: ['First aid given', 7, '  '], correctiveActions: 'none' }],
    rewards: [{ id: id(7), siteId: SITE_A, title: 'Safety star', createdAt: AT }],
    lifeSavingRules: [{ siteId: null, title: 'Wear a harness', text: 'Above 1.8 m' }, { siteId: FOREIGN_SITE, title: 'Other tenant rule', text: '' }, { siteId: null, title: '' }]
  }));
  assert.deepEqual(result.documents.map((row) => row.externalUrl), ['https://files.example/sop.pdf', null, null]);
  assert.equal(result.documents[0].validUpto, '2027-03-31');
  assert.equal(result.documents[0].effectiveDate, null, 'a non-ISO date is treated as not provided');
  assert.equal(result.circulars[0].attachmentUrl, null);
  assert.deepEqual(result.alerts[0], { id: id(6), siteId: SITE_B, siteName: 'Site B', categoryKey: 'first_aid', title: 'Cut finger', occurredAt: AT,
    area: null, description: '', rootCause: null, immediateActions: ['First aid given'], correctiveActions: [], lessonsLearned: [] });
  assert.deepEqual(result.rewards[0], { id: id(7), siteId: SITE_A, title: 'Safety star', description: null, recipientName: null, createdAt: AT });
  assert.deepEqual(result.lifeSavingRules, [{ siteId: null, title: 'Wear a harness', text: 'Above 1.8 m' }]);
});
