// nyxar.cloud on Cloudflare: serves the site from /public and runs the
// accounts + leaderboards API on /api/* using a D1 database (binding "DB").
// Same API as api.js (the Node/Railway version), so the site works on either.
import { SCORED_GAMES, SESSION_DAYS, COOKIE, usernameProblem, passwordProblem, BADGE_RE, SPECIAL_BADGES, REPORT_REASONS } from "../rules.js";
const NAME_RE = /^[A-Za-z0-9_.]{3,16}$/;

// PBKDF2 rounds for new passwords (stored in each hash, so it can be raised later)
const PBKDF2_ROUNDS = 100_000;

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    if (url.hostname.startsWith("www.")) {
      url.hostname = url.hostname.slice(4);
      return Response.redirect(url.toString(), 301);
    }
    if (url.pathname.startsWith("/api/")) return handleApi(req, env, url);
    if (url.pathname === "/health") return new Response("ok", { headers: { "Content-Type": "text/plain" } });
    // Pages (see run_worker_first in wrangler.jsonc) go through maintenance mode; admins still get in
    if (env.DB && req.method === "GET") {
      try {
        ENV = env;
        const site = await siteSettings(env.DB);
        if (site.down && !isAdmin(await currentUser(req, env.DB))) return maintenancePage(site.maintenanceMessage, site.maintenanceUntil);
      } catch (e) { console.error("site settings:", e); }
    }
    return env.ASSETS.fetch(req);
  },
};

// ---------- Site settings (changed from the admin panel) ----------
const DEFAULT_SITE = { maintenance: false, maintenanceMessage: "", maintenanceFrom: 0, maintenanceUntil: 0,
  banner: "", bannerLevel: "info", bannerUntil: 0, signups: true, scores: true, games: {}, gotd: "", blockedWords: [], caps: {} };
// Timed maintenance and banners: work out what's on right now from the saved times
function effectiveSite(s) {
  const now = Date.now(), e = { ...s };
  if (e.maintenance && e.maintenanceUntil && now >= e.maintenanceUntil) { e.maintenance = false; e.maintenanceFrom = 0; e.maintenanceUntil = 0; }
  e.maintenanceSoon = e.maintenance && e.maintenanceFrom > now ? e.maintenanceFrom : 0; // scheduled, not started yet
  e.down = e.maintenance && !e.maintenanceSoon; // the site is actually offline right now
  e.serverNow = now;
  if (e.bannerUntil && now >= e.bannerUntil) { e.banner = ""; e.bannerUntil = 0; }
  return e;
}
const capFor = (site, game) => Number(site.caps && site.caps[game]) > 0 ? Number(site.caps[game]) : SCORED_GAMES[game];
// Admin's own blocked words, on top of the built-in filter
function extraNameProblem(site, name) {
  const squashed = String(name).toLowerCase().replace(/[_.]/g, "").replace(/0/g, "o").replace(/1/g, "i").replace(/3/g, "e").replace(/4/g, "a").replace(/5/g, "s").replace(/7/g, "t");
  return (site.blockedWords || []).some(w => w && squashed.includes(w)) ? "Please pick a different username." : null;
}
let siteCache = null, siteAt = 0;
async function siteSettings(db) {
  if (siteCache && Date.now() - siteAt < 10_000) return effectiveSite(siteCache);
  await setup(db);
  const r = await db.prepare(`SELECT value FROM settings WHERE key = 'site'`).first();
  let saved = {};
  try { saved = r ? JSON.parse(r.value) : {}; } catch {}
  siteCache = { ...DEFAULT_SITE, ...saved }; siteAt = Date.now();
  return effectiveSite(siteCache);
}
async function saveSite(db, site) {
  site = { ...site }; delete site.maintenanceSoon; delete site.down; delete site.serverNow;
  await db.prepare(`INSERT INTO settings (key, value) VALUES ('site', ?1) ON CONFLICT (key) DO UPDATE SET value = excluded.value`).bind(JSON.stringify(site)).run();
  siteCache = site; siteAt = Date.now();
}
// "In" values are milliseconds from now, so players' own clocks don't matter
const publicSite = s => ({ maintenance: !!s.down, maintenanceIn: s.maintenanceSoon ? s.maintenanceSoon - Date.now() : 0,
  maintenanceLeft: s.down && s.maintenanceUntil ? s.maintenanceUntil - Date.now() : 0,
  banner: s.banner, bannerLevel: s.bannerLevel, signups: s.signups, scores: s.scores,
  games: s.games || {}, gotd: s.gotd || "", spotlight: s.spotlight || null });
const specialList = u => String(u.special || "").split(",").filter(x => SPECIAL_BADGES.includes(x));

