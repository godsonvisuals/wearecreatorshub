#!/usr/bin/env python3
"""We Are Creators Hub — permanent release quality gate.

Reads existing evidence only; never invents a PASS. Result classes are
kept strictly separate (founder protocol 2026-12-31):

  INDEPENDENT PASS  verified by someone/something other than the builder
                    (only from qc/manual-evidence.md lines marked so)
  AUTOMATED PASS    CI / scripted runner evidence (regression checkpoint,
                    closure probes)
  MANUAL PASS       human-checked evidence (qc/manual-evidence.md)
  FAIL              evidence says it failed
  BLOCKED           could not be tested (manual step, network, missing
                    deployment) — never counted as PASS
  DEFERRED          deferred with founder approval (manual-evidence.md)
  OPEN              bug-tracker finding not yet Fixed-tested
  STALE             PASS whose source/SQL hash no longer matches the
                    current files — treated as BLOCKED, must re-run

A phase is COMPLETE only with zero FAIL, zero BLOCKED, zero STALE and
zero OPEN mandatory findings. Exit code 0 = gate green, 1 = not green,
2 = evidence missing/unreadable. No network, no credentials.
"""
import argparse
import hashlib
import json
import re
import sys
from collections import Counter
from pathlib import Path

HUB = Path(__file__).resolve().parent.parent
PHASE1 = HUB / "wearecreators-phase1"


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def gate_regression(counts, notes):
    ckpt_file = PHASE1 / "regression-checkpoint.json"
    if not ckpt_file.exists():
        counts["BLOCKED"] += 1
        notes.append("regression checkpoint missing")
        return
    ckpt = json.loads(ckpt_file.read_text(encoding="utf-8"))
    # Stale detection: per-file hashes recorded at run time vs now.
    stale_files = []
    for name, recorded in (ckpt.get("source_hashes") or {}).items():
        for base in (PHASE1, HUB / "rebuild", HUB):
            f = base / name
            if f.exists():
                if sha256(f) != recorded:
                    stale_files.append(name)
                break
    sql_changed = any(n.endswith(".sql") for n in stale_files)
    src_changed = any(n.endswith((".js", ".html", ".css"))
                      for n in stale_files)
    for r in (ckpt.get("results") or {}).values():
        status, cat = r.get("status"), r.get("category", "")
        if status == "PASS":
            affected = (cat == "live" and sql_changed) or \
                       (cat == "offline" and (src_changed or sql_changed))
            if affected:
                counts["STALE"] += 1
                notes.append(f"STALE regression {r.get('test_id')}: "
                             f"{','.join(stale_files)} changed since run")
            elif cat == "manual":
                counts["MANUAL PASS"] += 1
            else:
                counts["AUTOMATED PASS"] += 1
        elif status in ("FAIL", "BLOCKED"):
            counts[status] += 1
            notes.append(f"{status} regression {r.get('test_id')}: "
                         f"{r.get('name')}")
        else:
            counts["BLOCKED"] += 1
            notes.append(f"unknown regression status {status!r} "
                         f"{r.get('test_id')}")


def gate_closure_probes(counts, notes):
    f = PHASE1 / "closure-probes.md"
    if not f.exists():
        counts["BLOCKED"] += 1
        notes.append("closure-probes.md missing")
        return
    for line in f.read_text(encoding="utf-8").splitlines():
        m = re.match(r"\| \d+ \| (.+?) \|.*\| (PASS|FAIL) \|", line)
        if m:
            if m.group(2) == "PASS":
                counts["AUTOMATED PASS"] += 1
            else:
                counts["FAIL"] += 1
                notes.append(f"FAIL closure probe: {m.group(1)}")


def gate_manual(counts, notes):
    f = HUB / "qc" / "manual-evidence.md"
    if not f.exists():
        counts["BLOCKED"] += 1
        notes.append("qc/manual-evidence.md missing")
        return
    for line in f.read_text(encoding="utf-8").splitlines():
        m = re.match(r"- \[[ x]\] (INDEPENDENT PASS|MANUAL PASS|FAIL|"
                     r"BLOCKED|DEFERRED) — (.+)", line)
        if m:
            counts[m.group(1)] += 1
            if m.group(1) in ("FAIL", "BLOCKED"):
                notes.append(f"{m.group(1)} manual: {m.group(2)}")


def gate_bug_tracker(counts, notes):
    f = PHASE1 / "bug-tracker.md"
    if not f.exists():
        counts["BLOCKED"] += 1
        notes.append("bug-tracker.md missing (101 findings must persist)")
        return
    ids = 0
    for line in f.read_text(encoding="utf-8").splitlines():
        m = re.match(r"\|(\d{3})\|[^|]*\|[^|]*\|([^|]*)\|", line)
        if m:
            ids += 1
            status = m.group(2).strip()
            if status == "Fixed-tested":
                counts["AUTOMATED PASS"] += 1
            elif status.startswith("Deferred"):
                counts["DEFERRED"] += 1
            else:  # Partial / Pending / anything else stays OPEN
                counts["OPEN"] += 1
    if ids < 101:
        counts["FAIL"] += 1
        notes.append(f"bug tracker has {ids} findings, original 101 "
                     "must never shrink")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--json", action="store_true")
    args = ap.parse_args()
    counts, notes = Counter(), []
    for fn in (gate_regression, gate_closure_probes, gate_manual,
               gate_bug_tracker):
        try:
            fn(counts, notes)
        except Exception as exc:  # evidence unreadable != PASS
            counts["BLOCKED"] += 1
            notes.append(f"{fn.__name__}: {type(exc).__name__}: {exc}")
    blocking = sum(counts[k] for k in ("FAIL", "BLOCKED", "STALE", "OPEN"))
    verdict = "COMPLETE" if blocking == 0 else "NOT COMPLETE"
    if args.json:
        print(json.dumps({"verdict": verdict, "counts": dict(counts),
                          "notes": notes}, indent=2, ensure_ascii=False))
    else:
        print(f"QUALITY GATE: {verdict}")
        for k in ("INDEPENDENT PASS", "AUTOMATED PASS", "MANUAL PASS",
                  "FAIL", "BLOCKED", "STALE", "OPEN", "DEFERRED"):
            print(f"  {k:<18} {counts[k]}")
        for n in notes:
            print(f"  - {n}")
    return 0 if verdict == "COMPLETE" else 1


if __name__ == "__main__":
    sys.exit(main())
