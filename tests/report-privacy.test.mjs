import { test } from 'node:test';
import assert from 'node:assert/strict';
import { supportsAnonymousReporting } from '../lib/report-privacy.ts';
test('anonymous option is limited to the requested report types', () => {
  for (const type of ['Grievance', 'Speak Up', 'Feedback']) assert.equal(supportsAnonymousReporting(type), true);
  for (const type of ['Suggestion', 'Near Miss', 'Hazard', 'Safety Observation', 'Unsafe Condition', 'Unsafe Act']) assert.equal(supportsAnonymousReporting(type), false);
});

test('the shared View Reports feed excludes personal channels', async () => {
  const { isSafetyFeedReport, SAFETY_FEED_TYPES, PRIVATE_REPORT_TYPES } = await import('../lib/report-visibility.ts');
  // Safety reports are what the feed is for.
  for (const type of ['Near Miss', 'Hazard', 'Safety Observation', 'Unsafe Condition', 'Unsafe Act']) {
    assert.equal(isSafetyFeedReport(type), true, `${type} should be visible in the feed`);
  }
  // These four must never appear in a list any worker can open.
  for (const type of ['Grievance', 'Speak Up', 'Suggestion', 'Feedback']) {
    assert.equal(isSafetyFeedReport(type), false, `${type} must stay out of the feed`);
  }
  // The two lists together cover every report type, with no overlap and nothing missing.
  const all = [...SAFETY_FEED_TYPES, ...PRIVATE_REPORT_TYPES];
  assert.equal(new Set(all).size, all.length, 'no type may appear in both lists');
  assert.equal(all.length, 9, 'every report type is classified');
});

test('site short name is derived for the location column', async () => {
  const { siteShortName } = await import('../lib/site-selection.ts');
  assert.equal(siteShortName({ name: 'West Bokaro (WBD)' }), 'WBD');
  assert.equal(siteShortName({ name: 'West Bokaro', code: 'WBD' }), 'WBD');
  assert.equal(siteShortName({ name: 'Bokaro Steel Plant (BSP)' }), 'BSP');
  assert.equal(siteShortName({ name: 'Kalyaneshwari' }), 'Kalyaneshwari');
  assert.equal(siteShortName(null), '');
});
