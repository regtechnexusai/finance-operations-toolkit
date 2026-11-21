// Finance Operations Toolkit API starter.
// Protected routes require a Cloudflare Access JWT. Configure Access in the dashboard;
// never accept a client-supplied email or role as identity.
const jwksCache = new Map();

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
  });
}
function b64urlToBytes(value) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - normalized.length % 4) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, c => c.charCodeAt(0));
}
function decodeJsonPart(part) {
  return JSON.parse(new TextDecoder().decode(b64urlToBytes(part)));
}
async function getJwks(teamDomain) {
  const url = `https://${teamDomain}/cdn-cgi/access/certs`;
  const cached = jwksCache.get(url);
  if (cached && cached.expires > Date.now()) return cached.keys;
  const res = await fetch(url, { headers: { accept: "application/json" } });
  if (!res.ok) throw new Error("Unable to retrieve Access signing keys");
  const data = await res.json();
  jwksCache.set(url, { keys: data.keys, expires: Date.now() + 5 * 60 * 1000 });
  return data.keys;
}
async function verifyAccessJWT(token, env) {
  const parts = token.split(".");
  if (parts.length !== 3) throw new Error("Malformed token");
  const header = decodeJsonPart(parts[0]);
  const payload = decodeJsonPart(parts[1]);
  if (header.alg !== "RS256" || !header.kid) throw new Error("Unsupported token");
  const team = String(env.ACCESS_TEAM_DOMAIN || "").replace(/^https?:\/\//, "").replace(/\/$/, "");
  const expectedIssuer = `https://${team}`;
  if (!team || team.startsWith("REPLACE_")) throw new Error("Access configuration incomplete");
  if (payload.iss !== expectedIssuer || !Array.isArray(payload.aud) || !payload.aud.includes(env.ACCESS_AUD)) throw new Error("Invalid issuer or audience");
  if (!payload.exp || payload.exp <= Math.floor(Date.now() / 1000)) throw new Error("Expired token");
  const keys = await getJwks(team);
  const jwk = keys.find(k => k.kid === header.kid);
  if (!jwk) throw new Error("Unknown signing key");
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const signature = b64urlToBytes(parts[2]);
  const signed = new TextEncoder().encode(parts[0] + "." + parts[1]);
  const valid = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, signature, signed);
  if (!valid) throw new Error("Invalid signature");
  const email = String(payload.email || "").trim().toLowerCase();
  if (!email) throw new Error("Token has no email claim");
  return { email };
}
async function authenticate(request, env) {
  const token = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!token) return null;
  try { return await verifyAccessJWT(token, env); } catch { return null; }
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
    if (request.method === "GET" && url.pathname === "/health") return json({ status: "ok", service: "finance-operations-api", mode: "scaffold" });
    if (!url.pathname.startsWith("/api/")) return json({ error: "Not found" }, 404);
    const user = await authenticate(request, env);
    if (!user) return json({ error: "Authentication required" }, 401);
    const assignments = await rolesFor(env.DB, user.email);
    if (!assignments.results?.length) return json({ error: "Access not provisioned" }, 403);
    if (request.method === "GET" && url.pathname === "/api/me") return json({ email: user.email, tenants: assignments.results });
    if (request.method === "GET" && url.pathname === "/api/invoices") {
      const tenantId = url.searchParams.get("tenant");
      const assignment = assignments.results.find(a => a.tenant_id === tenantId);
      if (!assignment) return json({ error: "Tenant access denied" }, 403);
      const rows = await env.DB.prepare("SELECT id, invoice_number, customer, invoice_date, due_date, amount_minor, paid_minor, collection_status, follow_up_date, notes, created_at, updated_at FROM invoices WHERE tenant_id = ? ORDER BY due_date")
        .bind(tenantId).all();
      await writeAudit(env.DB, tenantId, user.email, "read", "invoice_list", null, { count: rows.results.length });
      return json({ invoices: rows.results });
    }
    return json({ error: "Not found" }, 404);
  }
};
