-- Finance Operations Toolkit (FOT) payment ledger — REVIEW DRAFT ONLY
-- Preconditions: the canonical tenant schema must exist (tenants, user_roles),
-- and the preview migration chain must be reconciled and rehearsed.
-- This file is intentionally outside migrations/ and migrations_preview/.
-- DO NOT apply to any D1 database until separately reviewed and approved.
--
-- Design invariants:
-- * FOT-only payment records; no cross-product references.
-- * Amounts are integer minor units; currency is explicit.
-- * Client input cannot set verified/paid/entitlement status.
-- * One unique reference per payment request.
-- * State changes are append-only events.
-- * Entitlements are created only after cleared funds + authorised verification.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS fot_payment_requests (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  customer_user_id TEXT,
  customer_email TEXT NOT NULL COLLATE NOCASE,
  plan_code TEXT NOT NULL,
  plan_term TEXT NOT NULL CHECK (plan_term IN ('monthly','annual','one_time')),
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  currency TEXT NOT NULL CHECK (length(currency) = 3 AND currency = upper(currency)),
  payment_region TEXT NOT NULL CHECK (payment_region IN ('BD','INT')),
  payment_method TEXT NOT NULL CHECK (payment_method IN ('bank_transfer_local','bank_transfer_international')),
  payment_reference TEXT NOT NULL UNIQUE,
  bank_profile_version TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'awaiting_payment'
    CHECK (status IN (
      'awaiting_payment','evidence_submitted','under_review','verified',
      'rejected','expired','cancelled','refund_pending','refunded','reversed'
    )),
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (
    (payment_region = 'BD' AND payment_method = 'bank_transfer_local') OR
    (payment_region = 'INT' AND payment_method = 'bank_transfer_international')
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS fot_payment_requests_id_tenant_uq
  ON fot_payment_requests(id, tenant_id);

CREATE INDEX IF NOT EXISTS fot_payment_requests_tenant_created_idx
  ON fot_payment_requests(tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS fot_payment_requests_customer_idx
  ON fot_payment_requests(tenant_id, customer_email, created_at DESC);
CREATE INDEX IF NOT EXISTS fot_payment_requests_status_idx
  ON fot_payment_requests(status, expires_at);

CREATE TABLE IF NOT EXISTS fot_payment_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  payment_request_id TEXT NOT NULL REFERENCES fot_payment_requests(id),
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  actor_type TEXT NOT NULL CHECK (actor_type IN ('customer','reviewer','system')),
  actor_id TEXT,
  event_type TEXT NOT NULL,
  from_status TEXT,
  to_status TEXT,
  reason TEXT,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TRIGGER IF NOT EXISTS fot_payment_events_tenant_match
BEFORE INSERT ON fot_payment_events
WHEN NOT EXISTS (
  SELECT 1 FROM fot_payment_requests p
  WHERE p.id = NEW.payment_request_id AND p.tenant_id = NEW.tenant_id
)
BEGIN
  SELECT RAISE(ABORT, 'Payment event tenant must match payment request tenant');
END;

CREATE TRIGGER IF NOT EXISTS fot_payment_events_tenant_match_update
BEFORE UPDATE OF payment_request_id, tenant_id ON fot_payment_events
WHEN NOT EXISTS (
  SELECT 1 FROM fot_payment_requests p
  WHERE p.id = NEW.payment_request_id AND p.tenant_id = NEW.tenant_id
)
BEGIN
  SELECT RAISE(ABORT, 'Payment event tenant must match payment request tenant');
END;

CREATE INDEX IF NOT EXISTS fot_payment_events_request_idx
  ON fot_payment_events(payment_request_id, created_at);
CREATE INDEX IF NOT EXISTS fot_payment_events_tenant_idx
  ON fot_payment_events(tenant_id, created_at DESC);

CREATE TRIGGER IF NOT EXISTS fot_payment_events_no_update
BEFORE UPDATE ON fot_payment_events
BEGIN
  SELECT RAISE(ABORT, 'FOT payment events are append-only');
END;
CREATE TRIGGER IF NOT EXISTS fot_payment_events_no_delete
BEFORE DELETE ON fot_payment_events
BEGIN
  SELECT RAISE(ABORT, 'FOT payment events are append-only');
END;

CREATE TABLE IF NOT EXISTS fot_payment_evidence (
  id TEXT PRIMARY KEY,
  payment_request_id TEXT NOT NULL REFERENCES fot_payment_requests(id),
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  storage_object_key TEXT NOT NULL UNIQUE,
  content_sha256 TEXT NOT NULL,
  content_type TEXT NOT NULL,
  file_size_bytes INTEGER NOT NULL CHECK (file_size_bytes > 0),
  submitted_by TEXT NOT NULL,
  submitted_at TEXT NOT NULL DEFAULT (datetime('now')),
  review_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (review_status IN ('pending','accepted','rejected','quarantined')),
  reviewed_by TEXT,
  reviewed_at TEXT
);
CREATE TRIGGER IF NOT EXISTS fot_payment_evidence_tenant_match
BEFORE INSERT ON fot_payment_evidence
WHEN NOT EXISTS (
  SELECT 1 FROM fot_payment_requests p
  WHERE p.id = NEW.payment_request_id AND p.tenant_id = NEW.tenant_id
)
BEGIN
  SELECT RAISE(ABORT, 'Evidence tenant must match payment request tenant');
END;
CREATE TRIGGER IF NOT EXISTS fot_payment_evidence_tenant_match_update
BEFORE UPDATE OF payment_request_id, tenant_id ON fot_payment_evidence
WHEN NOT EXISTS (
  SELECT 1 FROM fot_payment_requests p
  WHERE p.id = NEW.payment_request_id AND p.tenant_id = NEW.tenant_id
)
BEGIN
  SELECT RAISE(ABORT, 'Evidence tenant must match payment request tenant');
END;
CREATE INDEX IF NOT EXISTS fot_payment_evidence_request_idx
  ON fot_payment_evidence(payment_request_id, submitted_at DESC);

CREATE TABLE IF NOT EXISTS fot_bank_reconciliation (
  id TEXT PRIMARY KEY,
  payment_request_id TEXT NOT NULL REFERENCES fot_payment_requests(id),
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  bank_transaction_fingerprint TEXT NOT NULL UNIQUE,
  bank_transaction_reference_masked TEXT,
  credited_amount_minor INTEGER NOT NULL CHECK (credited_amount_minor >= 0),
  credited_currency TEXT NOT NULL CHECK (length(credited_currency) = 3),
  credited_at TEXT NOT NULL,
  funds_cleared INTEGER NOT NULL DEFAULT 0 CHECK (funds_cleared IN (0,1)),
  match_status TEXT NOT NULL DEFAULT 'unmatched'
    CHECK (match_status IN ('unmatched','matched','partial','excess','duplicate','reversed','exception')),
  reconciled_by TEXT,
  reconciled_at TEXT,
  notes TEXT
);
CREATE TRIGGER IF NOT EXISTS fot_bank_reconciliation_tenant_match
BEFORE INSERT ON fot_bank_reconciliation
WHEN NOT EXISTS (
  SELECT 1 FROM fot_payment_requests p
  WHERE p.id = NEW.payment_request_id AND p.tenant_id = NEW.tenant_id
)
BEGIN
  SELECT RAISE(ABORT, 'Reconciliation tenant must match payment request tenant');
END;
CREATE TRIGGER IF NOT EXISTS fot_bank_reconciliation_tenant_match_update
BEFORE UPDATE OF payment_request_id, tenant_id ON fot_bank_reconciliation
WHEN NOT EXISTS (
  SELECT 1 FROM fot_payment_requests p
  WHERE p.id = NEW.payment_request_id AND p.tenant_id = NEW.tenant_id
)
BEGIN
  SELECT RAISE(ABORT, 'Reconciliation tenant must match payment request tenant');
END;

CREATE TRIGGER IF NOT EXISTS fot_reconciliation_locked_after_verification
BEFORE UPDATE ON fot_bank_reconciliation
WHEN EXISTS (
  SELECT 1 FROM fot_payment_requests p
  WHERE p.id = OLD.payment_request_id
    AND p.tenant_id = OLD.tenant_id
    AND p.status = 'verified'
)
BEGIN
  SELECT RAISE(ABORT, 'Verified payment reconciliation is locked; use reversal workflow');
END;

CREATE TRIGGER IF NOT EXISTS fot_reconciliation_no_delete_after_verification
BEFORE DELETE ON fot_bank_reconciliation
WHEN EXISTS (
  SELECT 1 FROM fot_payment_requests p
  WHERE p.id = OLD.payment_request_id
    AND p.tenant_id = OLD.tenant_id
    AND p.status = 'verified'
)
BEGIN
  SELECT RAISE(ABORT, 'Verified payment reconciliation cannot be deleted');
END;

CREATE INDEX IF NOT EXISTS fot_bank_reconciliation_request_idx
  ON fot_bank_reconciliation(payment_request_id, credited_at DESC);
CREATE INDEX IF NOT EXISTS fot_bank_reconciliation_tenant_idx
  ON fot_bank_reconciliation(tenant_id, credited_at DESC);

CREATE TABLE IF NOT EXISTS fot_refunds (
  id TEXT PRIMARY KEY,
  payment_request_id TEXT NOT NULL REFERENCES fot_payment_requests(id),
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  currency TEXT NOT NULL CHECK (length(currency) = 3 AND currency = upper(currency)),
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'requested'
    CHECK (status IN ('requested','approved','processing','completed','rejected','failed')),
  requested_by TEXT NOT NULL,
  approved_by TEXT,
  completed_at TEXT,
  bank_reference_masked TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (approved_by IS NULL OR approved_by <> requested_by)
);
CREATE TRIGGER IF NOT EXISTS fot_refunds_tenant_match
BEFORE INSERT ON fot_refunds
WHEN NOT EXISTS (
  SELECT 1 FROM fot_payment_requests p
  WHERE p.id = NEW.payment_request_id AND p.tenant_id = NEW.tenant_id
)
BEGIN
  SELECT RAISE(ABORT, 'Refund tenant must match payment request tenant');
END;
CREATE TRIGGER IF NOT EXISTS fot_refunds_tenant_match_update
BEFORE UPDATE OF payment_request_id, tenant_id ON fot_refunds
WHEN NOT EXISTS (
  SELECT 1 FROM fot_payment_requests p
  WHERE p.id = NEW.payment_request_id AND p.tenant_id = NEW.tenant_id
)
BEGIN
  SELECT RAISE(ABORT, 'Refund tenant must match payment request tenant');
END;
CREATE INDEX IF NOT EXISTS fot_refunds_request_idx
  ON fot_refunds(payment_request_id, created_at DESC);

CREATE TRIGGER IF NOT EXISTS fot_refund_insert_guard
BEFORE INSERT ON fot_refunds
WHEN NOT EXISTS (SELECT 1 FROM fot_payment_requests p
 WHERE p.id=NEW.payment_request_id AND p.tenant_id=NEW.tenant_id
 AND p.status IN ('verified','refund_pending') AND p.currency=NEW.currency AND NEW.amount_minor<=p.amount_minor)
BEGIN SELECT RAISE(ABORT,'Refund requires verified payment and matching currency'); END;

CREATE TRIGGER IF NOT EXISTS fot_refund_insert_cumulative_limit
BEFORE INSERT ON fot_refunds
WHEN NEW.status IN ('requested','approved','processing','completed')
 AND NEW.amount_minor+COALESCE((SELECT SUM(r.amount_minor) FROM fot_refunds r
 WHERE r.payment_request_id=NEW.payment_request_id AND r.tenant_id=NEW.tenant_id
 AND r.status IN ('requested','approved','processing','completed')),0) >
 (SELECT p.amount_minor FROM fot_payment_requests p WHERE p.id=NEW.payment_request_id AND p.tenant_id=NEW.tenant_id)
BEGIN SELECT RAISE(ABORT,'Cumulative refunds cannot exceed original payment'); END;

CREATE TRIGGER IF NOT EXISTS fot_refund_update_guard
BEFORE UPDATE OF payment_request_id,tenant_id,amount_minor,currency,status ON fot_refunds
WHEN NEW.status IN ('requested','approved','processing','completed')
 AND NOT EXISTS (SELECT 1 FROM fot_payment_requests p
 WHERE p.id=NEW.payment_request_id AND p.tenant_id=NEW.tenant_id
 AND p.status IN ('verified','refund_pending') AND p.currency=NEW.currency
 AND NEW.amount_minor>0 AND NEW.amount_minor<=p.amount_minor)
BEGIN SELECT RAISE(ABORT,'Refund requires verified payment and matching currency'); END;

CREATE TRIGGER IF NOT EXISTS fot_refund_update_cumulative_limit
BEFORE UPDATE OF payment_request_id,tenant_id,amount_minor,status ON fot_refunds
WHEN NEW.status IN ('requested','approved','processing','completed')
 AND NEW.amount_minor+COALESCE((SELECT SUM(r.amount_minor) FROM fot_refunds r
 WHERE r.payment_request_id=NEW.payment_request_id AND r.tenant_id=NEW.tenant_id
 AND r.id<>OLD.id AND r.status IN ('requested','approved','processing','completed')),0) >
 (SELECT p.amount_minor FROM fot_payment_requests p WHERE p.id=NEW.payment_request_id AND p.tenant_id=NEW.tenant_id)
BEGIN SELECT RAISE(ABORT,'Cumulative refunds cannot exceed original payment'); END;

CREATE TABLE IF NOT EXISTS fot_subscription_entitlements (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  customer_email TEXT NOT NULL COLLATE NOCASE,
  payment_request_id TEXT NOT NULL UNIQUE REFERENCES fot_payment_requests(id),
  plan_code TEXT NOT NULL,
  starts_at TEXT NOT NULL,
  ends_at TEXT,
  status TEXT NOT NULL CHECK (status IN ('active','expired','suspended','revoked')),
  activated_by TEXT NOT NULL,
  activated_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TRIGGER IF NOT EXISTS fot_entitlements_tenant_match
BEFORE INSERT ON fot_subscription_entitlements
WHEN NOT EXISTS (
  SELECT 1 FROM fot_payment_requests p
  WHERE p.id = NEW.payment_request_id
    AND p.tenant_id = NEW.tenant_id
    AND p.customer_email = NEW.customer_email COLLATE NOCASE
    AND p.plan_code = NEW.plan_code
)
BEGIN
  SELECT RAISE(ABORT, 'Entitlement must match payment tenant, customer and plan');
END;

CREATE TRIGGER IF NOT EXISTS fot_entitlement_active_requires_verified_cleared_funds
BEFORE INSERT ON fot_subscription_entitlements
WHEN NEW.status = 'active'
 AND NOT EXISTS (
  SELECT 1
  FROM fot_payment_requests p
  JOIN fot_bank_reconciliation r
    ON r.payment_request_id = p.id
   AND r.tenant_id = p.tenant_id
  WHERE p.id = NEW.payment_request_id
    AND p.tenant_id = NEW.tenant_id
    AND p.status = 'verified'
    AND r.match_status = 'matched'
    AND r.funds_cleared = 1
    AND r.credited_amount_minor = p.amount_minor
    AND r.credited_currency = p.currency
 )
BEGIN
  SELECT RAISE(ABORT, 'Active entitlement requires verified payment and exact cleared reconciliation');
END;

CREATE TRIGGER IF NOT EXISTS fot_entitlement_active_update_requires_verified_cleared_funds
BEFORE UPDATE OF status, payment_request_id, tenant_id ON fot_subscription_entitlements
WHEN NEW.status = 'active'
 AND NOT EXISTS (
  SELECT 1
  FROM fot_payment_requests p
  JOIN fot_bank_reconciliation r
    ON r.payment_request_id = p.id
   AND r.tenant_id = p.tenant_id
  WHERE p.id = NEW.payment_request_id
    AND p.tenant_id = NEW.tenant_id
    AND p.status = 'verified'
    AND r.match_status = 'matched'
    AND r.funds_cleared = 1
    AND r.credited_amount_minor = p.amount_minor
    AND r.credited_currency = p.currency
 )
BEGIN
  SELECT RAISE(ABORT, 'Active entitlement requires verified payment and exact cleared reconciliation');
END;

CREATE TRIGGER IF NOT EXISTS fot_payment_verified_requires_cleared_reconciliation
BEFORE UPDATE OF status ON fot_payment_requests
WHEN NEW.status = 'verified'
 AND NOT EXISTS (
  SELECT 1 FROM fot_bank_reconciliation r
  WHERE r.payment_request_id = NEW.id
    AND r.tenant_id = NEW.tenant_id
    AND r.match_status = 'matched'
    AND r.funds_cleared = 1
    AND r.credited_amount_minor = NEW.amount_minor
    AND r.credited_currency = NEW.currency
 )
BEGIN
  SELECT RAISE(ABORT, 'Payment cannot be verified without exact cleared reconciliation');
END;

CREATE TRIGGER IF NOT EXISTS fot_entitlements_tenant_match_update
BEFORE UPDATE OF payment_request_id, tenant_id, customer_email, plan_code ON fot_subscription_entitlements
WHEN NOT EXISTS (
  SELECT 1 FROM fot_payment_requests p
  WHERE p.id = NEW.payment_request_id
    AND p.tenant_id = NEW.tenant_id
    AND p.customer_email = NEW.customer_email COLLATE NOCASE
    AND p.plan_code = NEW.plan_code
)
BEGIN
  SELECT RAISE(ABORT, 'Entitlement must match payment tenant, customer and plan');
END;

CREATE INDEX IF NOT EXISTS fot_entitlements_tenant_customer_idx
  ON fot_subscription_entitlements(tenant_id, customer_email, status);

CREATE TRIGGER IF NOT EXISTS fot_payment_financial_terms_immutable
BEFORE UPDATE OF tenant_id,customer_email,plan_code,plan_term,amount_minor,currency,
 payment_region,payment_method,payment_reference ON fot_payment_requests
WHEN (OLD.status='verified'
 OR EXISTS(SELECT 1 FROM fot_bank_reconciliation r WHERE r.payment_request_id=OLD.id AND r.tenant_id=OLD.tenant_id)
 OR EXISTS(SELECT 1 FROM fot_subscription_entitlements e WHERE e.payment_request_id=OLD.id AND e.tenant_id=OLD.tenant_id))
 AND (NEW.tenant_id IS NOT OLD.tenant_id OR NEW.customer_email IS NOT OLD.customer_email
 OR NEW.plan_code IS NOT OLD.plan_code OR NEW.plan_term IS NOT OLD.plan_term
 OR NEW.amount_minor IS NOT OLD.amount_minor OR NEW.currency IS NOT OLD.currency
 OR NEW.payment_region IS NOT OLD.payment_region OR NEW.payment_method IS NOT OLD.payment_method
 OR NEW.payment_reference IS NOT OLD.payment_reference)
BEGIN SELECT RAISE(ABORT,'Payment financial terms are immutable after reconciliation or verification'); END;

CREATE TRIGGER IF NOT EXISTS fot_payment_status_change_requires_entitlement_revocation
BEFORE UPDATE OF status ON fot_payment_requests
WHEN OLD.status='verified' AND NEW.status IN ('refund_pending','refunded','reversed')
 AND EXISTS(SELECT 1 FROM fot_subscription_entitlements e
 WHERE e.payment_request_id=OLD.id AND e.tenant_id=OLD.tenant_id AND e.status='active')
BEGIN SELECT RAISE(ABORT,'Revoke active entitlement before reversing or refunding payment'); END;


CREATE TABLE IF NOT EXISTS fot_admin_audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  actor_email TEXT NOT NULL,
  action TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  detail_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS fot_admin_audit_tenant_idx
  ON fot_admin_audit(tenant_id, created_at DESC);
CREATE TRIGGER IF NOT EXISTS fot_admin_audit_no_update
BEFORE UPDATE ON fot_admin_audit
BEGIN
  SELECT RAISE(ABORT, 'FOT admin audit is append-only');
END;
CREATE TRIGGER IF NOT EXISTS fot_admin_audit_no_delete
BEFORE DELETE ON fot_admin_audit
BEGIN
  SELECT RAISE(ABORT, 'FOT admin audit is append-only');
END;

-- Important application-level gates still required:
-- 1. Derive tenant_id from a verified active membership; never trust request body.
-- 2. Derive amount/plan/currency from server-owned pricing configuration.
-- 3. Enforce legal status transitions in a transaction and append an event for each.
-- 4. Require unique idempotency key for request creation and bank-credit ingestion.
-- 5. Verify amount, currency, beneficiary, bank credit and cleared status server-side.
-- 6. Reject/quarantine partial, excess, duplicate, reversed and unmatched credits.
-- 7. Activate entitlement only after cleared funds are reconciled and an authorised
--    reviewer approves; enforce this gate in server code/transaction, not UI.
-- 8. Store evidence only in private object storage; never expose object keys publicly.
-- 9. Do not store full account numbers, SWIFT details, credentials or raw bank statements
--    in this schema. Bank profile details belong in private server-side configuration.
-- 10. This schema does not create a gateway, collect money, send bank instructions,
--     validate bank account permission, or enable any payment route.
-- 11. Revoke active entitlement before reversal/refund and append linked events in one transaction.
-- 12. Refund currency and cumulative reservations are database-enforced; legal transitions remain API controls.
