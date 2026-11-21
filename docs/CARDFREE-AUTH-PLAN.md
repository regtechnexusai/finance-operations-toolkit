# Card-free authentication — Finance Operations Toolkit

## Decision
Use a Google OpenID Connect authorization-code flow with PKCE and server-side sessions as the card-free authentication candidate. Cloudflare Zero Trust/Access onboarding is not required for this route. This does **not** guarantee that all Cloudflare services or future usage remain free.

## Implemented on branch `cardfree-google-oauth-auth-phase1`
- `/auth/google/start`: redirects to Google with state, nonce and PKCE S256.
- `/auth/google/callback`: validates state, exchanges code, verifies Google ID-token signature and claims, requires a verified email, then checks active email-to-tenant role assignments before session creation.
- Sessions: random opaque cookie ID; SHA-256 hash only stored in D1; eight-hour expiry; HttpOnly, Secure, SameSite=Lax, host-only cookie.
- `/api/me`: exposes provisioned tenant assignments and a CSRF token for the session.
- `/auth/logout`: POST-only; requires session and CSRF header; revokes the server-side session.
- API routes: require session; invoice reads are tenant-scoped to active server-side role assignments.
- CORS: exact origin allow-list; credentials allowed only for listed origins.
- Secrets: `GOOGLE_CLIENT_SECRET` and `SESSION_SIGNING_KEY` are Worker secrets, never repository files.
- D1: adds hashed server-side session table. Existing invoice, role and audit tables are retained.

## Required configuration (not yet set)
1. Create a Google OAuth Web client in Google Cloud Console.
2. Set `GOOGLE_CLIENT_ID` as a Worker variable.
3. Set `APP_ORIGIN=https://regtechnexusai.com` (the existing front-end origin); callback success redirects there. Use a Worker hostname on the same site (prefer a custom `api.regtechnexusai.com` domain) so the host-only Secure session cookie can be sent by credentialed same-site requests.
4. Set the exact callback URI `https://<worker-host>/auth/google/callback` as `OAUTH_REDIRECT_URI` and add it to the Google client allow-list.
5. Set Worker secret `GOOGLE_CLIENT_SECRET`.
6. Generate a high-entropy random `SESSION_SIGNING_KEY` of at least 32 bytes and set it as a Worker secret.
7. Confirm the app origin(s) in `ALLOWED_ORIGIN`.
8. Apply the D1 schema only to the **new/empty preview database**. Do not run migrations against production data.

## Frontend integration is still pending
The current static MVP uses browser-local storage. This branch adds Worker authentication endpoints and protects the API scaffold, but it does not change the static UI, migrate local records, or implement authenticated invoice write endpoints. A login UI and frontend/API integration must be completed and tested before pilot use.

## Security/acceptance gates
- Verify Google ID-token signature, issuer, audience, expiry, nonce, and `email_verified`.
- Reject missing, malformed, invalid-state, replayed/expired state, bad PKCE exchange, and unverified identities.
- Deny valid identities not explicitly provisioned in D1.
- Confirm session cookie flags and session expiry/revocation.
- Require CSRF token for state-changing routes (logout is currently the only POST route).
- Test cross-tenant invoice access, no-session access, CORS origins, and audit writes.
- Do not store or import real financial/customer data during preview testing.
- No deployment or production changes from this branch. Preview and security QA must pass first.
