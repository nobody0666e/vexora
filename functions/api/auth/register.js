import { ITERATIONS, b64, json, derive, sameOrigin, body, createSession, cookie, rateLimit } from "../../_lib/auth.js";

export async function onRequestPost({ request, env }) {
  if (!env.VEXORA_DB) return json({ error: "service_unavailable" }, 503);
  if (!sameOrigin(request)) return json({ error: "origin_not_allowed" }, 403);
  const input = await body(request);
  if (!input) return json({ error: "invalid_request" }, 400);

  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  if (!(await rateLimit(env.VEXORA_DB, "register:" + ip, 5, 86400))) return json({ error: "rate_limited" }, 429);
  const username = String(input.username || "").trim().toLowerCase();
  const displayName = String(input.displayName || username).trim();
  const password = String(input.password || "");
  if (!/^[a-z0-9_]{3,24}$/.test(username)) return json({ error: "username_invalid", message: "Username must be 3-24 characters: a-z, 0-9 or underscore." }, 400);
  if (displayName.length < 1 || displayName.length > 40) return json({ error: "display_name_invalid" }, 400);
  if (password.length < 12 || password.length > 128) return json({ error: "password_invalid", message: "Password must be 12-128 characters." }, 400);

  const exists = await env.VEXORA_DB.prepare("SELECT user_id FROM profiles WHERE username=?").bind(username).first();
  if (exists) return json({ error: "username_unavailable" }, 409);

  const userId = crypto.randomUUID();
  const saltBytes = new Uint8Array(16); crypto.getRandomValues(saltBytes);
  const salt = b64(saltBytes);
  const passwordHash = await derive(password, salt, ITERATIONS);

  try {
    await env.VEXORA_DB.batch([
      env.VEXORA_DB.prepare("INSERT INTO profiles (user_id,username,display_name) VALUES (?,?,?)").bind(userId,username,displayName),
      env.VEXORA_DB.prepare("INSERT INTO user_credentials (user_id,password_hash,password_salt,password_iterations) VALUES (?,?,?,?)").bind(userId,passwordHash,salt,ITERATIONS)
    ]);
    const token = await createSession(env.VEXORA_DB,userId);
    return json({ ok: true, user: { id: userId, username, displayName } }, 201, { "set-cookie": cookie(token, 604800) });
  } catch {
    return json({ error: "registration_failed" }, 500);
  }
}
