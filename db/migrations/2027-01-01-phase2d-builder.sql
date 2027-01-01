-- Phase 2D: portfolio builder draft/preview/publish (staging only)
-- Additive only. portfolio_draft is owner-only: it lives on profiles (own-row RLS)
-- and is NEVER added to public_profiles. Only portfolio_published is public.
-- NULL published = approved Phase 2B/2C rendering, unchanged.
begin;
alter table public.profiles
  add column if not exists portfolio_draft jsonb,
  add column if not exists portfolio_published jsonb,
  add column if not exists portfolio_published_at timestamptz;
alter table public.profiles drop constraint if exists profiles_portfolio_cfg_ck;
alter table public.profiles add constraint profiles_portfolio_cfg_ck check (
  (portfolio_draft is null or (jsonb_typeof(portfolio_draft)='object'
    and char_length(portfolio_draft::text)<=20000)) and
  (portfolio_published is null or (jsonb_typeof(portfolio_published)='object'
    and char_length(portfolio_published::text)<=20000))) not valid;
alter table public.profiles validate constraint profiles_portfolio_cfg_ck;
-- Append published config only; existing columns/masking unchanged,
-- draft/phone/company never exposed.
create or replace view public.public_profiles
  with (security_invoker=false, security_barrier=true) as
  select id,name,role,category,available,username,languages,
    case when show_city then city end as city,
    case when show_rates then rate end as rate,
    show_city,show_rates,created_at,headline,skills,about,
    theme,theme_mode,theme_accent,theme_font,theme_layout,theme_sections,cover_url,logo_url,
    portfolio_published,portfolio_published_at
  from public.profiles where role='Creator';
revoke all on table public.public_profiles from public, anon, authenticated;
grant select on table public.public_profiles to anon, authenticated;
commit;
