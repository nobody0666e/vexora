import { json, currentUser } from "../../_lib/auth.js";

export async function onRequestGet({ request, env, params }) {
  if (!env.VEXORA_DB) return json({ error:"service_unavailable" },503);
  const id=String(params?.id||"");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error:"not_found" },404);
  const media=await env.VEXORA_DB.prepare(
    "SELECT id,owner_id,post_id,object_key,mime_type FROM media WHERE id=?"
  ).bind(id).first();
  if (!media) return json({error:"not_found"},404);

  const user=await currentUser(request,env.VEXORA_DB);
  if (media.post_id) {
    const post=await env.VEXORA_DB.prepare(\`
      SELECT p.id FROM posts p WHERE p.id=? AND (
        p.visibility='public' OR p.author_id=? OR (
          p.visibility='followers' AND ?<>'' AND EXISTS (
            SELECT 1 FROM follows f WHERE f.follower_id=? AND f.followed_id=p.author_id
          )
        )
      )
    \`).bind(media.post_id,user?.user_id||"",user?.user_id||"",user?.user_id||"").first();
    if (!post) return json({error:"not_found"},404);
  } else if (!user || user.user_id!==media.owner_id) {
    return json({error:"not_found"},404);
  }

  let mediaUrl;
  try {
    mediaUrl = new URL(media.object_key);
    if (mediaUrl.protocol !== "https:" || mediaUrl.hostname !== "res.cloudinary.com") {
      return json({error:"not_found"},404);
    }
  } catch {
    return json({error:"not_found"},404);
  }

  const upstream=await fetch(mediaUrl.toString(),{redirect:"error"});
  if (!upstream.ok || !upstream.body) return json({error:"not_found"},404);
  const headers=new Headers({
    "content-type":media.mime_type,
    "cache-control":"private, max-age=300",
    "x-content-type-options":"nosniff",
    "content-security-policy":"default-src 'none'; sandbox"
  });
  const size=upstream.headers.get("content-length");
  if (size) headers.set("content-length",size);
  return new Response(upstream.body,{status:200,headers});
}
