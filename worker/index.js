// nyxar.cloud on Cloudflare: serves the site from /public and runs the
// accounts + leaderboards API on /api/* using a D1 database (binding "DB").
// Same API as api.js (the Node/Railway version), so the site works on either.
import { SCORED_GAMES, SESSION_DAYS, COOKIE, usernameProblem, passwordProblem, BADGE_RE, NAME_RE } from "../rules.js";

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
    return env.ASSETS.fetch(req);
  },
};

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
  ]).catch(e => { ready = null; throw e; });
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
  return (await db.prepare(`SELECT count(*) AS n FROM best_scores WHERE game = ?1 AND score > ?2`).bind(game, score).first()).n + 1;
}
async function currentUser(req, db) {
  const token = readCookie(req, COOKIE);
  if (!token) return null;
  return db.prepare(`SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?1 AND s.expires_at > ?2`)
    .bind(await sha256(token), Date.now()).first();
}
async function startSession(db, url, user, status = 200) {
  const token = b64url(crypto.getRandomValues(new Uint8Array(32)));
  await db.prepare(`INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?1, ?2, ?3)`)
    .bind(await sha256(token), user.id, Date.now() + SESSION_DAYS * 86400_000).run();
  return json(status, { user: publicUser(user), best: await userBests(db, user.id) },
    { "Set-Cookie": sessionCookie(url, token, SESSION_DAYS * 86400) });
}

// ---------- API ----------
async function handleApi(req, env, url) {
  const db = env.DB;
  const route = `${req.method} ${url.pathname}`;
  try {
    if (route === "GET /api/status") return json(200, { accounts: !!db, games: Object.keys(SCORED_GAMES) });

    if (route === "GET /api/leaderboard") {
      const game = url.searchParams.get("game");
      if (!(game in SCORED_GAMES)) return json(404, { error: "No leaderboard for that game." });
      if (!db) return json(200, { game, entries: [], players: 0, me: null, accounts: false });
      await setup(db);
      const limit = Math.min(100, Math.max(1, parseInt(url.searchParams.get("limit")) || 50));
      const { results } = await db.prepare(`SELECT u.username, b.score, b.updated_at AS at FROM best_scores b JOIN users u ON u.id = b.user_id
        WHERE b.game = ?1 ORDER BY b.score DESC, b.updated_at ASC LIMIT ?2`).bind(game, limit).all();
      const entries = results.map((e, i) => ({ rank: i + 1, username: e.username, score: e.score, at: new Date(e.at).toISOString() }));
      const user = await currentUser(req, db);
      let me = null;
      if (user) {
        const mine = (await userBests(db, user.id))[game];
        if (mine !== undefined) me = { username: user.username, score: mine, rank: await rank(db, game, mine) };
      }
      const players = (await db.prepare(`SELECT count(*) AS n FROM best_scores WHERE game = ?1`).bind(game).first()).n;
      return json(200, { game, entries, players, me });
    }

    if (!db) return json(503, { error: "Accounts aren't turned on yet." });
    await setup(db);

    if (route === "GET /api/profile") {
      const name = url.searchParams.get("u") || "";
      const u = NAME_RE.test(name) ? await userByName(db, name) : null;
      if (!u) return json(404, { error: "No player with that name." });
      const { results } = await db.prepare(`SELECT b.game, b.score,
          (SELECT count(*) FROM best_scores o WHERE o.game = b.game AND o.score > b.score) + 1 AS rank
          FROM best_scores b WHERE b.user_id = ?1`).bind(u.id).all();
      const scores = Object.fromEntries(results.map(r => [r.game, { score: r.score, rank: r.rank }]));
      return json(200, { user: publicUser(u), scores, badges: badgeList(u) });
    }

    if (route === "GET /api/community") {
      const r = await db.prepare(`SELECT (SELECT count(*) FROM users) AS players, (SELECT count(*) FROM best_scores) AS scores`).first();
      return json(200, { players: r.players, scores: r.scores });
    }

    if (route === "GET /api/me") {
      const user = await currentUser(req, db);
      return json(200, user ? { user: publicUser(user), best: await userBests(db, user.id), badges: badgeList(user) } : { user: null });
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
      if (await limited(db, `signup:${ip}`, 5, 3_600_000)) return json(429, { error: "Too many new accounts from here. Try again later." });
      const { username, password } = body;
      const problem = usernameProblem(username) || passwordProblem(password);
      if (problem) return json(400, { error: problem });
      const user = await db.prepare(`INSERT INTO users (username, username_lower, pass_hash, created_at) VALUES (?1, ?2, ?3, ?4)
          ON CONFLICT (username_lower) DO NOTHING RETURNING *`)
        .bind(username, username.toLowerCase(), await hashPassword(password), new Date().toISOString()).first();
      if (!user) return json(409, { error: "That username is taken." });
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
      if (await limited(db, `score:${user.id}`, 30, 60_000)) return json(429, { error: "Slow down." });
      const { game } = body;
      const score = Number(body.score);
      if (!(game in SCORED_GAMES)) return json(400, { error: "That game doesn't have a leaderboard." });
      if (!Number.isInteger(score) || score < 0 || score > SCORED_GAMES[game]) return json(400, { error: "That score doesn't look right." });
      const prev = await db.prepare(`SELECT score FROM best_scores WHERE user_id = ?1 AND game = ?2`).bind(user.id, game).first();
      const newBest = !prev || score > prev.score;
      if (newBest) await db.prepare(`INSERT INTO best_scores (user_id, game, score, updated_at) VALUES (?1, ?2, ?3, ?4)
          ON CONFLICT (user_id, game) DO UPDATE SET score = excluded.score, updated_at = excluded.updated_at
          WHERE best_scores.score < excluded.score`).bind(user.id, game, score, Date.now()).run();
      const best = Math.max(score, prev ? prev.score : 0);
      return json(200, { best, newBest, rank: await rank(db, game, best) });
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
