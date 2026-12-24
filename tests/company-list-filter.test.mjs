import test from 'node:test';
import assert from 'node:assert/strict';
import { filterCompanies } from '../lib/company-list-filter.ts';
const rows = [{ name: 'Acme Steel', slug: 'acme', code: 'A1', active: true, plan: 'trial' }, { name: 'Beta', slug: 'beta', code: null, active: false, plan: 'pro' }];
test('filter companies by name, slug, code, status and plan', () => {
  assert.deepEqual(filterCompanies(rows, ' ACME ', 'all', 'all'), [rows[0]]);
  assert.deepEqual(filterCompanies(rows, 'a1', 'active', 'trial'), [rows[0]]);
  assert.deepEqual(filterCompanies(rows, '', 'suspended', 'pro'), [rows[1]]);
  assert.deepEqual(filterCompanies(rows, 'beta', 'active', 'all'), []);
});
