# Preview OAuth Worker Deployment

This file is for the isolated preview Worker only: `finance-operations-api-preview`.

## Bundle

Use `cloudflare/worker.preview.bundle.js` in the Cloudflare editor for the preview Worker. It is a single-file bundle of `google-auth.js` and `worker.js`, so it avoids import-resolution issues in the dashboard editor.

## Preview secrets and variables

Set these under the **Previews** environment for the preview Worker, where supported, or on the separately named preview Worker only:

- Secret `GOOGLE_CLIENT_ID`
- Secret `GOOGLE_CLIENT_SECRET`
- Secret `SESSION_SIGNING_KEY` or `SESSION_SIGNING_SECRET` (minimum 32 characters; use a strong random value; code supports either name)
- Variable `OAUTH_REDIRECT_URI`: `https://api-preview.regtechnexusai.com/auth/google/callback`
- Variable `APP_ORIGIN`: `https://finance-preview.regtechnexusai.com`
- Variable `ALLOWED_ORIGIN`: `https://finance-preview.regtechnexusai.com`

D1 binding must be named `DB` and point only to `finance-operations-preview-db`.

## Verification after deployment

1. `GET /health` should return status `ok`.
2. `GET /auth/google/start` should return a 302 redirect to accounts.google.com.
3. The callback URL must match exactly in Google OAuth Client settings.
4. OAuth callback and session flow must be tested end-to-end before use.
5. Never set preview secrets or preview D1 bindings on production resources.

Do not treat this as production-ready. It remains an expert-review preview.
