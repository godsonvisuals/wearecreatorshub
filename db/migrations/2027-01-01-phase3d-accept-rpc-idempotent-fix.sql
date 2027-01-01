-- Phase 3D accept RPC idempotency fix (STAGING ONLY, project
-- xeipjbfdqdfwfnjoueur). Do NOT run on production. Do NOT shorten.
--
-- Evidence (live API, dummy accounts, 2027-01-01 ~20:30 IST):
--   client.b  accept -> 400 "only the client can accept this quotation"
--   creator.a accept -> 400 "only the client can accept this quotation"
--   anon      accept -> 401 permission denied for function
--   client.a  accept -> 200, agreement 66ce55bd-... created, quotation
--                       status='accepted', accepted_by/at set, snapshot
--                       = full quotation row, total_minor=1000000 INR.
--   client.a  accept AGAIN (retry) -> 400
--                       "quotation is not issued (status accepted)"  <-- BUG
--   client.b  agreements read -> [] (isolation OK); count stays 1.
--
-- The live RPC is the browser-designed variant, not the intended
-- schema-repair function: it lacks the idempotent-retry branch, so a
-- retry after an ambiguous network failure tells the client acceptance
-- failed even though the agreement exists. This replacement keeps the
-- live agreements shape (snapshot/total_minor/currency/terms/status/
-- signed_at) and the live snapshot format (to_jsonb of the updated
-- quotation row, which the frontend validAgreementRow/agreementHtml
-- already handle), and adds: idempotent return of the existing
-- agreement for the same quotation, rejection if a different quotation
-- was already accepted, and a closed-discussion check.

create or replace function public.accept_quotation(p_quotation_id uuid)
returns public.agreements
language plpgsql security definer set search_path = public as $$
declare q public.quotations; e record; a public.agreements;
begin
  if auth.uid() is null then
    raise exception 'sign in required' using errcode = '42501';
  end if;
  select * into q from public.quotations where id = p_quotation_id for update;
  if not found then
    raise exception 'quotation not found' using errcode = '42501';
  end if;
  select * into e from public.enquiries where id = q.enquiry_id for update;
  if auth.uid() <> e.client_id or auth.uid() <> q.client_id then
    raise exception 'only the client can accept this quotation'
      using errcode = '42501';
  end if;
  -- Idempotent retry: same quotation already accepted -> return the
  -- existing agreement instead of erroring. A different accepted
  -- quotation for this enquiry is a hard conflict.
  select * into a from public.agreements where enquiry_id = q.enquiry_id;
  if found then
    if a.quotation_id = q.id then return a; end if;
    raise exception 'another quotation was already accepted for this project'
      using errcode = '42501';
  end if;
  if q.status <> 'issued' then
    raise exception 'quotation is not issued (status %)', q.status
      using errcode = '42501';
  end if;
  if q.expires_at is not null and q.expires_at <= now() then
    raise exception 'this quotation has expired' using errcode = '42501';
  end if;
  if coalesce(e.discussion_status, 'discussing') <> 'discussing' then
    raise exception 'discussion is closed' using errcode = '42501';
  end if;
  update public.quotations
     set status = 'superseded'
   where enquiry_id = q.enquiry_id and id <> q.id
     and status in ('draft', 'issued');
  update public.quotations
     set status = 'accepted', accepted_at = now(), accepted_by = auth.uid()
   where id = q.id
   returning * into q;
  insert into public.agreements
    (quotation_id, enquiry_id, creator_id, client_id, snapshot,
     total_minor, currency, terms, status, signed_at)
  values
    (q.id, q.enquiry_id, q.creator_id, q.client_id, to_jsonb(q),
     q.total_minor, q.currency, q.terms, 'active', now())
  returning * into a;
  return a;
end $$;
revoke all on function public.accept_quotation(uuid) from public, anon;
grant execute on function public.accept_quotation(uuid) to authenticated;

-- Verify after running (dummy client.a, quotation
-- 0c0f1ce7-cac9-4428-a99a-753b719e6b1e): calling accept_quotation again
-- must return 200 with the SAME agreement id
-- 66ce55bd-430c-447a-9b22-60b485def43b, and agreements count for the
-- enquiry must remain 1.
