begin;
drop view if exists public.public_profiles;
create view public.public_profiles
  with (security_invoker = false, security_barrier = true) as
  select p.id, p.name, p.role, p.category, p.available, p.username,
    p.languages,
    case when p.show_city then p.city else null end as city,
    case when p.show_rates then p.rate else null end as rate,
    p.show_city, p.show_rates, p.created_at
  from public.profiles p where p.role = 'Creator';
revoke all on table public.public_profiles from public, anon, authenticated;
grant select on table public.public_profiles to anon, authenticated;
commit;
