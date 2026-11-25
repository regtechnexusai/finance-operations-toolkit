# Finance Operations Toolkit — Clean Rebuild (Phase 1)

**Current state:** Clean sample-only frontend rebuilt on `rebuild/clean-finance-toolkit`. No backend, authentication, cloud database, or deployment is activated.

## Phase 1 — Free Demo
- Sample invoices are fictional and held in browser memory only.
- Add/delete demo invoices and change follow-up status.
- Search and filter invoices; compute balances, overdue and near-due amounts.
- Export demo CSV.
- Reset to the seven sample invoices.
- No CSV import, persistence, API sync, or real customer data.

## Phase 2 — Secure Workspace (not yet active)
The future authenticated workspace requires a verified target Cloudflare account, dedicated D1 database, server-side OAuth/session implementation, secure API and security/regression testing. No Google sign-in button is presented as live until it is operational.

## Deployment ownership
- Cloudflare target account: **regtechnexusai@gmail.com**
- Account `rezwana208@gmail.com`: not to be used for this application.
- `main` remains preserved as the recovery branch.
- Preview deployment remains blocked until the Cloudflare account and database identifiers are verified.

## Safety
Use sample data only. This prototype is not accounting advice or a production finance system.