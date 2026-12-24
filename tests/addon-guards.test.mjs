import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const source = (file) => readFile(new URL(`../${file}`, import.meta.url), 'utf8');

test('notification add-on gates both page reads and write actions', async () => {
  const page = await source('app/company-admin/[section]/page.tsx');
  const actions = await source('app/company-admin/expiry-actions.ts');
  assert.match(page, /addonEnabled\(companyId, 'notification_engine'\)/);
  assert.equal((actions.match(/addonEnabled\(companyId, 'notification_engine'\)/g) ?? []).length, 2);
});

test('salary uses distinct session and checks company identity and add-on', async () => {
  const guard = await source('lib/server/salary-auth.ts');
  const login = await source('app/salary-management/actions.ts');
  const page = await source('app/salary-management/page.tsx');
  assert.match(guard, /salary-auth-token/);
  assert.match(guard, /data\.user\.id === companyAdminAuthId/);
  assert.match(guard, /addonEnabled\(companyId, 'salary_management'\)/);
  assert.match(guard, /\.eq\('company_id', companyId\)/);
  assert.match(login, /check_admin_login_limit/);
  assert.match(login, /requireAdminAccess\(\)/);
  assert.match(page, /salaryAccess\(context\.activeCompanyId, context\.userId\)/);
});