function maintenancePage(message, until) {
  const esc = t => String(t || "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Be right back · nyxar.cloud</title><link rel="icon" href="/favicon.svg" type="image/svg+xml"><meta name="robots" content="noindex">
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#eeedf7;
background:radial-gradient(circle at 30% 10%,rgba(139,92,246,.3),transparent 50%),radial-gradient(circle at 80% 90%,rgba(34,211,238,.18),transparent 50%),#06050b;text-align:center;padding:24px}
.box{max-width:460px}.ic{font-size:64px;animation:b 2.4s ease-in-out infinite}@keyframes b{50%{transform:translateY(-8px) rotate(-6deg)}}
h1{font-size:2rem;letter-spacing:-1px;margin:14px 0 8px}p{color:#a5a2c2;line-height:1.6;margin:0 0 8px}.msg{color:#eeedf7;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.1);border-radius:14px;padding:14px;margin:18px 0}
small{color:#6b6888}a{color:#6b6888}.cd{margin:16px 0 4px;color:#a5a2c2}.cd b{display:block;font-size:2.6rem;letter-spacing:-1px;color:#eeedf7;font-variant-numeric:tabular-nums;
background:linear-gradient(90deg,#8b5cf6,#22d3ee);-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent}</style></head><body><div class="box"><div class="ic">🛠️</div><h1>nyxar is getting an upgrade</h1>
<p>The site is down for maintenance right now. It'll be back soon!</p>${until ? `<div class="cd">Back in about <b id="cd">…</b></div>` : ""}${message ? `<div class="msg">${esc(message)}</div>` : ""}
<small>This page checks again every 30 seconds. · <a href="/admin.html">Admin</a></small></div>
<script>${until ? `const U=Date.now()+${Number(until) - Date.now()},el=document.getElementById("cd");(function t(){const s=Math.max(0,Math.round((U-Date.now())/1000));el.textContent=s?Math.floor(s/60)+":"+String(s%60).padStart(2,"0"):"any second now…";if(s)setTimeout(t,1000);else setTimeout(()=>location.reload(),4000)})();` : ""}setInterval(()=>fetch(location.href,{cache:"no-store"}).then(r=>{if(r.ok)location.reload()}).catch(()=>{}),30000)</script></body></html>`;
  return new Response(html, { status: 503, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Retry-After": "300" } });
}

// ---------- Helpers ----------
const enc = new TextEncoder();
const b64 = bytes => btoa(String.fromCharCode(...bytes));
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const b64url = bytes => b64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

async function sha256(s) {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(s)));
  return [...d].map(b => b.toString(16).padStart(2, "0")).join("");
}
async function pbkdf2(pw, salt, rounds) {
  const key = await crypto.subtle.importKey("raw", enc.encode(pw), "PBKDF2", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: rounds }, key, 256));
}
async function hashPassword(pw) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2$${PBKDF2_ROUNDS}$${b64(salt)}$${b64(await pbkdf2(pw, salt, PBKDF2_ROUNDS))}`;
}
async function checkPassword(pw, stored) {
  const [alg, rounds, saltB64, keyB64] = String(stored || "").split("$");
  const real = alg === "pbkdf2";
  const want = real ? unb64(keyB64) : new Uint8Array(32);
  const got = await pbkdf2(pw, real ? unb64(saltB64) : new Uint8Array(16), real ? Number(rounds) : PBKDF2_ROUNDS);
  let diff = want.length ^ got.length;
  for (let i = 0; i < got.length; i++) diff |= got[i] ^ (want[i] ?? 0);
  return real && diff === 0;
}

function json(status, body, headers = {}) {
  return new Response(JSON.stringify(body), {
    status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers },
  });
}
function readCookie(req, name) {
  const m = (req.headers.get("Cookie") || "").match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`));
  return m ? decodeURIComponent(m[1]) : null;
}
const sessionCookie = (url, token, maxAge) =>
  `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${url.protocol === "https:" ? "; Secure" : ""}`;
const publicUser = u => ({ username: u.username, since: u.created_at });
// What the signed-in player sees about their own email (never shown to anyone else)
const maskEmail = e => { if (!e) return null; const [a, d] = e.split("@"); return `${a[0]}${"•".repeat(Math.min(6, Math.max(2, a.length - 1)))}@${d}`; };
let ENV = {};
const adminNames = env => String(env.ADMIN_USERS || "").toLowerCase().split(",").map(x => x.trim()).filter(Boolean);
const adminEmail = env => String(env.ADMIN_EMAIL || "").toLowerCase().trim();
// Owner = an admin username whose checked email is the admin inbox (set in wrangler.jsonc, can't be given away)
const isOwner = (u, env = ENV) => !!u && adminNames(env).includes(u.username_lower) && !!adminEmail(env) && u.email === adminEmail(env) && !!u.email_verified;
// Staff roles: owner > admin > mod. Admins and mods are picked by the owner in the panel.
const ROLES = ["", "mod", "admin", "owner"];
const level = u => !u ? 0 : isOwner(u) ? 3 : u.role === "admin" ? 2 : u.role === "mod" ? 1 : 0;
const roleOf = u => ROLES[level(u)];
const isAdmin = u => level(u) >= 1; // any staff: can open the panel and gets past maintenance
// Lowest role that can do each admin action
const PERM = { report: 1, note: 1, notice: 1, warn: 1, spotlight: 3, ban: 1, unban: 1, signout: 1, "remove-score": 1, rename: 1, "clear-badges": 1,
  special: 2, "set-score": 2, delete: 2, games: 2, site: 2, filter: 2, caps: 2, "reset-board": 2,
  "signout-all": 3, role: 3, broadcast: 3, "gift-all": 3, "take-all": 3, lockdown: 3 };
const ROLE_NAMES = { mod: "Moderator", admin: "Admin", owner: "Owner" };
const privateUser = u => ({ ...publicUser(u), email: maskEmail(u.email), emailVerified: !!u.email_verified, ...(isAdmin(u) ? { admin: true, role: roleOf(u) } : {}) });
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/;
const emailProblem = e => typeof e !== "string" || e.length > 254 || !EMAIL_RE.test(e.trim()) ? "That email doesn't look right." : null;

// ---------- Email (Resend) ----------
const mailOn = env => !!(env.RESEND_API_KEY || env.MAIL_DEV === "1");
async function sendMail(env, to, subject, lines) {
  const text = lines.join("\n\n");
  if (!env.RESEND_API_KEY && env.MAIL_DEV === "1") { console.log(`[dev mail] to ${to}: ${subject}\n${text}`); return; }
  const html = `<div style="font-family:system-ui,sans-serif;max-width:460px;margin:auto;padding:24px;color:#111">
    <h2 style="margin:0 0 16px">nyxar<span style="color:#8b5cf6">.cloud</span></h2>
    ${lines.map(l => /^\d{6}$/.test(l) ? `<p style="font-size:32px;font-weight:800;letter-spacing:8px;margin:18px 0">${l}</p>` : `<p style="line-height:1.5">${l.replace(/[<>&]/g, c => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" }[c]))}</p>`).join("")}
  </div>`;
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: env.MAIL_FROM || "nyxar <no-reply@nyxar.cloud>", to: [to], subject, text, html }),
  });
  if (!r.ok) { console.error("Email failed", r.status, await r.text()); throw Object.assign(new Error("mail"), { mail: true }); }
}
function newCode() { return String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, "0"); }
const codeHash = (uid, purpose, code) => sha256(`${uid}:${purpose}:${code}`);
async function makeCode(db, uid, purpose, email) {
  const code = newCode();
  await db.prepare(`INSERT INTO codes (user_id, purpose, code_hash, email, expires_at, tries) VALUES (?1, ?2, ?3, ?4, ?5, 0)
      ON CONFLICT (user_id, purpose) DO UPDATE SET code_hash = excluded.code_hash, email = excluded.email, expires_at = excluded.expires_at, tries = 0`)
    .bind(uid, purpose, await codeHash(uid, purpose, code), email, Date.now() + 15 * 60_000).run();
  return code;
}
// Returns "ok", or an error message
async function useCode(db, uid, purpose, code, email) {
  const row = await db.prepare(`SELECT * FROM codes WHERE user_id = ?1 AND purpose = ?2`).bind(uid, purpose).first();
  if (!row || row.expires_at < Date.now() || (email && row.email !== email)) return "That code has expired. Ask for a new one.";
  if (row.tries >= 5) return "Too many wrong codes. Ask for a new one.";
  if (typeof code !== "string" || !/^\d{6}$/.test(code.trim()) || await codeHash(uid, purpose, code.trim()) !== row.code_hash) {
    await db.prepare(`UPDATE codes SET tries = tries + 1 WHERE user_id = ?1 AND purpose = ?2`).bind(uid, purpose).run();
    return "That code isn't right.";
  }
  await db.prepare(`DELETE FROM codes WHERE user_id = ?1 AND purpose = ?2`).bind(uid, purpose).run();
  return "ok";
}
async function sendVerify(env, db, user, email) {
  const code = await makeCode(db, user.id, "verify", email);
  await sendMail(env, email, `${code} is your nyxar code`, [`Hi ${user.username}!`, "Enter this code on nyxar to add this email to your account:", code,
    "It works for 15 minutes. If you didn't ask for this, you can ignore this email."]);
}
const badgeList = u => String(u.badges || "").split(",").filter(Boolean);

// ---------- Database ----------
let ready = null;
function setup(db) {
  if (!ready) ready = db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL,
      username_lower TEXT NOT NULL UNIQUE,
      pass_hash TEXT NOT NULL,
      badges TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      expires_at INTEGER NOT NULL)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS sessions_user ON sessions (user_id)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS best_scores (
      user_id INTEGER NOT NULL,
      game TEXT NOT NULL,
      score INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (user_id, game))`),
    db.prepare(`CREATE INDEX IF NOT EXISTS best_scores_rank ON best_scores (game, score DESC, updated_at)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS hits (key TEXT PRIMARY KEY, start INTEGER NOT NULL, n INTEGER NOT NULL)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS codes (
      user_id INTEGER NOT NULL,
      purpose TEXT NOT NULL,
      code_hash TEXT NOT NULL,
      email TEXT,
      expires_at INTEGER NOT NULL,
      tries INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (user_id, purpose))`),
  ]).then(async () => {
    // Add the email columns to databases made before emails existed
    const { results } = await db.prepare(`PRAGMA table_info(users)`).all();
    const cols = new Set(results.map(c => c.name));
    if (!cols.has("email")) await db.prepare(`ALTER TABLE users ADD COLUMN email TEXT`).run();
    if (!cols.has("email_verified")) await db.prepare(`ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 0`).run();
    if (!cols.has("banned")) await db.prepare(`ALTER TABLE users ADD COLUMN banned INTEGER NOT NULL DEFAULT 0`).run();
    if (!cols.has("special")) await db.prepare(`ALTER TABLE users ADD COLUMN special TEXT NOT NULL DEFAULT ''`).run();
    if (!cols.has("note")) await db.prepare(`ALTER TABLE users ADD COLUMN note TEXT NOT NULL DEFAULT ''`).run();
    if (!cols.has("role")) await db.prepare(`ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT ''`).run();
    if (!cols.has("ban_until")) await db.prepare(`ALTER TABLE users ADD COLUMN ban_until INTEGER NOT NULL DEFAULT 0`).run();
    if (!cols.has("ban_reason")) await db.prepare(`ALTER TABLE users ADD COLUMN ban_reason TEXT NOT NULL DEFAULT ''`).run();
    if (!cols.has("warnings")) await db.prepare(`ALTER TABLE users ADD COLUMN warnings INTEGER NOT NULL DEFAULT 0`).run();
    if (!cols.has("last_seen")) await db.prepare(`ALTER TABLE users ADD COLUMN last_seen INTEGER NOT NULL DEFAULT 0`).run();
    await db.prepare(`CREATE TABLE IF NOT EXISTS reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, reporter_id INTEGER NOT NULL, target_id INTEGER NOT NULL,
      reason TEXT NOT NULL, details TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'open')`).run();
    await db.prepare(`CREATE TABLE IF NOT EXISTS notices (
      id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, text TEXT NOT NULL, at INTEGER NOT NULL, seen INTEGER NOT NULL DEFAULT 0)`).run();
    await db.prepare(`CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)`).run();
    await db.prepare(`CREATE TABLE IF NOT EXISTS admin_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, admin TEXT NOT NULL, action TEXT NOT NULL, target TEXT, detail TEXT)`).run();
  }).catch(e => { ready = null; throw e; });
  return ready;
}

