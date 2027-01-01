# We Are Creators — Phase 1–3D Comprehensive Database & Integration Audit
Date: 2027-01-01 ~20:33–20:40 IST · Staging only: Supabase `xeipjbfdqdfwfnjoueur`, https://godsonvisuals.github.io/wearecreatorshub/staging/
Production untouched. No Phase 3E, no payments, no redesign.
Frontend audited: rebuild/app.js md5 `5a626163…`, index.html `9f84dd58…`, style.css `6ec75c28…` (live commit 45923ae per parent handoff).
Method: frontend dependency extraction + live REST/Auth probes with dummy accounts creator.a/client.a/client.b (password <redacted: set STAGING_TEST_PASSWORD env>) + anon probes + existing QC suites. NOT simulations alone. Direct SQL catalog access (pg_policies/pg_trigger/information_schema) BLOCKED for this agent — no DB credentials; policy/trigger internals below are inferred from live behaviour + prior browser reports, marked as such.

## Headline: `column quotations.version does not exist` — RESOLVED, verified live
- quotations now returns version/status/line_items/total_minor/etc. (200). Dummy Quotation v1 `0c0f1ce7…` status `accepted`, total_minor 1000000 (₹10,000).
- Agreement `66ce55bd…` exists, snapshot = full quotation row, total_minor 1000000, INR, status active, signed_at set.
- Root cause chain (prior reports): ad-hoc browser-designed schema → missing columns → RLS client_id → jsonb-vs-text deliverables → version trigger → draft-vs-issued status. All fixed live via staging SQL + frontend commit 45923ae.

## 1. Schema audit (frontend dependency vs live)
Frontend uses: profiles(9), works(4), saved_creators(3), enquiries(6), project_messages(6), quotations(4), agreements(2), public_profiles(4), public_works(5), rpc username_available/my_unread_counts/accept_quotation, storage project-attachments(3).

| Object | Live result | Verdict |
|---|---|---|
| profiles | All frontend cols 200 incl. username/headline/skills/about/company/phone/theme*/cover/logo/portfolio_draft/published | PASS cols; FAIL constraints (below) |
| works | All cols 200; anon 401 | PASS |
| saved_creators | client_id/creator_id/created_at/removed_at 200; no `id` col (composite PK, expected) | PASS cols; FAIL role RLS |
| enquiries | All cols 200 incl. project_type/objective/deliverables/deadline/reference_url/discussion_status. `project_title` does NOT exist — frontend does not select it (only snapshot fallback `snap.project_title\|\|e.need`) | PASS |
| project_messages | All cols 200 incl. attachment_*/client_msg_id/read_at | PASS |
| quotations | All cols 200 incl. version/line_items/total_minor/expires_at/client_note/accepted_by | PASS |
| agreements | id/enquiry/quotation/creator/client/snapshot/terms/signed_at/total_minor/currency/status 200. `accepted_by`/`accepted_at` do NOT exist (42703) — frontend validAgreementRow accepts signed_at shape | PASS w/ shape note |
| public_profiles | Creator cols 200; company/phone/portfolio_draft absent (42703) = private fields correctly excluded | PASS |
| public_works | 200 anon+auth | PASS |
| username_available | anon: dummycreator→false, free→true | PASS |
| my_unread_counts | **404 PGRST202 all accounts** — RPC missing live; frontend paged fallback works | **FAIL** |
| accept_quotation | Works (agreement created); retry → 400 "quotation is not issued (status accepted)" | PASS accept; **FAIL idempotent retry** |
| project-attachments bucket | bucket list `[]` anon+auth; object list `[]` anon+auth | BLOCKED — cannot confirm bucket/policies; attachment upload/download untested live |

## 2. Integrity & security — live evidence
PASS:
- Anon: profiles/saved_creators/project_messages/works/enquiries 401; quotations/agreements 200 with `[]` (RLS-filtered, no leak).
- Participant isolation: client.b sees enquiries/quotations/agreements/messages = 0 rows; client.a+creator.a see their 2 enquiries/1 quote/1 agreement.
- Non-participant message insert → 403 RLS. Participant message insert 201; duplicate client_msg_id → 409 unique (sender_id,client_msg_id). Message edit → 200 `[]` (no-op), delete → 403 permission denied.
- Works CHECKs: bad category → 400 works_category_ck; javascript: link → 400 works_link_ck.
- Enquiries CHECKs: bad budget → 400 enquiries_budget_ck; bad timeline → 400 enquiries_timeline_ck.
- Agreement update attempt → 200 `[]`; accepted quotation total update → 200 `[]` (immutable in effect).
- Hidden info: public_profiles excludes company/phone/portfolio_draft; city/rate masked per show_* (prior verified).
- Wrong-client/creator/anon accept rejected (prior live API debug: 400/400/401).

