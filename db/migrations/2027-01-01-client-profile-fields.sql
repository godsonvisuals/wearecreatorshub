-- We Are Creators Hub — STAGING ONLY (xeipjbfdqdfwfnjoueur)
-- Client Settings fields: Company, Phone, About.
-- profiles currently has no company/phone/about columns; Client save fails without this.
-- Apply BEFORE deploying the matching staging index.html/app.js/style.css.
-- Additive + nullable: existing Creator rows and code unaffected. No public view change
-- (company/phone/about stay private; public_profiles remains Creator-only masked view).
alter table public.profiles add column if not exists company text;
alter table public.profiles add column if not exists phone text;
alter table public.profiles add column if not exists about text;

alter table public.profiles drop constraint if exists profiles_company_len_ck;
alter table public.profiles add constraint profiles_company_len_ck
  check (company is null or char_length(company) <= 120) not valid;
alter table public.profiles drop constraint if exists profiles_phone_len_ck;
alter table public.profiles add constraint profiles_phone_len_ck
  check (phone is null or char_length(phone) <= 32) not valid;
alter table public.profiles drop constraint if exists profiles_about_len_ck;
alter table public.profiles add constraint profiles_about_len_ck
  check (about is null or char_length(about) <= 1000) not valid;
