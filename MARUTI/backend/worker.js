/**
 * KRISHAN private AI gateway — staging only.
 * Bind Cloudflare Workers AI as AI in wrangler.toml and set OWNER_USER_ID.
 * Supabase access tokens are verified against the project's JWKS endpoint.
 * No provider secret is shipped in the Android application.
 */
const SYSTEM = `You are KRISHAN, the owner's private Hindi/English AI assistant.
Be clear and helpful. You may explain and plan website or Android actions.
This chat endpoint is read-only: never claim to have changed a website, device,
order, payment, repository, or deployment. Never request passwords, OTPs, API
keys, or payment credentials. Sensitive or production actions require explicit
owner approval through a separate audited action service.`;

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
  });
}

async function verifySupabaseJwt(token, env) {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  let header, payload;
  try {
    header = JSON.parse(atob(parts[0].replace(/-/g, "+").replace(/_/g, "/")));
    payload = JSON.parse(atob(parts[1].replace(/-/g, "+").replace(/_/g, "/")));
  } catch { return null; }
  if (header.alg !== "RS256" || !header.kid || payload.iss !== env.SUPABASE_URL.replace(/\/$/, "") + "/auth/v1" ||
      payload.aud !== "authenticated" || !payload.sub || !payload.exp || payload.exp <= Date.now() / 1000) return null;
  const response = await fetch(env.SUPABASE_URL.replace(/\/$/, "") + "/auth/v1/.well-known/jwks.json");
  if (!response.ok) return null;
  const jwks = await response.json();
  const jwk = (jwks.keys || []).find(k => k.kid === header.kid);
  if (!jwk) return null;
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const signature = Uint8Array.from(atob(parts[2].replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
  const data = new TextEncoder().encode(parts[0] + "." + parts[1]);
  const valid = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, signature, data);
  return valid ? payload : null;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: {
      "access-control-allow-origin": "https://keycase.store",
      "access-control-allow-methods": "POST, OPTIONS",
      "access-control-allow-headers": "authorization, content-type",
      "access-control-max-age": "600"
    }});
    if (url.pathname !== "/v1/chat" || request.method !== "POST") return json({ error: "not_found" }, 404);
    if (!env.SUPABASE_URL || !env.OWNER_USER_ID || !env.AI) return json({ error: "gateway_not_configured" }, 503);
    const auth = request.headers.get("authorization") || "";
    if (!auth.startsWith("Bearer ")) return json({ error: "unauthorized" }, 401);
    let claims;
    try { claims = await verifySupabaseJwt(auth.slice(7), env); } catch { claims = null; }
    if (!claims) return json({ error: "invalid_session" }, 401);
    if (claims.sub !== env.OWNER_USER_ID) return json({ error: "owner_only" }, 403);
    let body;
    try { body = await request.json(); } catch { return json({ error: "invalid_json" }, 400); }
    if (!Array.isArray(body.messages) || body.messages.length < 1 || body.messages.length > 12) return json({ error: "invalid_messages" }, 400);
    const messages = body.messages.map(m => ({
      role: m.role === "assistant" ? "assistant" : "user",
      content: String(m.content || "").slice(0, 4000)
    }));
    if (messages.some(m => !m.content.trim())) return json({ error: "empty_message" }, 400);
    try {
      const result = await env.AI.run("@cf/meta/llama-3.3-70b-instruct-fp8-fast", {
        messages: [{ role: "system", content: SYSTEM }, ...messages],
        max_tokens: 700
      });
      return json({ reply: String(result.response || "अभी जवाब तैयार नहीं हो पाया।") });
    } catch {
      return json({ error: "ai_unavailable" }, 502);
    }
  }
};
