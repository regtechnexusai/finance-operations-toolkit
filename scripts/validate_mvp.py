#!/usr/bin/env python3
"""Lightweight release checks for the browser-only Finance Operations MVP."""
from pathlib import Path
import re, subprocess, sys
html=Path("index.html").read_text(encoding="utf-8")
checks={
 "HTML entrypoint exists": bool(html.strip()),
 "single script block": html.count("<script>")==1 and html.count("</script>")==1,
 "required AR sections": all(x in html for x in ["invoiceRows","collectionRows","ageBars","kpis"]),
 "CSV import/export controls": all(x in html for x in ["importBtn","exportBtn","csvFile"]),
 "prototype disclosure present": any(x in html.lower() for x in ["prototype disclaimer","demo disclosure"]),
}
script=re.search(r"<script>(.*?)</script>",html,re.S)
if script:
 Path("/tmp/finance-ops-script.js").write_text(script.group(1),encoding="utf-8")
 result=subprocess.run(["node","--check","/tmp/finance-ops-script.js"],capture_output=True,text=True)
 checks["JavaScript syntax"] = result.returncode==0
 if result.returncode: print(result.stderr)
else:
 checks["JavaScript syntax"]=False
for label,ok in checks.items(): print(("PASS" if ok else "FAIL")+": "+label)
sys.exit(0 if all(checks.values()) else 1)
