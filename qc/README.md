# QC protocol — how it runs

| File | Purpose |
|---|---|
| `.github/workflows/qc.yml` | CI: syntax, unit/offline, migration validation (disposable Postgres), staging auth/RLS/privacy/regression, browser+responsive, quality gate |
| `qc/quality_gate.py` | Verdict from evidence; PASS classes kept separate; stale-hash detection |
| `qc/browser_e2e.py` | Guest desktop/mobile E2E (read-only, staging) |
| `qc/migration_stub.sql` + `qc/migration_assert.sql` | Disposable-DB migration validation + privacy/CHECK assertions |
| `qc/manual-evidence.md` | Manual/independent evidence lines (parsed by the gate) |
| `qc/SOURCE-OF-TRUTH.md` | Canonical source, module map, DB-sync rule |
| `qc/BUG-TRACKER-GATE.md` | 101-findings permanence + gate rules |
| `db/migrations/2026-12-31-closure-fix.sql` | Deployment delta for the 5 failing closure probes |

## One-time repo setup (founder/parent, in GitHub)
1. Upload to repo root: `.github/workflows/qc.yml`, `qc/`, `db/`,
   `wearecreators-phase1/` (tests+evidence), keep `staging/` as the app.
2. Settings → Secrets and variables → Actions → New secret:
   `REGRESSION_PASSWORD` = dummy staging accounts password.
   (Optional variables `STAGING_SUPABASE_URL`, `STAGING_SITE_URL`.)
3. Settings → Environments → create `staging` (optional required
   reviewer = founder, so live runs are approved).
Until the secret exists the live job fails as BLOCKED — by design.

## Local checks (no network/secrets)
```
node --check rebuild/app.js
python3 qc/quality_gate.py          # honest verdict from evidence
python3 -m py_compile qc/*.py
```

## Current honest state (2026-12-31)
Gate is NOT COMPLETE: 5 closure-probe FAILs in evidence (view fix since
applied live; 4 CHECKs await `closure-fix.sql` in staging SQL Editor,
then probe re-run), BLOCKED full Google sign-in + recovery round-trip
(founder manual steps in `manual-evidence.md`), tracker OPEN items.
No ZIP until the gate is green.
