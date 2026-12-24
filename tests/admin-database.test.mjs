import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

// Ephemeral PostgreSQL, with a minimal Supabase Auth identity stub. No external service or real data.
async function freshDatabase() {
  const db = await PGlite.create();
  await db.exec(`
    create role anon nologin;
    create role authenticated nologin;
    create role service_role nologin;
    create schema auth;
    create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz);
    create function auth.uid() returns uuid language sql stable as $$
      select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''),
        (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'))::uuid
    $$;
    grant usage on schema auth to anon, authenticated, service_role;
    grant execute on function auth.uid() to anon, authenticated, service_role;
  `);
  const files = (await readdir(new URL('../supabase/migrations/', import.meta.url))).filter((f) => f.endsWith('.sql')).sort();
  for (const file of files) await db.exec(await readFile(new URL(`../supabase/migrations/${file}`, import.meta.url), 'utf8'));
  return db;
}

test('foundation migrations and rollback-only multi-company isolation checks', async () => {
  const db = await freshDatabase();
  try {
    for (const file of ['foundation_invariants.sql', 'admin_access_invariants.sql', 'admin_isolation_rollback.sql']) {
      await db.exec(await readFile(new URL(`../supabase/tests/${file}`, import.meta.url), 'utf8'));
    }
    const counts = await db.query('select (select count(*) from public.companies)::int as companies, (select count(*) from auth.users)::int as auth_users');
    assert.deepEqual(counts.rows[0], { companies: 0, auth_users: 0 }, 'test fixtures must be rolled back');
  } finally { await db.close(); }
});

test('database roles cannot directly read private data or resolve company logins', async () => {
  const db = await freshDatabase();
  try {
    await db.exec('set role anon');
    await assert.rejects(db.query('select * from public.companies'), /permission denied/i);
    await assert.rejects(db.query('select * from public.current_admin_access()'), /permission denied/i);
    await assert.rejects(db.query("select * from public.resolve_company_admin_login('company', 'admin')"), /permission denied/i);
    await db.exec('reset role; set role authenticated');
    await assert.rejects(db.query('select * from public.reports'), /permission denied/i);
    await assert.rejects(db.query('select * from public.company_admins'), /permission denied/i);
    await assert.rejects(db.query("select * from public.resolve_company_admin_login('company', 'admin')"), /permission denied/i);
    const access = await db.query('select * from public.current_admin_access()');
    assert.equal(access.rows.length, 0, 'authenticated role without a user identity has no access');
    await db.exec('reset role');
  } finally { await db.close(); }
});

test('username resolution is scoped and rate limiting fails closed', async () => {
  const db = await freshDatabase();
  try {
    const ids = await db.query(`select gen_random_uuid() as company_a, gen_random_uuid() as company_b,
      gen_random_uuid() as user_a, gen_random_uuid() as user_b, gen_random_uuid() as auth_a, gen_random_uuid() as auth_b`);
    const { company_a, company_b, user_a, user_b, auth_a, auth_b } = ids.rows[0];
    await db.query('insert into auth.users(id, email, email_confirmed_at) values ($1, $2, now()), ($3, $4, now())', [auth_a, 'a@example.invalid', auth_b, 'b@example.invalid']);
    await db.query("insert into public.companies(id, name, slug, status) values ($1, 'A', 'company-a', 'active'), ($2, 'B', 'company-b', 'active')", [company_a, company_b]);
    await db.query('insert into public.users(id, company_id, auth_user_id) values ($1, $2, $3), ($4, $5, $6)', [user_a, company_a, auth_a, user_b, company_b, auth_b]);
    await db.query("insert into public.company_admins(company_id, user_id, username) values ($1, $2, 'officer'), ($3, $4, 'officer')", [company_a, user_a, company_b, user_b]);
    await db.exec('set role service_role');
    const resolve = (slug) => db.query("select * from public.resolve_company_admin_login($1, 'officer')", [slug]);
    assert.deepEqual((await resolve('company-a')).rows, [{ email: 'a@example.invalid', company_id: company_a }]);
    assert.deepEqual((await resolve('company-b')).rows, [{ email: 'b@example.invalid', company_id: company_b }]);
    assert.deepEqual((await resolve('unknown')).rows, []);
    const bucket = 'a'.repeat(64);
    for (const allowed of [true, true, false]) {
      const result = await db.query('select public.check_admin_login_limit($1, 2, 60) as allowed', [bucket]);
      assert.equal(result.rows[0].allowed, allowed);
    }
    assert.equal((await db.query("select public.check_admin_login_limit('bad-bucket', 2, 60) as allowed")).rows[0].allowed, false);
    await db.exec('reset role');
    await db.query('update public.company_admins set active = false where company_id = $1', [company_a]);
    await db.exec('set role service_role');
    assert.deepEqual((await resolve('company-a')).rows, []);
    assert.equal((await resolve('company-b')).rows.length, 1);
    await db.exec('reset role');
    await db.query("update public.companies set status = 'suspended' where id = $1", [company_b]);
    await db.exec('set role service_role');
    assert.deepEqual((await resolve('company-b')).rows, []);
    await db.exec('reset role');
  } finally { await db.close(); }
});

