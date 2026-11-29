import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DRAFT_VERSION, DRAFT_MAX_AGE_MS, draftStorageKey, draftHasContent, usableDraft
} from '../lib/report-draft.ts';

test('draft keys are scoped per tenant and per report type', () => {
  assert.notEqual(draftStorageKey('tenant-a', 'Hazard'), draftStorageKey('tenant-b', 'Hazard'));
  assert.notEqual(draftStorageKey('tenant-a', 'Hazard'), draftStorageKey('tenant-a', 'Near Miss'));
  // A tenant or type with awkward characters must not be able to collide with another key.
  assert.notEqual(draftStorageKey('a:b', 'Hazard'), draftStorageKey('a', 'b:Hazard'));
});

const base = {
  version: DRAFT_VERSION, savedAt: new Date().toISOString(), type: 'Hazard',
  category: 'Mechanical', employeeQuery: 'DEMO-30', employeeNo: 'DEMO-3001',
  location: 'Dumper Workshop', department: 'Maintenance', incidentAt: '2026-11-20T09:00',
  description: 'Hydraulic hose leaking under pressure', immediateAction: 'Machine isolated',
  severity: 4, anonymous: false, photoName: 'hose.jpg'
};

test('is a draft worth restoring?', () => {
  assert.equal(draftHasContent(null), false);
  assert.equal(draftHasContent({}), false);
  assert.equal(draftHasContent({ description: '   ' }), false);
  assert.equal(draftHasContent({ description: 'Leaking hose' }), true);
  assert.equal(draftHasContent({ category: 'Fire' }), true);
  assert.equal(draftHasContent({ severity: 5 }), true);
  assert.equal(draftHasContent({ location: 'Workshop' }), true);
});

test('a draft is dropped when it is stale or from an older schema', () => {
  const now = Date.now();
  assert.deepEqual(usableDraft(base, now), base);
  // Older than the retention window: discarded, not silently shown a week later.
  const stale = { ...base, savedAt: new Date(now - DRAFT_MAX_AGE_MS - 1000).toISOString() };
  assert.equal(usableDraft(stale, now), null);
  // A schema bump must invalidate, not crash on missing fields.
  assert.equal(usableDraft({ ...base, version: DRAFT_VERSION + 1 }, now), null);
  // A corrupt timestamp cannot poison the form.
  assert.equal(usableDraft({ ...base, savedAt: 'not-a-date' }, now), null);
  // An empty draft is not worth reopening a form for.
  assert.equal(usableDraft({ ...base, description: '', immediateAction: '', location: '', department: '', category: null, employeeNo: null, severity: null }, now), null);
});
