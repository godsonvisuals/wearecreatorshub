-- STAGING ONLY xeipjbfdqdfwfnjoueur. Never production.
-- Backup first: Supabase Dashboard > Database > Backups (or pg_dump). Record time.
select current_database(), now();
select conname, convalidated from pg_constraint
where conname in ('works_category_ck','works_link_ck','enquiries_budget_ck','enquiries_timeline_ck');
select count(*) as client_rows from public.public_profiles where role <> 'Creator';
