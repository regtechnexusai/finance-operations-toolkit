"""Executable regression tests for the FOT payment schema review draft.

Runs only against an in-memory SQLite database. It does not connect to D1,
Cloudflare, or any production/preview service.
"""
from pathlib import Path
import sqlite3
import unittest

ROOT = Path(__file__).resolve().parents[1]
SCHEMA = ROOT / "docs/payment-operations/FOT_PAYMENT_SCHEMA_REVIEW_DRAFT.sql"


class FOTPaymentSchemaTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.db = sqlite3.connect(":memory:")
        cls.db.execute("PRAGMA foreign_keys = ON")
        cls.db.execute("CREATE TABLE tenants (id TEXT PRIMARY KEY)")
        cls.db.execute("INSERT INTO tenants(id) VALUES ('tenant-a'), ('tenant-b')")
        cls.db.executescript(SCHEMA.read_text(encoding="utf-8"))

    def setUp(self):
        self.db.execute("SAVEPOINT test_case")

    def tearDown(self):
        self.db.execute("ROLLBACK TO test_case")
        self.db.execute("RELEASE test_case")

    def payment(self, status="awaiting_payment", pid="pay-1", tenant="tenant-a",
                amount=10000, currency="BDT"):
        self.db.execute(
            """INSERT INTO fot_payment_requests
            (id, tenant_id, customer_email, plan_code, plan_term, amount_minor,
             currency, payment_region, payment_method, payment_reference,
             bank_profile_version, status, expires_at)
            VALUES (?, ?, 'buyer@example.test', 'pro', 'annual', ?, ?, 'BD',
                    'bank_transfer_local', ?, 'v1', ?, '2030-01-01T00:00:00Z')""",
            (pid, tenant, amount, currency, "RTN-FOT-BD-BDT-3012-0001", status),
        )

    def reconcile(self, pid="pay-1", tenant="tenant-a", amount=10000, currency="BDT"):
        self.db.execute(
            """INSERT INTO fot_bank_reconciliation
            (id, payment_request_id, tenant_id, bank_transaction_fingerprint,
             credited_amount_minor, credited_currency, credited_at, funds_cleared,
             match_status)
            VALUES (?, ?, ?, ?, ?, ?, '2030-01-01T00:00:00Z', 1, 'matched')""",
            ("rec-" + pid, pid, tenant, "fingerprint-" + pid, amount, currency),
        )

    def activate(self, pid="pay-1", tenant="tenant-a"):
        self.db.execute(
            """INSERT INTO fot_subscription_entitlements
            (id, tenant_id, customer_email, payment_request_id, plan_code,
             starts_at, status, activated_by)
            VALUES (?, ?, 'buyer@example.test', ?, 'pro',
                    '2030-01-01T00:00:00Z', 'active', 'reviewer-1')""",
            ("ent-" + pid, tenant, pid),
        )

    def test_schema_installs(self):
        tables = {r[0] for r in self.db.execute(
            "SELECT name FROM sqlite_master WHERE type='table'")}
        self.assertTrue({
            "fot_payment_requests", "fot_payment_events", "fot_payment_evidence",
            "fot_bank_reconciliation", "fot_refunds",
            "fot_subscription_entitlements", "fot_admin_audit"
        }.issubset(tables))

    def test_payment_constraints_and_duplicate_reference(self):
        self.payment()
        with self.assertRaises(sqlite3.IntegrityError):
            self.payment(pid="pay-duplicate")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                """INSERT INTO fot_payment_requests
                (id,tenant_id,customer_email,plan_code,plan_term,amount_minor,currency,
                 payment_region,payment_method,payment_reference,bank_profile_version,expires_at)
                VALUES ('bad','tenant-a','x@test','pro','annual',100,'bdt','BD',
                        'bank_transfer_local','ref-bad','v1','2030-01-01')"""
            )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                """INSERT INTO fot_payment_requests
                (id,tenant_id,customer_email,plan_code,plan_term,amount_minor,currency,
                 payment_region,payment_method,payment_reference,bank_profile_version,expires_at)
                VALUES ('bad2','tenant-a','x@test','pro','annual',-1,'BDT','BD',
                        'bank_transfer_local','ref-bad2','v1','2030-01-01')"""
            )

    def test_cross_tenant_event_is_rejected(self):
        self.payment()
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                """INSERT INTO fot_payment_events
                (payment_request_id,tenant_id,actor_type,event_type)
                VALUES ('pay-1','tenant-b','system','test')"""
            )

    def test_events_are_append_only(self):
        self.payment()
        cur = self.db.execute(
            """INSERT INTO fot_payment_events
            (payment_request_id,tenant_id,actor_type,event_type)
            VALUES ('pay-1','tenant-a','system','created')"""
        )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("UPDATE fot_payment_events SET reason='edited' WHERE id=?", (cur.lastrowid,))
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("DELETE FROM fot_payment_events WHERE id=?", (cur.lastrowid,))

    def test_verification_requires_exact_cleared_reconciliation(self):
        self.payment()
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("UPDATE fot_payment_requests SET status='verified' WHERE id='pay-1'")
        self.reconcile(amount=9999)
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("UPDATE fot_payment_requests SET status='verified' WHERE id='pay-1'")

    def test_entitlement_requires_verified_payment_and_matching_reconciliation(self):
        self.payment()
        self.reconcile()
        with self.assertRaises(sqlite3.IntegrityError):
            self.activate()
        self.db.execute("UPDATE fot_payment_requests SET status='verified' WHERE id='pay-1'")
        self.activate()
        self.assertEqual(self.db.execute(
            "SELECT status FROM fot_subscription_entitlements WHERE id='ent-pay-1'"
        ).fetchone()[0], "active")

    def test_financial_terms_are_immutable_after_reconciliation(self):
        self.payment()
        self.reconcile()
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("UPDATE fot_payment_requests SET amount_minor=9000 WHERE id='pay-1'")

    def test_refund_currency_and_cumulative_insert_limit(self):
        self.payment(status="verified")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                """INSERT INTO fot_refunds
                (id,payment_request_id,tenant_id,amount_minor,currency,reason,requested_by)
                VALUES ('r-bad','pay-1','tenant-a',1000,'USD','test','reviewer')"""
            )
        self.db.execute(
            """INSERT INTO fot_refunds
            (id,payment_request_id,tenant_id,amount_minor,currency,reason,requested_by)
            VALUES ('r1','pay-1','tenant-a',6000,'BDT','test','reviewer')"""
        )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                """INSERT INTO fot_refunds
                (id,payment_request_id,tenant_id,amount_minor,currency,reason,requested_by)
                VALUES ('r2','pay-1','tenant-a',5000,'BDT','test','reviewer')"""
            )

    def test_refund_update_limit_and_refund_pending(self):
        self.payment(status="refund_pending")
        self.db.execute(
            """INSERT INTO fot_refunds
            (id,payment_request_id,tenant_id,amount_minor,currency,reason,requested_by)
            VALUES ('r1','pay-1','tenant-a',4000,'BDT','test','reviewer')"""
        )
        self.db.execute(
            """INSERT INTO fot_refunds
            (id,payment_request_id,tenant_id,amount_minor,currency,reason,requested_by)
            VALUES ('r2','pay-1','tenant-a',4000,'BDT','test','reviewer')"""
        )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("UPDATE fot_refunds SET amount_minor=7000 WHERE id='r2'")

    def test_failed_refund_does_not_reserve_balance(self):
        self.payment(status="verified")
        self.db.execute(
            """INSERT INTO fot_refunds
            (id,payment_request_id,tenant_id,amount_minor,currency,reason,requested_by,status)
            VALUES ('r1','pay-1','tenant-a',10000,'BDT','test','reviewer','failed')"""
        )
        self.db.execute(
            """INSERT INTO fot_refunds
            (id,payment_request_id,tenant_id,amount_minor,currency,reason,requested_by)
            VALUES ('r2','pay-1','tenant-a',10000,'BDT','test','reviewer')"""
        )
        self.assertEqual(self.db.execute(
            "SELECT COUNT(*) FROM fot_refunds WHERE payment_request_id='pay-1'"
        ).fetchone()[0], 2)

    def test_reversal_requires_entitlement_revocation(self):
        self.payment()
        self.reconcile()
        self.db.execute("UPDATE fot_payment_requests SET status='verified' WHERE id='pay-1'")
        self.activate()
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("UPDATE fot_payment_requests SET status='reversed' WHERE id='pay-1'")
        self.db.execute("UPDATE fot_subscription_entitlements SET status='revoked' WHERE id='ent-pay-1'")
        self.db.execute("UPDATE fot_payment_requests SET status='reversed' WHERE id='pay-1'")

    def test_verified_reconciliation_is_locked(self):
        self.payment()
        self.reconcile()
        self.db.execute("UPDATE fot_payment_requests SET status='verified' WHERE id='pay-1'")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("UPDATE fot_bank_reconciliation SET notes='tamper' WHERE id='rec-pay-1'")


if __name__ == "__main__":
    unittest.main(verbosity=2)
