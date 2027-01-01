# GitHub upload bundle — 2027-01-01 (repo godsonvisuals/wearecreatorshub, branch main)

Repo is PUBLIC: dummy test password redacted in these copies
(scripts read STAGING_TEST_PASSWORD env var instead).
Production root index.html is NOT in this bundle — do not touch it.

## Commit 1 — staging UI fix (agreed status)
- staging/app.js (md5 62eb6131…)
- staging/index.html (cache-bust app.js?v=62eb6131)
Verify after deploy: hard reload staging; agreed enquiry shows
"agreed" in list + thread header; Client Dashboard Active projects >= 1.

## Commit 2 — documentation & tests (repo root paths)
- MANIFEST.md
- PHASE2-FINAL-CORRECTION-REPORT.md
- audit/PHASE1-3D-AUDIT-2027-01-01.md
- audit/PHASE1-3D-AUDIT-FINAL-2027-01-01.md
- db/migrations/2026-12-31-closure-fix.sql
- db/migrations/2027-01-01-client-profile-fields.sql
- db/migrations/2027-01-01-phase1-3d-audit-corrections.sql
- db/migrations/2027-01-01-phase2-final-constraints.sql
- db/migrations/2027-01-01-phase2a-username-identity.sql
- db/migrations/2027-01-01-phase2c-themes.sql
- db/migrations/2027-01-01-phase2d-builder.sql
- db/migrations/2027-01-01-phase3a-saved-creators-rls-fix.sql
- db/migrations/2027-01-01-phase3a-saved-creators.sql
- db/migrations/2027-01-01-phase3c-discussion.sql
- db/migrations/2027-01-01-phase3c-qc-corrections.sql
- db/migrations/2027-01-01-phase3d-accept-fix.sql
- db/migrations/2027-01-01-phase3d-accept-rpc-idempotent-fix.sql
- db/migrations/2027-01-01-phase3d-qc-corrections.sql
- db/migrations/2027-01-01-phase3d-quotation-agreement.sql
- db/migrations/2027-01-01-phase3d-schema-repair.sql
- db/migrations/2027-01-01-profiles-privacy-own-only.sql
- db/migrations/README.md
- db/migrations/closure-chunks/00-preflight.sql
- db/migrations/closure-chunks/01-public-profiles-view.sql
- db/migrations/closure-chunks/02-works-category-ck.sql
- db/migrations/closure-chunks/03-works-link-ck.sql
- db/migrations/closure-chunks/04-enquiries-budget-ck.sql
- db/migrations/closure-chunks/05-enquiries-timeline-ck.sql
- db/migrations/closure-chunks/06-validate.sql
- db/migrations/closure-chunks/07-verify.sql
- db/migrations/closure-chunks/08-fix-budget-timeline-link.sql
- qc/BUG-TRACKER-GATE.md
- qc/README.md
- qc/SOURCE-OF-TRUTH.md
- qc/audit_fixes_reprobe.py
- qc/audit_phase1_3d_live_probe.py
- qc/browser_e2e.py
- qc/manual-evidence.md
- qc/migration_assert.sql
- qc/migration_stub.sql
- qc/phase2_all_columns_test.py
- qc/phase2_final_correction_test.py
- qc/phase2a_username_test.py
- qc/phase2b_portfolio_test.py
- qc/phase2c_themes_test.py
- qc/phase2d_builder_test.py
- qc/phase2e_seo_test.py
- qc/phase3a_dashboard_test.py
- qc/phase3a_isolation_sim_test.js
- qc/phase3b_discovery_test.py
- qc/phase3c_discussion_test.py
- qc/phase3c_live_chat_ui_test.py
- qc/phase3c_qc_sim_test.js
- qc/phase3d_agreed_status_test.js
- qc/phase3d_qc_sim_test.js
- qc/phase3d_quotation_test.py
- qc/profiles_privacy_reprobe.py
- qc/quality_gate.py
- qc/search_test.py

Upload via GitHub web: Add file -> Upload files, drag the folders
(audit, db, qc) + PHASE2-FINAL-CORRECTION-REPORT.md for commit 2;
staging folder files into existing staging/ for commit 1.
