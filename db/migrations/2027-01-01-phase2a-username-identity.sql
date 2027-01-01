-- Phase 2A: unique creator username identity (staging only)
-- Additive only: no Phase 1 column/policy/view behaviour removed.
-- public_profiles already exposes username for Creators; view unchanged.
begin;

alter table public.profiles
  add column if not exists headline text,
  add column if not exists skills text;

-- Normalise existing usernames to lowercase (NULLs untouched).
update public.profiles set username = lower(trim(username))
 where username is not null and username <> lower(trim(username));

-- Format + reserved names. NOT VALID first so legacy rows cannot block deploy;
-- validate after (existing staging usernames are NULL, verified 2027-01-01).
alter table public.profiles drop constraint if exists profiles_username_ck;
alter table public.profiles add constraint profiles_username_ck
  check (username is null or (
    username ~ '^[a-z0-9][a-z0-9_]{2,29}$'
    and username not in ('admin','api','app','creators','discuss','earnings',
      'enquiries','feedback','home','login','logout','privacy','publish',
      'register','safestart','settings','signin','support','terms',
      'wearecreators','wearecreatorshub')
  )) not valid;
alter table public.profiles validate constraint profiles_username_ck;

alter table public.profiles drop constraint if exists profiles_headline_ck;
alter table public.profiles add constraint profiles_headline_ck
  check (headline is null or char_length(headline) <= 120) not valid;
alter table public.profiles validate constraint profiles_headline_ck;

alter table public.profiles drop constraint if exists profiles_skills_ck;
alter table public.profiles add constraint profiles_skills_ck
  check (skills is null or char_length(skills) <= 300) not valid;
alter table public.profiles validate constraint profiles_skills_ck;

-- Case-insensitive uniqueness (PDF 2A acceptance). NULLs never conflict.
create unique index if not exists profiles_username_lower_key
  on public.profiles (lower(username)) where username is not null;

-- Availability check without exposing private (Client) profiles: boolean only.
create or replace function public.username_available(candidate text)
returns boolean
language sql stable security definer set search_path = public
as $$
  select candidate is not null
     and lower(trim(candidate)) ~ '^[a-z0-9][a-z0-9_]{2,29}$'
     and lower(trim(candidate)) not in ('admin','api','app','creators','discuss',
       'earnings','enquiries','feedback','home','login','logout','privacy',
       'publish','register','safestart','settings','signin','support','terms',
       'wearecreators','wearecreatorshub')
     and not exists (select 1 from public.profiles
                      where lower(username) = lower(trim(candidate)));
$$;
revoke all on function public.username_available(text) from public;
grant execute on function public.username_available(text) to anon, authenticated;

-- Additive public identity fields (appended columns only; existing column
-- order/names unchanged so Phase 1 queries keep working). Creator-only,
-- city/rate masking unchanged, phone/company never exposed.
create or replace view public.public_profiles
  with (security_invoker = false, security_barrier = true) as
  select p.id, p.name, p.role, p.category, p.available, p.username,
    p.languages,
    case when p.show_city then p.city else null end as city,
    case when p.show_rates then p.rate else null end as rate,
    p.show_city, p.show_rates, p.created_at,
    p.headline, p.skills, p.about
  from public.profiles p where p.role = 'Creator';
revoke all on table public.public_profiles from public, anon, authenticated;
grant select on table public.public_profiles to anon, authenticated;

commit;
