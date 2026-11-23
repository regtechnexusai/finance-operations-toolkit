# Finance Operations Toolkit — Secure Login Release Plan

## Intended release paths

1. **Free Demo** — seven fictional sample invoices, memory-only session state, a ten-invoice ceiling, CSV import disabled, reset-to-sample control. No Demo record is sent to the API. Demo changes are not saved across reloads.
2. **Authenticated Workspace** — Google OAuth and server-side invoice persistence. This path is implemented as preview code but requires Cloudflare/Google setup and end-to-end verification before real data use.

## Branch implementation (verified from source)

- Frontend retains invoice register, outstanding AR, ageing, collection-priority/follow-up, add/delete, CSV import/export, and duplicate validation.
- Demo initializes from the seven fictional samples, caps at ten invoices, disables CSV import, and avoids browser localStorage persistence.
- Authenticated mode fetches server invoices before revealing the workspace, and hides sample reset.
- Authenticated API sync updates only changed records and deletes only IDs explicitly deleted by the user; it does not automatically delete remote records merely because they are absent from the browser list.
- Worker code uses Google OAuth authorization-code flow with PKCE, state and nonce; validates Google JWT signature/issuer/audience/time/email verification; issues hashed session IDs in HttpOnly/Secure/SameSite=Lax cookies; supports logout, CSRF validation, strict origin allow-list CORS, per-user invoice queries and validation.
- D1 migration 0003 adds case-insensitive invoice-number uniqueness. Apply only after checking existing preview duplicates.

## Data-model limitations

Current D1 schema stores invoice records, including customer name as free text and paid amount. It is not yet a separate customer master, payment/receipt allocation ledger, accounting reconciliation ledger, or complete audit-trail system. Do not treat paid totals as a substitute for a payment subledger.

## Current verification

- Existing three GitHub Actions QA workflows have passed on the current branch head.
- Frontend and Worker JavaScript syntax were also checked through the GitHub connector's fetched source in this run.
- Browser QA for Demo cap/reset and mocked authenticated bootstrap/import/export/add/update/delete passed on the current branch head. The earlier test predicate issue (`querySelector` vs `querySelectorAll`) was corrected and the latest GitHub Actions run `Finance Workspace Browser and Contract QA` completed successfully. The latest commit has all four workflow runs green. This is still mocked/contract QA, not live OAuth, Cloudflare D1, or production verification.
- Node Worker API unit tests cover session lookup, tenant-scoped listing, CSRF, invoice creation, case-insensitive duplicates (mocked), status validation, cross-tenant update/delete denial, own-record update/delete, expiry/logout, origin rejection, and health. They passed on the tested commit.
- Live OAuth, Cloudflare deployment, D1 migrations, cross-user negative authorization tests, backups, and independent security review remain unverified.

## Required secure architecture / controls before production

- Exact frontend/API origins verified and HTTPS/DNS deployed.
- Cloudflare Worker and preview D1 configured; all migrations applied.
- OAuth client ID/secret and session signing secret in Cloudflare environment/secrets only.
- Session lifecycle, logout, CSRF, state/PKCE/nonce and failure cases tested.
- Strict CORS/origin, server-side per-user authorization and cross-user negative tests.
- Rate limiting on OAuth and API; audit events for security-relevant changes.
- Backup/restore, export, retention and user deletion procedures.
- Separate customer master and receipt/payment allocation model if production financial data is intended.
- Browser regression, accessibility, mobile, security testing, and controlled pilot approval.

## Release-blocking checklist

- [ ] Preview frontend origin deployed and verified
- [ ] Preview API custom domain/DNS and Worker deployed and verified
- [ ] Dedicated preview D1 database created and ID bound
- [ ] Migrations 0001–0003 applied and verified
- [ ] Google OAuth client and exact callback URI configured
- [ ] Secrets configured in Cloudflare only
- [ ] Google sign-in and callback end-to-end verified
- [ ] Session/logout and CSRF tests passed
- [ ] User A cannot read/update/delete User B's invoices
- [ ] Duplicate invoice checks (case-insensitive) verified
- [ ] Browser demo/workspace QA passed
- [ ] Finance calculations, ageing, collections, CSV regression passed
- [ ] Rate limits, audit trail, backup/restore and deletion procedures implemented/tested
- [ ] Independent security review and pilot risk acceptance recorded

## Credential handling

Credentials pasted into chats are not assumed to be available, securely stored, or verified. Never place tokens, API keys, client secrets, signing keys, passwords or recovery codes in source, HTML, client-side JavaScript, build logs, PR comments, or reports. If a previously shared credential may have been exposed, revoke or rotate it before use.

## Publishing gate

Do not merge this preview branch into `main`, deploy the authenticated workspace publicly, or label it production-ready until all blockers above have been verified. The Free Demo may be separately published only with a clear fictional-data-only notice and no confidential data entry.
