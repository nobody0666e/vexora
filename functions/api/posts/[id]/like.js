import { json, currentUser, sameOrigin, rateLimit } from "../../../_lib/auth.js";

async function updateLike({ request, env, params }, liked) {
  if (!env.VEXORA_DB) return json({ error: "service_unavailable" }, 503);
  if (!sameOrigin(request)) return json({ error: "origin_not_allowed" }, 403);
  const user = await currentUser(request, env.VEXORA_DB);
  if (!user) return json({ error: "authentication_required" }, 401);
  const postId = String(params?.id || "");
  if (!/^[0-9a-f-]{36}$/i.test(postId)) return json({ error: "post_not_found" }, 404);
  if (!(await rateLimit(env.VEXORA_DB, "like:" + user.user_id, 60, 3600))) {
    return json({ error: "rate_limited" }, 429);
  }
  const post = await env.VEXORA_DB.prepare("SELECT id FROM posts WHERE id = ?").bind(postId).first();
  if (!post) return json({ error: "post_not_found" }, 404);
  if (liked) {
    await env.VEXORA_DB.prepare("INSERT OR IGNORE INTO post_likes (post_id,user_id) VALUES (?,?)").bind(postId, user.user_id).run();
  } else {
    await env.VEXORA_DB.prepare("DELETE FROM post_likes WHERE post_id = ? AND user_id = ?").bind(postId, user.user_id).run();
  }
  const row = await env.VEXORA_DB.prepare("SELECT COUNT(*) AS count FROM post_likes WHERE post_id = ?").bind(postId).first();
  return json({ ok: true, liked, likeCount: row?.count || 0 });
}

export async function onRequestPost(context) {
  return updateLike(context, true);
}

export async function onRequestDelete(context) {
  return updateLike(context, false);
}
