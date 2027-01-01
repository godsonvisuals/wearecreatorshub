-- No enquiry withdrawal/decline after agreement acceptance (STAGING ONLY).
-- Independent re-test 2027-01-01: 46/47 PASS; remaining issue: a Client
-- could PATCH enquiries.discussion_status='withdrawn' after an agreement
-- was accepted (discussion_status stays 'discussing' post-agreement, so
-- the existing transition guard allowed discussing -> withdrawn).
-- Targeted correction only: block discussion_status -> 'withdrawn' /
-- 'declined' when an agreements row exists for the enquiry. Project
-- cancellation is a separate Phase 3F workflow; no reopen/cancel path
-- is added here. Post-agreement messaging is preserved because the
-- status remains 'discussing' and project_messages is untouched.
-- accept_quotation locks the enquiry row FOR UPDATE, and an enquiry
-- UPDATE locks the same row, so accept-vs-withdraw races serialize:
-- whichever commits first wins, the other then sees the agreement
-- (blocked here) or the closed status (blocked in accept_quotation).
-- Run FULL file in staging SQL Editor (xeipjbfdqdfwfnjoueur).
-- Production untouched. No data deleted. Idempotent / safe to re-run.
begin;

create or replace function public.enquiries_no_close_after_agreement()
returns trigger language plpgsql set search_path = public as $$
begin
  if auth.uid() is null
     and current_user in ('postgres', 'service_role', 'supabase_admin') then
    return new;  -- SQL Editor / service role administration only
  end if;
  if new.discussion_status is distinct from old.discussion_status
     and new.discussion_status in ('withdrawn', 'declined')
     and exists (select 1 from public.agreements a
                 where a.enquiry_id = old.id) then
    raise exception
      'discussion cannot be withdrawn or declined after agreement acceptance'
      using errcode = '42501';
  end if;
  return new;
end $$;

drop trigger if exists trg_enquiries_no_close_after_agreement
  on public.enquiries;
create trigger trg_enquiries_no_close_after_agreement
  before update on public.enquiries
  for each row execute function public.enquiries_no_close_after_agreement();

commit;
notify pgrst, 'reload schema';
-- Verify after running:
--   STAGING_TEST_PASSWORD=... python3 qc/no_close_after_agreement_probe.py
--   expect RESULT PASS (post-agreement withdraw/decline blocked 403,
--   status stays discussing, post-agreement messaging + read_at work,
--   pre-agreement withdraw/decline still allowed).
