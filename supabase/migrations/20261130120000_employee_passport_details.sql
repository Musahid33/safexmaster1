-- Admin-managed employee passport fields; users remains private to service code.
alter table public.users
  add column if not exists passport_designation text check (passport_designation is null or char_length(passport_designation) <= 120),
  add column if not exists passport_skill_grade text check (passport_skill_grade is null or char_length(passport_skill_grade) <= 80),
  add column if not exists passport_valid_until date;
