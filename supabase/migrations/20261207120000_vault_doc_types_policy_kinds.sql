-- Document Vault: richer document types for Compliance & Documents, and fixed policy groups.
--
-- Compliance & Documents classifies rows as TPI, Calibration, MSDS or Other. The old
-- document_type check only knew SOP / SWP / risk assessment / legal register / policy /
-- procedure / minutes / document, so the four compliance types could not be stored.
-- Policy & Procedures additionally gets a fixed policy_kind (HSE, Wages, Leave, Environment,
-- Reporting) so the worker app can always show those five sections. The portal projection is
-- recreated to expose policyKind; every other part of get_public_portal_content is unchanged.

alter table public.documents drop constraint if exists documents_document_type_check;
alter table public.documents
  add constraint documents_document_type_check
  check (document_type in (
    'sop', 'swp', 'risk_assessment', 'legal_register', 'policy', 'procedure', 'minutes', 'document',
    'tpi', 'calibration', 'msds', 'other'
  ));

alter table public.documents
  add column if not exists policy_kind text
  check (policy_kind is null or policy_kind in ('hse', 'wages', 'leave', 'environment', 'reporting'));

alter table public.rewards
  add column if not exists image_url text
  check (image_url is null or (char_length(image_url) <= 2000 and image_url ~ '^https://'));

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
            'policyKind', d.policy_kind,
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
            'recipientName', u.display_name, 'designation', u.passport_designation, 'imageUrl', r.image_url, 'createdAt', r.created_at) as item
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
        order by sort_at desc, a.id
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
