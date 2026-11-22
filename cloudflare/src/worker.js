// Finance Operations API — fail-closed preview scaffold.
// OAuth, session, CSRF, tenant-scoped endpoints must be implemented and tested
// before this worker is used for real customer financial data.
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const allowedOrigin = env.FRONTEND_ORIGIN;
    const origin = request.headers.get("Origin");
    if (origin && origin !== allowedOrigin) return new Response("Origin not allowed", { status: 403 });
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: {
        "Access-Control-Allow-Origin": allowedOrigin || "",
        "Access-Control-Allow-Methods": "GET,POST,PUT,DELETE,OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type",
        "Access-Control-Allow-Credentials": "true",
        "Vary": "Origin"
      }});
    }
    const headers = {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...(origin === allowedOrigin ? {
        "Access-Control-Allow-Origin": allowedOrigin,
        "Access-Control-Allow-Credentials": "true",
        "Vary": "Origin"
      } : {})
    };
    if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET || !env.SESSION_SIGNING_SECRET || !env.DB) {
      return new Response(JSON.stringify({error:"Preview API is not configured. Set secrets and D1 binding in Cloudflare."}), {status:503,headers});
    }
    if (url.pathname === "/health" && request.method === "GET") {
      return new Response(JSON.stringify({status:"configured",environment:env.APP_ENV || "unknown"}), {headers});
    }
    return new Response(JSON.stringify({error:"API routes are not enabled. OAuth/session/CSRF/tenant authorization tests are release blockers."}), {status:501,headers});
  }
};
