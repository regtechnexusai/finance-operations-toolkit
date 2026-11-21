#!/usr/bin/env python3
"""Independent QA for the fictional sample dataset in finance_candidate_live.html.
This checks source sample consistency and expected portfolio totals; it is NOT a browser/UI test.
"""
import re
import unittest
from datetime import date
from pathlib import Path

HTML = Path(__file__).resolve().parents[1] / "finance_candidate_live.html"
AS_OF = date(2026, 11, 21)

def load_sample():
    source = HTML.read_text(encoding="utf-8")
    sample_match = re.search(r"const sample=\[(.*?)\];", source, re.S)
    if not sample_match:
        raise AssertionError("Could not locate sample array in candidate HTML")
    entries = re.findall(r"\{invoice:'([^']+)',customer:'([^']+)',invoiceDate:'([^']+)',dueDate:'([^']+)',amount:(\d+),paid:(\d+)", sample_match.group(1))
    return [
        {"invoice": invoice, "customer": customer, "invoice_date": date.fromisoformat(invoice_date),
         "due_date": date.fromisoformat(due_date), "amount": int(amount), "paid": int(paid)}
        for invoice, customer, invoice_date, due_date, amount, paid in entries
    ]

def metrics(records):
    buckets = {"Current": 0, "1-30": 0, "31-60": 0, "61-90": 0, "90+": 0}
    overdue = 0
    overdue_count = 0
    outstanding_total = 0
    paid_total = 0
    gross_total = 0
    for row in records:
        outstanding = row["amount"] - row["paid"]
        age = (AS_OF - row["due_date"]).days
        bucket = "Current" if age <= 0 else "1-30" if age <= 30 else "31-60" if age <= 60 else "61-90" if age <= 90 else "90+"
        buckets[bucket] += outstanding
        outstanding_total += outstanding
        gross_total += row["amount"]
        paid_total += row["paid"]
        if age > 0 and outstanding > 0:
            overdue += outstanding
            overdue_count += 1
    return {"gross": gross_total, "paid": paid_total, "outstanding": outstanding_total,
            "overdue": overdue, "open_count": sum(r["amount"] > r["paid"] for r in records),
            "overdue_count": overdue_count, "buckets": buckets}

class CandidateSampleQA(unittest.TestCase):
    def test_sample_records_are_clean_and_unique(self):
        records = load_sample()
        self.assertEqual(len(records), 7, "Sample should contain 7 invoices, not browser-local extras")
        ids = [r["invoice"].strip().lower() for r in records]
        self.assertEqual(len(ids), len(set(ids)), "Duplicate invoice IDs in sample")
        self.assertNotIn("qa-001", ids, "QA test record must not be in the shipped sample")
        for row in records:
            self.assertGreater(row["amount"], 0)
            self.assertGreaterEqual(row["paid"], 0)
            self.assertLessEqual(row["paid"], row["amount"])
            self.assertLessEqual(row["invoice_date"], row["due_date"])

    def test_expected_portfolio_totals_and_reconciliation(self):
        result = metrics(load_sample())
        self.assertEqual(result["gross"], 44100)
        self.assertEqual(result["paid"], 9200)
        self.assertEqual(result["outstanding"], 34900)
        self.assertEqual(result["overdue"], 31000)
        self.assertEqual(result["open_count"], 7)
        self.assertEqual(result["overdue_count"], 6)
        self.assertEqual(result["buckets"], {"Current": 3900, "1-30": 19300, "31-60": 4200, "61-90": 2100, "90+": 5400})
        self.assertEqual(sum(result["buckets"].values()), result["outstanding"])

if __name__ == "__main__":
    unittest.main(verbosity=2)
