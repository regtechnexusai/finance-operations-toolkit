# Finance Operations Toolkit — Clean Rebuild Plan

## Ownership / deployment baseline
- GitHub owner/repository: regtechnexusai/finance-operations-toolkit
- Rebuild branch: rebuild/clean-finance-toolkit
- Production/recovery branch: main (preserved; do not rewrite)
- Cloudflare account source of truth: regtechnexusai@gmail.com
- Cloudflare account `rezwana208@gmail.com`: inventory-only; do not create or deploy toolkit resources there.

## Rebuild guardrails
1. Keep `main` unchanged as a recovery copy.
2. Do not deploy or apply migrations until Cloudflare account, Account ID, D1 ID, and API token are confirmed to belong to the target account.
3. Never expose Cloudflare API tokens or Google OAuth secrets in repository files, logs, screenshots, or chat.
4. Use a preview-only Worker, dedicated preview D1, and separate preview secrets.
5. No real bank, customer, employee, or invoice data during testing.
6. Keep the Free Demo sample-only and isolated from the authenticated workspace.

## Rebuild sequence
- [ ] Inventory the current source and identify features/tests to preserve as specifications.
- [ ] Create a clean application scaffold on this branch.
- [ ] Re-implement the Free Demo and authenticated workspace against the selected Cloudflare account.
- [ ] Establish explicit configuration checks that fail closed on account/database mismatch.
- [ ] Create/verify D1 only under the target account; apply migrations after ID validation.
- [ ] Deploy preview Worker and verify its API health.
- [ ] Test OAuth, CSRF/origin checks, tenant isolation, invoice CRUD, CSV, error handling and regression checks.
- [ ] Produce a release-readiness report; do not claim production readiness until security and operational gates pass.

## Current status
- Rebuild branch created from `main`.
- Existing application source remains intact on the rebuild branch temporarily as reference/specification.
- No Cloudflare resource has been created or deployed by this commit.
- The Cloudflare preview deployment is not verified; previous runs failed at the D1 migration stage.
