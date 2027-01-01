# Manual / independent evidence — We Are Creators Hub

One line per item, exact format (parsed by `qc/quality_gate.py`):
`- [x] MANUAL PASS — what, who, when, evidence`
Classes: `INDEPENDENT PASS` (verified by non-builder), `MANUAL PASS`,
`FAIL`, `BLOCKED`, `DEFERRED` (founder-approved only, name the approval).
Never upgrade a line without new evidence; add a new line instead.

- [x] MANUAL PASS — Google OAuth account chooser reached on staging after provider enable + redirect URI (2026-12-31, founder + browser); full sign-in not completed
- [x] MANUAL PASS — password recovery email sent from staging reset form (2026-12-31, browser); inbox round-trip not completed
- [x] MANUAL PASS — mobile layout on founder's phone, staging home/bottom nav neat (2026-12-31, founder screenshot)
- [x] MANUAL PASS — guest Publish gating + Settings stale-data clear on staging (2026-12-31, browser retest)
- [ ] BLOCKED — Google Client onboarding only (Creator full sign-in MANUAL PASS below) — founder must sign in as Client via Google on staging
- [ ] BLOCKED — password recovery inbox round-trip — founder must open reset email link and set a new password on staging
- [ ] BLOCKED — independent QA verdict on Phase 1 — external reviewer tool run incomplete (IncompleteRead), no independent PASS claimed
- [x] MANUAL PASS — full Google sign-in on staging, header Godson Prabhu · Creator (2026-12-31, founder screenshot)
- [x] MANUAL PASS — hidden city/rate masking retest public_profiles null (2026-12-31, API)
