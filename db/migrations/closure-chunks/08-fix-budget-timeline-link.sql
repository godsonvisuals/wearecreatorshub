-- STAGING ONLY xeipjbfdqdfwfnjoueur. Encoding-safe: rupee = chr(8377),
-- en dash = chr(8211); no literal symbols to corrupt during paste.
-- Live evidence 2026-12-31: valid budget rejected by enquiries_budget_ck,
-- works_link_ck missing. Drop + recreate all three.
alter table public.enquiries drop constraint if exists enquiries_budget_ck;
alter table public.enquiries add constraint enquiries_budget_ck
  check (budget is not null and budget in (
    chr(8377)||'2,000'||chr(8211)||'5,000',
    chr(8377)||'5,000'||chr(8211)||'15,000',
    chr(8377)||'15,000'||chr(8211)||'50,000',
    chr(8377)||'50,000+')) not valid;
alter table public.enquiries drop constraint if exists enquiries_timeline_ck;
alter table public.enquiries add constraint enquiries_timeline_ck
  check (timeline is not null and timeline in (
    '1 week', '1'||chr(8211)||'2 weeks', '1 month')) not valid;
alter table public.works drop constraint if exists works_link_ck;
alter table public.works add constraint works_link_ck
  check (link is not null and char_length(link) <= 2048
    and link ~* '^https://(www\.)?(youtube\.com|youtu\.be|vimeo\.com|player\.vimeo\.com|drive\.google\.com)(:443)?([/?#].*)?$'
    and link !~ '[[:space:]''"()\\<>]') not valid;
