# Card-free Google OAuth — Preview setup (Phase 3)

## Status
Phase 1 OAuth worker endpoints and Phase 2 frontend login UI are merged. Phase 3 adds a **configuration-only, isolated preview Worker environment**. Nothing is deployed by this PR and production configuration is unchanged at runtime.

## Preview isolation
- Worker name: `finance-operations-api-preview`
- D1 binding: `finance-operations-preview-db`
- D1 ID: placeholder until a new, empty preview database is created
- OAuth client: separate preview client ID/secret recommended
- Redirect URI: exact preview Worker callback URL
- App origin: `https://regtechnexusai.com`
- Secrets: set independently in preview environment; never commit them

## Dashboard-first setup (no card, no CLI required)
1. In Cloudflare Dashboard, open **Workers & Pages → D1 SQL Database** and create a new database named `finance-operations-preview-db`. Do not reuse production D1.
2. Copy the preview database ID into `cloudflare/wrangler.toml` under `env.preview.d1_databases`.
3. Create a Google Cloud OAuth Web client dedicated to preview. Add the preview Worker callback as an Authorized redirect URI: `https://<preview-worker-host>/auth/google/callback`.
4. Set preview variables in the Worker environment: `GOOGLE_CLIENT_ID`, `OAUTH_REDIRECT_URI`, `APP_ORIGIN`, `ALLOWED_ORIGIN`.
5. Set secrets in the preview environment only: `GOOGLE_CLIENT_SECRET` and `SESSION_SIGNING_KEY` (at least 32 bytes high entropy). Do not put secrets in GitHub.
6. Before deployment, apply `cloudflare/schema.sql` only to the new preview D1 database and seed a test tenant plus one authorized test user in `user_roles`. Use a test Google account, not a production customer.
7. Deploy the preview environment only after configuration review, using Cloudflare Dashboard or Wrangler with `--env preview`. Do not deploy the default production Worker.
8. Confirm cookie/session behavior on the chosen Worker host. The frontend requires a credentialed same-site API host; prefer a custom domain such as `api-preview.regtechnexusai.com` or `api.regtechnexusai.com` mapped to preview. Do not assume `workers.dev` cross-site cookie behavior will work with SameSite=Lax.
9. Set the frontend's `FINANCE_API_BASE` only to the verified preview API host in a preview build/candidate; do not edit production HTML to point at preview.

## Acceptance QA — no production data
- Sign-in redirect, callback, state, nonce, PKCE and verified-email checks
- Unprovisioned account denied
- `/api/me` authenticated and unauthenticated behavior
- Session expiry and logout revocation; CSRF token required
- Origin allow-list/CORS
- Tenant isolation and audit event creation
- Invoice UI: create, payment/outstanding calculation, ageing, collection status, CSV import/export, duplicate prevention
- Mobile layout and browser console errors
- Verify no invoice/customer data is transferred to D1 yet unless explicitly included in this preview test

## Hold gates
- Preview D1 ID configured and separate from production
- Google OAuth preview credentials configured
- Preview Worker host/custom domain configured
- Frontend API base configured for preview only
- Manual browser QA and regression results recorded
- Security review complete

**Production deployment is explicitly out of scope and remains HOLD.**
