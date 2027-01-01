-- Phase 3D accept fix (staging only). Run in staging Supabase SQL Editor
-- (project xeipjbfdqdfwfnjoueur). Do NOT run on production.
--
-- Root cause: the app inserted quotations without a status, so the DB
-- default 'draft' applied. The client UI only offers Accept / Request
-- Changes / Decline for status='issued', and accept_quotation() only
-- accepts issued quotations — so an "issued" v1 silently had no Accept
-- button. The app now inserts status='issued' explicitly; this backfills
-- quotations already created through the Issue button.
--
-- Safe scope: only draft quotations on still-discussing enquiries with no
-- agreement yet and a future expiry become 'issued'. If several drafts
-- exist for one enquiry, only the highest version is issued and the rest
-- are superseded, mirroring the normal issue flow.

update public.quotations q
set status = 'superseded'
where q.status = 'draft'
  and exists (
    select 1 from public.quotations newer
    where newer.enquiry_id = q.enquiry_id
      and newer.version > q.version
      and newer.status in ('draft', 'issued')
  );

update public.quotations q
set status = 'issued'
from public.enquiries e
where e.id = q.enquiry_id
  and q.status = 'draft'
  and coalesce(e.discussion_status, 'discussing') = 'discussing'
  and q.expires_at > now()
  and not exists (
    select 1 from public.agreements a where a.enquiry_id = q.enquiry_id
  );

-- Verify (expect the dummy v1 to read status='issued'):
-- select enquiry_id, version, status, total_minor, expires_at
-- from public.quotations order by created_at;
