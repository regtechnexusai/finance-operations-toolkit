-- Finance SaaS schema alignment (v1).
-- Converts the original per-user invoice schema to the tenant_id/customer
-- contract consumed by cloudflare/src/worker.js. Existing invoices are copied.
-- This migration is intended for the isolated Preview D1 database first.

CREATE TABLE IF NOT EXISTS tenants (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT OR IGNORE INTO tenants (id, name)
SELECT 'tenant_' || MIN(u.id),
       COALESCE(MAX(NULLIF(trim(u.display_name), '')), MIN(u.email))
FROM users u
GROUP BY lower(u.email);

CREATE TABLE IF NOT EXISTS user_roles (
  email TEXT PRIMARY KEY COLLATE NOCASE,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  role TEXT NOT NULL DEFAULT 'admin'
    CHECK (role IN ('owner','admin','finance','reviewer','readonly')),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT OR IGNORE INTO user_roles (email, tenant_id, role, active)
SELECT MIN(u.email), 'tenant_' || MIN(u.id), 'admin', 1
FROM users u
GROUP BY lower(u.email);

CREATE TABLE IF NOT EXISTS finance_sessions (
  id_hash TEXT PRIMARY KEY,
  email TEXT NOT NULL COLLATE NOCASE,
  csrf_token TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS finance_sessions_email_idx
  ON finance_sessions(email);
CREATE INDEX IF NOT EXISTS finance_sessions_expiry_idx
  ON finance_sessions(expires_at);

CREATE TABLE IF NOT EXISTS audit_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  actor_email TEXT NOT NULL,
  action TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id TEXT,
  detail_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS audit_events_tenant_created_idx
  ON audit_events(tenant_id, created_at DESC);
CREATE TRIGGER IF NOT EXISTS audit_events_no_update
BEFORE UPDATE ON audit_events
BEGIN
  SELECT RAISE(ABORT, 'audit events are append-only');
END;
CREATE TRIGGER IF NOT EXISTS audit_events_no_delete
BEFORE DELETE ON audit_events
BEGIN
  SELECT RAISE(ABORT, 'audit events are append-only');
END;

CREATE TABLE invoices_saas_v1 (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  invoice_number TEXT NOT NULL,
  customer TEXT NOT NULL,
  invoice_date TEXT NOT NULL,
  due_date TEXT NOT NULL,
  amount_minor INTEGER NOT NULL CHECK (amount_minor >= 0),
  paid_minor INTEGER NOT NULL DEFAULT 0 CHECK (paid_minor >= 0),
  currency TEXT NOT NULL DEFAULT 'USD',
  collection_status TEXT NOT NULL DEFAULT 'Not contacted',
  follow_up_date TEXT,
  notes TEXT,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (paid_minor <= amount_minor)
);

INSERT INTO invoices_saas_v1 (
  id, tenant_id, invoice_number, customer, invoice_date, due_date,
  amount_minor, paid_minor, currency, collection_status, follow_up_date,
  notes, created_by, created_at, updated_at
)
SELECT
  i.id,
  'tenant_' || (SELECT MIN(u.id) FROM users u WHERE lower(u.email) = lower((SELECT owner.email FROM users owner WHERE owner.id = i.user_id))),
  i.invoice_number,
  i.customer_name,
  i.invoice_date,
  i.due_date,
  i.amount_minor,
  i.paid_minor,
  COALESCE(NULLIF(i.currency, ''), 'USD'),
  COALESCE(NULLIF(i.collection_status, ''), 'Not contacted'),
  i.next_follow_up,
  i.notes,
  COALESCE((SELECT u.email FROM users u WHERE u.id = i.user_id), 'migration@system.invalid'),
  i.created_at,
  i.updated_at
FROM invoices i
JOIN users u ON u.id = i.user_id;

-- Validate tenant-scoped invoice uniqueness before replacing the legacy table.
-- If legacy records collide after tenant consolidation, migration stops while
-- the original invoices table is still present for investigation.
CREATE UNIQUE INDEX invoices_tenant_invoice_casefold_unique
  ON invoices_saas_v1(tenant_id, lower(trim(invoice_number)));

DROP TABLE invoices;
ALTER TABLE invoices_saas_v1 RENAME TO invoices;

CREATE INDEX invoices_tenant_due_idx
  ON invoices(tenant_id, due_date);
CREATE INDEX invoices_tenant_created_idx
  ON invoices(tenant_id, created_at DESC);