// Rate limit: at most `limit` hits per `windowMs` for this key (shared across all Cloudflare servers)
async function limited(db, key, limit, windowMs) {
  const now = Date.now();
  const row = await db.prepare(`INSERT INTO hits (key, start, n) VALUES (?1, ?2, 1)
      ON CONFLICT(key) DO UPDATE SET
        n = CASE WHEN ?2 - start > ?3 THEN 1 ELSE n + 1 END,
        start = CASE WHEN ?2 - start > ?3 THEN ?2 ELSE start END
      RETURNING n`).bind(key, now, windowMs).first();
  if (Math.random() < 0.02) await db.prepare(`DELETE FROM hits WHERE start < ?1`).bind(now - 3_600_000).run();
  return row.n > limit;
}

const userByName = (db, name) => db.prepare(`SELECT * FROM users WHERE username_lower = ?1`).bind(name.toLowerCase()).first();
async function userBests(db, id) {
  const { results } = await db.prepare(`SELECT game, score FROM best_scores WHERE user_id = ?1`).bind(id).all();
  return Object.fromEntries(results.map(r => [r.game, r.score]));
}
async function rank(db, game, score) {
  return (await db.prepare(`SELECT count(*) AS n FROM best_scores b JOIN users u ON u.id = b.user_id WHERE b.game = ?1 AND b.score > ?2 AND u.banned = 0`).bind(game, score).first()).n + 1;
}
async function currentUser(req, db) {
  const token = readCookie(req, COOKIE);
  if (!token) return null;
  const u = await db.prepare(`SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?1 AND s.expires_at > ?2 AND u.banned = 0`)
    .bind(await sha256(token), Date.now()).first();
  // "Last seen" for the admin panel, saved at most once a minute
  if (u && Date.now() - (u.last_seen || 0) > 60_000) {
    try { await db.prepare(`UPDATE users SET last_seen = ?2 WHERE id = ?1`).bind(u.id, Date.now()).run(); } catch {}
  }
  return u;
}
// Timed bans end by themselves (checked at most once a minute per server)
let banSweepAt = 0;
async function sweepBans(db) {
  if (Date.now() - banSweepAt < 60_000) return;
  banSweepAt = Date.now();
  try { await db.prepare(`UPDATE users SET banned = 0, ban_until = 0, ban_reason = '' WHERE banned = 1 AND ban_until > 0 AND ban_until <= ?1`).bind(Date.now()).run(); } catch {}
}
const banText = u => `This account is banned${u.ban_until ? ` until ${new Date(u.ban_until).toUTCString().replace(/:\d\d GMT$/, " UTC")}` : ""}.${u.ban_reason ? ` Reason: ${u.ban_reason}` : ""}`;
async function startSession(db, url, user, status = 200) {
  const token = b64url(crypto.getRandomValues(new Uint8Array(32)));
  await db.prepare(`INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?1, ?2, ?3)`)
    .bind(await sha256(token), user.id, Date.now() + SESSION_DAYS * 86400_000).run();
  return json(status, { user: privateUser(user), best: await userBests(db, user.id) },
    { "Set-Cookie": sessionCookie(url, token, SESSION_DAYS * 86400) });
}

async function logAdmin(db, admin, action, target, detail) {
  await db.prepare(`INSERT INTO admin_log (at, admin, action, target, detail) VALUES (?1, ?2, ?3, ?4, ?5)`)
    .bind(Date.now(), admin, action, target || "", detail || "").run();
}