test('public portal exposes only enabled companies and active locations', async () => {
  const db = await freshDatabase();
  try {
    const { rows: [ids] } = await db.query('select gen_random_uuid() as a, gen_random_uuid() as b, gen_random_uuid() as active_site, gen_random_uuid() as inactive_site');
    await db.query("insert into public.companies(id,name,slug,status) values ($1,'Company A','company-a','active'),($2,'Company B','company-b','active')", [ids.a,ids.b]);
    await db.query("insert into public.company_settings(company_id,public_portal_enabled,email) values ($1,true,'private@example.invalid'),($2,false,'private@example.invalid')", [ids.a,ids.b]);
    await db.query("insert into public.locations(id,company_id,name,active,emergency_number) values ($1,$2,'Active site',true,'123'),($3,$2,'Inactive site',false,'456')", [ids.active_site,ids.a,ids.inactive_site]);
    await db.exec('set role anon');
    const { rows: [row] } = await db.query("select public.get_public_portal('company-a') as portal");
    assert.deepEqual(row.portal, { companyId: ids.a, companySlug: 'company-a', companyName: 'Company A', profile: { shortName: null, logoPath: null, about: null, services: null, address: null, email: 'private@example.invalid', mobile: null }, sites: [{ id: ids.active_site, name: 'Active site', region: '', sosNumber: '123', stats: { daysWithoutInjury: 0, nearMissCount: 0, safetyObservationCount: 0, trainingCount: 0 } }] });
    assert.equal((await db.query("select public.get_public_portal('company-b') as portal")).rows[0].portal, null);
    assert.equal((await db.query("select public.get_public_portal('unknown') as portal")).rows[0].portal, null);
    await assert.rejects(db.query('select * from public.company_settings'), /permission denied/i);
    await assert.rejects(db.query('select * from public.locations'), /permission denied/i);
    await db.exec('reset role');
    await db.query("update public.companies set status='suspended' where id=$1", [ids.a]);
    await db.exec('set role anon');
    assert.equal((await db.query("select public.get_public_portal('company-a') as portal")).rows[0].portal, null);
    await db.exec('reset role');
  } finally { await db.close(); }
});

test('public portal hero stats are aggregated per selected site only', async () => {
  const db = await freshDatabase();
  try {
    const { rows: [ids] } = await db.query('select gen_random_uuid() as company, gen_random_uuid() as site_a, gen_random_uuid() as site_b');
    await db.query("insert into public.companies(id,name,slug,status) values ($1,'Company A','company-a','active')", [ids.company]);
    await db.query("insert into public.company_settings(company_id,public_portal_enabled) values ($1,true)", [ids.company]);
    await db.query("insert into public.locations(id,company_id,name,active,last_recordable_injury_at) values ($1,$2,'Site A',true, now() - interval '358 days'),($3,$2,'Site B',true,null)", [ids.site_a, ids.company, ids.site_b]);
    // Other locations' reports and drafts must never leak into a site's counters.
    await db.query("insert into public.reports(company_id,location_id,type,description) values ($1,$2,'Near Miss','nm1'),($1,$2,'Near Miss','nm2'),($1,$2,'Safety Observation','so1'),($1,$2,'Hazard','hz1'),($1,$3,'Near Miss','nm-b1'),($1,$3,'Near Miss','nm-b2'),($1,$3,'Near Miss','nm-b3'),($1,$3,'Near Miss','nm-b4'),($1,$3,'Near Miss','nm-b5')", [ids.company, ids.site_a, ids.site_b]);
    await db.query("insert into public.training(company_id,location_id,title,status) values ($1,$2,'Toolbox talk','published'),($1,$2,'Draft module','draft'),($1,$3,'Induction','published'),($1,$3,'PPE','published'),($1,$3,'Heights','published')", [ids.company, ids.site_a, ids.site_b]);
    await db.exec('set role anon');
    const { rows: [row] } = await db.query("select public.get_public_portal('company-a') as portal");
    const byId = Object.fromEntries(row.portal.sites.map((site) => [site.id, site.stats]));
    assert.deepEqual(byId[ids.site_a], { daysWithoutInjury: 358, nearMissCount: 2, safetyObservationCount: 1, trainingCount: 1 });
    assert.deepEqual(byId[ids.site_b], { daysWithoutInjury: 0, nearMissCount: 5, safetyObservationCount: 0, trainingCount: 3 });
    await db.exec('reset role');
  } finally { await db.close(); }
});