CONFIRMED FAILURES:
1. **saved_creators role RLS missing**: Creator saved self as client → 201; Client saved a Client profile → 201. RLS-fix migration prepared earlier was never applied. Probe rows cleaned up.
2. **profiles DB constraints missing**: own-profile update accepted username `BAD NAME!!`, theme `not-a-theme`, portfolio_draft `"not-json-object"` (all 200). Phase-2 final constraints never applied. Dummy Creator A restored to username=dummycreator, theme=premium, draft=published copy (verified 200).
3. **my_unread_counts RPC missing** (404) — unread counts rely on frontend fallback paging; exact-count path dead.
4. **accept_quotation not idempotent**: retry after success → 400 instead of returning existing agreement. Fix file exists: db/migrations/2027-01-01-phase3d-accept-rpc-idempotent-fix.sql — not applied.
5. **profiles readable by any authenticated user** (14 rows incl. company/phone/portfolio_draft columns) — values mostly null in dummy data, but a real user's phone/company/draft would be exposed to any signed-in account via direct API. Frontend only reads own profile; public discovery uses public_profiles. Recommend own-only SELECT policy after confirming no frontend path needs others' base profiles (grep: profiles select only eq id=own). NOT included in correction SQL pending parent/user decision — behaviour change risk.
6. Quotation insert still sends `version:0` relying on DB trigger max+1; deliverables/milestones/inclusions/exclusions are text live vs jsonb in intended migration — schema drift documented, frontend matches live.

## 3. Live integration (actual accounts)
- Auth: creator.a/client.a/client.b password login 200.
- Discovery/public: public_profiles+public_works anon 200. Search suite 18/18, 3D probes 37/37, 3D QC sim 65/65 (rerun this audit).
- Enquiry→quotation→accept: dummy enquiry 1a27f246… → v1 issued → client accept → agreement snapshot (verified rows above). Negotiation (Request Changes/Decline), closed-discussion respond block, dashboard counts, message pagination, portfolio draft privacy: frontend code + prior QC evidence only in this audit — **not re-exercised live end-to-end here = BLOCKED/unverified**, do not claim PASS.
- Attachments upload/signed-URL: BLOCKED (bucket invisible to API list; needs SQL-editor/storage-policy inspection + browser test).
- Account switching/duplicate submit/failed-request retention: prior simulation evidence only; duplicate message + duplicate accept tested live above (409 / 400).

## 4. Known issues review
- Quotation refresh sync: openThread reload after issue; accept now alerts instead of silent (commit 45923ae). Live UI accept click still failed silently in browser test BEFORE API accept succeeded — discrepancy unresolved: API accept PASS, UI click path unverified after latest deploy. BLOCKED.
- Closed discussion: frontend hides respond + handler guards; DB trigger enforcement unverified live.
- Dashboard quotation counts: counts status='issued' + legacy e.quotation; accepted quotes drop out of "Quotations received" — likely undercount, unverified live.
- Message pagination: latest-50 + load-older in code; >50-message thread not live-tested.
- Portfolio draft consistency: draft private in public view (PASS); draft shape unconstrained in DB (FAIL #2).

## 5. Corrections & documentation
- Prepared (NOT applied — this agent has no SQL-editor/DB access; parent must apply via browser, full file, staging only):
  - db/migrations/2027-01-01-phase1-3d-audit-corrections.sql — saved_creators role policies + invalid-row cleanup, profiles username/theme/portfolio CHECKs (NOT VALID, validate after cleanup), my_unread_counts RPC.
  - Existing unapplied: 2027-01-01-phase3d-accept-rpc-idempotent-fix.sql, 2027-01-01-phase3a-saved-creators-rls-fix.sql (superseded by audit file), 2027-01-01-phase2-final-constraints.sql (partially superseded).
- Repeatable probe: qc/audit_phase1_3d_live_probe.py (copy of live probe used).
- No frontend changes in this audit; no new commit. Updated commit ID: none (live remains 45923ae).

## Verdict
Phase 1–3D core workflow (profile/portfolio/discovery/saved/enquiry/message/quotation/agreement) is live and participant-isolated on staging, and the version-column mismatch is fixed. It is NOT audit-clean: 4 confirmed DB failures (saved-creators roles, profile constraints, unread RPC, accept idempotency) + 1 privacy exposure (authenticated profiles read) + attachments/UI-accept BLOCKED. Do not start 3E until correction SQL applied + re-probe PASS + UI accept click verified.

## Addendum 2027-01-01 ~21:30 IST — superseded
All corrections applied + re-probed PASS (profiles privacy, attachments,
saved-creators roles, constraints, unread RPC, accept idempotency).
See `PHASE1-3D-AUDIT-FINAL-2027-01-01.md` for final PASS/FAIL/BLOCKED.
Only BLOCKED item: UI Accept click verification.
