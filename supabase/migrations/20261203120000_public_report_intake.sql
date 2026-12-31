-- Report intake from the worker portal.
--
-- The portal's report form collects more than the original reports table could hold, and the
-- company console already selects `title` and `severity`, which did not exist. This adds the
-- missing fields. The table stays private: rows are written only by the application server
-- (service role) after it has resolved the company from the URL and checked the site and the
-- reporter against that company.

alter table public.reports
  -- The device's queue id. A retry of the same report must never create a second row.
  add column request_id uuid,
  add column title text,
  add column area text check (area is null or char_length(area) <= 240),
  -- Department as the worker typed it; department_id stays for a future picker.
  add column department text check (department is null or char_length(department) <= 120),
  add column incident_at timestamptz,
  add column immediate_action text check (immediate_action is null or char_length(immediate_action) <= 5000),
  add column severity text check (severity is null or severity in ('1', '2', '3', '4', '5', 'Low', 'Medium', 'High')),
  add column reporter_user_id uuid,
  -- 'private' = Feedback, Grievance, Speak Up, Suggestion: never part of a shared feed.
  add column visibility text not null default 'safety' check (visibility in ('safety', 'private')),
  -- Object path inside the private report-photos bucket; never a public URL.
  add column photo_path text check (photo_path is null or char_length(photo_path) <= 300),
  add constraint reports_reporter_fkey foreign key (company_id, reporter_user_id) references public.users(company_id, id),
  -- An anonymous report carries no link back to a person, by name or by id.
  add constraint reports_anonymous_reporter_check check (not anonymous or reporter_user_id is null);

create unique index reports_company_request_idx on public.reports (company_id, request_id);
create index reports_company_reporter_idx on public.reports (company_id, reporter_user_id);
-- Employee lookup on the report form: one site's active roster.
create index users_company_location_active_idx on public.users (company_id, location_id) where active and archived_at is null;

-- Private bucket for report photos. Guarded so the migration also applies on a plain
-- PostgreSQL (the test suite) where Supabase Storage is not installed.
do $$
begin
  if to_regclass('storage.buckets') is not null then
    execute $sql$
      insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
      values ('report-photos', 'report-photos', false, 12582912, array['image/jpeg', 'image/png', 'image/webp'])
      on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types
    $sql$;
  end if;
end $$;
