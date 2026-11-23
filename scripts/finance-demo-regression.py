#!/usr/bin/env python3
"""Deterministic regression checks for the clean Finance Toolkit demo dataset."""
from pathlib import Path
import re
from datetime import date

APP = Path(__file__).resolve().parents[1] / "app.js"
AS_OF = date(2026, 11, 23)
source = APP.read_text(encoding="utf-8")
match = re.search(r"const\s+initial\s*=\s*\[(.*?)\]\s*;", source, re.S)
if not match:
    raise SystemExit("FAIL - initial demo dataset not found")
pattern = re.compile(
    r'\{\s*id\s*:\s*(\d+)\s*,\s*number\s*:\s*"([^"]+)"\s*,'
    r'\s*customer\s*:\s*"([^"]+)"\s*,\s*issue\s*:\s*"([^"]+)"\s*,'
    r'\s*due\s*:\s*"([^"]+)"\s*,\s*amount\s*:\s*(\d+(?:\.\d+)?)\s*,'
    r'\s*paid\s*:\s*(\d+(?:\.\d+)?)\s*,\s*follow\s*:\s*"([^"]+)"\s*\}'
)
records = [
    {"id": int(i), "number": n, "customer": c, "issue": date.fromisoformat(issue),
     "due": date.fromisoformat(due), "amount": float(amount), "paid": float(paid), "follow": f}
    for i, n, c, issue, due, amount, paid, f in pattern.findall(match.group(1))
]
def check(label, ok):
    print(("PASS" if ok else "FAIL") + " - " + label)
    if not ok: raise SystemExit(1)

check("exactly seven sample invoices parsed", len(records)==7)
check("invoice IDs and invoice numbers unique", len({r["id"] for r in records})==7 and len({r["number"].lower() for r in records})==7)
check("valid amount/paid ranges and date order", all(r["amount"]>0 and 0<=r["paid"]<=r["amount"] and r["issue"]<=r["due"] for r in records))
gross=sum(r["amount"] for r in records)
paid=sum(r["paid"] for r in records)
outstanding=sum(max(0,r["amount"]-r["paid"]) for r in records)
overdue=[r for r in records if r["due"]<AS_OF and r["amount"]>r["paid"]]
due_soon=[r for r in records if 0<=(r["due"]-AS_OF).days<=7 and r["amount"]>r["paid"]]
check("gross total reconciles to $34,900", gross==34900)
check("paid total reconciles to $3,700", paid==3700)
check("outstanding reconciles to $31,200", outstanding==31200 and gross-paid==outstanding)
check("overdue balance reconciles to $24,750 across five invoices", sum(r["amount"]-r["paid"] for r in overdue)==24750 and len(overdue)==5)
check("due-within-seven-days balance reconciles to $6,450 across two invoices", sum(r["amount"]-r["paid"] for r in due_soon)==6450 and len(due_soon)==2)
check("demo data does not contain QA sentinel records", not any("QA-" in r["number"].upper() for r in records))
print("Regression suite complete.")
