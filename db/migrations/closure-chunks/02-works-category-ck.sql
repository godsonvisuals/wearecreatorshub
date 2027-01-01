do $$ begin
  if not exists (select 1 from pg_constraint
    where conrelid='public.works'::regclass and conname='works_category_ck') then
    alter table public.works add constraint works_category_ck
      check (category is not null and category in (
        'Video Editing','AI Commercials','Animation','Design','Wedding Films',
        'Music Video','Photography','Motion Graphics','Color Grading',
        'Thumbnail Design','3D & VFX','Web Design','Art','Script Writing')) not valid;
  end if;
end $$;
