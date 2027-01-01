-- Training Management: company-wide learning material and employee training records.
--
-- Training material is no longer tied to a location. Every published item of the company is
-- shown on the worker portal's Training page, whatever site the worker picked on the home
-- page, and the home page's training counter is the company's published total at every site.
--
--   * kind = 'video'  → a video link (training.resource_url)
--   * kind = 'module' → a document link plus its format (ppt, pdf, doc, image, html)
--
-- Employee training records ("My Training") are private rows: the worker portal reads them
-- only through the application server, which looks an employee up by exact Employee Code.

alter table public.training
  add column kind text check (kind is null or kind in ('video', 'module')),
  add column format text check (format is null or format in ('ppt', 'pdf', 'doc', 'image', 'html')),
  add column resource_url text check (
    resource_url is null or (char_length(resource_url) <= 2000 and resource_url ~ '^https://')
  ),
  add column description text check (description is null or char_length(description) <= 1000),
  add column sort_order integer not null default 0;

create index training_company_sort_idx on public.training (company_id, sort_order, created_at desc, id);

create table public.training_records (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id),
  user_id uuid not null,
  training_id uuid,
  title text not null check (char_length(btrim(title)) between 1 and 200),
  hours numeric(6,2) not null default 0 check (hours >= 0 and hours <= 1000),
  venue text check (venue is null or char_length(venue) <= 200),
  trainer text check (trainer is null or char_length(trainer) <= 200),
  held_on date not null default current_date,
  status text not null default 'completed' check (status in ('completed', 'pending')),
  created_at timestamptz not null default now(),
  unique (company_id, id),
  foreign key (company_id, user_id) references public.users(company_id, id),
  foreign key (company_id, training_id) references public.training(company_id, id)
);
create index training_records_company_user_idx on public.training_records (company_id, user_id, held_on desc, id);
create index training_records_company_training_idx on public.training_records (company_id, training_id);
alter table public.training_records enable row level security;
revoke all on table public.training_records from public, anon, authenticated;

-- Published content: training is returned for the whole company (never filtered by location)
-- with its kind, format, link and description. Everything else is unchanged from
-- 20261201120000_public_portal_content.sql.
create or replace function public.get_public_portal_content(p_slug text) returns jsonb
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
      select jsonb_agg(x.item order by x.sort_order, x.sort_at desc, x.id)
      from (
        select t.id, t.sort_order, t.created_at as sort_at,
          jsonb_build_object('id', t.id, 'siteId', null, 'title', t.title, 'contentType', t.content_type,
            'kind', case when coalesce(t.kind, lower(coalesce(t.content_type, ''))) = 'video' then 'video' else 'module' end,
            'format', t.format, 'resourceUrl', t.resource_url, 'description', t.description) as item
        from public.training t
        where t.company_id = c.id and t.status = 'published'
        order by t.sort_order, sort_at desc, t.id limit 200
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

-- Home page counters: the training counter is the company's published training total at every
-- site, since training material is company-wide. Everything else is unchanged from
-- 20261202120000_site_counter_scope.sql.
create or replace function public.get_public_portal(p_slug text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'companyId', c.id,
    'companySlug', c.slug,
    'companyName', c.name,
    'profile', jsonb_build_object('shortName', s.short_name, 'logoPath', s.logo_url, 'about', s.about, 'services', s.services, 'address', s.address, 'email', s.email, 'mobile', s.mobile),
    'sites', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', l.id,
          'name', l.name,
          'region', coalesce(l.region, ''),
          'sosNumber', l.emergency_number,
          'stats', jsonb_build_object(
            'daysWithoutInjury', greatest(
              (now() at time zone 'Asia/Kolkata')::date
                - coalesce(l.injury_free_start_date, (coalesce(l.last_recordable_injury_at, l.created_at) at time zone 'Asia/Kolkata')::date),
              0
            ),
            'nearMissCount', (
              select count(*)::int
              from public.reports r
              where r.company_id = c.id and r.location_id = l.id and r.type = 'Near Miss'
            ),
            'safetyObservationCount', (
              select count(*)::int
              from public.reports r
              where r.company_id = c.id and r.location_id = l.id
                and r.type in ('Safety Observation', 'Unsafe Condition', 'Unsafe Act')
            ),
            'trainingCount', (
              select count(*)::int
              from public.training t
              where t.company_id = c.id and t.status = 'published'
            )
          )
        )
        order by l.name, l.id
      )
      from public.locations l
      where l.company_id = c.id and l.active
    ), '[]'::jsonb)
  )
  from public.companies c
  join public.company_settings s on s.company_id = c.id
  where c.slug = p_slug
    and c.status = 'active'
    and s.public_portal_enabled
    and length(p_slug) <= 100
    and p_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
$$;
