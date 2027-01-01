# Database migrations — applied status (staging xeipjbfdqdfwfnjoueur)
Updated 2027-01-01 ~21:30 IST. Production: none of the Phase 2/3 staging
migrations applied; production deploy not approved.
Rule: run FULL files in Supabase SQL Editor, never shortened versions
(shortened runs caused the Phase 3C/3D schema gaps found in audit).

## Applied live on staging (verified)
- `2027-01-01-phase1-3d-audit-corrections.sql` — 2027-01-01 ~20:53 IST.
  saved_creators role policies, profiles CHECKs (NOT VALID),
  my_unread_counts RPC.
- `2027-01-01-phase3d-accept-rpc-idempotent-fix.sql` — same session.
  Idempotent accept_quotation.
- `2027-01-01-profiles-privacy-own-only.sql` — 2027-01-01 ~21:12 IST.
  profiles own-only SELECT, profile_has_role helper + dependent
  policies, project-attachments storage policies.

## Applied earlier in shortened/compact form (live schema differs from file)
- `2027-01-01-phase2a-username-identity.sql` — shortened run; username
  format CHECK only added later by audit corrections.
- `2027-01-01-phase2c-themes.sql` — shortened run; theme CHECK added
  later by audit corrections.
- `2027-01-01-phase2d-builder.sql` — compact run.
- `2027-01-01-phase3a-saved-creators.sql` — ownership-only version run;
  role policies added by audit corrections (supersedes
  `2027-01-01-phase3a-saved-creators-rls-fix.sql`, do not run).
- `2027-01-01-phase3c-qc-corrections.sql` — full file NOT run; basic
  messaging SQL run instead. Storage policies added by profiles-privacy
  migration. Remaining intended items (brief/status CHECKs, message
  immutability triggers) unverified — reconcile before production.
- Phase 3D quotations/agreements: live schema is browser-rebuilt +
  direct fixes (fill client_id trigger, text columns, version trigger,
  issued-on-insert trigger). `2027-01-01-phase3d-quotation-agreement.sql`,
  `2027-01-01-phase3d-qc-corrections.sql`,
  `2027-01-01-phase3d-schema-repair.sql`,
  `2027-01-01-phase3d-accept-fix.sql` were NOT run as full files.
  Reconcile into one reproducible migration before production.

## Prepared, not applied / superseded
- `2027-01-01-phase2-final-constraints.sql` — partially superseded by
  audit corrections.
- `2027-01-01-phase3a-saved-creators-rls-fix.sql` — superseded.
- `2027-01-01-phase3c-discussion.sql` — superseded by qc-corrections.

## Pending
- Validate profiles CHECKs (NOT VALID) after invalid-row check.
- Reconcile live staging schema into reproducible production migration.
- Docs commit to GitHub repo (audit/, db/, qc/ probes) via founder Chrome.
