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

    // UC / UA reports are observations, and "All locations" training counts at every site.
    // Old reports still count: the counters cover the site's whole history.
    await db.query("insert into public.reports(company_id,location_id,type,description,created_at) values ($1,$2,'Unsafe Condition','uc1',now() - interval '3 years'),($1,$2,'Unsafe Act','ua1',now()),($1,$2,'Feedback','fb1',now()),($1,$3,'Unsafe Act','ua-b1',now())", [ids.company, ids.site_a, ids.site_b]);
    await db.query("insert into public.training(company_id,location_id,title,status) values ($1,null,'Company-wide induction','published'),($1,null,'Company-wide draft','draft')", [ids.company]);
    await db.exec('set role anon');
    const after = Object.fromEntries((await db.query("select public.get_public_portal('company-a') as portal")).rows[0].portal.sites.map((site) => [site.id, site.stats]));
    assert.deepEqual(after[ids.site_a], { daysWithoutInjury: 358, nearMissCount: 2, safetyObservationCount: 3, trainingCount: 2 });
    assert.deepEqual(after[ids.site_b], { daysWithoutInjury: 0, nearMissCount: 5, safetyObservationCount: 1, trainingCount: 4 });
    await db.exec('reset role');
  } finally { await db.close(); }
});

test('public portal content returns only the requested company\'s published rows', async () => {
  const db = await freshDatabase();
  try {
    const { rows: [ids] } = await db.query(`select gen_random_uuid() as a, gen_random_uuid() as b, gen_random_uuid() as hidden,
      gen_random_uuid() as site_a, gen_random_uuid() as site_a_closed, gen_random_uuid() as site_b,
      gen_random_uuid() as worker, gen_random_uuid() as leaver`);
    await db.query("insert into public.companies(id,name,slug,status) values ($1,'Company A','company-a','active'),($2,'Company B','company-b','active'),($3,'Hidden','company-hidden','active')", [ids.a, ids.b, ids.hidden]);
    await db.query('insert into public.company_settings(company_id,public_portal_enabled) values ($1,true),($2,true),($3,false)', [ids.a, ids.b, ids.hidden]);
    await db.query("insert into public.locations(id,company_id,name,active) values ($1,$2,'Site A',true),($3,$2,'Closed site',false),($4,$5,'Site B',true)", [ids.site_a, ids.a, ids.site_a_closed, ids.site_b, ids.b]);
    await db.query("insert into public.users(id,company_id,display_name,active) values ($1,$2,'Asha Worker',true),($3,$2,'Former Worker',false)", [ids.worker, ids.a, ids.leaver]);

    // Company A: one published row per list, plus rows that must stay hidden.
    await db.query("insert into public.circulars(company_id,location_id,title,body,kind,is_published) values ($1,null,'A circular','Body','circular',true),($1,$2,'A notice',null,'notice',true),($1,null,'A draft',null,'circular',false),($1,$3,'Closed-site circular',null,'circular',true)", [ids.a, ids.site_a, ids.site_a_closed]);
    await db.query("insert into public.events(company_id,location_id,title,starts_at,status) values ($1,$2,'A event','2027-01-10T04:30:00Z','published'),($1,$2,'A draft event',null,'draft')", [ids.a, ids.site_a]);
    await db.query("insert into public.documents(company_id,title,status,category_key,document_type,review_due_date,external_url) values ($1,'A SOP','published','sop_swp','sop','2027-03-31','https://files.example/a-sop.pdf'),($1,'A unshelved','published',null,'document',null,null),($1,'A draft doc','draft','sop_swp','sop',null,null)", [ids.a]);
    await db.query("insert into public.rewards(company_id,location_id,recipient_user_id,title,status) values ($1,$2,$3,'A star','published'),($1,$2,$4,'A leaver award','published'),($1,$2,null,'A draft reward','draft')", [ids.a, ids.site_a, ids.worker, ids.leaver]);
    await db.query("insert into public.training(company_id,location_id,title,content_type,status) values ($1,$2,'A induction','Video','published'),($1,$2,'A draft training',null,'draft')", [ids.a, ids.site_a]);
    await db.query("insert into public.safety_alerts(company_id,location_id,category_key,title,area,description,immediate_actions,status) values ($1,$2,'first_aid','A alert','Workshop','Cut finger',array['First aid given'],'published'),($1,$2,'lti','A draft alert',null,'','{}','draft')", [ids.a, ids.site_a]);
    await db.query("insert into public.life_saving_rules(company_id,location_id,title,body,sort_order,active) values ($1,null,'A rule two','Second',2,true),($1,$2,'A rule one','First',1,true),($1,null,'A retired rule','',0,false)", [ids.a, ids.site_a]);

    // Company B and the unpublished company each have their own rows.
    for (const [company, label] of [[ids.b, 'B'], [ids.hidden, 'Hidden']]) {
      await db.query("insert into public.circulars(company_id,title,kind,is_published) values ($1,$2,'circular',true)", [company, `${label} circular`]);
      await db.query("insert into public.events(company_id,title,status) values ($1,$2,'published')", [company, `${label} event`]);
      await db.query("insert into public.safety_alerts(company_id,title,status) values ($1,$2,'published')", [company, `${label} alert`]);
      await db.query("insert into public.life_saving_rules(company_id,title) values ($1,$2)", [company, `${label} rule`]);
    }

    await assert.rejects(db.query("insert into public.circulars(company_id,title,kind) values ($1,'Bad kind','memo')", [ids.a]), /circulars_kind_check/i);
    await assert.rejects(db.query("insert into public.circulars(company_id,location_id,title) values ($1,$2,'Cross-tenant site')", [ids.a, ids.site_b]), /foreign key/i);
    await assert.rejects(db.query("insert into public.documents(company_id,title,external_url) values ($1,'Bad link','http://files.example/x')", [ids.a]), /documents_external_url_check/i);

    await db.exec('set role anon');
    for (const table of ['circulars', 'safety_alerts', 'life_saving_rules', 'documents', 'events', 'rewards']) {
      await assert.rejects(db.query(`select * from public.${table}`), /permission denied/i);
    }
    const content = async (slug) => (await db.query('select public.get_public_portal_content($1) as content', [slug])).rows[0].content;
    const a = await content('company-a');
    const titles = (rows) => rows.map((row) => row.title);
    assert.equal(a.companyId, ids.a);
    assert.equal(a.companySlug, 'company-a');
    assert.deepEqual(titles(a.circulars).sort(), ['A circular', 'A notice']);
    assert.deepEqual(a.circulars.find((row) => row.title === 'A notice').siteId, ids.site_a);
    assert.deepEqual(titles(a.events), ['A event']);
    assert.equal(a.events[0].siteName, 'Site A');
    assert.equal(new Date(a.events[0].startsAt).toISOString(), '2027-01-10T04:30:00.000Z');
    assert.deepEqual(a.documents.map((row) => [row.title, row.categoryKey, row.validUpto, row.externalUrl]), [['A SOP', 'sop_swp', '2027-03-31', 'https://files.example/a-sop.pdf']]);
    assert.deepEqual(a.rewards.map((row) => [row.title, row.recipientName]).sort(), [['A leaver award', null], ['A star', 'Asha Worker']]);
    assert.deepEqual(a.training.map((row) => [row.title, row.contentType]), [['A induction', 'Video']]);
    assert.deepEqual(a.alerts.map((row) => [row.title, row.categoryKey, row.area, row.immediateActions]), [['A alert', 'first_aid', 'Workshop', ['First aid given']]]);
    assert.deepEqual(a.lifeSavingRules, [{ siteId: ids.site_a, title: 'A rule one', text: 'First' }, { siteId: null, title: 'A rule two', text: 'Second' }]);

    const b = await content('company-b');
    assert.equal(b.companyId, ids.b);
    assert.deepEqual([titles(b.circulars), titles(b.events), titles(b.alerts), titles(b.lifeSavingRules)], [['B circular'], ['B event'], ['B alert'], ['B rule']]);
    assert.doesNotMatch(JSON.stringify(b), /"A |Hidden|Asha/, 'no other company\'s content may appear');
    assert.doesNotMatch(JSON.stringify(a), /"B |Hidden|draft|Closed-site|retired|unshelved|Former Worker/);

    assert.equal(await content('company-hidden'), null);
    assert.equal(await content('unknown'), null);
    assert.equal(await content('COMPANY-A'), null);
    await db.exec('reset role');
    await db.query("update public.companies set status='suspended' where id=$1", [ids.a]);
    await db.exec('set role anon');
    assert.equal(await content('company-a'), null);
    await db.exec('reset role');
  } finally { await db.close(); }
});

test('a portal report is stored once per request, under its own company and site', async () => {
  const db = await freshDatabase();
  try {
    const { rows: [ids] } = await db.query(`select gen_random_uuid() as a, gen_random_uuid() as b, gen_random_uuid() as site_a, gen_random_uuid() as site_b,
      gen_random_uuid() as worker_a, gen_random_uuid() as worker_b, gen_random_uuid() as request`);
    await db.query("insert into public.companies(id,name,slug,status) values ($1,'A','company-a','active'),($2,'B','company-b','active')", [ids.a, ids.b]);
    await db.query("insert into public.locations(id,company_id,name) values ($1,$2,'Site A'),($3,$4,'Site B')", [ids.site_a, ids.a, ids.site_b, ids.b]);
    await db.query("insert into public.users(id,company_id,display_name,employee_code,location_id) values ($1,$2,'Asha','E-1',$3),($4,$5,'Bina','E-1',$6)", [ids.worker_a, ids.a, ids.site_a, ids.worker_b, ids.b, ids.site_b]);

    const insert = (company, site, request, extra = {}) => db.query(
      `insert into public.reports(company_id,location_id,request_id,type,description,area,department,incident_at,immediate_action,severity,anonymous,reporter_name,reporter_user_id,visibility,photo_path)
       values ($1,$2,$3,'Hazard','Loose guard rail','Workshop','Mining',now(),'Barricaded',$4,$5,$6,$7,$8,$9)`,
      [company, site, request, extra.severity ?? '3', extra.anonymous ?? false, 'reporterName' in extra ? extra.reporterName : 'Asha', 'reporter' in extra ? extra.reporter : ids.worker_a, extra.visibility ?? 'safety', extra.photo ?? null]);

    await insert(ids.a, ids.site_a, ids.request, { photo: `${ids.a}/${ids.request}.jpg` });
    // The same request id again is a retry, not a second report.
    await assert.rejects(insert(ids.a, ids.site_a, ids.request), /reports_company_request_idx/i);
    // Another company may happen to use the same request id; the key is per company.
    await insert(ids.b, ids.site_b, ids.request, { reporter: ids.worker_b, reporterName: 'Bina' });
    // A report can only be filed against a site, and as an employee, of its own company.
    await assert.rejects(insert(ids.a, ids.site_b, null), /foreign key/i);
    await assert.rejects(insert(ids.a, ids.site_a, null, { reporter: ids.worker_b }), /reports_reporter_fkey/i);
    // An anonymous report carries no reporter, by name or by id.
    await assert.rejects(insert(ids.a, ids.site_a, null, { anonymous: true, reporterName: null }), /reports_anonymous_reporter_check/i);
    await insert(ids.a, ids.site_a, null, { anonymous: true, reporterName: null, reporter: null, visibility: 'private' });
    await assert.rejects(insert(ids.a, ids.site_a, null, { severity: '9' }), /reports_severity_check/i);
    await assert.rejects(insert(ids.a, ids.site_a, null, { visibility: 'public' }), /reports_visibility_check/i);

    const { rows } = await db.query('select company_id, location_id, area, department, severity, photo_path from public.reports where request_id = $1 order by reporter_name', [ids.request]);
    assert.deepEqual(rows, [
      { company_id: ids.a, location_id: ids.site_a, area: 'Workshop', department: 'Mining', severity: '3', photo_path: `${ids.a}/${ids.request}.jpg` },
      { company_id: ids.b, location_id: ids.site_b, area: 'Workshop', department: 'Mining', severity: '3', photo_path: null }
    ]);
    // The console's report list reads these columns; they must exist.
    await db.query('select id, type, category, title, description, severity, location_id, status, anonymous, reporter_name, created_at from public.reports limit 1');
    await db.exec('set role anon');
    await assert.rejects(db.query('select * from public.reports'), /permission denied/i);
    await assert.rejects(db.query("insert into public.reports(company_id,location_id,type,description) values ($1,$2,'Hazard','x')", [ids.a, ids.site_a]), /permission denied/i);
    await db.exec('reset role');
  } finally { await db.close(); }
});

test('View Reports reads only shared safety reports of the company in the URL', async () => {
  const db = await freshDatabase();
  try {
    const { rows: [ids] } = await db.query(`select gen_random_uuid() as a, gen_random_uuid() as b, gen_random_uuid() as site_a1, gen_random_uuid() as site_a2,
      gen_random_uuid() as site_closed, gen_random_uuid() as site_b`);
    await db.query("insert into public.companies(id,name,slug,status) values ($1,'A','company-a','active'),($2,'B','company-b','active')", [ids.a, ids.b]);
    await db.query('insert into public.company_settings(company_id,public_portal_enabled) values ($1,true),($2,true) on conflict (company_id) do update set public_portal_enabled = true', [ids.a, ids.b]);
    await db.query("insert into public.locations(id,company_id,name,active) values ($1,$2,'A One',true),($3,$2,'A Two',true),($4,$2,'A Closed',false),($5,$6,'B One',true)",
      [ids.site_a1, ids.a, ids.site_a2, ids.site_closed, ids.site_b, ids.b]);
    const add = (company, site, type, description, age, extra = {}) => db.query(
      `insert into public.reports(company_id,location_id,type,description,created_at,visibility,anonymous,reporter_name,photo_path,status)
       values ($1,$2,$3,$4,now() - ($5 || ' minutes')::interval,$6,$7,$8,$9,$10)`,
      [company, site, type, description, String(age), extra.visibility ?? 'safety', extra.anonymous ?? false, 'name' in extra ? extra.name : 'Asha', extra.photo ?? null, extra.status ?? 'open']);

    await add(ids.a, ids.site_a1, 'Near Miss', 'nm-a1', 5, { photo: 'p/1.jpg' });
    await add(ids.a, ids.site_a2, 'Hazard', 'hz-a2', 4, { status: 'closed' });
    await add(ids.a, ids.site_a1, 'Unsafe Act', 'ua-a1', 3, { anonymous: true, name: null });
    await add(ids.a, ids.site_a1, 'Unsafe Condition', 'uc-a1', 2);
    await add(ids.a, ids.site_a2, 'Safety Observation', 'so-a2', 1);
    // None of these may ever be listed.
    for (const type of ['Grievance', 'Speak Up', 'Suggestion', 'Feedback']) {
      await add(ids.a, ids.site_a1, type, `private-${type}`, 0, { visibility: 'private' });
      // Stored before the visibility column existed: still private by type.
      await add(ids.a, ids.site_a1, type, `legacy-${type}`, 0);
    }
    await add(ids.a, ids.site_a1, 'Near Miss', 'marked-private', 0, { visibility: 'private' });
    await add(ids.a, ids.site_closed, 'Near Miss', 'closed-site', 0);
    await add(ids.b, ids.site_b, 'Near Miss', 'nm-b', 0, { name: 'Bina' });

    const feed = async (slug, site = null, offset = 0, limit = 100) =>
      (await db.query('select public.get_public_report_feed($1,$2,$3,$4) as feed', [slug, site, offset, limit])).rows[0].feed;

    // All locations, newest first.
    const all = await feed('company-a');
    assert.equal(all.companyId, ids.a);
    assert.equal(all.total, 5);
    assert.deepEqual(all.reports.map((r) => r.description), ['so-a2', 'uc-a1', 'ua-a1', 'hz-a2', 'nm-a1']);
    assert.deepEqual(all.reports.map((r) => r.siteName), ['A Two', 'A One', 'A One', 'A Two', 'A One']);
    assert.equal(all.reports[2].reporterName, null, 'an anonymous report carries no name');
    assert.equal(all.reports[3].status, 'closed');
    assert.equal(all.reports[4].photoPath, 'p/1.jpg');
    assert.ok(!('reporterUserId' in all.reports[0]) && !('reporter_user_id' in all.reports[0]));

    // One location.
    const one = await feed('company-a', ids.site_a2);
    assert.equal(one.total, 2);
    assert.deepEqual(one.reports.map((r) => r.description), ['so-a2', 'hz-a2']);
    // Another company's site, or a closed one, selects nothing rather than leaking.
    assert.equal((await feed('company-a', ids.site_b)).total, 0);
    assert.equal((await feed('company-a', ids.site_closed)).total, 0);

    // Paging keeps the full total.
    const page = await feed('company-a', null, 2, 2);
    assert.equal(page.total, 5);
    assert.deepEqual(page.reports.map((r) => r.description), ['ua-a1', 'hz-a2']);
    assert.equal((await feed('company-a', null, -5, 100000)).reports.length, 5);

    // The other company sees only its own.
    const other = await feed('company-b');
    assert.deepEqual(other.reports.map((r) => [r.description, r.reporterName]), [['nm-b', 'Bina']]);
    assert.equal(await feed('no-such-company'), null);
    assert.equal(await feed('COMPANY-A'), null);

    // Names are in the result, so the browser roles cannot call it at all.
    for (const role of ['anon', 'authenticated']) {
      await db.exec(`set role ${role}`);
      await assert.rejects(feed('company-a'), /permission denied/i);
      await db.exec('reset role');
    }
    await db.exec('set role service_role');
    assert.equal((await feed('company-a')).total, 5);
    await db.exec('reset role');

    // An unpublished or suspended company has no feed.
    await db.query('update public.company_settings set public_portal_enabled = false where company_id = $1', [ids.a]);
    assert.equal(await feed('company-a'), null);
    await db.query("update public.companies set status = 'suspended' where id = $1", [ids.b]);
    assert.equal(await feed('company-b'), null);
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

test('public portal content returns all published safety alerts across sites', async () => {
  const db = await freshDatabase();
  try {
    const { rows: [ids] } = await db.query('select gen_random_uuid() as a, gen_random_uuid() as b, gen_random_uuid() as site_a, gen_random_uuid() as site_b, gen_random_uuid() as closed_site');
    await db.query("insert into public.companies(id,name,slug,status) values ($1,'Company A','company-a','active'),($2,'Company B','company-b','active')", [ids.a, ids.b]);
    await db.query('insert into public.company_settings(company_id,public_portal_enabled) values ($1,true),($2,true)', [ids.a, ids.b]);
    await db.query("insert into public.locations(id,company_id,name,active) values ($1,$2,'Site A',true),($3,$2,'Site B',true),($4,$2,'Closed',false)", [ids.site_a, ids.a, ids.site_b, ids.closed_site]);

    // More than the old 200-row cap, spread across both active sites and company-wide rows.
    const values = [];
    const params = [ids.a];
    for (let i = 0; i < 210; i += 1) {
      params.push(i % 3 === 0 ? ids.site_a : i % 3 === 1 ? ids.site_b : null);
      values.push(`($${1},$${params.length},'first_aid','Alert ${i}',now() - interval '${i} minutes','published')`);
    }
    await db.query(`insert into public.safety_alerts(company_id,location_id,category_key,title,occurred_at,status) values ${values.join(',')}`, params);
    // Drafts, closed-site rows and another company's rows must stay hidden.
    await db.query("insert into public.safety_alerts(company_id,location_id,title,status) values ($1,$2,'Draft alert','draft'),($1,$3,'Closed alert','published'),($4,null,'B alert','published')", [ids.a, ids.site_a, ids.closed_site, ids.b]);

    await db.exec('set role anon');
    const { rows: [row] } = await db.query("select public.get_public_portal_content('company-a') as content");
    assert.equal(row.content.alerts.length, 210, 'every published alert of the company is returned');
    assert.equal(new Set(row.content.alerts.map((alert) => alert.siteId)).size, 3, 'both sites and company-wide alerts are present');
    assert.equal(row.content.alerts[0].title, 'Alert 0', 'newest first');
    assert.equal(row.content.alerts[209].title, 'Alert 209');
    assert.equal(row.content.alerts.find((alert) => alert.siteId === ids.site_a).siteName, 'Site A');
    await db.exec('reset role');
  } finally { await db.close(); }
});
