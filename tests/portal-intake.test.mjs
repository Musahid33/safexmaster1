import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPortalDirectory, createPortalTransport } from '../lib/portal-client.ts';
import { MAX_PHOTO_BYTES, reportPhotoPath, sniffPhotoType } from '../lib/reporting/photo.ts';
import { createReportSender } from '../lib/report-pipeline.ts';
import { pendingReports, queueReport, syncQueuedReports } from '../lib/offline-report-queue.ts';

const COMPANY = 'f7bd5225-6bf6-49ec-a9d0-92bbc8f974c3';
const SITE = 'c825bc68-6300-48b0-bf69-7858587d19bc';
const REQUEST = '123e4567-e89b-42d3-a456-426614174000';
const bytes = (...values) => new Uint8Array([...values, ...new Array(16).fill(0)]);

test('a photo is typed from its bytes, never from what the browser claims', () => {
  assert.deepEqual(sniffPhotoType(bytes(0xff, 0xd8, 0xff, 0xe0)), { mime: 'image/jpeg', extension: 'jpg' });
  assert.deepEqual(sniffPhotoType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)), { mime: 'image/png', extension: 'png' });
  assert.deepEqual(sniffPhotoType(new Uint8Array([...Buffer.from('RIFF'), 1, 2, 3, 4, ...Buffer.from('WEBPVP8 ')])), { mime: 'image/webp', extension: 'webp' });
  for (const text of ['<svg xmlns="http://www.w3.org/2000/svg">', '<html><script>', 'GIF89a', '%PDF-1.7', 'RIFF....WAVE', '']) {
    assert.equal(sniffPhotoType(new Uint8Array(Buffer.from(text))), null, text);
  }
  assert.equal(MAX_PHOTO_BYTES, 12 * 1024 * 1024);
});

test('a stored photo path is built from server ids only', () => {
  const jpeg = { mime: 'image/jpeg', extension: 'jpg' };
  assert.equal(reportPhotoPath(COMPANY, REQUEST, jpeg), `${COMPANY}/${REQUEST}.jpg`);
  assert.equal(reportPhotoPath(COMPANY.toUpperCase(), REQUEST, jpeg), `${COMPANY}/${REQUEST}.jpg`);
  for (const bad of ['', '..', '../other-company', `${COMPANY}/x`, 'not-a-uuid']) {
    assert.equal(reportPhotoPath(bad, REQUEST, jpeg), null, bad);
    assert.equal(reportPhotoPath(COMPANY, bad, jpeg), null, bad);
  }
});

test('the employee lookup is addressed to one company and ignores malformed rows', async () => {
  const calls = [];
  const fetcher = async (url) => {
    calls.push(String(url));
    return { ok: true, json: async () => ({ employees: [
      { id: 'u1', empNo: 'E-001', name: 'Asha Kumari', designation: 'Fitter', siteId: SITE, mobile: '9999999999' },
      { id: 'u2', empNo: '', name: 'No number', siteId: SITE },
      { id: 'u3', name: 'Missing fields' },
      'not-a-row'
    ] }) };
  };
  const directory = createPortalDirectory('company-a', fetcher);
  const matches = await directory.search(SITE, '  asha ');
  assert.deepEqual(matches, [{ id: 'u1', empNo: 'E-001', name: 'Asha Kumari', designation: 'Fitter', siteId: SITE, active: true }]);
  assert.equal(calls[0], `/api/portal/company-a/employees?site=${SITE}&q=asha`);
  assert.equal((await directory.findByEmployeeNo('', 'E-001')).id, 'u1');
  assert.equal(calls[1], '/api/portal/company-a/employees?no=E-001');
  await assert.rejects(createPortalDirectory('company-a', async () => ({ ok: false, json: async () => ({}) })).search(SITE, 'asha'));
  for (const slug of ['', '../admin', 'Company', 'a/b', 'a?x=1']) assert.throws(() => createPortalDirectory(slug, fetcher), slug);
});

test('a report is posted to its own company with the photo as a separate part', async () => {
  let sent;
  const transport = createPortalTransport('company-a', async (url, init) => {
    sent = { url: String(url), init };
    return { json: async () => ({ accepted: true, requestId: REQUEST, tenantId: COMPANY }) };
  });
  const photo = new Blob([bytes(0xff, 0xd8, 0xff)], { type: 'image/jpeg' });
  const ack = await transport({ version: 1, requestId: REQUEST, tenantId: COMPANY, siteId: SITE, clientCreatedAt: '2026-12-01T10:00:00.000Z',
    report: { type: 'Near Miss', category: null, area: 'Workshop', department: 'Mining', incidentAt: '2026-12-01T09:00:00.000Z', description: 'Loose guard rail', immediateAction: '', severity: null, anonymous: false, employeeId: 'u1' },
    attachment: photo });
  assert.deepEqual(ack, { accepted: true, requestId: REQUEST, tenantId: COMPANY });
  assert.equal(sent.url, '/api/portal/company-a/reports');
  assert.equal(sent.init.method, 'POST');
  const envelope = JSON.parse(sent.init.body.get('envelope'));
  assert.equal(envelope.siteId, SITE);
  assert.equal(envelope.report.description, 'Loose guard rail');
  assert.equal('attachment' in envelope, false, 'the photo never travels inside the JSON');
  assert.equal(sent.init.body.get('photo').size, photo.size);
  assert.throws(() => createPortalTransport('../admin'));
});

test('a rejected report stays on the device without holding back the next one', async () => {
  const tenant = 'intake-company';
  const report = (description) => ({ type: 'Grievance', category: 'Welfare', area: '', department: null, incidentAt: '2026-12-01T09:00:00.000Z', description, immediateAction: '', severity: null, anonymous: true, employee: null, photoName: null, photo: null });
  const rejected = await queueReport(tenant, SITE, report('First report, rejected by the server'));
  await new Promise((resolve) => setTimeout(resolve, 5));
  const accepted = await queueReport(tenant, SITE, report('Second report, accepted'));
  assert.equal(rejected.siteId, SITE, 'the report is queued under the selected site');

  const sender = createReportSender(async (envelope) => envelope.requestId === rejected.id
    ? { accepted: false, reason: 'unauthorized' }
    : { accepted: true, requestId: envelope.requestId, tenantId: envelope.tenantId });
  await syncQueuedReports(tenant, sender);
  assert.deepEqual((await pendingReports(tenant)).map((entry) => entry.id), [rejected.id]);

  // An unreachable server stops the run and keeps everything.
  await queueReport(tenant, SITE, report('Third report, queued while offline'));
  await syncQueuedReports(tenant, createReportSender(async () => { throw new Error('offline'); }));
  assert.equal((await pendingReports(tenant)).length, 2);
  assert.ok(accepted.id);
});
