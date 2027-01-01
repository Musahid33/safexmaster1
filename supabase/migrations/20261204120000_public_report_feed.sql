-- "View Reports" on the worker portal: the company's shared safety feed.
--
-- One page of a published company's safety reports, newest first, for every active site or
-- for one of them. The rule for what is shared lives here, in the database, so no caller can
-- widen it:
--   * only the five safety types, and only rows marked visibility = 'safety'. Grievance,
--     Speak Up, Suggestion and Feedback are never returned, whichever way they were stored;
--   * only the company the slug resolves to, and only while its portal is published;
--   * only reports filed at a site that is still active.
-- The result carries the reporter's name (null for an anonymous report) and never the
-- reporter's id, Employee ID or contact details.
--
-- Unlike the other public readers this one is not callable with the browser key: it returns
-- names and the private photo path, so only the application server (service role) may run it.
-- The server signs the photo path into a short-lived link and drops the path.

create index reports_company_created_idx on public.reports (company_id, created_at desc, id desc);

create or replace function public.get_public_report_feed(p_slug text, p_location uuid, p_offset integer, p_limit integer) returns jsonb
language sql stable security definer set search_path = '' as $$
  with portal as (
    select c.id
    from public.companies c
    join public.company_settings s on s.company_id = c.id
    where c.slug = p_slug
      and c.status = 'active'
      and s.public_portal_enabled
      and length(p_slug) <= 100
      and p_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
  ),
  feed as (
    select r.id, r.type, r.category, r.description, r.area, r.department, r.severity,
      r.incident_at, r.created_at, r.status, r.immediate_action, r.anonymous, r.reporter_name,
      r.photo_path, r.location_id, l.name as location_name
    from portal p
    join public.reports r on r.company_id = p.id
    join public.locations l on l.company_id = r.company_id and l.id = r.location_id and l.active
    where r.visibility = 'safety'
      and r.type in ('Near Miss', 'Hazard', 'Safety Observation', 'Unsafe Condition', 'Unsafe Act')
      and (p_location is null or r.location_id = p_location)
  ),
  page as (
    select * from feed
    order by created_at desc, id desc
    limit least(greatest(coalesce(p_limit, 100), 1), 100)
    offset least(greatest(coalesce(p_offset, 0), 0), 100000)
  )
  select jsonb_build_object(
    'companyId', p.id,
    'total', (select count(*)::int from feed),
    'reports', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', g.id,
          'type', g.type,
          'category', g.category,
          'description', g.description,
          'area', g.area,
          'department', g.department,
          'severity', g.severity,
          'incidentAt', g.incident_at,
          'createdAt', g.created_at,
          'status', g.status,
          'immediateAction', g.immediate_action,
          'reporterName', case when g.anonymous then null else g.reporter_name end,
          'photoPath', g.photo_path,
          'siteId', g.location_id,
          'siteName', g.location_name
        )
        order by g.created_at desc, g.id desc
      )
      from page g
    ), '[]'::jsonb)
  )
  from portal p
$$;

revoke all on function public.get_public_report_feed(text, uuid, integer, integer) from public, anon, authenticated;
grant execute on function public.get_public_report_feed(text, uuid, integer, integer) to service_role;