// ---------- Admin ----------
async function adminGet(route, url, db, me) {
  if (route === "GET /api/admin/overview") {
    const day = Date.now() - 86400_000, week = new Date(Date.now() - 7 * 86400_000).toISOString(), today = new Date(day).toISOString();
    const c = await db.prepare(`SELECT
        (SELECT count(*) FROM users) AS players,
        (SELECT count(*) FROM users WHERE created_at > ?1) AS week,
        (SELECT count(*) FROM users WHERE created_at > ?2) AS today,
        (SELECT count(*) FROM users WHERE email_verified = 1) AS emails,
        (SELECT count(*) FROM users WHERE banned = 1) AS banned,
        (SELECT count(*) FROM best_scores) AS scores,
        (SELECT count(*) FROM reports WHERE status = 'open') AS reports,
        (SELECT count(*) FROM sessions WHERE expires_at > ?3) AS sessions,
        (SELECT count(*) FROM users WHERE last_seen > ?4) AS online`).bind(week, today, Date.now(), Date.now() - 5 * 60_000).first();
    const online = (await db.prepare(`SELECT username, last_seen FROM users WHERE last_seen > ?1 ORDER BY last_seen DESC LIMIT 30`).bind(Date.now() - 5 * 60_000).all()).results;
    const games = (await db.prepare(`SELECT game, count(*) AS players, max(score) AS top FROM best_scores GROUP BY game`).all()).results;
    const recent = (await db.prepare(`SELECT username, created_at FROM users ORDER BY id DESC LIMIT 8`).all()).results;
    const log = (await db.prepare(`SELECT * FROM admin_log ORDER BY id DESC LIMIT 30`).all()).results;
    const days = (await db.prepare(`SELECT substr(created_at, 1, 10) AS d, count(*) AS n FROM users WHERE created_at > ?1 GROUP BY d ORDER BY d`)
      .bind(new Date(Date.now() - 14 * 86400_000).toISOString()).all()).results;
    const staff = (await db.prepare(`SELECT * FROM users WHERE role != '' OR username_lower IN (SELECT value FROM json_each(?1))`).bind(JSON.stringify(adminNames(ENV))).all()).results
      .filter(isAdmin).map(u => ({ username: u.username, role: roleOf(u) })).sort((a, b) => ROLES.indexOf(b.role) - ROLES.indexOf(a.role));
    const staffActivity = level(me) < 3 ? [] : (await db.prepare(`SELECT admin, count(*) AS n, max(at) AS last FROM admin_log WHERE at > ?1 GROUP BY admin ORDER BY n DESC`)
      .bind(Date.now() - 7 * 86400_000).all()).results;
    return json(200, { counts: c, games, recent, log, days, online, staffActivity, site: await siteSettings(db), me: { username: me.username, role: roleOf(me), level: level(me) }, staff, perm: PERM });
  }
  if (route === "GET /api/admin/users") {
    const q = (url.searchParams.get("q") || "").toLowerCase().replace(/[^a-z0-9_.]/g, "").slice(0, 16);
    const page = Math.max(0, parseInt(url.searchParams.get("page")) || 0);
    const filter = url.searchParams.get("filter");
    const where = `username_lower LIKE ?1 ${filter === "banned" ? "AND banned = 1" : filter === "email" ? "AND email_verified = 1" : filter === "staff" ? `AND (role != '' OR username_lower IN (${adminNames(ENV).map(n => `'${n.replace(/[^a-z0-9_.]/g, "")}'`).join(",") || "''"}))` : filter === "online" ? `AND last_seen > ${Date.now() - 5 * 60_000}` : ""}`;
    const total = (await db.prepare(`SELECT count(*) AS n FROM users WHERE ${where}`).bind(`%${q}%`).first()).n;
    const { results } = await db.prepare(`SELECT u.*, (SELECT count(*) FROM best_scores b WHERE b.user_id = u.id) AS nscores,
        (SELECT count(*) FROM sessions s WHERE s.user_id = u.id AND s.expires_at > ?4) AS nsessions
        FROM users u WHERE ${where} ORDER BY u.id DESC LIMIT ?2 OFFSET ?3`).bind(`%${q}%`, 25, page * 25, Date.now()).all();
    return json(200, { total, page, users: results.map(u => ({
      username: u.username, since: u.created_at, email: maskEmail(u.email), emailVerified: !!u.email_verified,
      banned: !!u.banned, admin: isAdmin(u), role: roleOf(u), lastSeen: u.last_seen || 0, scores: u.nscores, sessions: u.nsessions, badges: badgeList(u).length })) });
  }
  if (route === "GET /api/admin/user") {
    const u = await userByName(db, url.searchParams.get("u") || "");
    if (!u) return json(404, { error: "No player with that name." });
    const { results } = await db.prepare(`SELECT b.game, b.score, b.updated_at,
        (SELECT count(*) FROM best_scores o WHERE o.game = b.game AND o.score > b.score) + 1 AS rank
        FROM best_scores b WHERE b.user_id = ?1`).bind(u.id).all();
    const reports = (await db.prepare(`SELECT r.id, r.at, r.reason, r.details, r.status, ru.username AS reporter FROM reports r
        LEFT JOIN users ru ON ru.id = r.reporter_id WHERE r.target_id = ?1 ORDER BY r.id DESC LIMIT 20`).bind(u.id).all()).results;
    const notices = (await db.prepare(`SELECT id, text, at, seen FROM notices WHERE user_id = ?1 ORDER BY id DESC LIMIT 10`).bind(u.id).all()).results;
    return json(200, { user: { username: u.username, since: u.created_at, email: maskEmail(u.email), emailVerified: !!u.email_verified,
      banned: !!u.banned, banUntil: u.ban_until || 0, banReason: u.ban_reason || "", warnings: u.warnings || 0, lastSeen: u.last_seen || 0,
      admin: isAdmin(u), role: roleOf(u), badges: badgeList(u), special: specialList(u), note: u.note || "" }, scores: results, reports, notices });
  }
  if (route === "GET /api/admin/reports") {
    const status = ["open", "resolved", "dismissed"].includes(url.searchParams.get("status")) ? url.searchParams.get("status") : "open";
    const { results } = await db.prepare(`SELECT r.*, ru.username AS reporter, tu.username AS target, tu.banned AS target_banned,
        (SELECT count(*) FROM reports x WHERE x.target_id = r.target_id AND x.status = 'open') AS open_on_target
        FROM reports r LEFT JOIN users ru ON ru.id = r.reporter_id LEFT JOIN users tu ON tu.id = r.target_id
        WHERE r.status = ?1 ORDER BY r.id DESC LIMIT 100`).bind(status).all();
    const open = (await db.prepare(`SELECT count(*) AS n FROM reports WHERE status = 'open'`).first()).n;
    return json(200, { reports: results.filter(r => r.target), open });
  }
  if (route === "GET /api/admin/top") {
    const { results } = await db.prepare(`SELECT u.username, count(*) AS boards,
        sum(CASE WHEN NOT EXISTS (SELECT 1 FROM best_scores o JOIN users ou ON ou.id = o.user_id WHERE o.game = b.game AND o.score > b.score AND ou.banned = 0) THEN 1 ELSE 0 END) AS firsts
        FROM best_scores b JOIN users u ON u.id = b.user_id WHERE u.banned = 0 GROUP BY u.id ORDER BY firsts DESC, boards DESC LIMIT 15`).all();
    return json(200, { players: results });
  }
  if (route === "GET /api/admin/export") {
    if (level(me) < 3) return json(403, { error: "Only the owner can download backups." });
    const users = (await db.prepare(`SELECT id, username, created_at, banned, badges, special FROM users ORDER BY id`).all()).results;
    const scores = (await db.prepare(`SELECT user_id, game, score, updated_at FROM best_scores`).all()).results;
    const byUser = {};
    for (const sc of scores) (byUser[sc.user_id] ||= {})[sc.game] = { score: sc.score, at: new Date(sc.updated_at).toISOString() };
    const data = { exported: new Date().toISOString(), site: await siteSettings(db), players: users.map(u => ({
      username: u.username, joined: u.created_at, banned: !!u.banned, badges: badgeList(u), special: specialList(u), scores: byUser[u.id] || {} })) };
    return new Response(JSON.stringify(data, null, 2), { headers: { "Content-Type": "application/json", "Cache-Control": "no-store",
      "Content-Disposition": `attachment; filename="nyxar-backup-${new Date().toISOString().slice(0, 10)}.json"` } });
  }
  return json(404, { error: "Not found." });
}

