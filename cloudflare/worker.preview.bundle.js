// PREVIEW ONLY: single-file Cloudflare Worker bundle for OAuth preview deployment.
// Source modules: cloudflare/google-auth.js and cloudflare/worker.js
// Keep production Worker, production D1, and production secrets separate.

const enc = new TextEncoder();
const dec = new TextDecoder();
const jwksCache = { keys: null, expiresAt: 0 };

function base64url(bytes) {
  bytes = new Uint8Array(bytes);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}
function fromBase64url(value) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - normalized.length % 4) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, char => char.charCodeAt(0));
}
function decodeJsonPart(part) {
  return JSON.parse(dec.decode(fromBase64url(part)));
}
function cookieValue(request, name) {
  const cookies = request.headers.get("Cookie") || "";
  for (const part of cookies.split(";")) {
    const [key, ...value] = part.trim().split("=");
    if (key === name) return value.join("=");
  }
  return null;
}
function cookie(name, value, maxAge) {
  return `${name}=${value}; Path=/; Max-Age=${maxAge}; Secure; HttpOnly; SameSite=Lax`;
}
function redirect(url, headers = {}) {
  const responseHeaders = new Headers({ location: url, "cache-control": "no-store" });
  for (const [key, value] of Object.entries(headers)) {
    if (Array.isArray(value)) value.forEach(item => responseHeaders.append(key, item));
    else responseHeaders.set(key, value);
  }
  return new Response(null, { status: 302, headers: responseHeaders });
}
function error(status, code) {
  return new Response(JSON.stringify({ error: code }), {
    status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
  });
}
async function hmac(secret, data) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(data)));
}
async function constantTimeEqual(a, b) {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) mismatch |= a[i] ^ b[i];
  return mismatch === 0;
}
export async function signOAuthState(payload, secret) {
  const body = base64url(enc.encode(JSON.stringify(payload)));
  const signature = base64url(await hmac(secret, body));
  return `${body}.${signature}`;
}
export async function verifyOAuthState(value, secret, nowSeconds = Math.floor(Date.now() / 1000)) {
  if (!value || !secret || typeof value !== "string") return null;
  const parts = value.split(".");
  if (parts.length !== 2) return null;
  let payload;
  try {
    const expected = await hmac(secret, parts[0]);
    if (!await constantTimeEqual(expected, fromBase64url(parts[1]))) return null;
    payload = JSON.parse(dec.decode(fromBase64url(parts[0])));
  } catch { return null; }
  if (!Number.isFinite(payload.createdAt) || nowSeconds - payload.createdAt > 600 || nowSeconds < payload.createdAt - 60) return null;
  return payload;
}
export async function startGoogleOAuth(request, env) {
  if (!env.GOOGLE_CLIENT_ID || !(env.SESSION_SIGNING_KEY || env.SESSION_SIGNING_SECRET) || (env.SESSION_SIGNING_KEY || env.SESSION_SIGNING_SECRET).length < 32 || !env.OAUTH_REDIRECT_URI || !env.APP_ORIGIN) return error(503, "OAUTH_CONFIGURATION_MISSING");
  const state = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const nonce = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(48)));
  const challenge = base64url(await crypto.subtle.digest("SHA-256", enc.encode(verifier)));
  const signedState = await signOAuthState({ state, nonce, verifier, createdAt: Math.floor(Date.now() / 1000) }, (env.SESSION_SIGNING_KEY || env.SESSION_SIGNING_SECRET));
  const authUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authUrl.search = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: env.OAUTH_REDIRECT_URI,
    response_type: "code",
    scope: "openid email profile",
    state,
    nonce,
    code_challenge: challenge,
    code_challenge_method: "S256",
    prompt: "select_account"
  }).toString();
  return redirect(authUrl.toString(), { "set-cookie": cookie("finance_oauth_state", signedState, 600) });
}
async function loadGoogleJwks(fetcher = fetch) {
  if (jwksCache.keys && jwksCache.expiresAt > Date.now()) return jwksCache.keys;
  const response = await fetcher("https://www.googleapis.com/oauth2/v3/certs", { headers: { accept: "application/json" } });
  if (!response.ok) throw new Error("GOOGLE_JWKS_FETCH_FAILED");
  const data = await response.json();
  if (!Array.isArray(data.keys) || !data.keys.length) throw new Error("GOOGLE_JWKS_INVALID");
  jwksCache.keys = data.keys;
  jwksCache.expiresAt = Date.now() + 5 * 60 * 1000;
  return data.keys;
}
export async function verifyGoogleIdToken(token, env, expectedNonce, fetcher = fetch, nowSeconds = Math.floor(Date.now() / 1000)) {
  if (typeof token !== "string") throw new Error("ID_TOKEN_MISSING");
  const parts = token.split(".");
  if (parts.length !== 3) throw new Error("ID_TOKEN_MALFORMED");
  const header = decodeJsonPart(parts[0]);
  const claims = decodeJsonPart(parts[1]);
  if (header.alg !== "RS256" || typeof header.kid !== "string") throw new Error("ID_TOKEN_ALGORITHM_REJECTED");
  const issuers = ["https://accounts.google.com", "accounts.google.com"];
  const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!issuers.includes(claims.iss) || !audiences.includes(env.GOOGLE_CLIENT_ID) || claims.nonce !== expectedNonce || typeof claims.sub !== "string" || !claims.sub) throw new Error("ID_TOKEN_CLAIMS_INVALID");
  if (!Number.isFinite(claims.exp) || claims.exp <= nowSeconds || !Number.isFinite(claims.iat) || claims.iat > nowSeconds + 60 || claims.iat >= claims.exp) throw new Error("ID_TOKEN_EXPIRED_OR_INVALID");
  if (claims.email_verified !== true || typeof claims.email !== "string" || !claims.email.trim()) throw new Error("EMAIL_NOT_VERIFIED");
  const keys = await loadGoogleJwks(fetcher);
  const jwk = keys.find(key => key.kid === header.kid && key.kty === "RSA" && (!key.use || key.use === "sig"));
  if (!jwk) throw new Error("GOOGLE_SIGNING_KEY_NOT_FOUND");
  const publicKey = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const valid = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", publicKey, fromBase64url(parts[2]), enc.encode(`${parts[0]}.${parts[1]}`));
  if (!valid) throw new Error("ID_TOKEN_SIGNATURE_INVALID");
  return { email: claims.email.trim().toLowerCase(), subject: claims.sub, name: typeof claims.name === "string" ? claims.name : "" };
}
async function hash(value) {
  return base64url(await crypto.subtle.digest("SHA-256", enc.encode(value)));
}
export async function googleOAuthCallback(request, env, db, fetcher = fetch) {
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET || !(env.SESSION_SIGNING_KEY || env.SESSION_SIGNING_SECRET) || (env.SESSION_SIGNING_KEY || env.SESSION_SIGNING_SECRET).length < 32 || !env.OAUTH_REDIRECT_URI || !env.APP_ORIGIN || !db?.prepare) return error(503, "OAUTH_CONFIGURATION_MISSING");
  const url = new URL(request.url);
  if (url.searchParams.get("error")) return redirect(env.APP_ORIGIN, { "set-cookie": cookie("finance_oauth_state", "", 0) });
  const signedState = cookieValue(request, "finance_oauth_state");
  const statePayload = await verifyOAuthState(signedState, (env.SESSION_SIGNING_KEY || env.SESSION_SIGNING_SECRET));
  const code = url.searchParams.get("code");
  if (!statePayload || !code || url.searchParams.get("state") !== statePayload.state) return error(400, "OAUTH_STATE_INVALID");
  const tokenResponse = await fetcher("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: new URLSearchParams({
      code,
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      redirect_uri: env.OAUTH_REDIRECT_URI,
      grant_type: "authorization_code",
      code_verifier: statePayload.verifier
    })
  });
  if (!tokenResponse.ok) return error(401, "OAUTH_CODE_EXCHANGE_FAILED");
  const tokens = await tokenResponse.json();
  let identity;
  try { identity = await verifyGoogleIdToken(tokens.id_token, env, statePayload.nonce, fetcher); }
  catch { return error(401, "GOOGLE_ID_TOKEN_INVALID"); }
  const roles = await db.prepare("SELECT tenant_id, role FROM user_roles WHERE email = ? AND active = 1").bind(identity.email).all();
  if (!roles.results?.length) return error(403, "USER_NOT_PROVISIONED");
  const sessionId = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const csrfToken = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const idHash = await hash(sessionId);
  await db.prepare("INSERT INTO finance_sessions (id_hash, email, csrf_token, expires_at) VALUES (?, ?, ?, datetime('now', '+8 hours'))").bind(idHash, identity.email, csrfToken).run();
  const sessionCookie = cookie("__Host-finance-session", sessionId, 28800);
  const clearState = cookie("finance_oauth_state", "", 0);
  return redirect(env.APP_ORIGIN, { "set-cookie": [sessionCookie, clearState] });
}
export async function authenticateFinanceSession(request, db) {
  const sessionId = cookieValue(request, "__Host-finance-session");
  if (!sessionId || !db?.prepare) return null;
  const idHash = await hash(sessionId);
  const row = await db.prepare("SELECT email, csrf_token, expires_at FROM finance_sessions WHERE id_hash = ? AND expires_at > datetime('now') LIMIT 1").bind(idHash).first();
  if (!row || !row.email || !row.csrf_token) return null;
  return { email: row.email, csrfToken: row.csrf_token, expiresAt: row.expires_at, sessionHash: idHash };
}
export async function destroyFinanceSession(sessionHash, db) {
  if (!sessionHash) return;
  await db.prepare("DELETE FROM finance_sessions WHERE id_hash = ?").bind(sessionHash).run();
}
export function clearFinanceSessionCookie() {
  return cookie("__Host-finance-session", "", 0);
}
export function verifyCsrf(request, session) {
  return request.headers.get("X-CSRF-Token") === session?.csrfToken;
}


