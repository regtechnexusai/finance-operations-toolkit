# Finance Operations Toolkit — MVP + Secure Workspace Preview

**Status:** Free Demo is available as a sample-only prototype. Google-authenticated server workspace is implemented on this preview branch but is **not yet deployed or publish-ready**.

## Entry paths

### Free Demo
- Seven fictional sample invoices at startup.
- Maximum ten demo invoices per session.
- Add/delete and collection follow-up are for fictional testing only.
- Demo changes are memory-only and reset on reload; Reset Sample Data restores the seven original records.
- CSV import is disabled in Demo. Export is available for demo data.
- Demo records are never sent to the authenticated API.

**Never enter real customer, bank, employee, or invoice data in Free Demo.**

### Authenticated Workspace (preview)
- Google OAuth server-side flow (authorization code + PKCE + state + nonce).
- Secure HttpOnly session cookie; CSRF validation for mutations.
- D1 persistence for invoice records with server-side user scoping.
- Add, update, delete, CSV import and CSV export.
- Invoice-number uniqueness is case-insensitive per user after migrations are applied.

The preview API hostname, OAuth client, Cloudflare D1, secrets, DNS and deployment are not verified as active. Use the preview setup guide and fictitious data until the deployment and security test gates are passed. Cloudflare Pages preview also receives basic security headers from `_headers`; a CSP is not yet set because the page currently uses inline JavaScript.

## Finance workflows retained
- Invoice register
- Outstanding AR and collection ratio
- Ageing buckets (Current, 1–30, 31–60, 61–90, 90+)
- Collection follow-up status, priority queue, next date and notes
- Duplicate invoice validation
- CSV import/export in authenticated mode

The current workspace stores invoices with customer name as a field and a paid-total field; it is not yet a separate customer master or payment/receipt allocation ledger.

## Run the release checks

```bash
python3 scripts/validate_mvp.py
python3 scripts/finance-candidate-sample-qa.py
python3 scripts/collections-priority-qa.py
node --check cloudflare/src/worker.js
node --test cloudflare/tests/worker-api.test.mjs
python3 scripts/finance-workspace-browser-qa.py
```

The browser QA requires Python Playwright and Chromium. GitHub Actions installs them for the preview QA workflow.

## Preview setup

See [Google OAuth + Cloudflare Preview Setup](GOOGLE_OAUTH_PREVIEW_SETUP.md) and [Secure Login Release Plan](SECURE_LOGIN_RELEASE_PLAN.md).

## Production boundary

Not approved for regulated institutional use. Production requires verified Cloudflare deployment, deployed D1 migrations, end-to-end Google OAuth, negative tenant-isolation tests, secure backup/restore and deletion procedures, audit logging, rate limiting, independent security review, and a controlled pilot. Main and the live production site are not modified by this branch.
