# Finance Operations Toolkit — SaaS Upgrade (Preview Only)

**Current production baseline:** the main branch remains the sample-only Free Demo. It has no live customer authentication or persistent customer financial records.

**Active development:** feat/finance-saas-tenant-schema — isolated SaaS schema alignment and regression work. No production merge or production database migration is authorised.

## Existing Free Demo
- Fictional sample invoices held in browser memory only.
- Add/delete, search/filter, collection follow-up status and balance/ageing calculations.
- CSV export and reset.
- Do not enter real or confidential financial data in Demo mode.

## SaaS foundation under preview validation
- Cloudflare Worker API with Google OAuth/PKCE, hashed opaque sessions and CSRF checks.
- Tenant-aware invoice API and role checks.
- D1 schema migration to align the legacy per-user invoice model with the Worker tenant contract.
- Tenant-scoped invoice uniqueness and append-only audit-event triggers.
- Automated SQLite migration regression and mocked Worker API tests.

## Important implementation boundaries
- Preview only. No production deployment, production migration, customer onboarding or real financial data until separately approved.
- The migration preserves existing invoice records while mapping each legacy user to an initial tenant.
- Initial membership model supports multiple users in one tenant, with one primary tenant membership per email. Multi-workspace switching and invitation lifecycle are later implementation items.
- Google OAuth credentials, Cloudflare account ownership, Preview D1 ID and live end-to-end authentication must be verified in the intended regtechnexusai@gmail.com Cloudflare account.
- Automated Worker tests use mocked D1; they do not establish live D1, OAuth, backup/restore or production security readiness.

## Deployment ownership and safety
- GitHub repository: regtechnexusai/finance-operations-toolkit
- Recovery / production branch: main (preserved)
- Cloudflare target account: regtechnexusai@gmail.com
- Do not create toolkit resources in rezwana208@gmail.com.
- Never commit API tokens, OAuth secrets or customer data.

## QA
Run:
```bash
python scripts/validate_mvp.py
python scripts/finance-demo-regression.py
python scripts/finance-schema-regression.py
node --test cloudflare/tests/worker-api.test.mjs
```

This repository is not yet a production-ready accounting or finance system.