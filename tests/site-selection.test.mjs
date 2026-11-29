import test from 'node:test';
import assert from 'node:assert/strict';
import { forSelectedSite, initialSiteId, siteStorageKey, validSavedSiteId } from '../lib/site-selection.ts';

test('remembered sites are validated and tenant keys are isolated', () => {
  assert.notEqual(siteStorageKey('tenant-a'), siteStorageKey('tenant-b'));
  const sites = [{ id: 'one' }, { id: 'two' }];
  assert.equal(validSavedSiteId('two', sites), 'two');
  assert.equal(validSavedSiteId('removed', sites), null);
  assert.equal(validSavedSiteId(null, sites), null);
  assert.equal(validSavedSiteId('one', []), null);
});

test('only recognitions for the selected site are displayed', () => {
  const items = [{ id: 'a', siteId: 'one' }, { id: 'b', siteId: 'two' }, { id: 'c', siteId: 'one' }];
  assert.deepEqual(forSelectedSite(items, 'one').map((item) => item.id), ['a', 'c']);
  assert.deepEqual(forSelectedSite(items, 'two').map((item) => item.id), ['b']);
  assert.deepEqual(forSelectedSite(items, null), []);
});


test('a single site is selected automatically while multiple sites use a valid saved choice', () => {
  const one = [{ id: 'one' }];
  const multiple = [...one, { id: 'two' }];
  assert.equal(initialSiteId(null, one), 'one');
  assert.equal(initialSiteId('removed', one), 'one');
  assert.equal(initialSiteId('two', multiple), 'two');
  assert.equal(initialSiteId(null, multiple), null);
  assert.equal(initialSiteId('removed', multiple), null);
  assert.equal(initialSiteId(null, []), null);
});

test('department filtering is site-scoped and keeps site-wide records visible', async () => {
  const { departmentsForSite, matchesDepartment, forSelectedDepartment, groupByDepartment } = await import('../lib/department-filter.ts');
  const departments = [
    { id: 'a1', siteId: 'one', name: 'Mining' },
    { id: 'a2', siteId: 'one', name: 'Electrical' },
    { id: 'b1', siteId: 'two', name: 'Workshop' }
  ];

  // A department belongs to exactly one site, so options never leak across locations.
  assert.deepEqual(departmentsForSite(departments, 'one').map((d) => d.name), ['Mining', 'Electrical']);
  assert.deepEqual(departmentsForSite(departments, 'two').map((d) => d.name), ['Workshop']);
  assert.deepEqual(departmentsForSite(departments, null), []);
  assert.deepEqual(departmentsForSite(null, 'one'), []);

  // No filter matches everything, including records with no department.
  assert.equal(matchesDepartment('Mining', null), true);
  assert.equal(matchesDepartment(null, null), true);
  assert.equal(matchesDepartment('Mining', 'Mining'), true);
  assert.equal(matchesDepartment('mining', 'Mining'), true);
  assert.equal(matchesDepartment('Electrical', 'Mining'), false);
  // Site-wide content (no department) is never hidden by a department filter.
  assert.equal(matchesDepartment(null, 'Mining'), true);
  assert.equal(matchesDepartment('', 'Mining'), true);

  const rows = [
    { id: 'r1', department: 'Mining' },
    { id: 'r2', department: 'Electrical' },
    { id: 'r3', department: null }
  ];
  assert.deepEqual(forSelectedDepartment(rows, null).map((r) => r.id), ['r1', 'r2', 'r3']);
  assert.deepEqual(forSelectedDepartment(rows, 'Mining').map((r) => r.id), ['r1', 'r3']);
  assert.deepEqual(forSelectedDepartment(rows, 'Electrical').map((r) => r.id), ['r2', 'r3']);

  // Grouping puts the site-wide bucket last so a worker reads their own department first.
  const groups = groupByDepartment(rows);
  assert.deepEqual(groups.map((g) => g.department), ['Electrical', 'Mining', null]);
  assert.deepEqual(groups[2].items.map((r) => r.id), ['r3']);
});
