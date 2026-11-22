# Finance Operations Toolkit — Secure Login Release Plan

## Release intent
A publishable version must provide two clearly separated modes:

1. **Free Demo** — fictional sample records only, capped test activity, dashboard/ageing/collections workflow, and a reset-to-sample-data action. Demo data must never mix with authenticated customer records.
2. **Authenticated Workspace** — Google sign-in and real customer/invoice/AR/collections records. Real records must be stored server-side and protected by user/tenant authorization on every API request.

## Existing application status (verified from branch)
- The current frontend is a single-page HTML app with invoice register, AR balances, ageing, collection follow-up, CSV import/export, and browser-local persistence.
- Its visible authentication panel is a preview placeholder. It states that authentication/API host is not configured and that login does not sync or back up finance records.
- It is not yet a secure real-data workspace. Browser-local storage must not be treated as protected server-side financial storage.

## Required secure architecture
- Static frontend hosted by GitHub Pages or Cloudflare Pages.
- Cloudflare Worker API, with OAuth authorization-code flow handled server-side.
- Google OAuth Client ID as public configuration; OAuth Client Secret stored only as a Cloudflare Worker secret.
- Server-created session, secure HttpOnly/Secure/SameSite cookie, session expiry and revocation/logout.
- CSRF protections for state-changing endpoints; strict allow-list CORS and origin validation.
- D1 database schema with user/workspace ownership and tenant isolation.
- Every invoice, customer, payment, collection note and export query must be scoped to the authenticated user/workspace on the server. Never trust a user ID supplied by the browser.
- Demo mode uses synthetic sample data and a reset action; demo actions must not call real-data APIs.
- Rate limits, validation, audit events for important changes, backup/restore and deletion procedures.

## Release-blocking checks
- [ ] Cloudflare Worker/API deployment and health check verified
- [ ] D1 schema/migrations deployed to a dedicated environment
- [ ] OAuth client settings and callback URI verified end-to-end
- [ ] OAuth secrets set in Cloudflare secrets (never repository files)
- [ ] Session/logout and CSRF tests passed
- [ ] User A cannot read or modify User B's records (negative authorization tests)
- [ ] Demo reset and demo isolation verified
- [ ] Invoice create/edit/delete, duplicate checks, payments, outstanding calculations, ageing, collections and CSV import/export regression tests passed
- [ ] Mobile, keyboard/accessibility basics and browser console checked
- [ ] Backups and data export/deletion procedures documented
- [ ] Security review and controlled pilot risk acceptance recorded

## Credential handling
Credentials pasted into chats are not assumed to be available, securely stored, or verified. Do not put tokens, API keys, client secrets, signing keys, passwords, or recovery codes into GitHub commits, HTML, client-side JavaScript, build logs, issue comments, or reports. If a credential was publicly exposed, rotate/revoke it.

## Publishing gate
Do not mark this release as production-ready or deploy real-data functionality until all release-blocking checks above are verified. The existing browser-local MVP can be published only as an explicitly labelled demo/prototype, with a clear warning not to enter confidential or real financial/customer data.
