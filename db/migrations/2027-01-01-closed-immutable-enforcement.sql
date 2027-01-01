-- Closed-discussion + immutable quotation terms enforcement (STAGING ONLY).
-- Evidence 2027-01-01 live probe qc/closed_immutable_live_probe.py:
--  FAIL creator PATCH issued quotations.total_minor/line_items -> 200 changed
--  FAIL closed(withdrawn) message insert client+creator -> 201
--  FAIL closed new quotation insert -> 201 v2
--  FAIL closed client respond update status=declined -> 200
--  PASS closed accept_quotation -> 403 discussion is closed
--  PASS agreement + accepted quotation edits -> [] (immutable effect)
-- Run FULL file in staging SQL Editor. Production untouched. No data deleted.
begin;
-- 1) Immutable terms: any UPDATE to quotations may change ONLY
-- status/client_note/accepted_at/accepted_by/updated_at. Terms frozen.
create or replace function public.quotations_terms_immutable()
returns trigger language plpgsql security definer set search_path=public as $$
begin
 if (new.enquiry_id,new.creator_id,new.client_id,new.version,new.title,new.scope,
     new.deliverables,new.milestones,new.line_items,new.total_minor,new.currency,
     new.revision_rounds,new.deadline,new.expires_at,new.inclusions,new.exclusions,
     new.rights_terms,new.source_file_terms,new.terms,new.note,new.created_at)
    is distinct from
    (old.enquiry_id,old.creator_id,old.client_id,old.version,old.title,old.scope,
     old.deliverables,old.milestones,old.line_items,old.total_minor,old.currency,
     old.revision_rounds,old.deadline,old.expires_at,old.inclusions,old.exclusions,
     old.rights_terms,old.source_file_terms,old.terms,old.note,old.created_at)
 then raise exception 'quotation terms are immutable; issue a new version'
   using errcode='42501'; end if;
 -- status transitions: issued->changes_requested/declined/superseded/accepted,
 -- changes_requested/declined->superseded (new version flow), draft->issued/superseded.
 -- accepted/superseded are terminal.
 if new.status is distinct from old.status and not (
   (old.status='draft' and new.status in ('issued','superseded')) or
   (old.status='issued' and new.status in ('changes_requested','declined','superseded','accepted')) or
   (old.status in ('changes_requested','declined') and new.status='superseded'))
 then raise exception 'invalid quotation status transition % -> %',old.status,new.status
   using errcode='42501'; end if;
 -- closed discussion: client respond (changes/decline) blocked; system
 -- supersede/accept handled by accept_quotation closed check.
 if new.status in ('changes_requested','declined')
    and exists(select 1 from public.enquiries e where e.id=old.enquiry_id
      and coalesce(e.discussion_status,'discussing')<>'discussing')
 then raise exception 'discussion is closed' using errcode='42501'; end if;
 return new;
end $$;
drop trigger if exists trg_quotations_terms_immutable on public.quotations;
create trigger trg_quotations_terms_immutable before update on public.quotations
 for each row execute function public.quotations_terms_immutable();
-- No deletes of quotations/agreements by authenticated users.
revoke delete on public.quotations from authenticated, anon;
revoke delete, update, insert on public.agreements from authenticated, anon;
grant select on public.agreements to authenticated;

-- 2) Closed discussion: no new messages, no new quotations.
create or replace function public.block_closed_discussion_writes()
returns trigger language plpgsql security definer set search_path=public as $$
begin
 if exists(select 1 from public.enquiries e where e.id=new.enquiry_id
    and coalesce(e.discussion_status,'discussing')<>'discussing')
 then raise exception 'discussion is closed' using errcode='42501'; end if;
 if tg_table_name='quotations' and exists(
    select 1 from public.agreements a where a.enquiry_id=new.enquiry_id)
 then raise exception 'agreement already accepted for this project'
   using errcode='42501'; end if;
 return new;
end $$;
drop trigger if exists trg_messages_closed_block on public.project_messages;
create trigger trg_messages_closed_block before insert on public.project_messages
 for each row execute function public.block_closed_discussion_writes();
drop trigger if exists trg_quotations_closed_block on public.quotations;
create trigger trg_quotations_closed_block before insert on public.quotations
 for each row execute function public.block_closed_discussion_writes();
commit;
notify pgrst,'reload schema';
-- Verify: rerun qc/closed_immutable_live_probe.py
-- expect creator terms edit 403, closed msg/quote/respond 403,
-- closed accept 403, agreement/accepted edits [].
-- NOTE: agreed discussions keep discussion_status='discussing' today, so
-- messaging after agreement stays open (intended); only declined/withdrawn/
-- cancelled close writes. New quotation after agreement is blocked above.
