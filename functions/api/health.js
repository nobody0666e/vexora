export async function onRequestGet({ env }) {
  const headers = {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store"
  };

  if (!env.VEXORA_DB) {
    return new Response(JSON.stringify({
      ok: false,
      service: "vexora-api",
      database: "not_configured"
    }), { status: 503, headers });
  }

  try {
    const result = await env.VEXORA_DB.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('profiles','posts','comments','follows','post_likes', 'media','user_credentials','sessions','auth_rate_limits') ORDER BY name"
    ).all();

    const tables = (result.results || []).map((row) => row.name);
    const required = ["auth_rate_limits", "comments", "follows", "media", "post_likes", "posts", "profiles", "sessions", "user_credentials"];
    const ready = required.every((name) => tables.includes(name));

    return new Response(JSON.stringify({
      ok: ready,
      service: "vexora-api",
      database: ready ? "connected" : "schema_pending",
      mediaStorage: env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET ? "connected" : "needs_cloudinary_setup",
      tables
    }), { status: ready ? 200 : 503, headers });
  } catch {
    return new Response(JSON.stringify({
      ok: false,
      service: "vexora-api",
      database: "unavailable"
    }), { status: 503, headers });
  }
}
