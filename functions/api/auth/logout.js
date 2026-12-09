import { json, digest, clearCookie, sameOrigin } from "../../_lib/auth.js";

export async function onRequestPost({ request, env }) {
  if (!env.VEXORA_DB) return json({ error: "service_unavailable" }, 503);
  if (!sameOrigin(request)) return json({ error: "origin_not_allowed" }, 403);
  const match = request.headers.get("Cookie")?.match(/__Host-vexora_session=([^;]+)/);
  if (match) {
    const tokenHash = await digest(match[1]);
    await env.VEXORA_DB.prepare("DELETE FROM sessions WHERE token_hash=?").bind(tokenHash).run();
  }
  return json({ ok: true }, 200, { "set-cookie": clearCookie() });
}
