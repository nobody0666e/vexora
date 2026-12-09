import { json, currentUser } from "../../_lib/auth.js";

export async function onRequestGet({ request, env }) {
  if (!env.VEXORA_DB) return json({ error: "service_unavailable" }, 503);
  const user = await currentUser(request,env.VEXORA_DB);
  if (!user) return json({ user: null }, 200);
  return json({ user: { id: user.user_id, username: user.username, displayName: user.display_name, bio: user.bio, avatarUrl: user.avatar_url } });
}
