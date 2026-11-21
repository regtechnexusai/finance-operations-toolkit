import { startGoogleOAuth, googleOAuthCallback, authenticateFinanceSession, destroyFinanceSession, clearFinanceSessionCookie, verifyCsrf } from "./google-auth.js";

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