test('status constraints reject invalid values and stats indexes exist', async () => {
  const db = await freshDatabase();
  try {
    const { rows: [ids] } = await db.query('select gen_random_uuid() as company, gen_random_uuid() as site');
    await db.query("insert into public.companies(id,name,slug,status) values ($1,'Company A','company-a','active')", [ids.company]);
    await db.query("insert into public.locations(id,company_id,name) values ($1,$2,'Site A')", [ids.site, ids.company]);

    await assert.rejects(
      db.query("insert into public.reports(company_id,location_id,type,description,status) values ($1,$2,'Near Miss','desc','invalid')", [ids.company, ids.site]),
      /reports_status_check/i
    );
    await assert.rejects(
      db.query("insert into public.training(company_id,location_id,title,status) values ($1,$2,'Talk','Published')", [ids.company, ids.site]),
      /training_status_check/i
    );
    const indexes = await db.query(
      "select indexname from pg_indexes where schemaname = 'public' and indexname in ('reports_company_location_type_idx', 'training_company_location_status_idx') order by indexname"
    );
    assert.deepEqual(indexes.rows.map((r) => r.indexname), [
      'reports_company_location_type_idx',
      'training_company_location_status_idx'
    ]);
  } finally { await db.close(); }
});


test('company onboarding provisions atomically and is service-only', async () => {
  const db = await freshDatabase();
  try {
    const { rows: [ids] } = await db.query('select gen_random_uuid() as auth_a, gen_random_uuid() as auth_b');
    await db.query("insert into auth.users (id,email,email_confirmed_at) values ($1,'a@example.invalid',now()),($2,'b@example.invalid',now())", [ids.auth_a,ids.auth_b]);
    await db.exec('set role authenticated');
    await assert.rejects(db.query("select public.provision_company_workspace('A','company-a',null,'Site',$1,'admin')", [ids.auth_a]), /permission denied/i);
    await db.exec('reset role; set role service_role');
    const { rows: [created] } = await db.query("select public.provision_company_workspace('Company A','company-a',null,'Main site',$1,'admin','COA','https://example.com/logo.png') as id", [ids.auth_a]);
    await assert.rejects(db.query("select public.provision_company_workspace('Duplicate','company-a',null,'Site',$1,'admin')", [ids.auth_b]), /duplicate key/i);
    await assert.rejects(db.query("select public.provision_company_workspace('Bad','superadmin',null,'Site',$1,'admin')", [ids.auth_b]), /invalid onboarding/i);
    // A failure after company insertion rolls back all newly inserted rows.
    await db.query("select public.provision_company_workspace('Company C','company-c','C123','Site',$1,'admin')", [ids.auth_b]);
    await assert.rejects(db.query("select public.provision_company_workspace('Company D','company-d','C123','Site',$1,'admin')", [ids.auth_b]), /duplicate key/i);
    await db.exec('reset role');
    const { rows: [result] } = await db.query(`select c.status, c.active, s.public_portal_enabled,
      (select count(*)::int from public.locations l where l.company_id = c.id) as locations,
      (select count(*)::int from public.company_admins a where a.company_id = c.id) as admins
      from public.companies c join public.company_settings s on s.company_id=c.id where c.id=$1`, [created.id]);
    assert.deepEqual(result, { status: 'active', active: true, public_portal_enabled: true, locations: 1, admins: 1 });
    assert.equal((await db.query('select count(*)::int as n from public.companies')).rows[0].n, 2);
    assert.equal((await db.query("select count(*)::int as n from public.companies where slug='company-d'")).rows[0].n, 0);
    await db.query("update public.company_settings set about='About A', services='Safety services', email='contact@example.invalid', address='Address A', mobile='1234567890' where company_id=$1", [created.id]);
    await db.exec('set role anon');
    const publicPortal = (await db.query("select public.get_public_portal('company-a') as portal")).rows[0].portal;
    assert.equal(publicPortal.companySlug, 'company-a');
    assert.deepEqual(publicPortal.profile, { shortName: 'COA', logoPath: 'https://example.com/logo.png', about: 'About A', services: 'Safety services', address: 'Address A', email: 'contact@example.invalid', mobile: '1234567890' });
    const otherPortal = (await db.query("select public.get_public_portal('company-c') as portal")).rows[0].portal;
    assert.equal(otherPortal.profile.email, null);
    assert.equal(otherPortal.profile.address, null);
    assert.equal(otherPortal.profile.mobile, null);
    await db.exec('reset role; set role service_role');
    assert.equal((await db.query("select * from public.resolve_company_admin_login('company-a','admin')")).rows[0].company_id, created.id);
  } finally { await db.close(); }
});

