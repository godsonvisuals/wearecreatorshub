do $$ begin
  if not exists (select 1 from pg_constraint
    where conrelid='public.enquiries'::regclass and conname='enquiries_timeline_ck') then
    alter table public.enquiries add constraint enquiries_timeline_ck
      check (timeline is not null and timeline in (
        '1 week','1–2 weeks','1 month')) not valid;
  end if;
end $$;
