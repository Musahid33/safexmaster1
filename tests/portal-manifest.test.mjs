import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPortalManifest, portalManifestPath } from '../lib/portal-manifest.ts';

const base = { slug: 'company-a', appName: 'Company A - Safety Portal', companyName: 'Company A', shortName: null };

test('an installed portal reopens its own company, by path or by subdomain', () => {
  const byPath = buildPortalManifest({ ...base, onCompanyHost: false });
  assert.equal(byPath.name, 'Company A - Safety Portal');
  assert.equal(byPath.short_name, 'Company A');
  assert.equal(byPath.start_url, '/portal/company-a');
  assert.equal(byPath.scope, '/portal/company-a');
  const bySubdomain = buildPortalManifest({ ...base, onCompanyHost: true });
  assert.equal(bySubdomain.start_url, '/');
  assert.equal(bySubdomain.scope, '/');
  assert.equal(portalManifestPath('company-a'), '/portal/company-a/manifest.webmanifest');
});

test('two companies never share an install identity', () => {
  const a = buildPortalManifest({ ...base, onCompanyHost: false });
  const b = buildPortalManifest({ slug: 'company-b', appName: 'Company B - Safety Portal', companyName: 'Company B', onCompanyHost: false });
  assert.notEqual(a.id, b.id);
  assert.notEqual(a.start_url, b.start_url);
  assert.doesNotMatch(JSON.stringify(b), /Company A|company-a/);
});

test('the short name prefers the published one and stays short', () => {
  assert.equal(buildPortalManifest({ ...base, shortName: ' COA ', onCompanyHost: false }).short_name, 'COA');
  const long = buildPortalManifest({ ...base, companyName: 'A Very Long Registered Company Name Private Limited', onCompanyHost: false });
  assert.ok(long.short_name.length <= 24);
  assert.equal(long.short_name, long.short_name.trim());
});

test('an invalid slug yields no manifest', () => {
  for (const slug of ['', 'COMPANY', '../x', 'a--b', 'a/b', 'x'.repeat(101)]) {
    assert.equal(buildPortalManifest({ ...base, slug, onCompanyHost: false }), null, slug);
  }
});