const JSON_HEADERS = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };
function json(body, status = 200, extra = {}) {
  return new Response(JSON.stringify(body), { status, headers: { ...JSON_HEADERS, ...extra } });
}
function allowedOrigins(env) {
  return String(env.ALLOWED_ORIGIN || "https://regtechnexusai.com")
    .split(",").map(origin => origin.trim()).filter(Boolean);
}
function corsHeaders(request, env) {
  const origin = request.headers.get("Origin");
  if (!origin || !allowedOrigins(env).includes(origin)) return {};
  return {
    "access-control-allow-origin": origin,
    "access-control-allow-credentials": "true",
    "access-control-allow-methods": "GET, POST, OPTIONS",
    "access-control-allow-headers": "content-type, x-csrf-token",
    "access-control-max-age": "86400",
    "vary": "Origin"
  };
}
function jsonWithCors(body, status, request, env, extra = {}) {
  return json(body, status, { ...corsHeaders(request, env), ...extra });
}
function sameOriginAllowed(request, env) {
  const origin = request.headers.get("Origin");
  return !origin || allowedOrigins(env).includes(origin);
}
function forbidden() {
  return json({ error: "Origin not allowed" }, 403);
}
async function rolesFor(db, email) {
  return await db.prepare("SELECT tenant_id, role FROM user_roles WHERE email = ? AND active = 1").bind(email).all();
}
async function writeAudit(db, tenantId, email, action, resourceType, resourceId, detail = {}) {
  await db.prepare("INSERT INTO audit_events (tenant_id, actor_email, action, resource_type, resource_id, detail_json) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(tenantId, email, action, resourceType, resourceId || null, JSON.stringify(detail)).run();
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const cors = corsHeaders(request, env);
    if (request.method === "OPTIONS") {
      return sameOriginAllowed(request, env)
        ? new Response(null, { status: 204, headers: cors })
        : forbidden();
    }
    if (request.method === "GET" && url.pathname === "/health") {
      return jsonWithCors({ status: "ok", service: "finance-operations-api", mode: "card-free-oauth-preview" }, 200, request, env);
    }
    if (request.method === "GET" && url.pathname === "/auth/google/start") {
      return startGoogleOAuth(request, env);
    }
    if (request.method === "GET" && url.pathname === "/auth/google/callback") {
      return googleOAuthCallback(request, env, env.DB);
    }
    if (request.method === "POST" && url.pathname === "/auth/logout") {
      if (!sameOriginAllowed(request, env)) return forbidden();
      const session = await authenticateFinanceSession(request, env.DB);
      if (!session) return jsonWithCors({ error: "Authentication required" }, 401, request, env, { "set-cookie": clearFinanceSessionCookie() });
      if (!verifyCsrf(request, session)) return jsonWithCors({ error: "CSRF validation failed" }, 403, request, env);
      await destroyFinanceSession(session.sessionHash, env.DB);
      return jsonWithCors({ status: "logged_out" }, 200, request, env, { "set-cookie": clearFinanceSessionCookie() });
    }
    if (!url.pathname.startsWith("/api/")) return jsonWithCors({ error: "Not found" }, 404, request, env);
    if (!sameOriginAllowed(request, env)) return forbidden();
    const user = await authenticateFinanceSession(request, env.DB);
    if (!user) return jsonWithCors({ error: "Authentication required" }, 401, request, env);
    const assignments = await rolesFor(env.DB, user.email);
    if (!assignments.results?.length) return jsonWithCors({ error: "Access not provisioned" }, 403, request, env);
    if (request.method === "GET" && url.pathname === "/api/me") {
      return jsonWithCors({ email: user.email, tenants: assignments.results, csrfToken: user.csrfToken, sessionExpiresAt: user.expiresAt }, 200, request, env);
    }
    if (request.method === "GET" && url.pathname === "/api/invoices") {
      const tenantId = url.searchParams.get("tenant");
      const assignment = assignments.results.find(a => a.tenant_id === tenantId);
      if (!assignment) return jsonWithCors({ error: "Tenant access denied" }, 403, request, env);
      const rows = await env.DB.prepare("SELECT id, invoice_number, customer, invoice_date, due_date, amount_minor, paid_minor, collection_status, follow_up_date, notes, created_at, updated_at FROM invoices WHERE tenant_id = ? ORDER BY due_date")
        .bind(tenantId).all();
      await writeAudit(env.DB, tenantId, user.email, "read", "invoice_list", null, { count: rows.results.length });
      return jsonWithCors({ invoices: rows.results }, 200, request, env);
    }
    return jsonWithCors({ error: "Not found" }, 404, request, env);
  }
};
