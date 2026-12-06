#!/usr/bin/env python3
"""Regression-test the forward-only Preview D1 tenant-schema reconciliation."""
from pathlib import Path
import sqlite3

ROOT = Path(__file__).resolve().parents[1]
MIGRATION = ROOT / "cloudflare" / "migrations_preview" / "0001_reconcile_existing_tenant_schema.sql"
TENANT_SESSION_MIGRATION = ROOT / "cloudflare" / "migrations_preview" / "0002_tenant_bound_sessions.sql"

db = sqlite3.connect(":memory:")
db.execute("PRAGMA foreign_keys = ON")
db.executescript("""
CREATE TABLE tenants (
  id TEXT PRIMARY KEY, name TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE user_roles (
  email TEXT NOT NULL, tenant_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin','finance','reviewer','viewer')),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (email, tenant_id),
  FOREIGN KEY (tenant_id) REFERENCES tenants(id)
);
CREATE TABLE finance_sessions (
  id_hash TEXT PRIMARY KEY, email TEXT NOT NULL, csrf_token TEXT NOT NULL,
  expires_at TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE invoices (
  id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, invoice_number TEXT NOT NULL,
  customer TEXT NOT NULL, invoice_date TEXT NOT NULL, due_date TEXT NOT NULL,
  amount_minor INTEGER NOT NULL CHECK (amount_minor >= 0),
  paid_minor INTEGER NOT NULL DEFAULT 0
    CHECK (paid_minor >= 0 AND paid_minor <= amount_minor),
  collection_status TEXT NOT NULL DEFAULT 'Not contacted',
  follow_up_date TEXT, notes TEXT NOT NULL DEFAULT '', created_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (tenant_id, invoice_number),
  FOREIGN KEY (tenant_id) REFERENCES tenants(id)
);
CREATE TABLE audit_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT, tenant_id TEXT NOT NULL,
  actor_email TEXT NOT NULL, action TEXT NOT NULL, resource_type TEXT NOT NULL,
  resource_id TEXT, detail_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (tenant_id) REFERENCES tenants(id)
);
CREATE INDEX idx_audit_tenant_created ON audit_events(tenant_id, created_at);
CREATE INDEX idx_invoices_tenant_due ON invoices(tenant_id, due_date);
CREATE INDEX idx_sessions_email_expiry ON finance_sessions(email, expires_at);
""")

# Seed representative existing Preview data before migration.
db.execute("INSERT INTO tenants(id,name) VALUES('tenant_a','Workspace A')")
db.execute("INSERT INTO tenants(id,name) VALUES('tenant_b','Workspace B')")
db.executemany(
    "INSERT INTO user_roles(email,tenant_id,role) VALUES(?,?,?)",
    [
        ("owner@example.test", "tenant_a", "admin"),
        ("viewer@example.test", "tenant_a", "viewer"),
        ("finance@example.test", "tenant_b", "finance"),
    ],
)
db.execute(
    """INSERT INTO finance_sessions(id_hash,email,csrf_token,expires_at)
       VALUES('session_hash','owner@example.test','csrf','2099-01-01T00:00:00Z')"""
)
db.execute(
    """INSERT INTO invoices
       (id,tenant_id,invoice_number,customer,invoice_date,due_date,
        amount_minor,paid_minor,created_by)
       VALUES('invoice_a','tenant_a','INV-001','Customer A','2026-11-01',
              '2026-11-30',12550,2500,'owner@example.test')"""
)
db.execute(
    """INSERT INTO audit_events
       (tenant_id,actor_email,action,resource_type,resource_id)
       VALUES('tenant_a','owner@example.test','invoice.created','invoice','invoice_a')"""
)
before = {
    "tenants": db.execute("SELECT COUNT(*) FROM tenants").fetchone()[0],
    "roles": db.execute("SELECT COUNT(*) FROM user_roles").fetchone()[0],
    "sessions": db.execute("SELECT COUNT(*) FROM finance_sessions").fetchone()[0],
    "invoices": db.execute("SELECT COUNT(*) FROM invoices").fetchone()[0],
    "audit": db.execute("SELECT COUNT(*) FROM audit_events").fetchone()[0],
}

db.executescript(MIGRATION.read_text(encoding="utf-8"))

after = {
    "tenants": db.execute("SELECT COUNT(*) FROM tenants").fetchone()[0],
    "roles": db.execute("SELECT COUNT(*) FROM user_roles").fetchone()[0],
    "sessions": db.execute("SELECT COUNT(*) FROM finance_sessions").fetchone()[0],
    "invoices": db.execute("SELECT COUNT(*) FROM invoices").fetchone()[0],
    "audit": db.execute("SELECT COUNT(*) FROM audit_events").fetchone()[0],
}
assert after == before, (before, after)
assert db.execute("SELECT status FROM tenants WHERE id='tenant_a'").fetchone() == ("active",)
assert db.execute(
    "SELECT role FROM user_roles WHERE email='viewer@example.test'"
).fetchone() == ("readonly",)
assert db.execute(
    "SELECT invoice_number,customer,amount_minor,paid_minor FROM invoices WHERE id='invoice_a'"
).fetchone() == ("INV-001", "Customer A", 12550, 2500)
assert db.execute("SELECT COUNT(*) FROM finance_sessions WHERE id_hash='session_hash'").fetchone()[0] == 1
assert db.execute("PRAGMA foreign_key_check").fetchall() == []

