import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { queueReport, pendingReports, syncQueuedReports } from '../lib/offline-report-queue.ts';
import { toReportEnvelope, createReportSender } from '../lib/report-pipeline.ts';
import { receiveReport } from '../lib/reporting/receive.ts';

const report = { type: 'Grievance', category: 'Welfare', area: 'Workshop', department: null, incidentAt: '2026-01-01T10:00:00.000Z', description: 'A confidential concern', immediateAction: '', severity: null, anonymous: true, employee: { id: 'employee', name: 'Do not serialize' }, photoName: 'secret.jpg', photo: new Blob(['photo'], { type: 'image/jpeg' }) };
const authority = { companyId: 'company-a', maySubmitToSite: async id => id === 'site-a', mayReportAsEmployee: async id => id === 'verified-employee' };
const base = { version: 1, requestId: '123e4567-e89b-42d3-a456-426614174000', tenantId: 'company-a', siteId: 'site-a', clientCreatedAt: '2026-01-01T10:00:00.000Z', report: { type: 'Grievance', category: 'Welfare', area: 'Workshop', department: null, incidentAt: '2026-01-01T10:00:00.000Z', description: 'A confidential concern', immediateAction: '', severity: null, anonymous: true, employeeId: null }, attachment: null };

test('the versioned envelope strips personal directory fields and carries the attachment separately', async () => {
  const entry = await queueReport('pipeline-company', 'site-a', report);
  const envelope = toReportEnvelope(entry);
  assert.equal(envelope.report.employeeId, null);
  assert.equal('employee' in envelope.report, false);
  assert.equal('photoName' in envelope.report, false);
  assert.equal(await envelope.attachment.text(), 'photo');
});

test('only a matching durable acknowledgement removes the queued report', async () => {
  await syncQueuedReports('pipeline-company', createReportSender(async entry => ({ accepted: true, requestId: entry.requestId, tenantId: 'other-company' })));
  assert.equal((await pendingReports('pipeline-company')).length, 1);
  await syncQueuedReports('pipeline-company', createReportSender(async () => { throw new Error('offline'); }));
  assert.equal((await pendingReports('pipeline-company')).length, 1);
  await syncQueuedReports('pipeline-company', createReportSender(async entry => ({ accepted: true, requestId: entry.requestId, tenantId: entry.tenantId })));
  assert.equal((await pendingReports('pipeline-company')).length, 0);
});

test('server intake rejects spoofed tenants, sites and unverified reporter identities', async () => {
  const repository = { save: async () => { assert.fail('unauthorized input must never reach storage'); } };
  assert.equal((await receiveReport({ ...base, tenantId: 'company-b' }, authority, repository)).reason, 'unauthorized');
  assert.equal((await receiveReport({ ...base, siteId: 'site-b' }, authority, repository)).reason, 'unauthorized');
  assert.equal((await receiveReport({ ...base, report: { ...base.report, anonymous: false, employeeId: 'unverified' } }, authority, repository)).reason, 'unauthorized');
  assert.equal((await receiveReport({ ...base, report: { ...base.report, employeeId: 'leaked-identity' } }, authority, repository)).reason, 'invalid');
  assert.equal((await receiveReport({ ...base, report: { ...base.report, type: 'Hazard' } }, authority, repository)).reason, 'invalid');
});

test('intake classifies private records, strips extra fields and handles repository outcomes', async () => {
  let saved;
  const repository = { save: async record => { saved = record; return 'created'; } };
  const result = await receiveReport({ ...base, isAdmin: true, report: { ...base.report, extra: 'ignore' } }, authority, repository);
  assert.deepEqual(result, { accepted: true, requestId: base.requestId, tenantId: 'company-a' });
  assert.equal(saved.visibility, 'private');
  assert.equal(saved.companyId, 'company-a');
  assert.equal('isAdmin' in saved, false);
  assert.equal('extra' in saved.report, false);
  const publicReport = { ...base, report: { ...base.report, type: 'Hazard', category: 'Physical', severity: 3, immediateAction: 'Barricaded area', anonymous: false, employeeId: 'verified-employee' } };
  await receiveReport(publicReport, authority, repository);
  assert.equal(saved.visibility, 'safety');
  assert.equal((await receiveReport(base, authority, { save: async () => 'duplicate' })).accepted, true);
  assert.equal((await receiveReport(base, authority, { save: async () => 'conflict' })).reason, 'conflict');
  assert.equal((await receiveReport(base, authority, { save: async () => { throw new Error('outage'); } })).reason, 'unavailable');
});

test('oversized attachments and invalid payloads are rejected', async () => {
  const repo = { save: async () => { assert.fail('invalid input must not be saved'); } };
  assert.equal((await receiveReport({ ...base, attachment: new Blob([new Uint8Array(12 * 1024 * 1024 + 1)]) }, authority, repo)).reason, 'invalid');
  assert.equal((await receiveReport({ ...base, requestId: 'not-a-uuid' }, authority, repo)).reason, 'invalid');
  assert.equal((await receiveReport({ ...base, report: { ...base.report, description: '' } }, authority, repo)).reason, 'invalid');
  assert.equal((await receiveReport({ ...base, report: { ...base.report, type: 'Hazard', anonymous: false, employeeId: 'verified-employee' } }, authority, repo)).reason, 'invalid');
});
