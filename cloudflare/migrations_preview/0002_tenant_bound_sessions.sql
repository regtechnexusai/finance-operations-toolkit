-- Bind every authenticated session to one explicit tenant.
-- Existing sessions are ambiguous because the prior Worker inferred tenant
-- membership by selecting the first active role. Invalidate those sessions;
-- users must complete Google OAuth again before accessing the workspace.

ALTER TABLE finance_sessions
  ADD COLUMN tenant_id TEXT REFERENCES tenants(id);

DELETE FROM finance_sessions
WHERE tenant_id IS NULL;

CREATE INDEX IF NOT EXISTS finance_sessions_tenant_email_idx
  ON finance_sessions(tenant_id, email);

CREATE TABLE finance_tenant_challenges (
  id_hash TEXT PRIMARY KEY,
  google_sub TEXT NOT NULL,
  email TEXT NOT NULL COLLATE NOCASE,
  csrf_token TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  consumed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX finance_tenant_challenges_expiry_idx
  ON finance_tenant_challenges(expires_at);

-- Enforce the tenant-binding invariant at the database boundary as well.
CREATE TRIGGER finance_sessions_require_tenant_insert
BEFORE INSERT ON finance_sessions
WHEN NEW.tenant_id IS NULL
BEGIN
  SELECT RAISE(ABORT, 'finance session requires an explicit tenant');
END;

CREATE TRIGGER finance_sessions_tenant_immutable
BEFORE UPDATE OF tenant_id ON finance_sessions
WHEN NEW.tenant_id IS NULL OR NEW.tenant_id <> OLD.tenant_id
BEGIN
  SELECT RAISE(ABORT, 'finance session tenant cannot be changed');
END;

