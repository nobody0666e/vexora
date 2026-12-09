import { json, currentUser, sameOrigin, body, rateLimit } from "../../_lib/auth.js";

export async function onRequestGet({ request, env }) {
  if (!env.VEXORA_DB) return json({ error: "service_unavailable" }, 503);
  try {
    const url = new URL(request.url);
    const rawLimit = Number(url.searchParams.get("limit") || 20);
    const limit = Number.isInteger(rawLimit) ? Math.min(50, Math.max(1, rawLimit)) : 20;
    const before = url.searchParams.get("before");
    const beforeId = url.searchParams.get("beforeId");
    if ((before && !Number.isFinite(Date.parse(before))) || (before && !beforeId)) {
      return json({ error: "invalid_cursor" }, 400);
    }
    const user = await currentUser(request, env.VEXORA_DB);
    const clauses = ["(p.visibility = 'public' OR p.author_id = ?)"];
    const values = [user?.user_id || ""];
    if (user) {
      clauses[0] = "(p.visibility = 'public' OR p.author_id = ? OR (p.visibility = 'followers' AND EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.followed_id = p.author_id)))";
      values.push(user.user_id);
    }
    if (before) {
      clauses.push("(p.created_at < ? OR (p.created_at = ? AND p.id < ?))");
      values.push(before, before, beforeId);
    }
    values.push(limit + 1);
    const result = await env.VEXORA_DB.prepare(`
      SELECT p.id, p.body, p.visibility, p.created_at,
        pr.user_id AS author_id, pr.username, pr.display_name, pr.avatar_url,
        (SELECT COUNT(*) FROM post_likes l WHERE l.post_id = p.id) AS like_count,
        (SELECT COUNT(*) FROM comments c WHERE c.post_id = p.id) AS comment_count,
        CASE WHEN ? <> '' AND EXISTS (
          SELECT 1 FROM post_likes mine WHERE mine.post_id = p.id AND mine.user_id = ?
        ) THEN 1 ELSE 0 END AS liked_by_me
      FROM posts p JOIN profiles pr ON pr.user_id = p.author_id
      WHERE ${clauses.join(" AND ")}
      ORDER BY p.created_at DESC, p.id DESC
      LIMIT ?
    `).bind(user?.user_id || "", user?.user_id || "", ...values).all();
    const rows = result.results || [];
    const hasMore = rows.length > limit;
    const posts = rows.slice(0, limit).map(row => ({
      id: row.id,
      body: row.body,
      visibility: row.visibility,
      createdAt: row.created_at,
      author: { id: row.author_id, username: row.username, displayName: row.display_name, avatarUrl: row.avatar_url },
      likeCount: row.like_count,
      commentCount: row.comment_count,
      likedByMe: Boolean(row.liked_by_me)
    }));
    const last = posts[posts.length - 1];
    return json({
      posts,
      nextCursor: hasMore && last ? { before: last.createdAt, beforeId: last.id } : null
    });
  } catch {
    return json({ error: "feed_unavailable" }, 500);
  }
}

export async function onRequestPost({ request, env }) {
  if (!env.VEXORA_DB) return json({ error: "service_unavailable" }, 503);
  if (!sameOrigin(request)) return json({ error: "origin_not_allowed" }, 403);
  const user = await currentUser(request, env.VEXORA_DB);
  if (!user) return json({ error: "authentication_required" }, 401);
  if (!(await rateLimit(env.VEXORA_DB, "post:" + user.user_id, 10, 3600))) {
    return json({ error: "rate_limited" }, 429);
  }
  const input = await body(request);
  if (!input || typeof input.body !== "string") return json({ error: "invalid_request" }, 400);
  const content = input.body.trim();
  const visibility = input.visibility || "public";
  if (content.length < 1 || content.length > 5000) return json({ error: "post_length_invalid" }, 400);
  if (!["public", "followers"].includes(visibility)) return json({ error: "visibility_invalid" }, 400);
  const id = crypto.randomUUID();
  try {
    await env.VEXORA_DB.prepare(
      "INSERT INTO posts (id, author_id, body, visibility) VALUES (?, ?, ?, ?)"
    ).bind(id, user.user_id, content, visibility).run();
    const row = await env.VEXORA_DB.prepare(
      "SELECT created_at FROM posts WHERE id = ?"
    ).bind(id).first();
    return json({
      ok: true,
      post: {
        id, body: content, visibility, createdAt: row?.created_at || new Date().toISOString(),
        author: { id: user.user_id, username: user.username, displayName: user.display_name, avatarUrl: user.avatar_url },
        likeCount: 0, commentCount: 0, likedByMe: false
      }
    }, 201);
  } catch {
    return json({ error: "post_create_failed" }, 500);
  }
}
