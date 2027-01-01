-- We Are Creators Hub — Phase 1 closure fix (STAGING ONLY)
-- Fixes the 5 failing closure probes (2026-12-31, 29 PASS / 5 FAIL):
--   #13 public_profiles exposed Client rows   -> creator-only masked view
--   #16 works invalid category accepted       -> works_category_ck
--   #17 works non-allowlisted link accepted   -> works_link_ck
--   #18 enquiries invalid budget accepted     -> enquiries_budget_ck
--   #19 enquiries invalid timeline accepted   -> enquiries_timeline_ck
-- These definitions are identical to wearecreators-phase1/migrations.sql;
-- this file is the small, pasteable deployment delta because the full
-- migrations.sql was never applied to staging. Idempotent: safe to re-run.
-- Apply ONLY to staging project xeipjbfdqdfwfnjoueur (SQL Editor).
-- Never run against production (dcqpduwposqmxlhraqfo).
--
-- CHECK constraints are added NOT VALID first: new inserts/updates are
-- enforced immediately (that is what the probes test), while pre-existing
-- rows (e.g. labelled closure-probe/regression test enquiries with
-- budget='10000') do not roll the whole migration back. Each constraint
-- is then VALIDATEd if existing rows allow it; a NOTICE (not an error)
-- reports any constraint still NOT VALID so the residue can be cleaned
-- deliberately — no user/test data is deleted by this migration.

begin;

-- #13: creator-only public view, city/rate masked unless opted in.
-- Column set matches the live profiles table (no bio/photo/skills).
drop view if exists public.public_profiles;
create view public.public_profiles
  with (security_invoker = false, security_barrier = true) as
  select
    p.id,
    p.name,
    p.role,
    p.category,
    p.available,
    p.username,
    p.languages,
    case when p.show_city  then p.city else null end as city,
    case when p.show_rates then p.rate else null end as rate,
    p.show_city,
    p.show_rates,
    p.created_at
  from public.profiles p
  where p.role = 'Creator';

revoke all on table public.public_profiles from public, anon, authenticated;
grant select on table public.public_profiles to anon, authenticated;

-- #16/#17/#18/#19: backend CHECK validation (allowlists copied exactly
-- from rebuild/app.js: CATS minus 'All Work', Discuss Project selects,
-- safeWorkUrl hosts; note en dash U+2013 in budget/timeline strings).
do $$
begin
  if not exists (select 1 from pg_constraint
                 where conrelid = 'public.works'::regclass
                   and conname = 'works_category_ck') then
    alter table public.works add constraint works_category_ck
      check (category is not null and category in (
        'Video Editing', 'AI Commercials', 'Animation', 'Design',
        'Wedding Films', 'Music Video', 'Photography', 'Motion Graphics',
        'Color Grading', 'Thumbnail Design', '3D & VFX', 'Web Design',
        'Art', 'Script Writing')) not valid;
  end if;

  if not exists (select 1 from pg_constraint
                 where conrelid = 'public.works'::regclass
                   and conname = 'works_link_ck') then
    alter table public.works add constraint works_link_ck
      check (link is not null
             and char_length(link) <= 2048
             and link ~* '^https://(www\.)?(youtube\.com|youtu\.be|vimeo\.com|player\.vimeo\.com|drive\.google\.com)(:443)?([/?#].*)?$'
             and link !~ '[[:space:]''"()\\<>]') not valid;
  end if;

  if not exists (select 1 from pg_constraint
                 where conrelid = 'public.enquiries'::regclass
                   and conname = 'enquiries_budget_ck') then
    alter table public.enquiries add constraint enquiries_budget_ck
      check (budget is not null and budget in (
        '₹2,000–5,000', '₹5,000–15,000', '₹15,000–50,000', '₹50,000+'))
      not valid;
  end if;

  if not exists (select 1 from pg_constraint
                 where conrelid = 'public.enquiries'::regclass
                   and conname = 'enquiries_timeline_ck') then
    alter table public.enquiries add constraint enquiries_timeline_ck
      check (timeline is not null and timeline in (
        '1 week', '1–2 weeks', '1 month')) not valid;
  end if;
end
$$;

-- Validate where existing rows allow; report (do not hide) the rest.
do $$
declare
  c record;
begin
  for c in
    select conrelid::regclass::text as tbl, conname
    from pg_constraint
    where conname in ('works_category_ck', 'works_link_ck',
                      'enquiries_budget_ck', 'enquiries_timeline_ck')
      and not convalidated
  loop
    begin
      execute format('alter table %s validate constraint %I',
                     c.tbl, c.conname);
      raise notice 'VALIDATED % on %', c.conname, c.tbl;
    exception when check_violation then
      raise notice 'STILL NOT VALID % on % — pre-existing rows violate it; '
                   'new writes are still enforced. Clean residue, re-run.',
                   c.conname, c.tbl;
    end;
  end loop;
end
$$;

commit;

-- Verification (read-only; run after commit, expect 4 rows):
-- select conname, convalidated from pg_constraint
-- where conname in ('works_category_ck','works_link_ck',
--                   'enquiries_budget_ck','enquiries_timeline_ck');
-- select count(*) as client_rows_in_public_profiles
-- from public.public_profiles where role <> 'Creator';  -- expect 0