const ADMIN_ACTIONS = new Set(["role", "warn", "ban", "unban", "signout", "remove-score", "rename", "clear-badges", "delete", "note", "special", "notice", "set-score"]);
const BANNER_LEVELS = new Set(["info", "warn", "party"]);
async function adminAction(db, admin, body) {
  const { action } = body;
  if (!(action in PERM)) return json(400, { error: "Unknown action." });
  if (level(admin) < PERM[action]) return json(403, { error: `Only ${PERM[action] === 3 ? "the owner" : "admins"} can do that.` });
  // ----- Owner powers -----
  if (action === "broadcast") {
    const text = String(body.text || "").trim().slice(0, 500);
    if (!text) return json(400, { error: "Write a message first." });
    const r = await db.prepare(`INSERT INTO notices (user_id, text, at) SELECT id, ?1, ?2 FROM users WHERE banned = 0 AND id != ?3`).bind(text, Date.now(), admin.id).run();
    await logAdmin(db, admin.username, "broadcast", "everyone", `${r.meta.changes} players: ${text.slice(0, 60)}`);
    return json(200, { ok: true, sent: r.meta.changes });
  }
  if (action === "gift-all" || action === "take-all") {
    if (!SPECIAL_BADGES.includes(body.badge)) return json(400, { error: "Unknown badge." });
    const r = action === "gift-all"
      ? await db.prepare(`UPDATE users SET special = CASE WHEN special = '' THEN ?1 ELSE special || ',' || ?1 END
          WHERE banned = 0 AND (',' || special || ',') NOT LIKE ('%,' || ?1 || ',%')`).bind(body.badge).run()
      : await db.prepare(`UPDATE users SET special = trim(replace(',' || special || ',', ',' || ?1 || ',', ','), ',')
          WHERE (',' || special || ',') LIKE ('%,' || ?1 || ',%')`).bind(body.badge).run();
    await logAdmin(db, admin.username, action, "everyone", `${body.badge} (${r.meta.changes} players)`);
    return json(200, { ok: true, changed: r.meta.changes });
  }
  if (action === "spotlight") {
    const cur = await siteSettings(db);
    let spot = null;
    if (body.username) {
      const t = await userByName(db, String(body.username));
      if (!t || t.banned) return json(404, { error: "No player with that name." });
      spot = { username: t.username, text: String(body.text || "").trim().slice(0, 140) };
    }
    await saveSite(db, { ...cur, spotlight: spot });
    await logAdmin(db, admin.username, "spotlight", spot ? spot.username : "", spot ? spot.text.slice(0, 60) : "cleared");
    return json(200, { ok: true, spotlight: spot });
  }
  if (action === "lockdown") {
    const cur = await siteSettings(db), on = !!body.on;
    await saveSite(db, { ...cur, maintenance: on, maintenanceFrom: 0, maintenanceUntil: 0, signups: !on, scores: !on ? true : cur.scores });
    let out = 0;
    if (on) {
      const { results } = await db.prepare(`SELECT DISTINCT u.* FROM sessions s JOIN users u ON u.id = s.user_id`).all();
      const keep = results.filter(isAdmin).map(u => u.id);
      out = (await db.prepare(`DELETE FROM sessions WHERE user_id NOT IN (SELECT value FROM json_each(?1))`).bind(JSON.stringify(keep)).run()).meta.changes;
    }
    await logAdmin(db, admin.username, "lockdown", "", on ? `ON: site down, sign-ups closed, ${out} sessions signed out` : "OFF: site back, sign-ups open");
    return json(200, { ok: true, site: effectiveSite(await siteSettings(db)), signedOut: out });
  }
  // Site-wide actions
  if (action === "site") {
    const cur = await siteSettings(db), n = body.settings || {}, next = { ...cur };
    for (const k of ["maintenance", "signups", "scores"]) if (k in n) next[k] = !!n[k];
    if ("maintenanceMessage" in n) next.maintenanceMessage = String(n.maintenanceMessage || "").slice(0, 300);
    if ("banner" in n) next.banner = String(n.banner || "").slice(0, 200);
    if ("bannerLevel" in n && BANNER_LEVELS.has(n.bannerLevel)) next.bannerLevel = n.bannerLevel;
    // Timed update: {minutes, startIn} (minutes 0 = until turned off)
    if (n.timed) {
      const mins = Math.min(Math.max(Math.round(Number(n.timed.minutes) || 0), 0), 24 * 60);
      const startIn = Math.min(Math.max(Math.round(Number(n.timed.startIn) || 0), 0), 60);
      next.maintenance = true;
      next.maintenanceFrom = startIn ? Date.now() + startIn * 60_000 : 0;
      next.maintenanceUntil = mins ? (next.maintenanceFrom || Date.now()) + mins * 60_000 : 0;
    }
    if ("maintenance" in n && !n.maintenance) { next.maintenanceFrom = 0; next.maintenanceUntil = 0; }
    if ("maintenance" in n && n.maintenance && !n.timed) { next.maintenanceFrom = 0; next.maintenanceUntil = 0; }
    if ("bannerHours" in n) { const h = Number(n.bannerHours) || 0; next.bannerUntil = h > 0 ? Date.now() + Math.min(h, 24 * 30) * 3_600_000 : 0; }
    await saveSite(db, next);
    const changed = Object.keys(n).filter(k => k !== "timed" && k !== "bannerHours").filter(k => JSON.stringify(cur[k]) !== JSON.stringify(next[k]));
    const parts = changed.map(k => `${k}: ${typeof next[k] === "boolean" ? (next[k] ? "on" : "off") : JSON.stringify(next[k]).slice(0, 60)}`);
    if (n.timed) parts.unshift(`timed update: ${Number(n.timed.minutes) ? `${Math.round(Number(n.timed.minutes))} min` : "until turned off"}${Number(n.timed.startIn) ? `, starts in ${Math.round(Number(n.timed.startIn))} min` : ", starts now"}`);
    if (Number(n.bannerHours) > 0) parts.push(`banner for ${n.bannerHours}h`);
    if (parts.length) await logAdmin(db, admin.username, "site", "", parts.join(", "));
    return json(200, { ok: true, site: effectiveSite(next) });
  }
  if (action === "games") {
    const cur = await siteSettings(db), g = body.games;
    if (!g || typeof g !== "object" || Object.keys(g).length > 150) return json(400, { error: "Bad games list." });
    const clean = {};
    for (const [name, o] of Object.entries(g)) {
      if (typeof name !== "string" || name.length > 60 || !o || typeof o !== "object") continue;
      const v = {};
      if (o.hidden) v.hidden = true;
      if (o.featured === true || o.featured === false) v.featured = o.featured;
      if (["hot", "new", "here", "cloud", "none"].includes(o.badge)) v.badge = o.badge;
      if (Object.keys(v).length) clean[name] = v;
    }
    const gotd = typeof body.gotd === "string" ? body.gotd.slice(0, 60) : cur.gotd;
    await saveSite(db, { ...cur, games: clean, gotd });
    await logAdmin(db, admin.username, "games", "", `${Object.keys(clean).length} changed${gotd ? `, game of the day: ${gotd}` : ""}`);
    return json(200, { ok: true });
  }
  if (action === "filter") {
    const cur = await siteSettings(db);
    const words = (Array.isArray(body.words) ? body.words : []).map(w => String(w).toLowerCase().replace(/[^a-z0-9]/g, "")).filter(w => w.length >= 3).slice(0, 200);
    await saveSite(db, { ...cur, blockedWords: [...new Set(words)] });
    await logAdmin(db, admin.username, "filter", "", `${words.length} blocked words`);
    return json(200, { ok: true, words });
  }
  if (action === "caps") {
    const cur = await siteSettings(db), caps = {};
    for (const [g, v] of Object.entries(body.caps || {})) if (g in SCORED_GAMES && Number.isInteger(Number(v)) && Number(v) > 0 && Number(v) <= 1e12) caps[g] = Number(v);
    await saveSite(db, { ...cur, caps });
    await logAdmin(db, admin.username, "caps", "", Object.entries(caps).map(([g, v]) => `${g}: ${v}`).join(", ") || "defaults");
    return json(200, { ok: true, caps });
  }
  if (action === "report") {
    if (!["resolved", "dismissed", "open"].includes(body.status)) return json(400, { error: "Bad status." });
    const r = await db.prepare(`UPDATE reports SET status = ?2 WHERE id = ?1`).bind(Number(body.id), body.status).run();
    if (!r.meta.changes) return json(404, { error: "Report not found." });
    await logAdmin(db, admin.username, "report", "", `#${body.id} ${body.status}`);
    return json(200, { ok: true });
  }
  if (action === "reset-board") {
    if (!(body.game in SCORED_GAMES)) return json(400, { error: "Pick a game." });
    const r = await db.prepare(`DELETE FROM best_scores WHERE game = ?1`).bind(body.game).run();
    await logAdmin(db, admin.username, "reset-board", "", `${body.game} (${r.meta.changes} scores)`);
    return json(200, { ok: true, removed: r.meta.changes });
  }
  if (action === "signout-all") {
    const { results } = await db.prepare(`SELECT DISTINCT u.* FROM sessions s JOIN users u ON u.id = s.user_id`).all();
    const keep = results.filter(isAdmin).map(u => u.id);
    const r = await db.prepare(`DELETE FROM sessions WHERE user_id NOT IN (SELECT value FROM json_each(?1))`).bind(JSON.stringify(keep)).run();
    await logAdmin(db, admin.username, "signout-all", "", `${r.meta.changes} sessions`);
    return json(200, { ok: true, removed: r.meta.changes });
  }
  if (!ADMIN_ACTIONS.has(action)) return json(400, { error: "Unknown action." });
  const u = typeof body.username === "string" ? await userByName(db, body.username) : null;
  if (!u) return json(404, { error: "No player with that name." });
  // Staff can only act on players below them. On yourself: notes, messages, badges and scores only.
  if (u.id === admin.id ? !["note", "special", "notice", "set-score"].includes(action) : level(u) >= level(admin))
    return json(403, { error: u.id === admin.id ? "You can't do that to yourself." : `You can't do that to ${level(u) === 3 ? "the owner" : `${roleOf(u) === "admin" ? "an" : "a"} ${ROLE_NAMES[roleOf(u)]}`}.` });
  if (action === "role") {
    const role = ["", "mod", "admin"].includes(body.role) ? body.role : null;
    if (role === null) return json(400, { error: "Pick a role." });
    if (role && u.banned) return json(400, { error: "Unban them first." });
    await db.prepare(`UPDATE users SET role = ?2 WHERE id = ?1`).bind(u.id, role).run();
    if (role) await db.prepare(`INSERT INTO notices (user_id, text, at) VALUES (?1, ?2, ?3)`).bind(u.id,
      `You're now ${role === "admin" ? "an" : "a"} ${ROLE_NAMES[role]} on nyxar! Open the admin panel from your account menu. Please use it kindly.`, Date.now()).run();
    await logAdmin(db, admin.username, "role", u.username, role ? ROLE_NAMES[role] : "removed staff role");
    return json(200, { ok: true, role });
  }
  if (action === "note") {
    await db.prepare(`UPDATE users SET note = ?2 WHERE id = ?1`).bind(u.id, String(body.note || "").slice(0, 1000)).run();
    await logAdmin(db, admin.username, "note", u.username, "");
    return json(200, { ok: true });
  }
  if (action === "special") {
    if (!SPECIAL_BADGES.includes(body.badge)) return json(400, { error: "Unknown badge." });
    const set = new Set(specialList(u));
    body.on ? set.add(body.badge) : set.delete(body.badge);
    await db.prepare(`UPDATE users SET special = ?2 WHERE id = ?1`).bind(u.id, [...set].join(",")).run();
    await logAdmin(db, admin.username, body.on ? "special-give" : "special-take", u.username, body.badge);
    return json(200, { ok: true, special: [...set] });
  }
  if (action === "notice") {
    const text = String(body.text || "").trim().slice(0, 500);
    if (!text) return json(400, { error: "Write a message first." });
    await db.prepare(`INSERT INTO notices (user_id, text, at) VALUES (?1, ?2, ?3)`).bind(u.id, text, Date.now()).run();
    await logAdmin(db, admin.username, "notice", u.username, text.slice(0, 80));
    return json(200, { ok: true });
  }
  if (action === "set-score") {
    const score = Number(body.score);
    if (!(body.game in SCORED_GAMES)) return json(400, { error: "Pick a game." });
    if (!Number.isInteger(score) || score < 0 || score > 1e12) return json(400, { error: "Enter a whole number." });
    await db.prepare(`INSERT INTO best_scores (user_id, game, score, updated_at) VALUES (?1, ?2, ?3, ?4)
        ON CONFLICT (user_id, game) DO UPDATE SET score = excluded.score, updated_at = excluded.updated_at`).bind(u.id, body.game, score, Date.now()).run();
    await logAdmin(db, admin.username, "set-score", u.username, `${body.game}: ${score}`);
    return json(200, { ok: true });
  }
  let detail = "";
  if (action === "warn") {
    const reason = String(body.reason || "").trim().slice(0, 300);
    if (!reason) return json(400, { error: "Say why you're warning them." });
    await db.batch([
      db.prepare(`UPDATE users SET warnings = warnings + 1 WHERE id = ?1`).bind(u.id),
      db.prepare(`INSERT INTO notices (user_id, text, at) VALUES (?1, ?2, ?3)`).bind(u.id, `⚠️ Warning from the nyxar team: ${reason}`, Date.now())]);
    await logAdmin(db, admin.username, "warn", u.username, reason.slice(0, 80));
    return json(200, { ok: true, warnings: (u.warnings || 0) + 1 });
  }
  if (action === "ban") {
    const hours = Math.min(Math.max(Number(body.hours) || 0, 0), 24 * 365);
    const reason = String(body.reason || "").trim().slice(0, 300);
    const until = hours ? Date.now() + hours * 3_600_000 : 0;
    await db.batch([
      db.prepare(`UPDATE users SET banned = 1, role = '', ban_until = ?2, ban_reason = ?3 WHERE id = ?1`).bind(u.id, until, reason),
      db.prepare(`DELETE FROM sessions WHERE user_id = ?1`).bind(u.id)]);
    detail = `${hours ? (hours < 24 ? `${hours}h` : `${Math.round(hours / 24)}d`) : "forever"}${reason ? `: ${reason.slice(0, 60)}` : ""}`;
  }
  if (action === "unban") await db.prepare(`UPDATE users SET banned = 0, ban_until = 0, ban_reason = '' WHERE id = ?1`).bind(u.id).run();
  if (action === "signout") await db.prepare(`DELETE FROM sessions WHERE user_id = ?1`).bind(u.id).run();
  if (action === "clear-badges") await db.prepare(`UPDATE users SET badges = '' WHERE id = ?1`).bind(u.id).run();
  if (action === "remove-score") {
    const game = body.game;
    if (game === "*") { await db.prepare(`DELETE FROM best_scores WHERE user_id = ?1`).bind(u.id).run(); detail = "all games"; }
    else if (game in SCORED_GAMES) { await db.prepare(`DELETE FROM best_scores WHERE user_id = ?1 AND game = ?2`).bind(u.id, game).run(); detail = game; }
    else return json(400, { error: "Pick a game." });
  }
  if (action === "rename") {
    const name = typeof body.newName === "string" ? body.newName.trim() : "";
    const problem = usernameProblem(name) || extraNameProblem(await siteSettings(db), name);
    if (problem) return json(400, { error: problem });
    if (name.toLowerCase() !== u.username_lower && await userByName(db, name)) return json(409, { error: "That username is taken." });
    await db.prepare(`UPDATE users SET username = ?2, username_lower = ?3 WHERE id = ?1`).bind(u.id, name, name.toLowerCase()).run();
    detail = `→ ${name}`;
  }
  if (action === "delete") await db.batch([
    db.prepare(`DELETE FROM reports WHERE target_id = ?1 OR reporter_id = ?1`).bind(u.id),
    db.prepare(`DELETE FROM notices WHERE user_id = ?1`).bind(u.id),
    db.prepare(`DELETE FROM best_scores WHERE user_id = ?1`).bind(u.id),
    db.prepare(`DELETE FROM sessions WHERE user_id = ?1`).bind(u.id),
    db.prepare(`DELETE FROM codes WHERE user_id = ?1`).bind(u.id),
    db.prepare(`DELETE FROM users WHERE id = ?1`).bind(u.id)]);
  await logAdmin(db, admin.username, action, u.username, detail);
  return json(200, { ok: true });
}

