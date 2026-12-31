-- Company content for the worker portal (master UI).
-- Every portal renders the same screens; this migration supplies the per-company data behind
-- them. Tables stay private: the only public read path is get_public_portal_content, which
-- resolves the company from its slug and returns published rows for that company alone.

-- Circulars & notices. The company console already writes to this table.
create table public.circulars (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id),
  -- null = company-wide; otherwise shown only at that location.
  location_id uuid,
  title text not null check (length(trim(title)) > 0),
  body text,
  kind text not null default 'circular' check (kind in ('circular', 'notice')),
  is_published boolean not null default false,
  attachment_url text check (attachment_url is null or attachment_url ~ '^https://'),
  created_at timestamptz not null default now(),
  unique (company_id, id),
  foreign key (company_id, location_id) references public.locations(company_id, id)
);

-- Published incident alerts and their lessons learned.
create table public.safety_alerts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id),
  location_id uuid,
  category_key text not null default 'other'
    check (category_key in ('fatal', 'lti', 'medical_case', 'burn_injury', 'first_aid', 'red_risk', 'property_damage', 'other')),
  title text not null check (length(trim(title)) > 0),
  occurred_at timestamptz not null default now(),
  area text,
  description text not null default '',
  root_cause text,
  immediate_actions text[] not null default '{}',
  corrective_actions text[] not null default '{}',
  lessons_learned text[] not null default '{}',
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  created_at timestamptz not null default now(),
  unique (company_id, id),
  foreign key (company_id, location_id) references public.locations(company_id, id)
);

-- Life saving rules. location_id null = the rule applies at every location of the company.
create table public.life_saving_rules (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id),
  location_id uuid,
  title text not null check (length(trim(title)) > 0),
  body text not null default '',
  sort_order integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (company_id, id),
  foreign key (company_id, location_id) references public.locations(company_id, id)
);

-- Document vault register columns. category_key is the shelf (lib/content/catalog.ts);
-- a document without one is not shown in the portal.
alter table public.documents
  add column category_key text
    check (category_key is null or category_key in ('sop_swp', 'risk_assessments', 'legal_statutory_compliance', 'policy_procedures')),
  add column summary text,
  add column document_code text,
  add column document_type text not null default 'document'
    check (document_type in ('sop', 'swp', 'risk_assessment', 'legal_register', 'policy', 'procedure', 'minutes', 'document')),
  add column revision text,
  add column department text,
  add column section text,
  add column effective_date date,
  add column review_due_date date,
  add column published_at timestamptz,
  -- Only an explicit HTTPS link is published. storage_path stays private until a signed,
  -- access-checked file route exists.
  add column external_url text check (external_url is null or external_url ~ '^https://');

-- Every foreign key is index-backed (supabase/tests/foundation_invariants.sql).
create index circulars_company_location_idx on public.circulars (company_id, location_id);
create index safety_alerts_company_location_idx on public.safety_alerts (company_id, location_id);
create index life_saving_rules_company_location_idx on public.life_saving_rules (company_id, location_id);
create index circulars_company_published_idx on public.circulars (company_id, created_at desc) where is_published;
create index safety_alerts_company_published_idx on public.safety_alerts (company_id, occurred_at desc) where status = 'published';
create index events_company_published_idx on public.events (company_id) where status = 'published';
create index rewards_company_published_idx on public.rewards (company_id, created_at desc) where status = 'published';
create index documents_company_published_idx on public.documents (company_id, category_key) where status = 'published';

