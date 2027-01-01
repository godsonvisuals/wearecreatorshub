select conname, convalidated, pg_get_constraintdef(oid) as definition
from pg_constraint
where conname in ('works_category_ck','works_link_ck',
  'enquiries_budget_ck','enquiries_timeline_ck') order by conname;
select count(*) as client_rows_in_public_profiles
from public.public_profiles where role <> 'Creator'; -- expect 0
