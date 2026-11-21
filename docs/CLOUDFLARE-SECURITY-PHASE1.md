# Cloudflare Zero-Cost Security Phase 1

## Scope
This branch adds a starter Cloudflare Workers API, D1 schema, and setup instructions. It does not connect the current browser-only app, create cloud resources, migrate financial data, or enable authentication until dashboard configuration is completed.

## Components
- Static frontend remains hosted by GitHub Pages.
- Cloudflare Worker provides protected API endpoints.
- Cloudflare Access is intended as the identity gateway (email OTP or configured IdP).
- D1 is the structured data store.
- Turnstile is optional bot mitigation for any public form; it is not authentication.

## Setup checklist
1. In Cloudflare dashboard, create a Workers & Pages project for `finance-operations-api`.
2. Create a D1 database named `finance-operations-db`; copy its database ID into `wrangler.toml`.
3. Apply `schema.sql` to the new D1 database. Do not import live data at this stage.
4. Create a Cloudflare Access self-hosted application for the Worker API. Restrict it to the intended email identities/IdP and enable MFA where available.
5. Configure Access JWT validation variables: `ACCESS_TEAM_DOMAIN` and `ACCESS_AUD` in Worker settings. Use the exact team domain and audience tag from Access; do not put secrets in source.
6. Deploy Worker using Wrangler or the dashboard.
7. Verify `GET /health` returns the scaffold health status.
8. Verify `GET /api/me` returns 401 without Access JWT, 403 for authenticated but unprovisioned users, and profile/tenant assignment only for provisioned users.
9. Verify tenant-scoped invoice access; test with at least two tenants and confirm no cross-tenant data leakage.
10. Review logs and backups; record the test evidence before any pilot.

## Data model
- `tenants`: organizational boundaries.
- `user_roles`: allow-listed email/tenant/role assignments.
- `invoices`: monetary amounts stored in integer minor units to avoid floating point currency errors.
- `audit_events`: initial API read events.

## Limitations / gates
- No write endpoints are implemented in this scaffold.
- No real financial data should be loaded.
- Role permission matrix and administrative provisioning are not yet implemented.
- Cloudflare Access integration is not active until configured and deployed.
- This scaffold is not production-ready, independently tested, or approved for regulated banking use.
- Validate JWT configuration against the current Cloudflare Access documentation before deployment; do not use placeholder configuration values.
- Production release requires threat modeling, authorization tests, backup/restore validation, security review, and controlled pilot approval.
