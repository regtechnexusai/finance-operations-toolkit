#!/usr/bin/env python3
"""Run clean-demo validation and legacy-candidate QA as isolated suites."""
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
ENTRY = ROOT / "index.html"
APP = ROOT / "app.js"
CSS = ROOT / "styles.css"

def report(label, ok):
    print(("PASS" if ok else "FAIL") + ": " + label)
    return ok

def run(command, label):
    result = subprocess.run(command, cwd=ROOT, text=True)
    report(label, result.returncode == 0)
    return result.returncode == 0

def main():
    # Suite 1: clean sample-only demo. These assertions intentionally inspect
    # only index.html/app.js/styles.css; legacy DOM IDs are not valid here.
    entry = ENTRY.read_text(encoding="utf-8") if ENTRY.exists() else ""
    app = APP.read_text(encoding="utf-8") if APP.exists() else ""
    css = CSS.read_text(encoding="utf-8") if CSS.exists() else ""
    clean_checks = {
        "Clean demo entrypoint exists": bool(entry.strip()),
        "Clean entrypoint loads app.js": '<script src="app.js"></script>' in entry,
        "Clean entrypoint loads styles.css": '<link rel="stylesheet" href="styles.css">' in entry,
        "Clean demo invoice table exists": 'id="invoiceRows"' in entry,
        "Clean demo controls exist": all(
            f'id="{name}"' in entry
            for name in ("addInvoiceBtn", "exportBtn", "resetBtn")
        ),
        "Clean demo invoice form exists": 'id="invoiceForm"' in entry,
        "Clean demo search and filter exist": (
            'id="searchInput"' in entry and 'id="statusFilter"' in entry
        ),
        "Clean demo warning exists": "Do not enter real or confidential data" in entry,
        "Clean demo JavaScript is present": bool(app.strip()),
        "Clean demo responsive CSS exists": "@media" in css,
    }
    # Evaluate every assertion so a failure never suppresses later QA output.
    clean_results = [report(label, ok) for label, ok in clean_checks.items()]
    clean_ok = all(clean_results)
    if APP.exists():
        clean_ok = run(["node", "--check", str(APP)], "Clean demo JavaScript syntax") and clean_ok
    else:
        report("Clean demo JavaScript syntax", False)
        clean_ok = False

    # Suite 2: legacy candidate. Keep its historical markup/data assertions in
    # the legacy QA scripts; never apply those selectors to the clean demo.
    legacy = ROOT / "finance_candidate_live.html"
    legacy_ok = report("Legacy candidate fixture exists", legacy.is_file())
    if legacy_ok:
        legacy_ok = run(
            [sys.executable, "scripts/finance-candidate-sample-qa.py"],
            "Legacy candidate sample/data QA",
        ) and legacy_ok
        legacy_ok = run(
            [sys.executable, "scripts/collections-priority-qa.py"],
            "Legacy candidate collections-priority QA",
        ) and legacy_ok
    else:
        report("Legacy candidate sample/data QA", False)
        report("Legacy candidate collections-priority QA", False)
        legacy_ok = False

    print("Clean demo suite: " + ("PASS" if clean_ok else "FAIL"))
    print("Legacy candidate suite: " + ("PASS" if legacy_ok else "FAIL"))
    return 0 if clean_ok and legacy_ok else 1

if __name__ == "__main__":
    raise SystemExit(main())
