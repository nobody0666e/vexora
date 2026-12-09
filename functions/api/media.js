import { json, currentUser, sameOrigin, rateLimit } from "../_lib/auth.js";

const IMAGE_LIMIT = 20 * 1024 * 1024;
const VIDEO_LIMIT = 80 * 1024 * 1024;

function detectType(bytes) {
  if (bytes.length >= 8 && bytes[0]===0x89 && bytes[1]===0x50 && bytes[2]===0x4e && bytes[3]===0x47) return "image/png";
  if (bytes[0]===0xff && bytes[1]===0xd8 && bytes[2]===0xff) return "image/jpeg";
  if (String.fromCharCode(...bytes.slice(0,6))==="GIF87a" || String.fromCharCode(...bytes.slice(0,6))==="GIF89a") return "image/gif";
  if (String.fromCharCode(...bytes.slice(0,4))==="RIFF" && String.fromCharCode(...bytes.slice(8,12))==="WEBP") return "image/webp";
  if (bytes.length>=12 && String.fromCharCode(...bytes.slice(4,8))==="ftyp") return "video/mp4";
  if (bytes[0]===0x1a && bytes[1]===0x45 && bytes[2]===0xdf && bytes[3]===0xa3) return "video/webm";
  return null;
}
const ext = {"image/png":"png","image/jpeg":"jpg","image/gif":"gif","image/webp":"webp","video/mp4":"mp4","video/webm":"webm"};

export async function onRequestPost({ request, env }) {
  if (!env.VEXORA_DB || !env.MEDIA_BUCKET) return json({ error: "media_storage_unavailable" }, 503);
  if (!sameOrigin(request)) return json({ error: "origin_not_allowed" }, 403);
  const user = await currentUser(request, env.VEXORA_DB);
  if (!user) return json({ error: "authentication_required" }, 401);
  if (!(await rateLimit(env.VEXORA_DB, "media-upload:" + user.user_id, 12, 3600))) return json({ error: "rate_limited" }, 429);
  const length = Number(request.headers.get("content-length") || 0);
  if (length > VIDEO_LIMIT + 1024 * 1024) return json({ error: "file_too_large" }, 413);
  let form;
  try { form = await request.formData(); } catch { return json({ error: "invalid_upload" }, 400); }
  const file = form.get("file");
  if (!(file instanceof File) || !file.size) return json({ error: "file_required" }, 400);
  const bytes = new Uint8Array(await file.slice(0,16).arrayBuffer());
  const mime = detectType(bytes);
  if (!mime) return json({ error: "unsupported_file_type" }, 415);
  const isVideo = mime.startsWith("video/");
  if (file.size > (isVideo ? VIDEO_LIMIT : IMAGE_LIMIT)) return json({ error: "file_too_large" }, 413);
  const id = crypto.randomUUID();
  const key = "users/" + user.user_id + "/" + id + "." + ext[mime];
  try {
    await env.MEDIA_BUCKET.put(key, file.stream(), {
      httpMetadata: { contentType: mime, cacheControl: "private, max-age=300" },
      customMetadata: { ownerId: user.user_id, mediaId: id }
    });
    await env.VEXORA_DB.prepare(
      "INSERT INTO media (id,owner_id,object_key,mime_type,size_bytes) VALUES (?,?,?,?,?)"
    ).bind(id,user.user_id,key,mime,file.size).run();
    return json({ ok:true, media:{ id, type:isVideo?"video":"image", mimeType:mime, size:file.size, url:"/api/media/"+id } },201);
  } catch {
    await env.MEDIA_BUCKET.delete(key).catch(()=>{});
    return json({ error:"upload_failed" },500);
  }
}
