# Bug tracker + release gate rules (permanent, 2026-12-31)

## Tracker permanence
- The original 101 findings stay forever, IDs never reused or removed,
  even if the feature was rewritten. Later findings append with new IDs.
- Every confirmed bug gets a reproducible regression test where
  technically feasible (batch test, closure probe, CI assertion, or a
  manual-evidence line when automation cannot reach it). The test ID /
  evidence link goes in the tracker row.
- Status vocabulary only: `Fixed-tested` (live evidence exists),
  `Partial`, `Pending`, `Deferred — founder approved <date>`.
  "Fixed in code" without a test is `Partial`, never `Fixed-tested`.
- Exact-title gap: many original titles live only in the founder's
  audit PDF; rows say so. Do not invent titles to fill the gap.

## Result classes (never merged)
`INDEPENDENT PASS` (non-builder verified) · `AUTOMATED PASS` (CI/script)
· `MANUAL PASS` (human-checked) · `FAIL` · `BLOCKED` (untestable yet:
manual step, network, undeployed migration) · `DEFERRED` (founder
approval named) · `OPEN` (tracker Partial/Pending) · `STALE` (evidence
older than the source/SQL it tested — re-run, do not reuse).

## Gate (`qc/quality_gate.py`, run in CI on every change)
Phase/milestone is COMPLETE only at zero FAIL + zero BLOCKED + zero
STALE + zero OPEN. Anything else prints NOT COMPLETE with the exact
blocking items and exits non-zero. No ZIP/release package is produced
from a red gate; evidence files are the deliverable until green.

## Milestones
Future phases split into small independent milestones, each with:
approved requirements → acceptance criteria → implementation →
automated tests → regression → versioned checkpoint → independent
review → founder approval. Phase 2 does not start while Phase 1
mandatory items are FAIL/BLOCKED/OPEN.
