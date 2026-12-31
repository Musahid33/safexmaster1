-- HR-managed four-digit PIN for private Employee Profile / Safety Passport records.
alter table public.users add column if not exists passport_pin_hash text;
