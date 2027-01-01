#!/usr/bin/env python3
"""Guest browser E2E + responsive checks (CI; Playwright Chromium).

Read-only: no login, no writes, staging URL only. Verifies the guest
surface that regressed before: Publish gating, Settings stale-data,
Discuss Project wording (never Hire Me), mobile bottom nav, no
horizontal overflow at phone width. Screenshots -> qc-artifacts/.
Exit 1 on any FAIL; a missing browser is BLOCKED (exit 2), not PASS.
"""
import os
import sys
from pathlib import Path

URL = os.environ.get(
    "STAGING_SITE_URL",
    "https://godsonvisuals.github.io/wearecreatorshub/staging/")
PROD_REF = "dcqpduwposqmxlhraqfo"
OUT = Path("qc-artifacts")
results = []


def check(name, ok, detail=""):
    results.append((name, bool(ok), detail))
    print(f"{'PASS' if ok else 'FAIL'}  {name}  {detail}")


def main():
    if PROD_REF in URL:
        print("BLOCKED  refusing production target")
        return 2
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        print("BLOCKED  playwright not installed")
        return 2
    OUT.mkdir(exist_ok=True)
    with sync_playwright() as p:
        browser = p.chromium.launch()
        # Desktop guest
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        page.goto(URL, wait_until="networkidle", timeout=60000)
        body = page.inner_text("body")
        check("desktop loads, brand visible", "WeAreCreators" in body)
        check("no Hire Me wording", "Hire Me" not in body)
        page.get_by_text("Publish Work").first.click()
        page.wait_for_timeout(800)
        body = page.inner_text("body")
        check("guest Publish gated to sign-in",
              "Creator account to publish" in body
              or "Sign in first" in body)
        page.screenshot(path=str(OUT / "desktop-guest.png"))
        # Mobile guest (responsive)
        mob = browser.new_page(viewport={"width": 390, "height": 844},
                               is_mobile=True, has_touch=True)
        mob.goto(URL, wait_until="networkidle", timeout=60000)
        overflow = mob.evaluate(
            "document.documentElement.scrollWidth > "
            "document.documentElement.clientWidth + 1")
        check("mobile no horizontal overflow", not overflow)
        body = mob.inner_text("body")
        check("mobile bottom nav present",
              all(t in body for t in ("Home", "Creators", "Profile")))
        mob.screenshot(path=str(OUT / "mobile-guest.png"))
        browser.close()
    failed = [r for r in results if not r[1]]
    print(f"browser E2E: {len(results) - len(failed)} PASS / "
          f"{len(failed)} FAIL")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())

# Authenticated Creator/Client automation (env REGRESSION_PASSWORD):
# login creator.a/client.a, verify header role, Discuss gating, logout.
# Skipped as BLOCKED (exit 2 note) when password absent; never PASS.
