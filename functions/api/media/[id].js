import { json, currentUser } from "../../_lib/auth.js";

export async function onRequestGet({ request, env, params }) {
  if (!env.VEXORA_DB || !env.MEDIA_BUCKET) return json({ error:"media_storage_unavailable" },503);
  const id=String(params?.id||"");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error:"not_found" },404);
  const media=await env.VEXORA_DB.prepare(
    "SELECT id,owner_id,post_id,object_key,mime_type FROM media WHERE id=?"
  ).bind(id).first();
  if (!media) return json({error:"not_found"},404);
  const user=await currentUser(request,env.VEXORA_DB);
  if (media.post_id) {
    const post=await env.VEXORA_DB.prepare(`
      SELECT p.id FROM posts p WHERE p.id=? AND (
        p.visibility='public' OR p.author_id=? OR (
          p.visibility='followers' AND ?<>'' AND EXISTS (
            SELECT 1 FROM follows f WHERE f.follower_id=? AND f.followed_id=p.author_id
          )
        )
      )
    `).bind(media.post_id,user?.user_id||"",user?.user_id||"",user?.user_id||"").first();
    if (!post) return json({error:"not_found"},404);
  } else if (!user || user.user_id!==media.owner_id) {
    return json({error:"not_found"},404);
  }
  const object=await env.MEDIA_BUCKET.get(media.object_key);
  if (!object) return json({error:"not_found"},404);
  return new Response(object.body,{
    headers:{
      "content-type":media.mime_type,
      "content-length":String(object.size),
      "cache-control":"private, max-age=300",
      "x-content-type-options":"nosniff",
      "content-security-policy":"default-src 'none'; sandbox"
    }
  });
}
