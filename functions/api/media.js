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

function hex(buffer) {
  return [...new Uint8Array(buffer)].map(value=>value.toString(16).padStart(2,"0")).join("");
}

async function cloudinarySignature(params, secret) {
  const canonical = Object.keys(params).sort().map(key=>key+"="+params[key]).join("&")+secret;
  const digest = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(canonical));
  return hex(digest);
}

export async function onRequestPost({ request, env }) {
  if (!env.VEXORA_DB || !env.CLOUDINARY_CLOUD_NAME || !env.CLOUDINARY_API_KEY || !env.CLOUDINARY_API_SECRET) {
    return json({ error: "media_storage_unavailable" }, 503);
  }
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
  const timestamp = Math.floor(Date.now()/1000);
  const folder = "vexora/users/" + user.user_id;
  const publicId = id;
  const signedParams = { folder, public_id: publicId, timestamp };
  try {
    const signature = await cloudinarySignature(signedParams, env.CLOUDINARY_API_SECRET);
    const upload = new FormData();
    upload.append("file", file, file.name || (isVideo ? "video" : "image"));
    upload.append("api_key", env.CLOUDINARY_API_KEY);
    upload.append("timestamp", String(timestamp));
    upload.append("folder", folder);
    upload.append("public_id", publicId);
    upload.append("signature", signature);

    const cloudinaryResponse = await fetch(
      "https://api.cloudinary.com/v1_1/" + encodeURIComponent(env.CLOUDINARY_CLOUD_NAME) + "/auto/upload",
      { method:"POST", body:upload }
    );
    const cloudinaryData = await cloudinaryResponse.json().catch(()=>null);
    if (!cloudinaryResponse.ok || !cloudinaryData?.secure_url) {
      return json({ error:"upload_failed" }, 502);
    }
    const mediaUrl = new URL(cloudinaryData.secure_url);
    if (mediaUrl.protocol !== "https:" || mediaUrl.hostname !== "res.cloudinary.com") {
      return json({ error:"upload_failed" }, 502);
    }
    await env.VEXORA_DB.prepare(
      "INSERT INTO media (id,owner_id,object_key,mime_type,size_bytes) VALUES (?,?,?,?,?)"
    ).bind(id,user.user_id,mediaUrl.toString(),mime,file.size).run();

    return json({ ok:true, media:{ id, type:isVideo?"video":"image", mimeType:mime, size:file.size, url:"/api/media/"+id } },201);
  } catch {
    return json({ error:"upload_failed" },500);
  }
}
