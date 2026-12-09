import { json, currentUser, sameOrigin, body, rateLimit } from "../../../_lib/auth.js";

async function readablePost(db, postId, userId) {
  return db.prepare(`
    SELECT p.id, p.author_id, p.visibility
    FROM posts p
    WHERE p.id = ? AND (
      p.visibility = 'public' OR p.author_id = ? OR (
        p.visibility = 'followers' AND ? <> '' AND EXISTS (
          SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.followed_id = p.author_id
        )
      )
    )
  `).bind(postId, userId || "", userId || "", userId || "").first();
}

export async function onRequestGet({ request, env, params }) {
  if (!env.VEXORA_DB) return json({ error: "service_unavailable" }, 503);
  const postId = String(params?.id || "");
  if (!/^[0-9a-f-]{36}$/i.test(postId)) return json({ error: "post_not_found" }, 404);
  const user = await currentUser(request, env.VEXORA_DB);
  const post = await readablePost(env.VEXORA_DB, postId, user?.user_id);
  if (!post) return json({ error: "post_not_found" }, 404);
  const rawLimit = Number(new URL(request.url).searchParams.get("limit") || 50);
  const limit = Number.isInteger(rawLimit) ? Math.min(100, Math.max(1, rawLimit)) : 50;
  const result = await env.VEXORA_DB.prepare(`
    SELECT c.id, c.body, c.created_at, p.user_id AS author_id,
      p.username, p.display_name, p.avatar_url
    FROM comments c JOIN profiles p ON p.user_id = c.author_id
    WHERE c.post_id = ?
    ORDER BY c.created_at ASC, c.id ASC
    LIMIT ?
  `).bind(postId, limit).all();
  return json({ comments: (result.results || []).map(row => ({
    id: row.id,
    body: row.body,
    createdAt: row.created_at,
    author: { id: row.author_id, username: row.username, displayName: row.display_name, avatarUrl: row.avatar_url }
  })) });
}

export async function onRequestPost({ request, env, params }) {
  if (!env.VEXORA_DB) return json({ error: "service_unavailable" }, 503);
  if (!sameOrigin(request)) return json({ error: "origin_not_allowed" }, 403);
  const user = await currentUser(request, env.VEXORA_DB);
  if (!user) return json({ error: "authentication_required" }, 401);
  const postId = String(params?.id || "");
  if (!/^[0-9a-f-]{36}$/i.test(postId)) return json({ error: "post_not_found" }, 404);
  if (!(await rateLimit(env.VEXORA_DB, "comment:" + user.user_id, 30, 3600))) {
    return json({ error: "rate_limited" }, 429);
  }
  const post = await readablePost(env.VEXORA_DB, postId, user.user_id);
  if (!post) return json({ error: "post_not_found" }, 404);
  const input = await body(request);
  if (!input || typeof input.body !== "string") return json({ error: "invalid_request" }, 400);
  const content = input.body.trim();
  if (content.length < 1 || content.length > 2000) return json({ error: "comment_length_invalid" }, 400);
  const id = crypto.randomUUID();
  try {
    await env.VEXORA_DB.prepare(
      "INSERT INTO comments (id,post_id,author_id,body) VALUES (?,?,?,?)"
    ).bind(id, postId, user.user_id, content).run();
    const row = await env.VEXORA_DB.prepare("SELECT created_at FROM comments WHERE id = ?").bind(id).first();
    return json({
      ok: true,
      comment: {
        id, body: content, createdAt: row?.created_at || new Date().toISOString(),
        author: { id: user.user_id, username: user.username, displayName: user.display_name, avatarUrl: user.avatar_url }
      }
    }, 201);
  } catch {
    return json({ error: "comment_create_failed" }, 500);
  }
}
