import test from 'node:test';
import assert from 'node:assert/strict';
import { companySlugFromName, companyPortalUrl } from '../lib/company-url.ts';

test('company names produce DNS-safe editable slugs', () => {
  assert.equal(companySlugFromName(' Emveess Industries Pvt. Ltd. '), 'emveess-industries-pvt-ltd');
  assert.equal(companySlugFromName('A'.repeat(80)).length, 63);
  assert.equal(companySlugFromName('---'), '');
});
test('company links stay on the intended HTTPS domain', () => {
  assert.equal(companyPortalUrl('emveess'), 'https://emveess.safex.cc.us');
  for (const value of ['bad.name', 'a/b', 'bad@host', '-bad', 'A', 'x'.repeat(64)]) assert.equal(companyPortalUrl(value), null);
});
