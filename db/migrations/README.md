# Database migrations — applied status (staging xeipjbfdqdfwfnjoueur)
Updated 2027-01-02 ~15:35 IST (Phase 3E applied + verified). Production: none of the Phase 2/3 staging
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

- `2027-01-01-closed-immutable-enforcement.sql` — applied 2027-01-01
  ~22:05 IST, live re-probe PASS (closed discussion writes + immutable
  quotation/agreement terms).
- `2027-01-01-message-tamper-discussion-transition-enforcement.sql` —
  applied 2027-01-01 (before ~22:32 IST re-probe). Fixes independent-QC
  BUG-01 (recipient message tampering) + BUG-02 (closed discussion
  reopen). Live re-probe `qc/message_tamper_discussion_transition_probe.py`
  rerun 2027-01-01 ~22:32 IST: **31/31 PASS, RESULT PASS** (dummy
  creator.a/client.a/client.b, staging only, production untouched).
  Evidence: recipient/sender/outsider body, attachment metadata,
  created_at, sender_id and enquiry_id edits blocked (403 "message
  content cannot be changed" / 0 rows); recipient read_at allowed,
  cannot be cleared, sender cannot set own read_at; message delete
  403; wrong-role transitions blocked (client decline / creator
  withdraw 403), client withdraw + creator decline allowed,
  withdrawn/declined cannot reopen or move (403), closed reply edit
  blocked, insert as withdrawn blocked; quotation issue/accept,
  post-agreement messaging + read_at preserved.

- `2027-01-01-no-close-after-agreement.sql` — applied 2027-01-01
  (before ~22:53 IST re-probe). Independent re-test 46/47 PASS;
  remaining issue was: Client could withdraw an enquiry after
  agreement acceptance. Targeted trigger
  `trg_enquiries_no_close_after_agreement` blocks
  discussion_status -> withdrawn/declined when an agreements row
  exists; post-agreement messaging preserved; cancellation stays
  Phase 3F. Pre-fix probe `qc/no_close_after_agreement_probe.py`
  confirmed live: post-agreement client withdraw 200 (status
  withdrawn), creator decline 200 on a separate agreed enquiry.
  Post-fix rerun 2027-01-01 ~22:53 IST: **13/13 PASS, RESULT PASS**
  (dummy creator.a/client.a/client.b, staging only, production
  untouched). Evidence: pre-agreement client withdraw + creator
  decline still allowed (200); post-agreement client withdraw 403
  "discussion cannot be withdrawn or declined after agreement
  acceptance", status stayed discussing; outsider withdraw no-op
  (200 []); post-agreement creator decline 403, status stayed
  discussing; quotation issue/accept preserved; post-agreement
  client + creator messaging and recipient read_at preserved;
  agreement still present/active after close attempts.

- `2027-01-02-phase3e-workspace.sql` — applied 2027-01-02 on staging
  (full file, Supabase SQL Editor). Phase 3E project workspace:
  tables project_workspaces / workspace_milestones /
  workspace_deliveries / workspace_reviews / workspace_events;
  participant SELECT-only RLS, all writes via SECURITY DEFINER RPCs
  ensure_workspace / submit_delivery / review_delivery /
  add_workspace_note (role, current-version, revision-round and
  idempotency enforced in DB). Pre-migration probe was FAIL/BLOCKED
  (ensure_workspace RPC 404). Post-apply rerun
  `qc/phase3e_workspace_probe.py` 2027-01-02: **31/31 PASS,
  RESULT PASS** (dummy creator.a/client.a/client.b, staging only,
  production untouched). Evidence: workspace blocked without
  agreement (403) and for outsider; client opens after agreement,
  idempotent ensure, milestones from agreed plan, revision rounds
  from agreement; outsider/anon cannot read; client/outsider cannot
  submit, creator submits v1, duplicate submit idempotent, delivery
  edit/delete/direct-insert blocked; creator cannot approve own,
  outsider cannot review, revision needs feedback, stale/double
  review rejected, v2 submitted, revision beyond included rounds
  blocked, client approves v2 + final, workspace status delivered,
  audit timeline retained; post-agreement messaging preserved,
  withdraw after agreement still blocked, agreement intact/active.
  No payments; cancellation/closure stays Phase 3F.

## Superseded
- `2027-01-01-phase2-final-constraints.sql` — partially superseded by
  audit corrections.
- `2027-01-01-phase3a-saved-creators-rls-fix.sql` — superseded.
- `2027-01-01-phase3c-discussion.sql` — superseded by qc-corrections.

## Pending
- Validate profiles CHECKs (NOT VALID) after invalid-row check.
- Reconcile live staging schema into reproducible production migration.
- Commit to GitHub repo: `2027-01-02-phase3e-workspace.sql`,
  `qc/phase3e_workspace_probe.py`, this updated README, and staging
  frontend upload. (No-close migration + probe committed 2027-01-01
  as `d005d57` / `5ff190b`; message-tamper as `63d1dec` / `d50e299`.)
