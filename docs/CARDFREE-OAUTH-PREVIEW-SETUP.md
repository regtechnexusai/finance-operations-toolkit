# Card-free Google OAuth — Isolated Preview setup (Phase 3)

## Status and isolation
Phase 1 OAuth Worker endpoints, Phase 2 login UI and Phase 3 configuration scaffold are merged. Preview resources have **not** been created or deployed.

Dedicated preview hosts:
- Frontend: `https://finance-preview.regtechnexusai.com`
- API Worker custom domain: `https://api-preview.regtechnexusai.com`
- Worker environment: `finance-operations-api-preview`
- D1 database: `finance-operations-preview-db`
- Cloudflare Pages project: `finance-toolkit-preview`

The preview frontend is generated from `finance_candidate_live.html`. The build script injects the preview API base into `dist/index.html` only; production source remains blank/unconfigured. The preview Worker allows only the preview frontend origin. Do not use the production frontend for OAuth preview testing.

## 1. Create isolated preview D1
1. Cloudflare Dashboard → Workers & Pages → D1 SQL Database → Create database.
2. Name it exactly `finance-operations-preview-db`.
3. Copy its database ID into `cloudflare/wrangler.toml` under `env.preview.d1_databases` only. Never copy the production D1 ID into this entry.
4. Apply `cloudflare/schema.sql` only to this new preview database.
5. Before running `cloudflare/preview-seed.sql`, replace `REPLACE_WITH_TEST_GOOGLE_EMAIL` with the lower-case email of your test OAuth account. Apply the seed only to preview D1; it creates two synthetic tenants and three fake invoices, is additive/idempotent, and contains no real customer or financial data.

## 2. Build and host the preview frontend (Cloudflare Pages)
Create a separate Pages project named `finance-toolkit-preview` connected to this repository:
- Production branch: `main`
- Root directory: repository root
- Build command: `node scripts/build-finance-preview.mjs`
- Build output directory: `dist`
- Build environment variable: `FINANCE_API_BASE=https://api-preview.regtechnexusai.com`
- Add the custom domain `finance-preview.regtechnexusai.com`

The build outputs only a generated `index.html` and `_headers` (noindex/no-follow, no-store) in `dist`. It does not publish the production source page or alter the GitHub Pages deployment. The build script rejects any API base other than the exact preview host.

Official Pages Git integration/build configuration: https://developers.cloudflare.com/pages/get-started/git-integration/

## 3. Configure the preview Worker
Preview variables in `cloudflare/wrangler.toml` are isolated from production:
- `GOOGLE_CLIENT_ID`: separate preview OAuth client ID
- `OAUTH_REDIRECT_URI`: `https://api-preview.regtechnexusai.com/auth/google/callback`
- `APP_ORIGIN`: `https://finance-preview.regtechnexusai.com`
- `ALLOWED_ORIGIN`: only `https://finance-preview.regtechnexusai.com`
- D1 binding: `finance-operations-preview-db` with its own ID

Use Cloudflare Workers Builds Git integration. The dashboard Worker name must match the top-level Wrangler name `finance-operations-api`. Before the first deployment, set the production-branch **Deploy command** to `npx wrangler deploy --env preview`; do not accept the default `npx wrangler deploy`, which targets the production environment. Disable non-production branch builds until preview settings have been reviewed. This command is intended to deploy the separate `finance-operations-api-preview` Worker environment only. Verify its name and D1 binding before attaching any domain.

Workers Builds setup: https://developers.cloudflare.com/workers/ci-cd/builds/
Wrangler environment deployment configuration: https://developers.cloudflare.com/workers/ci-cd/builds/advanced-setups/

In Cloudflare Dashboard, attach Custom Domain `api-preview.regtechnexusai.com` to the preview Worker/environment only. Do not attach it to the production Worker. Cloudflare manages the DNS record and certificate for a Custom Domain; verify it after setup.

Custom Domains guide: https://developers.cloudflare.com/workers/configuration/routing/custom-domains/

## 4. Google OAuth preview credentials
In Google Cloud Console, create a separate OAuth 2.0 Web application client:
- Authorized JavaScript origin: `https://finance-preview.regtechnexusai.com`
- Authorized redirect URI: `https://api-preview.regtechnexusai.com/auth/google/callback`

The origin and redirect must be exact and HTTPS. Copy the preview Client ID to `cloudflare/wrangler.toml` under `env.preview.vars.GOOGLE_CLIENT_ID`. Store the preview Client Secret only in the preview Worker secret settings. Never commit the Client Secret.

Google OAuth Web Server guide: https://developers.google.com/identity/protocols/oauth2/web-server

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
