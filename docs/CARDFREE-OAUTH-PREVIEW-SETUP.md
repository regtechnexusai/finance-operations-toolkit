# Card-free Google OAuth — Isolated Preview setup (Phase 3)

## Status and isolation
Phase 1 OAuth Worker endpoints, Phase 2 login UI and Phase 3 configuration scaffold are merged. Preview resources have **not** been created or deployed.

Dedicated preview hosts:
- Frontend: `https://finance-preview.regtechnexusai.com`
- API Worker custom domain: `https://api-preview.regtechnexusai.com`
- Worker environment: `finance-operations-api-preview`
- D1 database: `finance-operations-preview-db`
- Pages project: `finance-toolkit-preview`

The preview frontend is a generated copy of `finance_candidate_live.html`. The build script injects the preview API base into the generated `dist/index.html` only; the production source stays blank/unconfigured and is not modified. The preview Worker allows only the preview frontend origin. Do not use the production frontend for OAuth preview testing.

## 1. Create isolated preview D1
1. Cloudflare Dashboard → Workers & Pages → D1 SQL Database → Create database.
2. Name it exactly `finance-operations-preview-db`.
3. Copy its database ID into `cloudflare/wrangler.toml` under `env.preview.d1_databases` only. Never copy the production D1 ID into this entry.
4. Apply `cloudflare/schema.sql` only to this new preview database.
5. Seed one synthetic tenant and one test user with an active role. Use a test email/account only; do not use real invoices/customer records.

## 2. Build and host the preview frontend (Cloudflare Pages)
Create a separate Pages project named `finance-toolkit-preview` connected to this repository:
- Production branch: `main`
- Root directory: repository root
- Build command: `node scripts/build-finance-preview.mjs`
- Build output directory: `dist`
- Build environment variable: `FINANCE_API_BASE=https://api-preview.regtechnexusai.com`
- Add the custom domain `finance-preview.regtechnexusai.com`

The project outputs only a generated `index.html` and `_headers` (noindex) in `dist`. It does not publish the production source page or alter the GitHub Pages deployment. The build script rejects any API base other than the exact preview host.

## 3. Configure the preview Worker
The preview variables in `cloudflare/wrangler.toml` are intentionally separate from production:
- `GOOGLE_CLIENT_ID`: preview OAuth client ID
- `OAUTH_REDIRECT_URI`: `https://api-preview.regtechnexusai.com/auth/google/callback`
- `APP_ORIGIN`: `https://finance-preview.regtechnexusai.com`
- `ALLOWED_ORIGIN`: only `https://finance-preview.regtechnexusai.com`
- D1 binding: `finance-operations-preview-db` with its own ID

Connect Workers Builds to this repository only after reviewing the deployment commands. The Worker name in the dashboard must match the top-level Wrangler name `finance-operations-api`. Set the production-branch deploy command to `npx wrangler deploy --env preview` so a push to `main` deploys the preview environment only; do not accept the default `npx wrangler deploy` command, which targets the production environment. Keep production deployment disabled/HOLD. Verify the resulting Worker is named `finance-operations-api-preview` and is bound to the preview D1 before adding the custom domain.

In the preview Worker dashboard, add Custom Domain `api-preview.regtechnexusai.com` to the preview Worker/environment. Do not attach it to the production Worker. Cloudflare should create the DNS record and certificate; verify both after setup.

## 4. Google OAuth preview credentials
In Google Cloud Console, create a separate OAuth 2.0 Web application client:
- Authorized JavaScript origin: `https://finance-preview.regtechnexusai.com`
- Authorized redirect URI: `https://api-preview.regtechnexusai.com/auth/google/callback`

Copy the preview Client ID to `cloudflare/wrangler.toml` under `env.preview.vars.GOOGLE_CLIENT_ID`. Store the preview Client Secret only in the preview Worker secret settings. Never commit the Client Secret.

## 5. Preview Worker secrets
Set independently on the preview Worker/environment:
- `GOOGLE_CLIENT_SECRET`
- `SESSION_SIGNING_KEY` (at least 32 bytes of high-entropy random data)

Do not paste secrets into chat, GitHub issues, PRs, or source files.

## 6. Controlled browser/security QA — synthetic data only
- Sign-in start, callback, exact redirect URI, state, nonce, PKCE, verified-email and signature validation
- Authorized test user login; unprovisioned account denied
- `/api/me`: no session 401; authenticated user sees only provisioned tenant assignments
- Session expiry, logout revocation and CSRF
- CORS: preview origin allowed; production/other origin rejected
- API invoice reads: tenant A allowed; tenant B denied; test using synthetic rows only
- UI invoice creation, payments, outstanding balance, ageing, dashboard, collection status
- CSV import/export; malformed CSV and duplicate invoice prevention
- Mobile layout, keyboard interactions, browser console/network errors
- Confirm no invoice/customer data is sent to D1: the current UI workflows remain browser-local and the API does not provide invoice-write/sync routes

## Release gates
- Preview D1 ID is configured and distinct from production.
- Preview Pages and Worker custom domains are active.
- Separate Google OAuth preview credentials and Worker secrets are configured.
- Preview frontend points only to the preview API.
- Browser and security QA evidence recorded.
- Production deployment remains **HOLD**.
