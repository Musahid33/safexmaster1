-- Home page counters for the selected site, counted over the site's whole history.
--
-- Two counters under-reported:
--   * Training ignored material published for "All locations" (location_id is null), so a
--     company that publishes training company-wide saw 0 at every site while the training
--     page listed it.
--   * Safety Observation counted only reports typed exactly 'Safety Observation'. The portal
--     also files observations as 'Unsafe Condition' and 'Unsafe Act' (UC / UA), which the
--     company console already groups under Safety Observation.
-- Everything else is unchanged from 20261129120000_public_company_profile.sql.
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
                and (t.location_id = l.id or t.location_id is null)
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
