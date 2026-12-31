import test from 'node:test';
import assert from 'node:assert/strict';
import { filterVaultShelf, sopOptionsFor } from '../lib/vault-filter.ts';

const doc = (id, category, siteId, department, extra = {}) => ({
  id, category, siteId, department, title: id, summary: null, documentCode: null,
  section: null, ...extra
});

const documents = [
  doc('sop-a', 'sop-swp', 'site-a', 'Electrical', { documentCode: 'SOP-ELE-01' }),
  doc('sop-all', 'sop-swp', null, null, { documentCode: 'SOP-ALL-01' }),
  doc('ra-a1', 'risk-assessments', 'site-a', 'Electrical', { title: 'JHA for SOP-ELE-01' }),
  doc('ra-a2', 'risk-assessments', 'site-a', 'Mechanical'),
  doc('ra-b1', 'risk-assessments', 'site-b', 'Electrical'),
  doc('ra-all', 'risk-assessments', null, null),
  doc('pol-a', 'policies-procedures', 'site-a', 'Electrical')
];

test('default all locations, departments and SOPs show every document on the shelf', () => {
  assert.deepEqual(filterVaultShelf(documents, 'sop-swp').map((d) => d.id), ['sop-a', 'sop-all']);
  assert.deepEqual(filterVaultShelf(documents, 'risk-assessments').map((d) => d.id), ['ra-a1', 'ra-a2', 'ra-b1', 'ra-all']);
});

test('by location includes that site plus company-wide documents', () => {
  assert.deepEqual(filterVaultShelf(documents, 'risk-assessments', { locationId: 'site-a' }).map((d) => d.id), ['ra-a1', 'ra-a2', 'ra-all']);
  assert.deepEqual(filterVaultShelf(documents, 'sop-swp', { locationId: 'site-b' }).map((d) => d.id), ['sop-all']);
});

test('by department keeps documents without a department visible', () => {
  assert.deepEqual(filterVaultShelf(documents, 'risk-assessments', { department: 'Electrical' }).map((d) => d.id), ['ra-a1', 'ra-b1', 'ra-all']);
});

test('by SOP matches an explicit reference first, otherwise the SOP location/department scope', () => {
  assert.deepEqual(filterVaultShelf(documents, 'risk-assessments', { sopId: 'sop-a' }).map((d) => d.id), ['ra-a1', 'ra-all']);
  assert.deepEqual(filterVaultShelf(documents, 'risk-assessments', { locationId: 'site-a', sopId: 'sop-all' }).map((d) => d.id), ['ra-a1', 'ra-a2', 'ra-all']);
  assert.deepEqual(sopOptionsFor(documents, 'site-a').map((d) => d.id), ['sop-a', 'sop-all']);
});

test('compliance shelf filters by database document type', () => {
  const compliance = [
    doc('tpi', 'legal-compliance', 'site-a', null, { documentType: 'tpi' }),
    doc('cal', 'legal-compliance', 'site-a', null, { documentType: 'calibration' }),
    doc('msds', 'legal-compliance', null, null, { documentType: 'msds' }),
    doc('other', 'legal-compliance', 'site-b', null, { documentType: 'other' })
  ];
  assert.deepEqual(filterVaultShelf(compliance, 'legal-compliance').map((d) => d.id), ['tpi', 'cal', 'msds', 'other']);
  assert.deepEqual(filterVaultShelf(compliance, 'legal-compliance', { documentType: 'msds' }).map((d) => d.id), ['msds']);
  assert.deepEqual(filterVaultShelf(compliance, 'legal-compliance', { locationId: 'site-a', documentType: 'calibration' }).map((d) => d.id), ['cal']);
});
