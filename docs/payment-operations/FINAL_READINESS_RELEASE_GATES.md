# FOT final readiness — release controls

## Release objective

Prepare a usable Finance Operations Toolkit Preview with invoice management, collections, tenant-scoped access, auditability and a payment ledger that remains disabled until bank/payment verification and owner release approval.

This document is a release-control record. A passing CI workflow is not evidence that a Cloudflare Preview deployment, Google OAuth login, D1 migration, payment verification or production release has occurred.

## Deployment safety

- The remote Preview migration/deployment workflow is manual-only.
- The workflow requires the boolean `confirm_preview_deploy=true` before it can run any job steps.
- Pull requests and pushes must use `FOT readiness regression (no deployment)`; that workflow performs syntax, test, QA and local Wrangler dry-run checks only.
- Never place production D1 identifiers, production credentials, customer data, bank details or payment evidence in Preview configuration or test fixtures.
- Do not enable payment collection, public bank-transfer instructions, entitlement activation, refunds or production routes as part of readiness CI.

## Mandatory gates before a Preview deployment

1. Confirm the Workers Builds root and the single authoritative Wrangler configuration.
2. Confirm the Preview D1 database ID against the intended Cloudflare account in the dashboard. Do not infer that a configured ID is the correct live resource.
3. Rehearse the complete migration chain on a disposable database created from a safe schema/data fixture. Capture pre/post row counts and stable key checksums; verify foreign keys, indexes, triggers and migration history.
4. Resolve the tenant-context contract. A user with more than one active membership must never be assigned an arbitrary tenant using `ORDER BY created_at LIMIT 1`.
5. Verify that every tenant-scoped API operation checks active membership for the explicitly selected tenant.
6. Reconcile the exact deployed OAuth callback URI with the Worker configuration and the Google Cloud OAuth client allow-list.
7. Run authenticated end-to-end tests against Preview using synthetic data only.

## Tenant isolation acceptance tests

- Single-membership login resolves only the user's active tenant.
- Multi-membership login requires an explicit tenant selection.
- A selected tenant is revalidated against an active membership on every request.
- A suspended tenant or inactive membership is denied.
- Cross-tenant invoice read, create, update and delete attempts are denied.
- A session cannot switch tenant without a valid CSRF token.
- Logout revokes the session.
- Audit records are tenant-scoped and append-only.

## Payment release conditions

Payment ledger implementation must be product-local and server-authoritative. The payment workflow remains disabled until all of the following are independently confirmed:

- Bank approval for the intended business collection route, including international remittance where applicable.
- Owner review of masked bank-profile configuration and payment instructions.
- Payment request references are unique and not treated as proof of payment.
- Evidence is restricted and reviewed by an authorized operator.
- Entitlement is activated only after cleared funds are reconciled and an authorized reviewer verifies the payment.
- Duplicate, partial, excess, short, reversed, refunded and foreign-currency/fee cases are tested.
- Refund and reversal controls preserve append-only audit history and revoke entitlements first where required.
- A separate live payment verification has been completed by the owner.

Until the owner explicitly authorizes a later publication step, the payment page must not collect money or represent any payment route as active. The requested "Under Construction" notice is a later UI change to be made only when the owner instructs it after live payment verification.


## Confirmed multi-tenant schema blocker

The current `cloudflare/migrations/0004_multi_tenant_workspace.sql` defines
`user_roles.email` as the table primary key. That permits only one
`tenant_id` membership row per email address. The Worker also resolves both
OAuth access and existing sessions by selecting the first active role row with
`ORDER BY created_at LIMIT 1`. These two behaviours do not implement the
multi-membership acceptance contract above.

Before Preview certification, the schema and API contract must be revised
together:

- Represent memberships with a stable membership key and a uniqueness rule
  covering the user/email plus tenant, rather than making email globally unique.
- Store the explicitly selected tenant in the authenticated session context.
- On OAuth completion, permit automatic selection only when exactly one active
  membership exists; for multiple memberships, require a user-visible tenant
  choice before issuing a tenant-bound session.
- Revalidate that exact membership and tenant status on every request; never
  fall back to the oldest/first membership.
- Add migration rehearsal and regression cases for zero, one, and multiple
  memberships, inactive memberships, suspended tenants, and cross-tenant
  invoice operations.

This is a schema/API design gate, not a request to modify production data or
run a remote migration. Existing preview and production databases must remain
untouched until the migration is reviewed and separately authorized.

## Release status

Current code review identified unresolved tenant selection and OAuth callback inconsistencies, and the Preview migration has not yet been rehearsed against a disposable database. Therefore the product is **not yet certified Preview-ready**. This gate intentionally prevents an automatic remote migration/deployment while the non-deploying regression workflow remains available for code review.
