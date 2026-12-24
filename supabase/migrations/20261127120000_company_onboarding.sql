-- Provision application rows together, after a trusted server creates the Auth user.
-- The caller must check platform-owner access; only service_role may invoke this function.
create function public.provision_company_workspace(
  p_name text, p_slug text, p_code text, p_location_name text,
  p_auth_user_id uuid, p_admin_username text, p_short_name text default null, p_logo_url text default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_company_id uuid;
  v_user_id uuid;
begin
  if p_name is null or length(trim(p_name)) not between 1 and 120
    or p_slug is null or length(p_slug) not between 1 and 63 or p_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
    or p_slug in ('www','app','api','admin','superadmin','mail','support','portal')
    or (p_code is not null and p_code !~ '^[A-Z0-9]{2,20}$')
    or p_location_name is null or length(trim(p_location_name)) not between 1 and 120
    or (p_short_name is not null and length(trim(p_short_name)) not between 1 and 40)
    or (p_logo_url is not null and (length(p_logo_url) > 2048 or p_logo_url !~ '^https://'))
    or p_auth_user_id is null or p_admin_username is null
    or p_admin_username !~ '^[a-z0-9][a-z0-9._-]{2,63}$' then
    raise exception 'Invalid onboarding data' using errcode = '22023';
  end if;
  if not exists (select 1 from auth.users where id = p_auth_user_id and email_confirmed_at is not null) then
    raise exception 'Confirmed admin identity required' using errcode = '22023';
  end if;
  insert into public.companies (name, slug, code, status, active, plan, trial_ends_at)
    values (trim(p_name), p_slug, p_code, 'active', true, 'trial', now() + interval '30 days') returning id into v_company_id;
  insert into public.company_settings (company_id, public_portal_enabled, short_name, logo_url) values (v_company_id, true, nullif(trim(p_short_name), ''), p_logo_url);
  insert into public.locations (company_id, name) values (v_company_id, trim(p_location_name));
  insert into public.users (company_id, auth_user_id, display_name, employee_code, active)
    values (v_company_id, p_auth_user_id, trim(p_name) || ' Admin', 'ADMIN', true) returning id into v_user_id;
  insert into public.company_admins (company_id, user_id, username) values (v_company_id, v_user_id, p_admin_username);
  return v_company_id;
end;
$$;
revoke all on function public.provision_company_workspace(text,text,text,text,uuid,text,text,text) from public, anon, authenticated;
grant execute on function public.provision_company_workspace(text,text,text,text,uuid,text,text,text) to service_role;