# The same verified email must be able to hold separate memberships in two tenants.
db.execute(
    "INSERT INTO user_roles(email,tenant_id,role) VALUES(?,?,?)",
    ("owner@example.test", "tenant_b", "finance"),
)
assert db.execute(
    "SELECT COUNT(*) FROM user_roles WHERE lower(email)=lower(?)",
    ("owner@example.test",),
).fetchone()[0] == 2

# The same email must not be duplicated within one tenant, regardless of case.
try:
    db.execute(
        "INSERT INTO user_roles(email,tenant_id,role) VALUES(?,?,?)",
        ("OWNER@example.test", "tenant_a", "readonly"),
    )
except sqlite3.IntegrityError:
    pass
else:
    raise AssertionError("Case-insensitive duplicate tenant membership was accepted")

# The migrated role table must accept every Worker role and reject legacy "viewer".
for role in ("owner", "admin", "finance", "reviewer", "readonly"):
    db.execute(
        "INSERT INTO user_roles(email,tenant_id,role) VALUES(?,?,?)",
        (role + "-new@example.test", "tenant_a", role),
    )
try:
    db.execute(
        "INSERT INTO user_roles(email,tenant_id,role) VALUES(?,?,?)",
        ("bad@example.test", "tenant_a", "viewer"),
    )
except sqlite3.IntegrityError:
    pass
else:
    raise AssertionError("Legacy viewer role unexpectedly remains allowed")

# Case-insensitive uniqueness must be enforced within a tenant, not across tenants.
try:
    db.execute(
        """INSERT INTO invoices
           (id,tenant_id,invoice_number,customer,invoice_date,due_date,
            amount_minor,created_by)
           VALUES('duplicate','tenant_a',' inv-001 ','Duplicate','2026-11-01',
                  '2026-11-30',100,'owner@example.test')"""
    )
except sqlite3.IntegrityError:
    pass
else:
    raise AssertionError("Case-insensitive duplicate invoice was accepted")
db.execute(
    """INSERT INTO invoices
       (id,tenant_id,invoice_number,customer,invoice_date,due_date,
        amount_minor,created_by)
       VALUES('other-tenant-invoice','tenant_b','INV-001','Customer B',
              '2026-11-01','2026-11-30',100,'finance@example.test')"""
)

# Audit events must remain append-only after reconciliation.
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

print("PASS: Preview schema reconciliation preserves all seeded rows.")
print("PASS: role contract, tenant invoice isolation, case-insensitive uniqueness,")
print("      append-only audit events and foreign-key integrity.")

# Tenant-bound session migration must invalidate ambiguous legacy sessions.
db.executescript(TENANT_SESSION_MIGRATION.read_text(encoding="utf-8"))
assert db.execute("SELECT COUNT(*) FROM finance_sessions").fetchone()[0] == 0
session_columns = {row[1] for row in db.execute("PRAGMA table_info(finance_sessions)")}
assert "tenant_id" in session_columns
db.execute(
    """INSERT INTO finance_sessions(id_hash,email,csrf_token,expires_at,tenant_id)
       VALUES('bound_session','owner@example.test','csrf-bound',
              '2099-01-01T00:00:00Z','tenant_a')"""
)
assert db.execute(
    "SELECT tenant_id FROM finance_sessions WHERE id_hash='bound_session'"
).fetchone() == ("tenant_a",)

# Workspace-choice challenges are short-lived, identity-bound and consumable once.
db.execute(
    """INSERT INTO finance_tenant_challenges
       (id_hash,google_sub,email,csrf_token,expires_at)
       VALUES('challenge_hash','google-sub','owner@example.test','choice-csrf',
              '2099-01-01T00:00:00Z')"""
)
db.execute(
    """UPDATE finance_tenant_challenges SET consumed_at=datetime('now')
       WHERE id_hash='challenge_hash' AND consumed_at IS NULL
         AND expires_at>'2026-01-01T00:00:00Z'"""
)
assert db.execute(
    "SELECT consumed_at IS NOT NULL FROM finance_tenant_challenges WHERE id_hash='challenge_hash'"
).fetchone() == (1,)
assert db.execute("PRAGMA foreign_key_check").fetchall() == []
try:
    db.execute(
        """INSERT INTO finance_sessions(id_hash,email,csrf_token,expires_at)
           VALUES('unbound_session','owner@example.test','bad','2099-01-01T00:00:00Z')"""
    )
except sqlite3.IntegrityError:
    pass
else:
    raise AssertionError("Database accepted a session without an explicit tenant")
try:
    db.execute(
        "UPDATE finance_sessions SET tenant_id='tenant_b' WHERE id_hash='bound_session'"
    )
except sqlite3.IntegrityError:
    pass
else:
    raise AssertionError("Database allowed an authenticated session to switch tenant")
print("PASS: legacy sessions invalidated; new sessions require explicit tenant binding.")
print("PASS: database rejects unbound sessions and tenant switching.")
print("PASS: one-time workspace challenge schema and tenant foreign-key integrity.")

