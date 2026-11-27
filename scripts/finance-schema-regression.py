#!/usr/bin/env python3
"""Apply the Finance Toolkit D1 migrations to SQLite and assert the SaaS contract."""
from pathlib import Path
import sqlite3

ROOT = Path(__file__).resolve().parents[1]
MIGRATIONS = ROOT / "cloudflare" / "migrations"

def apply(db, name):
    db.executescript((MIGRATIONS / name).read_text(encoding="utf-8"))

db = sqlite3.connect(":memory:")
db.execute("PRAGMA foreign_keys = ON")
for name in (
    "0001_initial.sql",
    "0002_invoice_number_unique_per_user.sql",
    "0003_invoice_number_case_insensitive.sql",
):
    apply(db, name)

db.execute(
    "INSERT INTO users(id, google_sub, email, display_name) VALUES(?,?,?,?)",
    ("user_1", "google-sub-1", "owner@example.test", "Example Workspace"),
)
db.execute(
    """INSERT INTO invoices
       (id,user_id,invoice_number,customer_name,invoice_date,due_date,
        amount_minor,paid_minor,currency,collection_status,next_follow_up,notes)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?)""",
    ("invoice_1", "user_1", "INV-001", "Example Customer", "2026-11-01",
     "2026-11-30", 12550, 2500, "USD", "Contacted", "2026-11-27", "legacy record"),
)
apply(db, "0004_multi_tenant_workspace.sql")

tenant = db.execute("SELECT id,name FROM tenants").fetchone()
assert tenant == ("tenant_user_1", "Example Workspace"), tenant
membership = db.execute(
    "SELECT email,tenant_id,role,active FROM user_roles"
).fetchone()
assert membership == ("owner@example.test", "tenant_user_1", "admin", 1), membership
invoice = db.execute(
    """SELECT id,tenant_id,invoice_number,customer,amount_minor,paid_minor,
              currency,collection_status,follow_up_date,created_by
       FROM invoices"""
).fetchone()
assert invoice == (
    "invoice_1", "tenant_user_1", "INV-001", "Example Customer",
    12550, 2500, "USD", "Contacted", "2026-11-27", "owner@example.test"
), invoice

# The Worker contract can persist sessions and append audit events.
db.execute(
    "INSERT INTO finance_sessions(id_hash,email,csrf_token,expires_at) VALUES(?,?,?,?)",
    ("hash", "owner@example.test", "csrf", "2099-01-01T00:00:00Z"),
)
db.execute(
    """INSERT INTO audit_events
       (tenant_id,actor_email,action,resource_type,resource_id,detail_json)
       VALUES(?,?,?,?,?,?)""",
    ("tenant_user_1", "owner@example.test", "invoice.created", "invoice",
     "invoice_1", '{"invoice":"INV-001"}'),
)
for statement in (
    "UPDATE audit_events SET action='tampered' WHERE id=1",
    "DELETE FROM audit_events WHERE id=1",
):
    try:
        db.execute(statement)
    except sqlite3.IntegrityError:
        pass
    else:
        raise AssertionError("Audit event mutation unexpectedly succeeded")

# Tenant-scoped, case-insensitive invoice uniqueness must be enforced by D1.
try:
    db.execute(
        """INSERT INTO invoices
           (id,tenant_id,invoice_number,customer,invoice_date,due_date,
            amount_minor,paid_minor,created_by)
           VALUES(?,?,?,?,?,?,?,?,?)""",
        ("invoice_2", "tenant_user_1", " inv-001 ", "Duplicate",
         "2026-11-01", "2026-11-30", 100, 0, "owner@example.test"),
    )
except sqlite3.IntegrityError:
    pass
else:
    raise AssertionError("Case-insensitive duplicate invoice was accepted")

# A second tenant can use the same invoice number without colliding.
db.execute(
    "INSERT INTO tenants(id,name) VALUES(?,?)",
    ("tenant_2", "Second Workspace"),
)
db.execute(
    "INSERT INTO user_roles(email,tenant_id,role) VALUES(?,?,?)",
    ("finance@example.test", "tenant_2", "finance"),
)
db.execute(
    """INSERT INTO invoices
       (id,tenant_id,invoice_number,customer,invoice_date,due_date,
        amount_minor,paid_minor,created_by)
       VALUES(?,?,?,?,?,?,?,?,?)""",
    ("invoice_3", "tenant_2", "INV-001", "Other Customer",
     "2026-11-01", "2026-11-30", 100, 0, "finance@example.test"),
)
assert db.execute("SELECT COUNT(*) FROM invoices").fetchone()[0] == 2
assert db.execute(
    "SELECT COUNT(*) FROM invoices WHERE tenant_id='tenant_user_1'"
).fetchone()[0] == 1

print("PASS: legacy invoice preservation, tenant mapping, user roles, sessions,")
print("      append-only audit events, tenant-scoped uniqueness and isolation.")
