-- Phase 2C: free portfolio themes & customization (staging only)
-- Additive only. Default theme NULL renders as Cinematic (approved Phase 2B look).
begin;
alter table public.profiles
  add column if not exists theme text,
  add column if not exists theme_mode text,
  add column if not exists theme_accent text,
  add column if not exists theme_font text,
  add column if not exists theme_layout text,
  add column if not exists theme_sections text,
  add column if not exists cover_url text,
  add column if not exists logo_url text;
alter table public.profiles drop constraint if exists profiles_theme_ck;
alter table public.profiles add constraint profiles_theme_ck check (theme is null or theme in
  ('minimal','cinematic','creative','premium','gallery','professional')) not valid;
alter table public.profiles validate constraint profiles_theme_ck;
alter table public.profiles drop constraint if exists profiles_theme_mode_ck;
alter table public.profiles add constraint profiles_theme_mode_ck check
  (theme_mode is null or theme_mode in ('light','dark')) not valid;
alter table public.profiles validate constraint profiles_theme_mode_ck;
alter table public.profiles drop constraint if exists profiles_theme_accent_ck;
alter table public.profiles add constraint profiles_theme_accent_ck check
  (theme_accent is null or theme_accent ~ '^#[0-9a-fA-F]{6}$') not valid;
alter table public.profiles validate constraint profiles_theme_accent_ck;
alter table public.profiles drop constraint if exists profiles_theme_font_ck;
alter table public.profiles add constraint profiles_theme_font_ck check (theme_font is null or
  theme_font in ('modern','editorial','classic','bold','mono')) not valid;
alter table public.profiles validate constraint profiles_theme_font_ck;
alter table public.profiles drop constraint if exists profiles_theme_layout_ck;
alter table public.profiles add constraint profiles_theme_layout_ck check (theme_layout is null or
  theme_layout in ('grid','large','list')) not valid;
alter table public.profiles validate constraint profiles_theme_layout_ck;
alter table public.profiles drop constraint if exists profiles_theme_sections_ck;
alter table public.profiles add constraint profiles_theme_sections_ck check (theme_sections is null or
  theme_sections in ('work-about','about-work')) not valid;
alter table public.profiles validate constraint profiles_theme_sections_ck;
alter table public.profiles drop constraint if exists profiles_theme_urls_ck;
alter table public.profiles add constraint profiles_theme_urls_ck check (
  (cover_url is null or (cover_url like 'https://%' and char_length(cover_url)<=500)) and
  (logo_url is null or (logo_url like 'https://%' and char_length(logo_url)<=500))) not valid;
alter table public.profiles validate constraint profiles_theme_urls_ck;
-- Append theme columns only; existing columns/masking unchanged, phone/company never exposed.
create or replace view public.public_profiles
  with (security_invoker=false, security_barrier=true) as
  select id,name,role,category,available,username,languages,
    case when show_city then city end as city,
    case when show_rates then rate end as rate,
    show_city,show_rates,created_at,headline,skills,about,
    theme,theme_mode,theme_accent,theme_font,theme_layout,theme_sections,cover_url,logo_url
  from public.profiles where role='Creator';
revoke all on table public.public_profiles from public, anon, authenticated;
grant select on table public.public_profiles to anon, authenticated;
commit;