// ---------- API ----------
async function handleApi(req, env, url) {
  const db = env.DB;
  ENV = env;
  const route = `${req.method} ${url.pathname}`;
  try {
    if (db) { await setup(db); await sweepBans(db); }
    if (route === "GET /api/status") return json(200, { accounts: !!db, email: !!db && mailOn(env), games: Object.keys(SCORED_GAMES),
      site: db ? publicSite(await siteSettings(db)) : publicSite(DEFAULT_SITE) });

    if (route === "GET /api/leaderboard") {
      const game = url.searchParams.get("game");
      if (!(game in SCORED_GAMES)) return json(404, { error: "No leaderboard for that game." });
      if (!db) return json(200, { game, entries: [], players: 0, me: null, accounts: false });
      await setup(db);
      const limit = Math.min(100, Math.max(1, parseInt(url.searchParams.get("limit")) || 50));
      const { results } = await db.prepare(`SELECT u.username, u.username_lower, u.email, u.email_verified, u.role, b.score, b.updated_at AS at
        FROM best_scores b JOIN users u ON u.id = b.user_id
        WHERE b.game = ?1 AND u.banned = 0 ORDER BY b.score DESC, b.updated_at ASC LIMIT ?2`).bind(game, limit).all();
      const entries = results.map((e, i) => ({ rank: i + 1, username: e.username, score: e.score, at: new Date(e.at).toISOString(),
        ...(isAdmin(e) ? { role: roleOf(e) } : {}) }));
      const user = await currentUser(req, db);
      let me = null;
      if (user) {
        const mine = (await userBests(db, user.id))[game];
        if (mine !== undefined) me = { username: user.username, score: mine, rank: await rank(db, game, mine) };
      }
      const players = (await db.prepare(`SELECT count(*) AS n FROM best_scores b JOIN users u ON u.id = b.user_id WHERE b.game = ?1 AND u.banned = 0`).bind(game).first()).n;
      return json(200, { game, entries, players, me });
    }

    if (!db) return json(503, { error: "Accounts aren't turned on yet." });
    await setup(db);

    if (route === "GET /api/profile") {
      const name = url.searchParams.get("u") || "";
      const u = NAME_RE.test(name) ? await userByName(db, name) : null;
      if (!u || u.banned) return json(404, { error: "No player with that name." });
      const { results } = await db.prepare(`SELECT b.game, b.score,
          (SELECT count(*) FROM best_scores o JOIN users ou ON ou.id = o.user_id WHERE o.game = b.game AND o.score > b.score AND ou.banned = 0) + 1 AS rank
          FROM best_scores b WHERE b.user_id = ?1`).bind(u.id).all();
      const scores = Object.fromEntries(results.map(r => [r.game, { score: r.score, rank: r.rank }]));
      return json(200, { user: publicUser(u), scores, badges: badgeList(u), special: specialList(u), ...(isAdmin(u) ? { admin: true, role: roleOf(u) } : {}) });
    }

    if (route === "GET /api/community") {
      const r = await db.prepare(`SELECT (SELECT count(*) FROM users WHERE banned = 0) AS players, (SELECT count(*) FROM best_scores) AS scores`).first();
      return json(200, { players: r.players, scores: r.scores });
    }

    if (route === "GET /api/me") {
      const user = await currentUser(req, db);
      if (!user) return json(200, { user: null });
      const notices = (await db.prepare(`SELECT id, text, at FROM notices WHERE user_id = ?1 AND seen = 0 ORDER BY id`).bind(user.id).all()).results;
      return json(200, { user: privateUser(user), best: await userBests(db, user.id), badges: badgeList(user), special: specialList(user), notices });
    }

    if (url.pathname.startsWith("/api/admin/") && req.method === "GET") {
      const user = await currentUser(req, db);
      if (!isAdmin(user)) return json(403, { error: "Admins only." });
      return adminGet(route, url, db, user);
    }

    // Everything below changes data: only accept same-site JSON requests
    if (req.method !== "POST") return json(404, { error: "Not found." });
    const origin = req.headers.get("Origin");
    if (origin) {
      let same = false;
      try { same = new URL(origin).host === url.host; } catch {}
      if (!same) return json(403, { error: "Bad origin." });
    }
    if (!(req.headers.get("Content-Type") || "").startsWith("application/json")) return json(415, { error: "Send JSON." });
    const text = await req.text();
    if (text.length > 4096) return json(400, { error: "Bad request." });
    let body;
    try { body = text ? JSON.parse(text) : {}; } catch { return json(400, { error: "Bad request." }); }
    if (!body || typeof body !== "object") return json(400, { error: "Bad request." });
    const ip = req.headers.get("CF-Connecting-IP") || "?";

    if (route === "POST /api/signup") {
      const { username, password } = body;
      const email = typeof body.email === "string" && body.email.trim() && mailOn(env) ? body.email.trim().toLowerCase() : null;
      const adminSignup = typeof username === "string" && adminNames(env).includes(username.toLowerCase());
      if (!adminSignup && !(await siteSettings(db)).signups) return json(403, { error: "Sign-ups are closed right now. Check back later!" });
      if (!adminSignup && await limited(db, `signup:${ip}`, 5, 3_600_000)) return json(429, { error: "Too many new accounts from here. Try again later." });
      if (adminSignup) {
        // Only whoever can read the admin inbox can create the admin account
        if (passwordProblem(password)) return json(400, { error: passwordProblem(password) });
        if (!mailOn(env) || !adminEmail(env)) return json(400, { error: "That username is reserved." });
        if (email !== adminEmail(env)) return json(400, { error: "That's the admin name. Put the admin email in the Email box to create it." });
        if (await userByName(db, username)) return json(409, { error: "That username is taken." });
        const purpose = `admin:${username.toLowerCase()}`;
        if (!body.code) {
          if (await limited(db, `admin-signup`, 5, 3_600_000)) return json(429, { error: "Too many tries. Try again later." });
          const code = await makeCode(db, 0, purpose, email);
          try { await sendMail(env, email, `${code} is your nyxar admin code`, [`Someone is creating the admin account ${username} on nyxar.cloud.`, "Enter this code to finish:", code, "If this wasn't you, ignore this email. No account was made."]); }
          catch { return json(502, { error: "Couldn't send the email. Try again in a bit." }); }
          return json(202, { needCode: true, message: `We sent a code to ${email}. Enter it to finish.` });
        }
        const r = await useCode(db, 0, purpose, String(body.code), email);
        if (r !== "ok") return json(400, { error: r });
      } else {
        const problem = usernameProblem(username) || extraNameProblem(await siteSettings(db), username) || passwordProblem(password) || (email && emailProblem(email));
        if (problem) return json(400, { error: problem });
      }
      const user = await db.prepare(`INSERT INTO users (username, username_lower, pass_hash, created_at, email, email_verified) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
          ON CONFLICT (username_lower) DO NOTHING RETURNING *`)
        .bind(username, username.toLowerCase(), await hashPassword(password), new Date().toISOString(), email, adminSignup ? 1 : 0).first();
      if (!user) return json(409, { error: "That username is taken." });
      if (email && !adminSignup) { try { await sendVerify(env, db, user, email); } catch {} }
      if (adminSignup) await logAdmin(db, user.username, "admin-created", user.username, "");
      return startSession(db, url, user, 201);
    }

    if (route === "POST /api/login") {
      if (await limited(db, `login:${ip}`, 10, 600_000)) return json(429, { error: "Too many tries. Wait a few minutes." });
      const { username, password } = body;
      if (typeof username !== "string" || typeof password !== "string" || password.length > 128 || username.length > 32)
        return json(400, { error: "Enter your username and password." });
      const user = await userByName(db, username);
      const ok = await checkPassword(password, user && user.pass_hash);
      if (!user || !ok) return json(401, { error: "Wrong username or password." });
      if (user.banned && user.ban_until && user.ban_until <= Date.now()) {
        await db.prepare(`UPDATE users SET banned = 0, ban_until = 0, ban_reason = '' WHERE id = ?1`).bind(user.id).run();
        user.banned = 0;
      }
      if (user.banned) return json(403, { error: banText(user), banned: { until: user.ban_until || 0, reason: user.ban_reason || "" } });
      return startSession(db, url, user);
    }

    // Forgot password: email a reset code to the account's checked email
    if (route === "POST /api/forgot") {
      if (!mailOn(env)) return json(503, { error: "Password reset isn't turned on yet." });
      if (await limited(db, `forgot:${ip}`, 5, 3_600_000)) return json(429, { error: "Too many tries. Try again later." });
      const name = typeof body.username === "string" ? body.username.trim() : "";
      const answer = { ok: true, message: "If that account has an email, we sent it a code. Check your inbox (and spam)." };
      const user = NAME_RE.test(name) ? await userByName(db, name) : null;
      if (!user || !user.email || !user.email_verified) return json(200, answer);
      if (await limited(db, `forgot-user:${user.id}`, 3, 3_600_000)) return json(200, answer);
      const code = await makeCode(db, user.id, "reset", user.email);
      try {
        await sendMail(env, user.email, `${code} is your nyxar reset code`, [`Hi ${user.username}!`, "Someone asked to reset your nyxar password. Enter this code to pick a new one:", code,
          "It works for 15 minutes. If this wasn't you, ignore this email. Your password won't change."]);
      } catch { return json(502, { error: "Couldn't send the email. Try again in a bit." }); }
      return json(200, answer);
    }

    if (route === "POST /api/reset") {
      if (await limited(db, `reset:${ip}`, 10, 600_000)) return json(429, { error: "Too many tries. Wait a few minutes." });
      const name = typeof body.username === "string" ? body.username.trim() : "";
      const user = NAME_RE.test(name) ? await userByName(db, name) : null;
      if (!user) return json(400, { error: "That code has expired. Ask for a new one." });
      const problem = passwordProblem(body.password);
      if (problem) return json(400, { error: problem });
      const r = await useCode(db, user.id, "reset", body.code, user.email);
      if (r !== "ok") return json(400, { error: r });
      await db.batch([
        db.prepare(`UPDATE users SET pass_hash = ?2 WHERE id = ?1`).bind(user.id, await hashPassword(body.password)),
        db.prepare(`DELETE FROM sessions WHERE user_id = ?1`).bind(user.id),
      ]);
      return startSession(db, url, user);
    }

    if (route === "POST /api/logout") {
      const token = readCookie(req, COOKIE);
      if (token) await db.prepare(`DELETE FROM sessions WHERE token_hash = ?1`).bind(await sha256(token)).run();
      return json(200, { ok: true }, { "Set-Cookie": sessionCookie(url, "", 0) });
    }

    const user = await currentUser(req, db);
    if (!user) return json(401, { error: "Sign in first." });

    if (route === "POST /api/scores") {
      if (!(await siteSettings(db)).scores) return json(503, { error: "Leaderboards are paused right now. Your score wasn't saved." });
      if (await limited(db, `score:${user.id}`, 30, 60_000)) return json(429, { error: "Slow down." });
      const { game } = body;
      const score = Number(body.score);
      if (!(game in SCORED_GAMES)) return json(400, { error: "That game doesn't have a leaderboard." });
      if (!Number.isInteger(score) || score < 0 || score > capFor(await siteSettings(db), game)) return json(400, { error: "That score doesn't look right." });
      const prev = await db.prepare(`SELECT score FROM best_scores WHERE user_id = ?1 AND game = ?2`).bind(user.id, game).first();
      const newBest = !prev || score > prev.score;
      if (newBest) await db.prepare(`INSERT INTO best_scores (user_id, game, score, updated_at) VALUES (?1, ?2, ?3, ?4)
          ON CONFLICT (user_id, game) DO UPDATE SET score = excluded.score, updated_at = excluded.updated_at
          WHERE best_scores.score < excluded.score`).bind(user.id, game, score, Date.now()).run();
      const best = Math.max(score, prev ? prev.score : 0);
      return json(200, { best, newBest, rank: await rank(db, game, best) });
    }

    if (route === "POST /api/admin/action") {
      if (!isAdmin(user)) return json(403, { error: "Admins only." });
      if (await limited(db, `admin:${user.id}`, 60, 60_000)) return json(429, { error: "Slow down." });
      return adminAction(db, user, body);
    }

    if (route === "POST /api/email") {
      if (!mailOn(env)) return json(503, { error: "Email isn't turned on yet." });
      if (await limited(db, `mail:${user.id}`, 5, 3_600_000) || await limited(db, `mail-ip:${ip}`, 15, 3_600_000))
        return json(429, { error: "Too many emails. Try again later." });
      if (isOwner(user)) return json(400, { error: "The owner account's email can't be changed." });
      const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
      const problem = emailProblem(email);
      if (problem) return json(400, { error: problem });
      if (email !== user.email || user.email_verified)
        await db.prepare(`UPDATE users SET email = ?2, email_verified = 0 WHERE id = ?1`).bind(user.id, email).run();
      try { await sendVerify(env, db, user, email); }
      catch { return json(502, { error: "Couldn't send the email. Check the address and try again." }); }
      return json(200, { user: privateUser({ ...user, email, email_verified: 0 }) });
    }

    if (route === "POST /api/email/verify") {
      if (await limited(db, `verify:${user.id}`, 10, 600_000)) return json(429, { error: "Too many tries. Wait a few minutes." });
      if (!user.email) return json(400, { error: "Add an email first." });
      const r = await useCode(db, user.id, "verify", body.code, user.email);
      if (r !== "ok") return json(400, { error: r });
      await db.prepare(`UPDATE users SET email_verified = 1 WHERE id = ?1`).bind(user.id).run();
      return json(200, { user: privateUser({ ...user, email_verified: 1 }) });
    }

    if (route === "POST /api/email/remove") {
      if (await limited(db, `pw:${ip}`, 8, 600_000)) return json(429, { error: "Too many tries. Wait a few minutes." });
      if (isOwner(user)) return json(400, { error: "The owner account's email can't be removed." });
      if (typeof body.password !== "string" || body.password.length > 128 || !(await checkPassword(body.password, user.pass_hash)))
        return json(401, { error: "Wrong password." });
      await db.batch([
        db.prepare(`UPDATE users SET email = NULL, email_verified = 0 WHERE id = ?1`).bind(user.id),
        db.prepare(`DELETE FROM codes WHERE user_id = ?1`).bind(user.id),
      ]);
      return json(200, { user: privateUser({ ...user, email: null, email_verified: 0 }) });
    }

    if (route === "POST /api/change-password") {
      if (await limited(db, `pw:${ip}`, 8, 600_000)) return json(429, { error: "Too many tries. Wait a few minutes." });
      const { current, next } = body;
      if (typeof current !== "string" || current.length > 128 || !(await checkPassword(current, user.pass_hash)))
        return json(401, { error: "Your current password is wrong." });
      const problem = passwordProblem(next);
      if (problem) return json(400, { error: problem });
      const keep = await sha256(readCookie(req, COOKIE) || "");
      await db.batch([
        db.prepare(`UPDATE users SET pass_hash = ?2 WHERE id = ?1`).bind(user.id, await hashPassword(next)),
        db.prepare(`DELETE FROM sessions WHERE user_id = ?1 AND token_hash <> ?2`).bind(user.id, keep),
      ]);
      return json(200, { ok: true });
    }

    if (route === "POST /api/report") {
      if (await limited(db, `report:${user.id}`, 5, 3_600_000)) return json(429, { error: "You've sent a lot of reports. Try again later." });
      const target = typeof body.username === "string" && NAME_RE.test(body.username) ? await userByName(db, body.username) : null;
      if (!target) return json(404, { error: "No player with that name." });
      if (target.id === user.id) return json(400, { error: "You can't report yourself." });
      if (!REPORT_REASONS.includes(body.reason)) return json(400, { error: "Pick a reason." });
      const dupe = await db.prepare(`SELECT id FROM reports WHERE reporter_id = ?1 AND target_id = ?2 AND status = 'open'`).bind(user.id, target.id).first();
      if (!dupe) await db.prepare(`INSERT INTO reports (at, reporter_id, target_id, reason, details) VALUES (?1, ?2, ?3, ?4, ?5)`)
        .bind(Date.now(), user.id, target.id, body.reason, String(body.details || "").slice(0, 300)).run();
      return json(200, { ok: true });
    }

    if (route === "POST /api/notices/seen") {
      await db.prepare(`UPDATE notices SET seen = 1 WHERE user_id = ?1`).bind(user.id).run();
      return json(200, { ok: true });
    }

    if (route === "POST /api/badges") {
      if (await limited(db, `badges:${user.id}`, 20, 60_000)) return json(429, { error: "Slow down." });
      const ids = body.badges;
      if (!Array.isArray(ids) || ids.length > 60 || !ids.every(x => typeof x === "string" && BADGE_RE.test(x)))
        return json(400, { error: "Bad badges." });
      const merged = [...new Set([...badgeList(user), ...ids])].slice(0, 60);
      await db.prepare(`UPDATE users SET badges = ?2 WHERE id = ?1`).bind(user.id, merged.join(",")).run();
      return json(200, { badges: merged });
    }

    if (route === "POST /api/delete-account") {
      if (await limited(db, `delete:${ip}`, 5, 600_000)) return json(429, { error: "Too many tries. Wait a few minutes." });
      if (typeof body.password !== "string" || body.password.length > 128 || !(await checkPassword(body.password, user.pass_hash)))
        return json(401, { error: "Wrong password." });
      await db.batch([
        db.prepare(`DELETE FROM best_scores WHERE user_id = ?1`).bind(user.id),
        db.prepare(`DELETE FROM sessions WHERE user_id = ?1`).bind(user.id),
        db.prepare(`DELETE FROM codes WHERE user_id = ?1`).bind(user.id),
        db.prepare(`DELETE FROM reports WHERE target_id = ?1 OR reporter_id = ?1`).bind(user.id),
        db.prepare(`DELETE FROM notices WHERE user_id = ?1`).bind(user.id),
        db.prepare(`DELETE FROM users WHERE id = ?1`).bind(user.id),
      ]);
      return json(200, { ok: true }, { "Set-Cookie": sessionCookie(url, "", 0) });
    }

    return json(404, { error: "Not found." });
  } catch (e) {
    console.error("API error:", e && e.stack || e);
    return json(500, { error: "Something went wrong. Try again." });
  }
}
