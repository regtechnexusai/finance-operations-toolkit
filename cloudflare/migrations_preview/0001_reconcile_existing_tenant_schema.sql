-- Reconcile the already-provisioned Preview D1 tenant schema with the current
-- Worker contract. This is a forward-only, data-preserving migration.
-- It is intentionally separate from the legacy per-user migration chain.
--
-- Existing rows are copied without deletion. The legacy "viewer" role is
-- translated to the Worker contract's equivalent least-privilege "readonly".
-- If case-insensitive duplicates exist, unique-index creation fails closed.

ALTER TABLE tenants
  ADD COLUMN status TEXT NOT NULL DEFAULT 'active'
  CHECK (status IN ('active', 'suspended'));

CREATE TABLE user_roles_reconciled (
  email TEXT NOT NULL COLLATE NOCASE,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  role TEXT NOT NULL DEFAULT 'admin'
    CHECK (role IN ('owner','admin','finance','reviewer','readonly')),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (email, tenant_id)
);

INSERT INTO user_roles_reconciled (email, tenant_id, role, active, created_at)
SELECT email, tenant_id,
       CASE role WHEN 'viewer' THEN 'readonly' ELSE role END,
       active, created_at
FROM user_roles;

DROP TABLE user_roles;
ALTER TABLE user_roles_reconciled RENAME TO user_roles;

CREATE UNIQUE INDEX user_roles_email_tenant_nocase_unique
  ON user_roles(lower(email), tenant_id);

CREATE UNIQUE INDEX invoices_tenant_invoice_casefold_unique
  ON invoices(tenant_id, lower(trim(invoice_number)));

CREATE INDEX IF NOT EXISTS idx_finance_sessions_expiry
  ON finance_sessions(expires_at);

CREATE INDEX IF NOT EXISTS idx_audit_tenant_created
  ON audit_events(tenant_id, created_at);

CREATE TRIGGER audit_events_no_update
BEFORE UPDATE ON audit_events
BEGIN
  SELECT RAISE(ABORT, 'audit events are append-only');
END;

CREATE TRIGGER audit_events_no_delete
BEFORE DELETE ON audit_events
BEGIN
  SELECT RAISE(ABORT, 'audit events are append-only');
END;
