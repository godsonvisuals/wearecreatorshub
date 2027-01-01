-- Disposable-CI assertions after migrations.sql + closure-fix.sql.
-- Any failed expectation raises and fails the job. No real data.
insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'ci-creator@example.test'),
  ('22222222-2222-2222-2222-222222222222', 'ci-client@example.test')
on conflict (id) do nothing;
insert into public.profiles (id, name, role, city, rate, show_city, show_rates)
values
  ('11111111-1111-1111-1111-111111111111', 'CI Creator', 'Creator',
   'SecretCity', 'SecretRate', false, false),
  ('22222222-2222-2222-2222-222222222222', 'CI Client', 'Client',
   'ClientCity', null, true, true)
on conflict (id) do nothing;

do $$
begin
  if exists (select 1 from public.public_profiles where role <> 'Creator') then
    raise exception 'FAIL public_profiles exposes non-Creator rows';
  end if;
  if exists (select 1 from public.public_profiles
             where city = 'SecretCity' or rate = 'SecretRate') then
    raise exception 'FAIL hidden city/rate not masked';
  end if;
  -- invalid category must be rejected by CHECK
  begin
    insert into public.works (creator_id, creator_name, title, category, link)
    values ('11111111-1111-1111-1111-111111111111', 'CI Creator',
            'CI bad category', 'Not A Category',
            'https://www.youtube.com/watch?v=ci');
    raise exception 'FAIL invalid category accepted';
  exception when check_violation then null;
  end;
  -- non-allowlisted link must be rejected
  begin
    insert into public.works (creator_id, creator_name, title, category, link)
    values ('11111111-1111-1111-1111-111111111111', 'CI Creator',
            'CI bad link', 'Design', 'https://evil.example/x');
    raise exception 'FAIL non-allowlisted link accepted';
  exception when check_violation then null;
  end;
  -- invalid budget / timeline must be rejected
  begin
    insert into public.enquiries
      (client_id, creator_id, client_name, creator_name, need, budget, timeline)
    values ('22222222-2222-2222-2222-222222222222',
            '11111111-1111-1111-1111-111111111111',
            'CI Client', 'CI Creator', 'CI need', '10000', '1 week');
    raise exception 'FAIL invalid budget accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.enquiries
      (client_id, creator_id, client_name, creator_name, need, budget, timeline)
    values ('22222222-2222-2222-2222-222222222222',
            '11111111-1111-1111-1111-111111111111',
            'CI Client', 'CI Creator', 'CI need', '₹5,000–15,000', 'tomorrow');
    raise exception 'FAIL invalid timeline accepted';
  exception when check_violation then null;
  end;
  raise notice 'migration assertions PASS';
end
$$;
