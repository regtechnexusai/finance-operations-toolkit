#!/usr/bin/env python3
"""Release checks for the browser-only Finance Operations MVP."""
from pathlib import Path
import re, subprocess, sys
entry=Path("index.html").read_text(encoding="utf-8")
app=Path("finance_candidate_live.html").read_text(encoding="utf-8")
checks={
 "HTML entrypoint exists": bool(entry.strip()),
 "Entrypoint links to MVP app": "finance_candidate_live.html" in entry,
 "MVP app file exists": bool(app.strip()),
 "JavaScript script blocks present": len(re.findall(r"<script\\b[^>]*>", app, re.I)) >= 1,
 "AR register, collection table, ageing and KPI sections": all(x in app for x in ["id=\\"invoiceRows\\"","id=\\"collectionRows\\"","id=\\"ageBars\\"","id=\\"kpis\\""]),
 "Add/import/export/reset controls": all(x in app for x in ["id=\\"addBtn\\"","id=\\"importBtn\\"","id=\\"exportBtn\\"","id=\\"resetBtn\\""]),
 "Prototype disclosure present": "prototype disclaimer" in app.lower(),
}
scripts=re.findall(r"<script\\b[^>]*>(.*?)</script>",app,re.S|re.I)
checks["JavaScript script blocks extracted"] = len(scripts) >= 1
syntax_ok=True
for i,script in enumerate(scripts,1):
 path=f"/tmp/finance-ops-script-{i}.js"
 Path(path).write_text(script,encoding="utf-8")
 result=subprocess.run(["node","--check",path],capture_output=True,text=True)
 print(f"JavaScript block {i} syntax: {'PASS' if result.returncode==0 else 'FAIL'}")
 if result.returncode:
  print(result.stderr)
  syntax_ok=False
checks["JavaScript syntax (all blocks)"]=syntax_ok
for label,ok in checks.items(): print(("PASS" if ok else "FAIL")+": "+label)
sys.exit(0 if all(checks.values()) else 1)
