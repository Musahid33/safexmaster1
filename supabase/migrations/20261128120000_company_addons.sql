-- The main subscription end date is authoritative for paid add-ons; missing dates fail closed.
alter table public.companies add column subscription_ends_at timestamptz;

create table public.company_addons (
  company_id uuid not null references public.companies(id),
  feature text not null check (feature in ('notification_engine', 'salary_management')),
  enabled boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (company_id, feature)
);
alter table public.company_addons enable row level security;
revoke all on public.company_addons from public, anon, authenticated;
grant select, insert, update on public.company_addons to service_role;

-- Separate Auth identities, never company-admin credentials or passwords in application tables.
create table public.salary_accounts (
  company_id uuid not null references public.companies(id),
  auth_user_id uuid not null references auth.users(id),
  username text not null check (username ~ '^[a-z0-9][a-z0-9._-]{2,63}$'),
  login_email text not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  primary key (company_id, auth_user_id),
  unique (company_id, username),
  unique (auth_user_id)
);
create index salary_accounts_auth_user_idx on public.salary_accounts(auth_user_id);
alter table public.salary_accounts enable row level security;
revoke all on public.salary_accounts from public, anon, authenticated;
grant select, insert, update on public.salary_accounts to service_role;

-- One check shared by pages and mutations. A paid add-on never has a separate end date.
create function public.company_addon_enabled(p_company_id uuid, p_feature text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.companies c
    join public.company_addons a on a.company_id = c.id
    where c.id = p_company_id and c.status = 'active' and c.active
      and a.feature = p_feature and a.enabled
      and coalesce(c.subscription_ends_at, case when c.plan = 'trial' then c.trial_ends_at else null end) > now()
  );
$$;
revoke all on function public.company_addon_enabled(uuid,text) from public, anon, authenticated;
grant execute on function public.company_addon_enabled(uuid,text) to service_role;
