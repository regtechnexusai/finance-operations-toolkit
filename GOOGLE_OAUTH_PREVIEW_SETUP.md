# Google OAuth + Cloudflare Preview Setup

This guide activates the preview authentication/API path on the `rebuild/google-login-cloudflare` branch. It is not a production approval. Keep the preview D1 database separate from production and do not use real customer/bank data until security and functional testing is complete.

## 1. Preview hosts currently expected by the code

- Frontend origin: `https://finance-preview.regtechnexusai.com`
- Worker API: `https://api-preview.regtechnexusai.com`
- Google OAuth callback: `https://api-preview.regtechnexusai.com/auth/google/callback`

These hostnames are configuration expectations, not confirmation that DNS, Pages, or Worker deployments are live.

## 2. Google Cloud OAuth client

1. Open Google Cloud Console → APIs & Services → Credentials.
2. Create an OAuth client ID → Web application.
3. Authorized JavaScript origin: `https://finance-preview.regtechnexusai.com`
4. Authorized redirect URI: `https://api-preview.regtechnexusai.com/auth/google/callback`
5. Keep the OAuth client secret private. Do not commit it or paste it into ChatGPT.
6. Configure the consent screen and test-user restrictions appropriate to the preview.

## 3. Cloudflare preview D1

1. Create a D1 database named `finance-operations-preview-db`.
2. Copy the database ID into `cloudflare/wrangler.toml`, replacing the placeholder.
3. Apply migrations from the `cloudflare/migrations` folder to the preview database.
4. Verify both tables and the unique invoice index exist before deployment.

## 4. Worker secrets

Set the following secrets for the preview Worker (using Cloudflare dashboard or Wrangler secrets; never store secret values in repository files):

- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`
- `SESSION_SIGNING_SECRET` — generate a high-entropy random secret (at least 32 bytes)

The Worker also needs the D1 binding `DB` and non-secret vars defined in wrangler.toml.

## 5. DNS and Worker deployment

1. Create/verify DNS for `api-preview.regtechnexusai.com` and connect it to the preview Worker.
2. Ensure the Worker has HTTPS and is reachable.
3. Ensure the frontend preview is served from the exact origin in `FRONTEND_ORIGIN`; change the config and Google OAuth origin/redirect entries together if the actual origin differs.
4. Deploy only the preview Worker, not production.
5. Test `GET /health` and `GET /api/me` (the latter should return 401 when signed out).

## 6. Functional/security test gate

- Google sign-in, callback, state mismatch rejection, PKCE, and verified-email claim.
- Session cookie flags: HttpOnly, Secure, SameSite=Lax, Path=/.
- Sign-out revokes the session.
- API requires authentication and CSRF for mutations.
- User A cannot read/update/delete User B's invoice.
- Duplicate invoice number rejected within one user's workspace.
- Demo remains available when the API host is unavailable; demo data remains browser-local.
- Test add/edit/delete, CSV import/export, ageing, collections and KPI calculations.
- Run the repository's release scripts and review all failures.

Do not merge into `main` or label the workspace production-ready until all tests above are documented as passed, deployment configuration is verified, and an independent security review has been completed.
