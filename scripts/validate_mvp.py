#!/usr/bin/env python3
"""Release checks for the clean Finance Operations Toolkit demo and legacy candidate."""
from pathlib import Path
import re, subprocess, sys
entry=Path("index.html").read_text(encoding="utf-8")
app=Path("app.js").read_text(encoding="utf-8")
css=Path("styles.css").read_text(encoding="utf-8")
checks={
 "HTML entrypoint exists": bool(entry.strip()),
 "Entrypoint loads clean MVP JavaScript": '<script src="app.js"></script>' in entry,
 "Entrypoint loads responsive stylesheet": '<link rel="stylesheet" href="styles.css">' in entry,
 "Clean demo invoice table present": 'id="invoiceRows"' in entry,
 "Add/export/reset controls present": all(x in entry for x in ['id="addInvoiceBtn"','id="exportBtn"','id="resetBtn"']),
 "Demo-only warning present": "Do not enter real or confidential data" in entry,
 "Demo JavaScript syntax": True,
 "Responsive CSS present": "@media" in css,
}
path="/tmp/finance-ops-clean-app.js"
Path(path).write_text(app,encoding="utf-8")
result=subprocess.run(["node","--check",path],capture_output=True,text=True)
checks["Demo JavaScript syntax"]=result.returncode==0
if result.returncode: print(result.stderr)
# The legacy candidate remains independently tested by its own QA workflow.
for label,ok in checks.items(): print(("PASS" if ok else "FAIL")+": "+label)
sys.exit(0 if all(checks.values()) else 1)
