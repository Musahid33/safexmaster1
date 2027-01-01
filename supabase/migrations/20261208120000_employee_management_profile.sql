-- Employee Master / Passport profile photo.
alter table public.users
  add column if not exists passport_photo_url text
  check (passport_photo_url is null or (char_length(passport_photo_url) <= 2000 and passport_photo_url ~ '^https://'));
