# Database migrations — applied status (staging xeipjbfdqdfwfnjoueur)
Updated 2027-01-02 (Phase 3F closure + freeze-guard fix applied on staging, all three probes PASS; staging frontend deploy + GitHub commit + browser UI regression still parent step). Production: none of the Phase 2/3 staging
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

- `2027-01-02-phase3e-qc-corrections.sql` — applied 2027-01-02
  ~15:57 IST on staging (full file, Supabase SQL Editor, "Success.
  No rows returned"; verified constraint
  workspace_milestones_title_len_ck, ensure_workspace /
  submit_delivery / review_delivery functions, storage pa_delete
  policy). Independent QC 34 tests 33 PASS / 1 FAIL
  (submission after delivered) + related risks. Pre-fix live probe
  `qc/phase3e_qc_corrections_probe.py` confirmed FAILs: delivered
  submit 200, approved-milestone resubmit 200 (reopened), cross-
  milestone submit superseded pending delivery (both milestones
  in_review), fake attachment path / wrong size / wrong mime 200,
  milestones truncated at 20 and titles at 300. Correction:
  delivered/approved submit blocked in DB (idempotent retry still
  returns existing), one pending review at a time (same-milestone
  resubmit only), attachment object existence/owner/size/mime/name
  validation, referenced delivery/message files undeletable,
  milestones preserved to 200 lines / 1000-char titles with explicit
  error beyond, backfill of truncated non-delivered workspaces.
  Frontend hides unavailable delivery actions. Post-apply rerun
  2027-01-02 ~15:58 IST: `qc/phase3e_qc_corrections_probe.py`
  **35/35 PASS, RESULT PASS** and `qc/phase3e_workspace_probe.py`
  **31/31 PASS, RESULT PASS** (dummy creator.a/client.a/client.b,
  staging only, production untouched). Evidence: approved-milestone
  resubmit 403 and stays approved; new submission after delivered
  403 (with and without milestone), idempotent retry after
  delivered returns existing; cross-milestone submit while review
  pending 403, pending delivery/milestone states consistent,
  same-milestone resubmit supersedes only own version; valid
  revision + resubmit + approve preserved; fake attachment object,
  size mismatch and mime mismatch 403, real attachment delivery
  accepted, client participant signed URL downloads, outsider
  signed URL blocked and cannot read deliveries; referenced
  delivery file delete blocked/preserved, unreferenced own file
  deletable; all 25 agreed milestones preserved (no 20 cap),
  415-char milestone title preserved in full; two-way messaging,
  agreement intact/active and activity history retained.
  Staging frontend deploy + GitHub commit still parent step.

- `2027-01-02-phase3f-closure.sql` — applied 2027-01-02 on staging
  (full file, "Success", tables/functions/policies/triggers verified)
  after user approved Phase 3F following 3E QC corrections + UI test.
  Scope (PDF 03F): client confirms completion only from
  delivered/all-approved (idempotent), read-only completed record with
  accepted deliverables; post-agreement cancellation needs written
  reason + mutual acknowledgment (decline restores prior status);
  issue/support flag with category/reason/https evidence blocks
  completion and cancellation acknowledgment while open; private
  feedback after completion only (never public/ranked);
  completed/cancelled discussion + workspace read-only in DB
  (message/delivery/review/note/upload blocked, history + read
  receipts retained); dashboard active/completed counts from
  workspace status. No payments, refunds, payouts or settlement;
  SafeStart stays labelled demo. Checkpoint
  `checkpoints/pre-phase3f-2027-01-02/`.
  **Post-apply probes 2027-01-02 FAIL (all three):**
  `qc/phase3f_closure_probe.py` FAIL at "creator submits first cut"
  (http=400); `qc/phase3e_workspace_probe.py` FAIL at "creator
  submits delivery v1" (http=400, code 42703, 'record "new" has no
  field "event_type"'); `qc/phase3e_qc_corrections_probe.py` FAIL at
  setup submit, same 42703. Root cause: shared `ws_freeze_guard()`
  trigger read `new.event_type`, which exists only on
  workspace_events, so every delivery/review insert errored and 3E
  submission broke. Earlier checks in the same runs passed (cannot
  complete before approval 403, feedback before completion blocked,
  workspace without agreement / outsider / client-submit blocked).
- `2027-01-02-phase3f-freeze-guard-fix.sql` — applied 2027-01-02 on
  staging (full file, "Success", triggers verified). Replaces
  `ws_freeze_guard()` with per-table branching and
  `to_jsonb(new)->>'event_type'` (null instead of 42703 on
  delivery/review rows); freeze behaviour otherwise identical.
  Same correction folded into `2027-01-02-phase3f-closure.sql` so a
  fresh apply is correct.
  **Post-fix probe reruns 2027-01-02 (dummy creator.a/client.a/
  client.b, staging only): all PASS** — `qc/phase3f_closure_probe.py`
  **65/65 PASS, RESULT PASS** (completion only from delivered,
  open issue blocks completion + cancellation acknowledgment,
  completed/cancelled read-only with history/read receipts retained,
  cancellation reason + mutual acknowledgment, decline restores
  prior status, private feedback after completion only, agreement
  untouched/no financial action, outsider/anon isolation,
  pre-agreement withdraw preserved); `qc/phase3e_workspace_probe.py`
  **31/31 PASS, RESULT PASS**; `qc/phase3e_qc_corrections_probe.py`
  **35/35 PASS, RESULT PASS** (delivered/approved/cross-milestone/
  fake-attachment blocked, real attachment + signed URL + isolation,
  referenced delete blocked, 25 milestones + long title preserved,
  messaging/agreement/history preserved). Parent steps remaining:
  deploy staging frontend (app.js?v=2e8e99e1, style.css?v=c6a0dc11),
  commit migration/fix/probe/README/frontend, browser UI regression.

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
- `2027-01-02-phase3f-stale-terminal-fixes.sql` — APPLIED staging 2027-01-02, old 3-arg respond_cancellation dropped verified. BUG-01 immutable cancellation_request_id + token-validated respond_cancellation; BUG-02 terminal issue report/resolve DB-blocked, feedback preserved. Live probes PASS: stale-terminal 21/21, closure 65/65, workspace 31/31, corrections 35/35, full-check 83/83 (total 235/235).

