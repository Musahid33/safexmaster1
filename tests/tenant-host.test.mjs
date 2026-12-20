import test from 'node:test';
import assert from 'node:assert/strict';
import { companyFromHost, isSuperAdminHost } from '../lib/tenant-host.ts';

const BASE = 'safex.app';

test('subdomain resolves to the company slug', () => {
  assert.equal(companyFromHost('acme.safex.app', BASE), 'acme');
  assert.equal(companyFromHost('acme.safex.app:443', BASE), 'acme');
  assert.equal(companyFromHost('ACME.safex.app', BASE), 'acme');
  assert.equal(companyFromHost('green-fields-01.safex.app', BASE), 'green-fields-01');
});

test('apex domain and reserved subdomains never resolve', () => {
  for (const host of ['safex.app', 'www.safex.app', 'app.safex.app', 'api.safex.app', 'admin.safex.app']) {
    assert.equal(companyFromHost(host, BASE), null, host);
  }
});

test('unrelated hosts and invalid slugs never resolve', () => {
  assert.equal(companyFromHost('acme.other.com', BASE), null);
  assert.equal(companyFromHost('a.b.safex.app', BASE), null);
  assert.equal(companyFromHost('bad_slug.safex.app', BASE), null);
  assert.equal(companyFromHost('-acme.safex.app', BASE), null);
  assert.equal(companyFromHost(null, BASE), null);
  assert.equal(companyFromHost('', BASE), null);
  assert.equal(companyFromHost('127.0.0.1', BASE), null);
});

test('local development uses <slug>.localhost', () => {
  assert.equal(companyFromHost('acme.localhost', null), 'acme');
  assert.equal(companyFromHost('acme.localhost:3000', null), 'acme');
  assert.equal(companyFromHost('localhost', null), null);
  assert.equal(companyFromHost('localhost:3000', null), null);
  assert.equal(companyFromHost('3000-abc123.e2b.app', null), null);
});

test('dedicated super admin host is not interpreted as a company', () => {
  assert.equal(companyFromHost('superadmin.safex.cc.us', 'safex.cc.us'), null);
  assert.equal(companyFromHost('superadmin.localhost'), null);
  assert.equal(isSuperAdminHost('SuperAdmin.Safex.cc.us:443'), true);
  assert.equal(isSuperAdminHost('superadmin.safex.cc.us.evil.example'), false);
  assert.equal(isSuperAdminHost('company.safex.cc.us'), false);
});
