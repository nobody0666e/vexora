const ITERATIONS = 310000;
const SESSION_DAYS = 7;
const COOKIE = "__Host-vexora_session";

function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff", ...extra }
  });
}
function b64(bytes) {
  let s = ""; for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
function unb64(s) {
  const padded = s.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - s.length % 4) % 4);
  return Uint8Array.from(atob(padded), c => c.charCodeAt(0));
}
async function digest(value) {
  return b64(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
}
async function derive(password, salt, iterations = ITERATIONS) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: unb64(salt), iterations }, key, 256);
  return b64(bits);
}
function cookie(value, maxAge) {
  return `${COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`;
}
function clearCookie() { return cookie("", 0); }
function sameOrigin(request) {
  const origin = request.headers.get("Origin");
  return origin === new URL(request.url).origin;
}
async function body(request) {
  if (!request.headers.get("content-type")?.toLowerCase().includes("application/json")) return null;
  const length = Number(request.headers.get("content-length") || 0);
  if (length > 32768) return null;
  try { return await request.json(); } catch { return null; }
}
async function rateLimit(db, key, limit, windowSeconds) {
  const keyHash = await digest(key);
  const now = Math.floor(Date.now() / 1000);
  await db.prepare(`INSERT INTO auth_rate_limits (key_hash,attempts,window_started) VALUES (?,1,?)
    ON CONFLICT(key_hash) DO UPDATE SET
    attempts=CASE WHEN window_started <= ? THEN 1 ELSE attempts+1 END,
    window_started=CASE WHEN window_started <= ? THEN ? ELSE window_started END`)
    .bind(keyHash,now,now-windowSeconds,now-windowSeconds,now).run();
  const row = await db.prepare("SELECT attempts FROM auth_rate_limits WHERE key_hash=?").bind(keyHash).first();
  return (row?.attempts || 0) <= limit;
}
async function clearRateLimit(db, key) {
  const keyHash = await digest(key);
  await db.prepare("DELETE FROM auth_rate_limits WHERE key_hash=?").bind(keyHash).run();
}
async function createSession(db, userId) {
  const raw = new Uint8Array(32); crypto.getRandomValues(raw);
  const token = b64(raw);
  const tokenHash = await digest(token);
  const expires = new Date(Date.now() + SESSION_DAYS * 86400000).toISOString();
  await db.prepare("INSERT INTO sessions (token_hash,user_id,expires_at) VALUES (?,?,?)").bind(tokenHash,userId,expires).run();
  return token;
}
async function currentUser(request, db) {
  const match = request.headers.get("Cookie")?.match(new RegExp(COOKIE + "=([^;]+)"));
  if (!match) return null;
  const tokenHash = await digest(match[1]);
  const row = await db.prepare("SELECT p.user_id,p.username,p.display_name,p.bio,p.avatar_url FROM sessions s JOIN profiles p ON p.user_id=s.user_id WHERE s.token_hash=? AND s.expires_at > ?").bind(tokenHash,new Date().toISOString()).first();
  return row || null;
}
export { ITERATIONS, SESSION_DAYS, COOKIE, json, b64, unb64, digest, derive, cookie, clearCookie, sameOrigin, body, createSession, currentUser, rateLimit, clearRateLimit };
