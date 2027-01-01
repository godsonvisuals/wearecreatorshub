do $$ declare c record; begin
  for c in select conrelid::regclass::text as tbl, conname from pg_constraint
    where conname in ('works_category_ck','works_link_ck',
      'enquiries_budget_ck','enquiries_timeline_ck') and not convalidated
  loop
    begin
      execute format('alter table %s validate constraint %I', c.tbl, c.conname);
      raise notice 'VALIDATED % on %', c.conname, c.tbl;
    exception when check_violation then
      raise notice 'STILL NOT VALID % on % - residue violates; new writes enforced', c.conname, c.tbl;
    end;
  end loop;
end $$;
