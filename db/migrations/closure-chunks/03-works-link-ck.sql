do $$ begin
  if not exists (select 1 from pg_constraint
    where conrelid='public.works'::regclass and conname='works_link_ck') then
    alter table public.works add constraint works_link_ck
      check (link is not null and char_length(link) <= 2048
        and link ~* '^https://(www\.)?(youtube\.com|youtu\.be|vimeo\.com|player\.vimeo\.com|drive\.google\.com)(:443)?([/?#].*)?$'
        and link !~ '[[:space:]''"()\\<>]') not valid;
  end if;
end $$;
