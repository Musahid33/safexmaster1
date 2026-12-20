-- Company-scoped expiry records. Delivery is deliberately not implemented here.
create table public.expiry_records (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  location_id uuid,
  name text not null check (char_length(trim(name)) between 1 and 160),
  category text not null check (char_length(trim(category)) between 1 and 80),
  holder text not null default '' check (char_length(holder) <= 160),
  issue_date date,
  expiry_date date not null,
  alert_enabled boolean not null default false,
  alert_days integer[] not null default array[30, 15, 7],
  recipients text not null default '' check (char_length(recipients) <= 500),
  email_enabled boolean not null default false,
  whatsapp_enabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (company_id, location_id) references public.locations(company_id, id),
  check (issue_date is null or issue_date <= expiry_date),
  check (cardinality(alert_days) between 1 and 10 and 0 <= all(alert_days) and 3650 >= all(alert_days))
);
create index expiry_records_company_date_idx on public.expiry_records(company_id, expiry_date);
create index expiry_records_company_location_idx on public.expiry_records(company_id, location_id);
alter table public.expiry_records enable row level security;
-- Access only via server actions which verify the company administrator on each request.
revoke all on public.expiry_records from anon, authenticated;
