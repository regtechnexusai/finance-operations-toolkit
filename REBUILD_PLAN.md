# Finance Operations Toolkit — SaaS Upgrade Plan

## Baseline and guardrails
- Repository: regtechnexusai/finance-operations-toolkit
- Production/recovery branch: main — preserve unchanged.
- Active feature branch: feat/finance-saas-tenant-schema
- Cloudflare account of record: regtechnexusai@gmail.com
- Do not use Cloudflare account rezwana208@gmail.com for this application.
- Preview-only until all infrastructure, security and operational gates pass.
- No production merge, migration or deployment without separate explicit approval.
- Preserve existing Demo behaviour, invoice arithmetic, ageing and CSV export.

## Workstreams

### 1. SaaS schema alignment — active
- Reconcile the existing legacy users/sessions/invoices.user_id schema with Worker dependencies.
- Create tenant, membership, finance-session and audit-event tables.
- Preserve legacy invoice rows while mapping each legacy user to an initial tenant.
- Add tenant-scoped, case-insensitive invoice-number uniqueness.
- Enforce append-only audit-event behaviour at the database layer.
- Validate migrations against SQLite in CI before applying them to Preview D1.

### 2. Secure workspace runtime — next
- Verify Cloudflare account, Preview Worker, D1 ID and migration history.
- Verify Google OAuth redirect URI and secrets in the intended account.
- Test login, callback, session expiry, logout, CSRF and origin enforcement end to end.
- Add controlled organisation onboarding and user invitation lifecycle.
- Add workspace membership selection before supporting multiple tenant memberships per identity.

### 3. Finance workflow integration
- Connect the authenticated workspace UI to server-side invoice APIs without changing Demo calculations.
- Add payments/receipts, CSV import validation, reconciliation and reporting only after data contracts and tests are approved.
- Keep Demo data isolated from authenticated tenant data.

### 4. Security and operational readiness
- Verify tenant isolation across list/create/update/delete and every future resource.
- Review role permissions, audit coverage, input validation and rate limiting.
- Establish backup/restore, retention, export and deletion procedures.
- Perform browser, accessibility, dependency and security testing.

### 5. Release gates
- All automated tests green.
- Preview D1 migration and live OAuth/session E2E verified.
- Regression confirms Demo behaviour and calculations unchanged.
- No cross-tenant data exposure.
- Operational recovery and privacy controls documented.
- Separate user approval before any production merge or production data migration.

## Current limitations
- The existing published frontend remains sample-only Demo.
- Existing Worker tests use mocked D1.
- A successful Preview build alone does not prove live OAuth or D1 readiness.
- Initial schema supports multiple users within a tenant but one primary tenant membership per email; workspace switching/invitations remain pending.