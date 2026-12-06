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


## Confirmed multi-tenant access-control blocker

The repository contains two different schema paths, and they must not be conflated:

- The legacy full migration chain in `cloudflare/migrations/0004_multi_tenant_workspace.sql` creates `user_roles.email` as the primary key. That schema supports only one tenant membership per email.
- The Preview reconciliation path configured by `cloudflare/wrangler.toml` uses `cloudflare/migrations_preview/0001_reconcile_existing_tenant_schema.sql`. Its rebuilt `user_roles` table has a composite primary key of `(email, tenant_id)` and a case-insensitive unique index, so it can represent the same email in multiple tenants.

The Preview schema therefore already has a membership representation capable of multiple tenant rows. The remaining critical defect is the Worker/session contract:

- `finance_sessions` stores the email but does not store the selected `tenant_id`.
- The session lookup joins all active memberships for that email and uses `ORDER BY ur.created_at LIMIT 1`.
- The OAuth callback also selects the first active membership using `ORDER BY created_at LIMIT 1`.
- Consequently, neither login nor an existing session is bound to a tenant explicitly selected by the user. The selected workspace can be arbitrary.
- The current browser `index.html`/`app.js` remains a sample-only, in-memory demo. It does not provide a Google sign-in or tenant-selection interface connected to the Worker API. Passing Worker API tests does not make the browser application an authenticated workspace.

Before Preview certification, the schema, Worker and browser application must be revised together:

1. Add a tenant-bound session context (at minimum, persist `tenant_id` in each authenticated session and enforce a foreign key to `tenants`).
2. During OAuth completion, query all active memberships and active tenant statuses. Deny zero valid memberships; automatically bind only when exactly one valid membership exists; require a user-visible tenant choice when more than one exists.
3. Make the tenant-choice challenge short-lived, single-use, protected against CSRF, and bound to the verified Google identity. Do not issue an authenticated session before a valid choice.
4. On every request, revalidate the exact session tenant, matching active membership and active tenant status. Never fall back to the first/oldest membership.
5. Add an authenticated browser flow for sign-in, workspace selection, sign-out and invoice CRUD; keep the existing sample-only demo clearly separate until the authenticated workspace is actually integrated.
6. Rehearse the Preview migration on a disposable database, including existing-session handling. Ambiguous legacy sessions must not silently inherit a tenant; explicitly invalidate them or require re-authentication.
7. Test zero, one and multiple memberships; inactive membership; suspended tenant; expired/replayed tenant-choice challenge; CSRF failure; session tenant tampering; and cross-tenant invoice read/create/update/delete attempts.

## Configuration and deployment-path reconciliation

There are two Wrangler configuration files in the repository: the root `wrangler.toml` and `cloudflare/wrangler.toml`. The manual Preview deployment workflow runs from the `cloudflare/` directory and explicitly uses `cloudflare/wrangler.toml`, whose D1 `migrations_dir` is `migrations_preview`. The readiness CI dry-run also explicitly points to `cloudflare/wrangler.toml`. The root configuration is therefore not the configuration used by those two commands, despite its own comments describing a repository-root Workers Builds setup. Confirm the actual Workers Builds root/configuration separately before any deployment; do not assume the two files are interchangeable.

## Isolated implementation progress — not deployed

A separate engineering branch, `feat/fot-tenant-bound-auth-workspace`, now contains an implementation candidate:

- `0002_tenant_bound_sessions.sql` adds tenant binding to Preview sessions, invalidates prior ambiguous sessions, creates short-lived workspace-choice challenges, and adds database triggers that reject unbound sessions or tenant switching.
- The Worker now resolves sessions against the exact `session.tenant_id`, active membership and active tenant. OAuth completion automatically selects only a single active membership; multiple memberships receive a short-lived, CSRF-protected, single-use workspace-choice flow.
- The browser UI now includes Google sign-in, workspace selection, authenticated invoice listing and invoice create/update/delete actions, separately from the sample-only demo.
- Regression coverage includes tenant-bound session behaviour, inactive/suspended memberships, challenge expiry/consumption, selection of an authorized workspace and cross-tenant invoice-read isolation.

This is an implementation candidate under review. It has not been merged or deployed. The browser and OAuth callback now target the same-site API hostname `api-preview.regtechnexusai.com`, and both Wrangler configs declare the Preview Worker route `api-preview.regtechnexusai.com/*` in the `regtechnexusai.com` zone. This avoids relying on cross-site `workers.dev` cookies for authenticated browser fetches. It is a configuration candidate only: Cloudflare must confirm that the zone exists in the intended account, DNS/proxy and Worker route can be attached, and the actual deployed route responds.

Before Preview release, the owner must also add `https://api-preview.regtechnexusai.com/auth/google/callback` to the Google OAuth client's authorized redirect URIs, verify the authorized JavaScript origin `https://finance-preview.regtechnexusai.com`, and confirm the required Worker secrets are present in the Preview environment without exposing their values.

The actual Workers Builds root and Preview D1 identity still require owner/dashboard verification. The remote migration workflow must remain untriggered until those checks and a disposable-database migration rehearsal are complete.

These findings are code-review gates only. They do not authorize changes to any remote D1 database, Worker, production resource, payment route or customer record.
 
## Release status

Current code review identified unresolved tenant selection and OAuth callback inconsistencies, and the Preview migration has not yet been rehearsed against a disposable database. Therefore the product is **not yet certified Preview-ready**. This gate intentionally prevents an automatic remote migration/deployment while the non-deploying regression workflow remains available for code review.
