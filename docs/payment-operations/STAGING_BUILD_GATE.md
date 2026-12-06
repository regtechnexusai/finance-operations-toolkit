# FOT staging build gate — source review findings

Status: HOLD implementation until the preview schema path and tenant context are made coherent. This is a staging-only engineering gate; it does not authorize a deployment or production change.

## Findings verified from the current PR branch

1. `cloudflare/wrangler.toml` points the D1 binding to `migrations_preview`, but that directory and its migration files are not present in the branch. The existing migrations are under `cloudflare/migrations`. A preview deployment cannot be assumed to have the baseline schema from this configuration.
2. The existing migration `0004_multi_tenant_workspace.sql` is a destructive table-replacement migration: it creates `invoices_saas_v1`, copies data, drops `invoices`, and renames the replacement. It is not safe to reuse as an additive payment-ledger migration. Its impact must be tested against a disposable database snapshot and explicit row-count/checksum assertions before any preview database is touched.
3. The Worker session query joins active `user_roles` and uses `ORDER BY ur.created_at LIMIT 1`. OAuth callback access resolution also selects the first active role. This silently picks one tenant when an identity has multiple memberships; it does not implement explicit tenant selection.
4. The OAuth callback URI is configured as the preview Worker `workers.dev` URL in Wrangler. The frontend documentation has previously referenced a different custom-domain callback. The deployed callback, Google OAuth client allow-list, and Worker config must be reconciled before end-to-end login testing.
5. Existing Worker SQL and the migration chain must be tested together. A mocked Worker test suite and a local SQLite migration test are useful but do not establish that the configured Cloudflare Preview D1 has the expected schema.

## Required safe sequence

- Confirm the Cloudflare Workers Builds root directory and the exact Wrangler config used for Preview.
- Add or correct a complete, versioned preview migration chain in the configured migration directory; do not point Preview at an empty directory.
- Rehearse the full migration chain against a disposable SQLite/D1-compatible database, preserving the original invoice table and asserting row counts, key values, indexes, foreign keys and audit triggers.
- Replace arbitrary first-role resolution with explicit tenant context. Validate that the authenticated user has an active membership in the requested tenant on every tenant-scoped operation. Do not infer tenant from email alone.
- Reconcile the exact OAuth callback URI with the deployed Worker and Google Cloud OAuth client configuration without exposing credentials.
- Add FOT-local payment tables only after the schema and tenant model pass the above gates. Keep payment states server-controlled; entitlements must remain inactive until cleared funds are reconciled and an authorised reviewer verifies the payment.
- Add tests for idempotency, duplicate references/transactions, amount tampering, cross-tenant access, partial/excess/reversed/refunded transfers, and no entitlement activation before verification.
- Add database tests for financial-term immutability, entitlement revocation before reversal/refund, matching refund currency, and cumulative refund caps on insert/update.
- Run tests only against local/disposable or explicitly designated preview resources. No production D1, secrets, bank account data or public payment instructions.

## Current decision

Do not add a payment migration or alter Worker authentication in this milestone until the migration directory/root and tenant-context contract are confirmed. This hold prevents an additive payment feature from being layered onto an inconsistent or destructive schema path.
