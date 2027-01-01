do $$ begin
  if not exists (select 1 from pg_constraint
    where conrelid='public.enquiries'::regclass and conname='enquiries_budget_ck') then
    alter table public.enquiries add constraint enquiries_budget_ck
      check (budget is not null and budget in (
        '₹2,000–5,000','₹5,000–15,000','₹15,000–50,000','₹50,000+')) not valid;
  end if;
end $$;
