# Card-free authentication plan — Finance Operations Toolkit

## Objective
Keep the Finance Operations Toolkit deployment on free-tier services and avoid adding a payment-card authorization during Cloudflare Zero Trust onboarding.

## Proposed architecture (not yet deployed)
- Static frontend: existing GitHub Pages candidate.
- API: Cloudflare Worker on Workers Free, subject to current limits.
- Database: Cloudflare D1 on its Free plan, subject to current limits.
- Authentication alternative: Google OAuth 2.0/OpenID Connect implemented server-side in the Worker. OAuth client configuration is user-owned in Google Cloud Console; client secret stored as a Worker secret and never committed.
- Authorization: Worker validates OIDC ID token signature, issuer, audience, expiry, nonce/state and email verification; then checks allow-listed email/tenant/role in D1.
- Session: secure, HttpOnly, SameSite cookie with bounded expiry and CSRF protections; no bearer token stored in localStorage.
- Tenant isolation: every query includes tenant ID from server-side role assignment, not an untrusted client claim alone.

## Important constraints
- This route avoids the Cloudflare Zero Trust onboarding flow currently requesting card details; it does not guarantee all setup or future usage will remain free.
- Cloudflare Access scaffold remains as an optional gateway path but is not the selected card-free route.
- Do not load real financial records until security tests, backup/restore, and review are complete.
- The static app is still browser-local and is not connected to Worker/D1. Authentication/API integration remains an implementation and deployment gate.

## Setup sequence
1. Create a Google OAuth client in Google Cloud Console for a Web application; configure the exact Worker callback URL after Worker deployment.
2. Store OAuth client ID as a Worker variable and client secret using Worker secrets. Never commit secrets.
3. Implement OAuth start/callback/logout routes with PKCE, state, nonce, token exchange and ID-token verification.
4. Add session-cookie middleware, CSRF protection, and allow-list/role lookup.
5. Deploy Worker and D1 schema using free-tier resources.
6. Integrate frontend login/logout and API requests; authenticated pilot mode must not depend on browser-local records.
7. Test unauthenticated access, invalid token, unverified email, unauthorized email, role restrictions, CSRF, session expiry, and cross-tenant isolation.
8. Confirm usage limits and billing settings in Cloudflare dashboard before launch.

## Status
Design decision and checklist only. OAuth/session code is not implemented, Cloudflare resources have not been provisioned, and login is not active.
