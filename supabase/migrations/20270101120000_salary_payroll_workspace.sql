-- Monthly salary imports and company-specific salary slip templates.
create table if not exists public.salary_payroll_records (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  employee_id uuid not null references public.users(id) on delete cascade,
  location_id uuid references public.locations(id) on delete set null,
  month_key date not null,
  days_worked numeric(6,2) not null default 0 check (days_worked >= 0),
  earnings jsonb not null default '[]'::jsonb,
  deductions jsonb not null default '[]'::jsonb,
  net_pay numeric(14,2) not null default 0 check (net_pay >= 0),
  paid_on date,
  status text not null default 'submitted' check (status in ('draft', 'submitted', 'paid')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, employee_id, month_key)
);

create index if not exists salary_payroll_company_month_idx
  on public.salary_payroll_records(company_id, month_key desc);
create index if not exists salary_payroll_employee_month_idx
  on public.salary_payroll_records(employee_id, month_key desc);

create table if not exists public.salary_slip_templates (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 100),
  layout jsonb not null default '{}'::jsonb,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists salary_slip_one_active_template_idx
  on public.salary_slip_templates(company_id) where active;

alter table public.salary_payroll_records enable row level security;
alter table public.salary_slip_templates enable row level security;
revoke all on public.salary_payroll_records, public.salary_slip_templates from public, anon, authenticated;
grant select, insert, update, delete on public.salary_payroll_records, public.salary_slip_templates to service_role;
