#!/usr/bin/env python3
"""Static smoke checks for the collections-priority UI enhancement."""
from pathlib import Path
html = Path("finance_candidate_live.html").read_text(encoding="utf-8")
checks = {
    "existing collections panel": 'id="collectionsPanel"' in html,
    "priority queue container": 'id="priorityQueue"' in html,
    "priority queue renderer": "$('#priorityQueue').innerHTML=priorityRows.map" in html,
    "rule-based aging priority": "x.m.age>90" in html and "x.m.age>60" in html and "x.m.age>30" in html,
    "outstanding-only queue": ".filter(x=>x.m.outstanding>0)" in html,
    "amount tie-break": "b.m.outstanding-a.m.outstanding" in html,
    "existing collection controls retained": 'data-status="${i}"' in html and 'data-follow="${i}"' in html and 'data-notes="${i}"' in html,
}
for label, ok in checks.items():
    print(f"{'PASS' if ok else 'FAIL'}: {label}")
if not all(checks.values()):
    raise SystemExit(1)
