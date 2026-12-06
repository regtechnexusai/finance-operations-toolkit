# Finance Operations Toolkit — Payment Ledger Implementation Specification

Status: Draft / non-production. No runtime or database changes in this document-only milestone.

## Product boundary
Finance Operations Toolkit owns its payment requests, bank reconciliation records, subscription entitlements and audit events. It must not read or write ICMS, MD/CEO KPI or RegIntel-AI payment data.

## Existing technical baseline observed
- Cloudflare Worker + D1.
- Google OAuth Authorization Code + PKCE flow and D1 sessions.
- Tenant-aware invoice API and role-based access control.
- Existing worker session resolution currently chooses the first active tenant role for an email using ORDER BY created_at LIMIT 1. Before commercial access is enabled, require explicit tenant context and verify membership/role for that tenant on every request; do not rely on an arbitrary first role.
- Preview Wrangler config uses a dedicated preview D1 binding. Keep preview and production databases separate.
- The documented OAuth redirect URI and the preview Wrangler redirect URI have previously differed. Reconcile the exact deployed callback URL with the Google Cloud OAuth client before enabling login.

## FOT payment domain
Suggested product-local tables:
- fot_payment_requests
- fot_payment_events (append-only)
- fot_bank_reconciliation
- fot_refunds
- fot_subscription_entitlements
- fot_admin_audit

Every row must be tenant-scoped where relevant. Enforce tenant authorization in SQL/API queries, not only UI visibility.

## Payment request fields
Opaque random request ID; tenant ID; customer/user ID; plan and term; integer amount in minor units; currency; domestic/international route; unique reference ID; bank-profile version; status; expiry; created/updated timestamps. Store bank transaction/remittance references and evidence pointers in restricted fields/storage.

## Required API operations
- Create a payment request from server-authoritative product/plan/price configuration.
- Read the authenticated customer's own request/status.
- Submit transfer evidence to private storage.
- Admin review/verify/reject with mandatory reason and immutable audit event.
- Reconcile confirmed bank credits and handle duplicate, partial, excess, reversed and refunded payments.
- Activate or extend only FOT entitlements after verified cleared funds.

## Financial integrity controls
- Original payment tenant, customer, plan, term, amount, currency, route and reference are immutable once reconciliation exists, verification occurs, or an entitlement is issued.
- A verified payment cannot move to refund_pending, refunded or reversed while its entitlement remains active. Revoke entitlement first in the same transaction and record linked payment, entitlement and audit events.
- Refund currency must match the original payment. Requested, approved, processing and completed reservations cannot cumulatively exceed the original amount; rejected/failed requests do not reserve balance.
- Legal refund state transitions and reviewer authorization remain API controls.

## Security requirements
CSRF on state-changing endpoints; strict tenant scoping; RBAC; rate limits; idempotency; server-side amount calculation; private evidence storage; short-lived signed access; malware scanning; no bank secrets or account data in browser bundles, Git, logs or analytics. Mask bank account number by default in admin views.

## Acceptance tests
1. Cross-tenant read/write attempts are denied.
2. User cannot mark own payment verified or alter amount/product/tenant.
3. Duplicate reference and duplicate bank transaction are rejected or quarantined.
4. Partial, excess, reversed and refunded transfers do not incorrectly activate entitlements.
5. Only cleared, reconciled and authorised payment activates FOT subscription.
6. Every status change records actor, timestamp, reason and prior/new status.
7. Preview tests cannot reach production D1.
8. Existing invoice, OAuth, tenant/RBAC and regression tests remain passing.
9. Verified/reconciled financial terms cannot be edited.
10. Reversal/refund is blocked while entitlement is active.
11. Refund currency must match; cumulative active refund reservations cannot exceed the original payment amount, including update tests.

## Release gates
Bank and AD-branch approval for the exact payment route; security review; staging integration tests; tenant-isolation tests; owner approval. No production enablement by default.
