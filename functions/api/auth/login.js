import { json, derive, sameOrigin, body, createSession, cookie, rateLimit, clearRateLimit } from "../../_lib/auth.js";

export async function onRequestPost({ request, env }) {
  if (!env.VEXORA_DB) return json({ error: "service_unavailable" }, 503);
  if (!sameOrigin(request)) return json({ error: "origin_not_allowed" }, 403);
  const input = await body(request);
  if (!input) return json({ error: "invalid_request" }, 400);

  const username = String(input.username || "").trim().toLowerCase();
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const rateKey = "login:" + ip + ":" + username;
  if (!(await rateLimit(env.VEXORA_DB, rateKey, 8, 900))) return json({ error: "rate_limited" }, 429);
  const password = String(input.password || "");
  if (!/^[a-z0-9_]{3,24}$/.test(username) || password.length > 128) return json({ error: "invalid_credentials" }, 401);

  const row = await env.VEXORA_DB.prepare(
    "SELECT p.user_id,p.username,p.display_name,c.password_hash,c.password_salt,c.password_iterations FROM profiles p JOIN user_credentials c ON c.user_id=p.user_id WHERE p.username=?"
  ).bind(username).first();
  if (!row) return json({ error: "invalid_credentials" }, 401);

  const candidate = await derive(password,row.password_salt,row.password_iterations);
  if (candidate !== row.password_hash) return json({ error: "invalid_credentials" }, 401);

  await clearRateLimit(env.VEXORA_DB, rateKey);
  const token = await createSession(env.VEXORA_DB,row.user_id);
  return json({ ok: true, user: { id: row.user_id, username: row.username, displayName: row.display_name } }, 200, { "set-cookie": cookie(token,604800) });
}
