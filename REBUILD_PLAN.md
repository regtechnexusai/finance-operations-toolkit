# Finance Operations Toolkit — Clean Rebuild Plan

## Ownership / deployment baseline
- GitHub repository: regtechnexusai/finance-operations-toolkit
- Branch: rebuild/clean-finance-toolkit
- Recovery branch: main (preserved)
- Cloudflare source of truth: regtechnexusai@gmail.com
- Cloudflare account rezwana208@gmail.com: do not create toolkit resources there.

## Guardrails
- Keep main unchanged.
- Validate target Cloudflare account, Account ID and D1 database ID before any migration or deployment.
- Never expose tokens/OAuth secrets.
- Preview-only until security and operational gates pass.
- Sample data only; no customer/bank data.

## Phases
1. Clean sample-only UI — implemented in this commit.
2. Regression tests — add automated coverage for totals, ageing, filters, CSV export, add/delete/reset and responsive layout.
3. Secure workspace — OAuth, server sessions, tenant isolation, CSRF, origin checks, API and D1.
4. Cloudflare preview — create/verify resources only in regtechnexusai@gmail.com account; validate IDs and deploy.
5. Release review — test authentication, invoice CRUD, CSV, backup/restore, retention/deletion, security and accessibility.

## Phase 1 details
- Seven sample invoices, session memory only.
- Add/delete, follow-up state, search/filter.
- Computed outstanding, overdue and due-soon cards.
- CSV export and reset.
- No real login or backend persistence.