test('company add-ons are isolated, off by default, and inherit the main subscription end', async () => {
  const db = await freshDatabase();
  try {
    const { rows: [ids] } = await db.query('select gen_random_uuid() as a, gen_random_uuid() as b');
    await db.query("insert into public.companies(id,name,slug,status,active,plan,subscription_ends_at) values ($1,'A','addon-a','active',true,'starter',now()+interval '5 days'),($2,'B','addon-b','active',true,'starter',now()+interval '5 days')", [ids.a, ids.b]);
    await db.exec('set role authenticated');
    await assert.rejects(db.query('select * from public.company_addons'), /permission denied/i);
    await assert.rejects(db.query("select public.company_addon_enabled($1,'salary_management')", [ids.a]), /permission denied/i);
    await assert.rejects(db.query('select * from public.salary_accounts'), /permission denied/i);
    await db.exec('reset role; set role service_role');
    const enabled = async (id, feature) => (await db.query('select public.company_addon_enabled($1,$2) as ok', [id, feature])).rows[0].ok;
    assert.equal(await enabled(ids.a, 'salary_management'), false);
    await db.exec('reset role');
    await db.query("insert into public.company_addons(company_id,feature,enabled) values ($1,'salary_management',true),($1,'notification_engine',false),($2,'notification_engine',true)", [ids.a, ids.b]);
    await db.exec('set role service_role');
    assert.equal(await enabled(ids.a, 'salary_management'), true);
    assert.equal(await enabled(ids.a, 'notification_engine'), false);
    assert.equal(await enabled(ids.b, 'notification_engine'), true);
    assert.equal(await enabled(ids.b, 'salary_management'), false);
    await db.exec('reset role');
    await db.query("update public.companies set subscription_ends_at = now()-interval '1 second' where id=$1", [ids.a]);
    await db.exec('set role service_role');
    assert.equal(await enabled(ids.a, 'salary_management'), false, 'expired main subscription must lock add-on');
    assert.equal(await enabled(ids.b, 'notification_engine'), true, 'other tenant unaffected');
    await db.exec('reset role');
    await db.query("update public.companies set subscription_ends_at = null, plan='starter' where id=$1", [ids.a]);
    await db.exec('set role service_role');
    assert.equal(await enabled(ids.a, 'salary_management'), false, 'missing paid subscription date must lock');
    await db.exec('reset role');
    await db.query("update public.companies set plan='trial', trial_ends_at=now()+interval '1 day' where id=$1", [ids.a]);
    await db.exec('set role service_role');
    assert.equal(await enabled(ids.a, 'salary_management'), true, 'trial can use its main trial end date');
    await db.exec('reset role');
    await db.query("update public.companies set status='suspended' where id=$1", [ids.a]);
    await db.exec('set role service_role');
    assert.equal(await enabled(ids.a, 'salary_management'), false, 'suspended company must be locked');
    await db.exec('reset role');
  } finally { await db.close(); }
});
