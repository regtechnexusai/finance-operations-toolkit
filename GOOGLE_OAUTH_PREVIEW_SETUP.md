# Google OAuth + Cloudflare Preview Activation

This is a **preview-only** activation guide for branch `rebuild/google-login-cloudflare`. No live Cloudflare resource, OAuth credential, DNS, or deployment has been verified. Do not use real financial/customer data until end-to-end security and tenant-isolation tests pass.

## Preview hostnames configured in source

- Frontend origin: `https://finance-preview.regtechnexusai.com`
- API custom domain: `https://api-preview.regtechnexusai.com`
- OAuth callback: `https://api-preview.regtechnexusai.com/auth/google/callback`

These are expected values, not confirmed active hosts.

## Dashboard actions still required

### A. Google Cloud Console
1. Select or create a Google Cloud project.
2. APIs & Services → OAuth consent screen: configure application name, support contact, test users, and publishing status.
3. APIs & Services → Credentials → Create credentials → OAuth client ID → Web application.
4. Add authorized JavaScript origin exactly: `https://finance-preview.regtechnexusai.com`.
5. Add authorized redirect URI exactly: `https://api-preview.regtechnexusai.com/auth/google/callback`.
6. Save the Client ID and Client Secret privately. Never paste them into chat, source, PRs, or logs.

### B. Cloudflare Pages preview frontend
1. Cloudflare Dashboard → Workers & Pages → Create → Pages project → connect the GitHub repository `regtechnexusai/finance-operations-toolkit`.
2. Create a **separate preview project** (do not replace the existing production Pages project).
3. Configure it to deploy branch `rebuild/google-login-cloudflare`; no build command is required for this static HTML prototype. Set output directory to the repository root as supported by the Pages setup.
4. Add custom domain `finance-preview.regtechnexusai.com` and verify HTTPS.
5. Confirm the preview URL serves `finance_candidate_live.html` and `index.html` redirects to it.
6. The repository `_headers` file sets basic anti-framing, MIME, referrer, permissions, HSTS and no-store headers on Cloudflare Pages. It does not yet provide a Content Security Policy; the inline-script app needs CSP remediation before production.

### C. Cloudflare D1
1. Workers & Pages → D1 → Create database named `finance-operations-preview-db`.
2. Copy the returned database ID into `cloudflare/wrangler.toml`, replacing `REPLACE_WITH_PREVIEW_D1_ID`. Commit only that non-secret resource identifier to the preview branch.
3. From repository root, apply migrations to the preview database:
   ```bash
   npx wrangler d1 migrations apply finance-operations-preview-db --remote --config cloudflare/wrangler.toml
   ```
4. Confirm tables `users`, `sessions`, `invoices` and invoice indexes exist. Migration 0003 adds case-insensitive invoice-number uniqueness; review existing duplicates before applying if the preview database already contains records.

### D. Worker and secrets
1. Workers & Pages → Create Worker, or deploy the repository Worker with Wrangler. The Worker name is `finance-operations-api-preview`.
2. Set non-secret vars to match the preview host values in `cloudflare/wrangler.toml`:
   - `APP_ENV=preview`
   - `FRONTEND_ORIGIN=https://finance-preview.regtechnexusai.com`
   - `GOOGLE_REDIRECT_URI=https://api-preview.regtechnexusai.com/auth/google/callback`
3. Add D1 binding `DB` to the dedicated preview database.
4. Set the following using Cloudflare Secrets (do not commit them):
   - `GOOGLE_CLIENT_ID` (public identifier; storing it as a Worker secret is acceptable for this preview configuration)
   - `GOOGLE_CLIENT_SECRET`
   - `SESSION_SIGNING_SECRET` (generate a cryptographically random secret of at least 32 bytes)
5. Deploy the preview Worker only. Do not deploy or overwrite the production Worker.

### E. API custom domain
1. Worker → Settings → Domains & Routes → Add Custom Domain.
2. Configure `api-preview.regtechnexusai.com`, wait for DNS/TLS to become active.
3. Verify `GET /health` returns 200 and `GET /api/me` returns 401 when signed out.
4. Ensure the frontend origin and Google redirect URI exactly match the deployed hosts; CORS is an exact-origin allow-list.

## Commands for the preview only

Run from the repository root, after the D1 ID is added to the config:

```bash
npx wrangler d1 migrations apply finance-operations-preview-db --remote --config cloudflare/wrangler.toml
npx wrangler secret put GOOGLE_CLIENT_ID --config cloudflare/wrangler.toml
npx wrangler secret put GOOGLE_CLIENT_SECRET --config cloudflare/wrangler.toml
npx wrangler secret put SESSION_SIGNING_SECRET --config cloudflare/wrangler.toml
npx wrangler deploy --config cloudflare/wrangler.toml
```

Wrangler prompts for secret values in the terminal. Do not paste them into a GitHub workflow, commit, issue, or ChatGPT message. If any credential from prior chat was exposed, rotate/revoke it before use.

## Rate limiting (required before pilot)

In Cloudflare Security → WAF → Rate limiting rules, configure and test reasonable per-IP limits for `/auth/google/start`, `/auth/google/callback`, and mutating `/api/invoices` routes. Use a preview threshold first to avoid locking out legitimate users. Rate limiting is not implemented in the Worker code itself.


## Preview test gate

- Google login start, callback, state/PKCE/nonce rejection and JWT signature/issuer/audience/time/email checks.
- Session cookie flags, expiry, logout/revocation.
- CSRF failure rejected; non-allowlisted origins rejected.
- Tenant isolation: user A cannot read, update, or delete user B's records.
- Invoice duplicates rejected case-insensitively per user.
- Add/update/delete and CSV import/export verified against persisted D1 data.
- Demo has seven fictional invoices, maximum ten per session, no CSV import, no localStorage persistence, and no API synchronization.
- Finance KPI/ageing/collection-priority regression checks passed.
- Rate limiting, audit log, backup/restore and deletion policies implemented before real-data pilot.

## Important limits

The current D1 model is invoice-only. Customer names are text on invoice rows; paid amounts are a field, not a payment/receipt allocation ledger. No live deployment, OAuth test, tenant-negative test, backup/restore test, or independent security review has been completed. Do not treat the preview as publish-ready.
