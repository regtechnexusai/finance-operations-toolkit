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
 "single script block in app": app.count("<script>")==1 and app.count("</script>")==1,
 "AR register, collection table, ageing and KPI sections": all(x in app for x in ["id=\"invoiceRows\"","id=\"collectionRows\"","id=\"ageBars\"","id=\"kpis\""]),
 "Add/import/export/reset controls": all(x in app for x in ["id=\"addBtn\"","id=\"importBtn\"","id=\"exportBtn\"","id=\"resetBtn\""]),
 "Prototype disclosure present": "prototype disclaimer" in app.lower(),
}
script=re.search(r"<script>(.*?)</script>",app,re.S)
if script:
 Path("/tmp/finance-ops-script.js").write_text(script.group(1),encoding="utf-8")
 result=subprocess.run(["node","--check","/tmp/finance-ops-script.js"],capture_output=True,text=True)
 checks["JavaScript syntax"]=result.returncode==0
 if result.returncode: print(result.stderr)
else: checks["JavaScript syntax"]=False
for label,ok in checks.items(): print(("PASS" if ok else "FAIL")+": "+label)
sys.exit(0 if all(checks.values()) else 1)