do $$
declare t text;
begin
  foreach t in array array['circulars', 'safety_alerts', 'life_saving_rules'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from anon, authenticated', t);
  end loop;
end $$;

-- Published content for one company's portal. Mirrors get_public_portal's gate exactly:
-- unknown, suspended or unpublished companies return NULL, never another company's rows.
-- Rows tagged to a location are returned only while that location is active.
create function public.get_public_portal_content(p_slug text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'companyId', c.id,
    'companySlug', c.slug,
    'events', coalesce((
      select jsonb_agg(x.item order by x.sort_at desc, x.id)
      from (
        select e.id, coalesce(e.starts_at, e.created_at) as sort_at,
          jsonb_build_object('id', e.id, 'siteId', e.location_id, 'siteName', l.name, 'title', e.title,
            'description', e.description, 'startsAt', coalesce(e.starts_at, e.created_at)) as item
        from public.events e
        left join public.locations l on l.company_id = e.company_id and l.id = e.location_id
        where e.company_id = c.id and e.status = 'published' and (e.location_id is null or l.active)
        order by sort_at desc, e.id limit 200
      ) x), '[]'::jsonb),
    'circulars', coalesce((
      select jsonb_agg(x.item order by x.sort_at desc, x.id)
      from (
        select n.id, n.created_at as sort_at,
          jsonb_build_object('id', n.id, 'siteId', n.location_id, 'kind', n.kind, 'title', n.title,
            'body', n.body, 'attachmentUrl', n.attachment_url, 'publishedAt', n.created_at) as item
        from public.circulars n
        left join public.locations l on l.company_id = n.company_id and l.id = n.location_id
        where n.company_id = c.id and n.is_published and (n.location_id is null or l.active)
        order by sort_at desc, n.id limit 200
      ) x), '[]'::jsonb),
    'documents', coalesce((
      select jsonb_agg(x.item order by x.title, x.id)
      from (
        select d.id, d.title,
          jsonb_build_object('id', d.id, 'siteId', d.location_id, 'categoryKey', d.category_key, 'title', d.title,
            'summary', d.summary, 'documentCode', d.document_code, 'documentType', d.document_type,
            'revision', d.revision, 'department', d.department, 'section', d.section,
            'effectiveDate', d.effective_date, 'validUpto', d.review_due_date,
            'publishedAt', coalesce(d.published_at, d.created_at), 'externalUrl', d.external_url) as item
        from public.documents d
        left join public.locations l on l.company_id = d.company_id and l.id = d.location_id
        where d.company_id = c.id and d.status = 'published' and d.category_key is not null
          and (d.location_id is null or l.active)
        order by d.title, d.id limit 500
      ) x), '[]'::jsonb),
    'rewards', coalesce((
      select jsonb_agg(x.item order by x.sort_at desc, x.id)
      from (
        select r.id, r.created_at as sort_at,
          -- The recipient's name is shown only for a current employee of this same company.
          jsonb_build_object('id', r.id, 'siteId', r.location_id, 'title', r.title, 'description', r.description,
            'recipientName', u.display_name, 'createdAt', r.created_at) as item
        from public.rewards r
        left join public.locations l on l.company_id = r.company_id and l.id = r.location_id
        left join public.users u on u.company_id = r.company_id and u.id = r.recipient_user_id
          and u.active and u.archived_at is null
        where r.company_id = c.id and r.status = 'published' and (r.location_id is null or l.active)
        order by sort_at desc, r.id limit 100
      ) x), '[]'::jsonb),
    'training', coalesce((
      select jsonb_agg(x.item order by x.sort_at desc, x.id)
      from (
        select t.id, t.created_at as sort_at,
          jsonb_build_object('id', t.id, 'siteId', t.location_id, 'title', t.title, 'contentType', t.content_type) as item
        from public.training t
        left join public.locations l on l.company_id = t.company_id and l.id = t.location_id
        where t.company_id = c.id and t.status = 'published' and (t.location_id is null or l.active)
        order by sort_at desc, t.id limit 200
      ) x), '[]'::jsonb),
    'alerts', coalesce((
      select jsonb_agg(x.item order by x.sort_at desc, x.id)
      from (
        select a.id, a.occurred_at as sort_at,
          jsonb_build_object('id', a.id, 'siteId', a.location_id, 'siteName', l.name, 'categoryKey', a.category_key,
            'title', a.title, 'occurredAt', a.occurred_at, 'area', a.area, 'description', a.description,
            'rootCause', a.root_cause, 'immediateActions', to_jsonb(a.immediate_actions),
            'correctiveActions', to_jsonb(a.corrective_actions), 'lessonsLearned', to_jsonb(a.lessons_learned)) as item
        from public.safety_alerts a
        left join public.locations l on l.company_id = a.company_id and l.id = a.location_id
        where a.company_id = c.id and a.status = 'published' and (a.location_id is null or l.active)
        order by sort_at desc, a.id limit 200
      ) x), '[]'::jsonb),
    'lifeSavingRules', coalesce((
      select jsonb_agg(x.item order by x.sort_order, x.created_at, x.id)
      from (
        select k.id, k.sort_order, k.created_at,
          jsonb_build_object('siteId', k.location_id, 'title', k.title, 'text', k.body) as item
        from public.life_saving_rules k
        left join public.locations l on l.company_id = k.company_id and l.id = k.location_id
        where k.company_id = c.id and k.active and (k.location_id is null or l.active)
        order by k.sort_order, k.created_at, k.id limit 200
      ) x), '[]'::jsonb)
  )
  from public.companies c
  join public.company_settings s on s.company_id = c.id
  where c.slug = p_slug
    and c.status = 'active'
    and s.public_portal_enabled
    and length(p_slug) <= 100
    and p_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
$$;
revoke all on function public.get_public_portal_content(text) from public, anon, authenticated;
grant execute on function public.get_public_portal_content(text) to anon, authenticated, service_role;
