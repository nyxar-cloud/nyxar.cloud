// Accounts + leaderboards API for nyxar.cloud.
// Uses Postgres when DATABASE_URL is set (Railway), otherwise an in-memory
// store for local testing. In production without a database, accounts are off.
import { randomBytes, scrypt as scryptCb, timingSafeEqual, createHash } from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(scryptCb);

// ---------- Games that report scores (slug -> highest believable score) ----------
export const SCORED_GAMES = {
  "2048": 5_000_000,
  "hextris": 10_000_000,
  "clumsy-bird": 10_000,
  "radius-raid": 100_000_000,
  "breakout": 10_000_000,
  "tower": 100_000,
  "dino": 1_000_000,
  "snake": 100_000,
};

const SESSION_DAYS = 30;
const COOKIE = "nyx_session";
const RESERVED = new Set(["admin", "administrator", "nyxar", "moderator", "mod", "staff", "support", "root", "system", "owner", "official"]);
// Basic filter for usernames (checked against a squashed lowercase version)
const BLOCKED = ["fuck", "shit", "bitch", "cunt", "nigg", "fag", "retard", "porn", "sex", "dick", "pussy", "cock", "whore", "slut", "rape", "nazi", "hitler", "kkk", "penis", "vagina", "anal", "cum", "tits", "boob"];

// ---------- Stores ----------
function memoryStore() {
  const users = new Map(), byName = new Map(), sessions = new Map(), best = new Map();
  let nextId = 1;
  return {
    kind: "memory",
    async init() {},
    async createUser(name, hash) {
      if (byName.has(name.toLowerCase())) return null;
      const u = { id: nextId++, username: name, pass_hash: hash, created_at: new Date() };
      users.set(u.id, u); byName.set(name.toLowerCase(), u.id); return u;
    },
    async userByName(name) { const id = byName.get(name.toLowerCase()); return id ? users.get(id) : null; },
    async userById(id) { return users.get(id) || null; },
    async deleteUser(id) {
      const u = users.get(id); if (!u) return;
      users.delete(id); byName.delete(u.username.toLowerCase());
      for (const [k, s] of sessions) if (s.user_id === id) sessions.delete(k);
      for (const k of best.keys()) if (k.startsWith(id + ":")) best.delete(k);
    },
    async createSession(tokenHash, userId, expires) { sessions.set(tokenHash, { user_id: userId, expires_at: expires }); },
    async sessionUser(tokenHash) {
      const s = sessions.get(tokenHash);
      if (!s || s.expires_at < new Date()) { sessions.delete(tokenHash); return null; }
      return users.get(s.user_id) || null;
    },
    async deleteSession(tokenHash) { sessions.delete(tokenHash); },
    async submit(userId, game, score) {
      const k = `${userId}:${game}`, prev = best.get(k);
      if (!prev || score > prev.score) best.set(k, { user_id: userId, game, score, updated_at: new Date() });
      return { best: Math.max(score, prev ? prev.score : 0), newBest: !prev || score > prev.score };
    },
    async rank(game, score) { let n = 0; for (const b of best.values()) if (b.game === game && b.score > score) n++; return n + 1; },
    async top(game, limit) {
      return [...best.values()].filter(b => b.game === game)
        .sort((a, b) => b.score - a.score || a.updated_at - b.updated_at).slice(0, limit)
        .map(b => ({ username: users.get(b.user_id).username, score: b.score, at: b.updated_at }));
    },
    async userBests(userId) {
      const out = {}; for (const b of best.values()) if (b.user_id === userId) out[b.game] = b.score; return out;
    },
    async players(game) { let n = 0; for (const b of best.values()) if (b.game === game) n++; return n; },
    async setPassword(id, hash) { const u = users.get(id); if (u) u.pass_hash = hash; },
    async endOtherSessions(userId, keepHash) { for (const [k, s] of sessions) if (s.user_id === userId && k !== keepHash) sessions.delete(k); },
    async setBadges(id, list) { const u = users.get(id); if (u) u.badges = list.join(","); },
    async userRanks(userId) {
      const out = {};
      for (const b of best.values()) if (b.user_id === userId) out[b.game] = { score: b.score, rank: await this.rank(b.game, b.score) };
      return out;
    },
    async counts() { return { players: users.size, scores: best.size }; },
  };
}

async function pgStore(url) {
  const { default: pg } = await import("pg");
  const pool = new pg.Pool({
    connectionString: url,
    max: 5,
    ssl: /sslmode=require/.test(url) ? { rejectUnauthorized: false } : undefined,
  });
  const q = (text, params) => pool.query(text, params);
  return {
    kind: "postgres",
    async init() {
      await q(`CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        username TEXT NOT NULL,
        username_lower TEXT NOT NULL UNIQUE,
        pass_hash TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
      await q(`CREATE TABLE IF NOT EXISTS sessions (
        token_hash TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        expires_at TIMESTAMPTZ NOT NULL)`);
      await q(`CREATE TABLE IF NOT EXISTS best_scores (
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        game TEXT NOT NULL,
        score BIGINT NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (user_id, game))`);
      await q(`ALTER TABLE users ADD COLUMN IF NOT EXISTS badges TEXT NOT NULL DEFAULT ''`);
      await q(`CREATE INDEX IF NOT EXISTS best_scores_rank ON best_scores (game, score DESC, updated_at)`);
      await q(`DELETE FROM sessions WHERE expires_at < now()`);
    },
    async createUser(name, hash) {
      const r = await q(`INSERT INTO users (username, username_lower, pass_hash) VALUES ($1, $2, $3)
                         ON CONFLICT (username_lower) DO NOTHING RETURNING *`, [name, name.toLowerCase(), hash]);
      return r.rows[0] || null;
    },
    async userByName(name) { return (await q(`SELECT * FROM users WHERE username_lower = $1`, [name.toLowerCase()])).rows[0] || null; },
    async userById(id) { return (await q(`SELECT * FROM users WHERE id = $1`, [id])).rows[0] || null; },
    async deleteUser(id) { await q(`DELETE FROM users WHERE id = $1`, [id]); },
    async createSession(tokenHash, userId, expires) {
      await q(`INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)`, [tokenHash, userId, expires]);
    },
    async sessionUser(tokenHash) {
      const r = await q(`SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
                         WHERE s.token_hash = $1 AND s.expires_at > now()`, [tokenHash]);
      return r.rows[0] || null;
    },
    async deleteSession(tokenHash) { await q(`DELETE FROM sessions WHERE token_hash = $1`, [tokenHash]); },
    async submit(userId, game, score) {
      const prev = (await q(`SELECT score FROM best_scores WHERE user_id = $1 AND game = $2`, [userId, game])).rows[0];
      const prevScore = prev ? Number(prev.score) : null;
      if (prevScore === null || score > prevScore) {
        await q(`INSERT INTO best_scores (user_id, game, score, updated_at) VALUES ($1, $2, $3, now())
                 ON CONFLICT (user_id, game) DO UPDATE SET score = EXCLUDED.score, updated_at = now()
                 WHERE best_scores.score < EXCLUDED.score`, [userId, game, score]);
      }
      return { best: Math.max(score, prevScore ?? 0), newBest: prevScore === null || score > prevScore };
    },
    async rank(game, score) {
      return Number((await q(`SELECT count(*) AS n FROM best_scores WHERE game = $1 AND score > $2`, [game, score])).rows[0].n) + 1;
    },
    async top(game, limit) {
      const r = await q(`SELECT u.username, b.score, b.updated_at AS at FROM best_scores b JOIN users u ON u.id = b.user_id
                         WHERE b.game = $1 ORDER BY b.score DESC, b.updated_at ASC LIMIT $2`, [game, limit]);
      return r.rows.map(x => ({ username: x.username, score: Number(x.score), at: x.at }));
    },
    async userBests(userId) {
      const r = await q(`SELECT game, score FROM best_scores WHERE user_id = $1`, [userId]);
      return Object.fromEntries(r.rows.map(x => [x.game, Number(x.score)]));
    },
    async players(game) { return Number((await q(`SELECT count(*) AS n FROM best_scores WHERE game = $1`, [game])).rows[0].n); },
    async setPassword(id, hash) { await q(`UPDATE users SET pass_hash = $2 WHERE id = $1`, [id, hash]); },
    async endOtherSessions(userId, keepHash) { await q(`DELETE FROM sessions WHERE user_id = $1 AND token_hash <> $2`, [userId, keepHash]); },
    async setBadges(id, list) { await q(`UPDATE users SET badges = $2 WHERE id = $1`, [id, list.join(",")]); },
    async userRanks(userId) {
      const r = await q(`SELECT b.game, b.score, (SELECT count(*) FROM best_scores o WHERE o.game = b.game AND o.score > b.score) + 1 AS rank
                         FROM best_scores b WHERE b.user_id = $1`, [userId]);
      return Object.fromEntries(r.rows.map(x => [x.game, { score: Number(x.score), rank: Number(x.rank) }]));
    },
    async counts() {
      const r = await q(`SELECT (SELECT count(*) FROM users) AS players, (SELECT count(*) FROM best_scores) AS scores`);
      return { players: Number(r.rows[0].players), scores: Number(r.rows[0].scores) };
    },
  };
}

// ---------- Helpers ----------
async function hashPassword(pw) {
  const salt = randomBytes(16);
  const key = await scrypt(pw, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString("base64")}$${key.toString("base64")}`;
}
async function checkPassword(pw, stored) {
  const [alg, saltB64, keyB64] = String(stored).split("$");
  if (alg !== "scrypt") return false;
  const key = Buffer.from(keyB64, "base64");
  const test = await scrypt(pw, Buffer.from(saltB64, "base64"), key.length, { N: 16384, r: 8, p: 1 });
  return timingSafeEqual(key, test);
}
const sha256 = s => createHash("sha256").update(s).digest("hex");
// Used to make failed logins take as long as real ones
let DUMMY_HASH = null;

function usernameProblem(name) {
  if (typeof name !== "string") return "Pick a username.";
  if (!/^[A-Za-z0-9_]{3,16}$/.test(name)) return "Usernames are 3–16 letters, numbers or _.";
  const squashed = name.toLowerCase().replace(/_/g, "").replace(/0/g, "o").replace(/1/g, "i").replace(/3/g, "e").replace(/4/g, "a").replace(/5/g, "s").replace(/7/g, "t");
  if (RESERVED.has(name.toLowerCase())) return "That username is reserved.";
  if (BLOCKED.some(w => squashed.includes(w))) return "Please pick a different username.";
  return null;
}
function passwordProblem(pw) {
  if (typeof pw !== "string" || pw.length < 6) return "Passwords need at least 6 characters.";
  if (pw.length > 128) return "That password is too long.";
  return null;
}

// Simple in-memory rate limiter: max `limit` hits per `windowMs` per key
const buckets = new Map();
function limited(key, limit, windowMs) {
  const now = Date.now();
  const b = buckets.get(key);
  if (!b || now - b.start > windowMs) { buckets.set(key, { start: now, n: 1 }); return false; }
  b.n++;
  return b.n > limit;
}
setInterval(() => { const now = Date.now(); for (const [k, b] of buckets) if (now - b.start > 3_600_000) buckets.delete(k); }, 600_000).unref();

function clientIp(req) {
  return String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || req.socket.remoteAddress || "?";
}
function readCookie(req, name) {
  const m = String(req.headers.cookie || "").match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`));
  return m ? decodeURIComponent(m[1]) : null;
}
function isHttps(req) {
  return req.headers["x-forwarded-proto"] === "https" || !/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host || "");
}
function sessionCookie(req, token, maxAgeSec) {
  return `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${isHttps(req) ? "; Secure" : ""}`;
}
function json(res, status, body, headers = {}) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers });
  res.end(JSON.stringify(body));
}
function readJson(req) {
  return new Promise((resolve, reject) => {
    let size = 0, data = "";
    req.on("data", c => { size += c.length; if (size > 4096) { reject(new Error("too big")); req.destroy(); } else data += c; });
    req.on("end", () => { try { resolve(data ? JSON.parse(data) : {}); } catch { reject(new Error("bad json")); } });
    req.on("error", reject);
  });
}
const publicUser = u => ({ username: u.username, since: u.created_at });
const badgeList = u => String(u.badges || "").split(",").filter(Boolean);

// ---------- Setup ----------
export async function createApi() {
  const url = process.env.DATABASE_URL;
  const production = !!(process.env.RAILWAY_ENVIRONMENT || process.env.RAILWAY_ENVIRONMENT_NAME || process.env.RAILWAY_PROJECT_ID || process.env.NODE_ENV === "production");
  let store = null;
  if (url) {
    try { store = await pgStore(url); await store.init(); console.log("Accounts: using Postgres"); }
    catch (e) { console.error("Accounts: could not connect to Postgres, accounts are off.", e.message); store = null; }
  } else if (!production) {
    store = memoryStore(); console.log("Accounts: using a temporary in-memory store (no DATABASE_URL)");
  } else {
    console.log("Accounts: off. Add a Postgres database on Railway to turn them on.");
  }
  DUMMY_HASH = await hashPassword(randomBytes(12).toString("hex"));

  async function currentUser(req) {
    const token = readCookie(req, COOKIE);
    if (!token || !store) return null;
    return store.sessionUser(sha256(token));
  }
  async function startSession(req, res, user, status = 200) {
    const token = randomBytes(32).toString("base64url");
    await store.createSession(sha256(token), user.id, new Date(Date.now() + SESSION_DAYS * 86400_000));
    json(res, status, { user: publicUser(user), best: await store.userBests(user.id) },
      { "Set-Cookie": sessionCookie(req, token, SESSION_DAYS * 86400) });
  }

  // Returns true if it handled the request
  return async function handleApi(req, res) {
    const url = new URL(req.url, "http://x");
    if (!url.pathname.startsWith("/api/")) return false;
    const route = `${req.method} ${url.pathname}`;

    try {
      if (route === "GET /api/status") return json(res, 200, { accounts: !!store, games: Object.keys(SCORED_GAMES) }), true;

      // Leaderboards can be read without an account
      if (route === "GET /api/leaderboard") {
        const game = url.searchParams.get("game");
        if (!(game in SCORED_GAMES)) return json(res, 404, { error: "No leaderboard for that game." }), true;
        if (!store) return json(res, 200, { game, entries: [], players: 0, me: null, accounts: false }), true;
        const limit = Math.min(100, Math.max(1, parseInt(url.searchParams.get("limit")) || 50));
        const entries = (await store.top(game, limit)).map((e, i) => ({ rank: i + 1, ...e }));
        const user = await currentUser(req);
        let me = null;
        if (user) {
          const mine = (await store.userBests(user.id))[game];
          if (mine !== undefined) me = { username: user.username, score: mine, rank: await store.rank(game, mine) };
        }
        return json(res, 200, { game, entries, players: await store.players(game), me }), true;
      }

      if (!store) return json(res, 503, { error: "Accounts aren't turned on yet." }), true;

      // Public profile: username, join date, best scores with ranks, badges
      if (route === "GET /api/profile") {
        const name = url.searchParams.get("u") || "";
        if (!/^[A-Za-z0-9_]{3,16}$/.test(name)) return json(res, 404, { error: "No player with that name." }), true;
        const u = await store.userByName(name);
        if (!u) return json(res, 404, { error: "No player with that name." }), true;
        return json(res, 200, { user: publicUser(u), scores: await store.userRanks(u.id), badges: badgeList(u) }), true;
      }

      if (route === "GET /api/community") return json(res, 200, await store.counts()), true;

      if (route === "GET /api/me") {
        const user = await currentUser(req);
        return json(res, 200, user ? { user: publicUser(user), best: await store.userBests(user.id), badges: badgeList(user) } : { user: null }), true;
      }

      // Everything below changes data: only accept same-site JSON requests
      if (req.method !== "POST") return json(res, 404, { error: "Not found." }), true;
      const origin = req.headers.origin;
      if (origin) {
        let same = false;
        try { same = new URL(origin).host === req.headers.host; } catch {}
        if (!same) return json(res, 403, { error: "Bad origin." }), true;
      }
      if (!String(req.headers["content-type"] || "").startsWith("application/json")) return json(res, 415, { error: "Send JSON." }), true;
      let body;
      try { body = await readJson(req); } catch { return json(res, 400, { error: "Bad request." }), true; }
      const ip = clientIp(req);

      if (route === "POST /api/signup") {
        if (limited(`signup:${ip}`, 5, 3_600_000)) return json(res, 429, { error: "Too many new accounts from here. Try again later." }), true;
        const { username, password } = body;
        const problem = usernameProblem(username) || passwordProblem(password);
        if (problem) return json(res, 400, { error: problem }), true;
        const user = await store.createUser(username, await hashPassword(password));
        if (!user) return json(res, 409, { error: "That username is taken." }), true;
        return await startSession(req, res, user, 201), true;
      }

      if (route === "POST /api/login") {
        if (limited(`login:${ip}`, 10, 600_000)) return json(res, 429, { error: "Too many tries. Wait a few minutes." }), true;
        const { username, password } = body;
        if (typeof username !== "string" || typeof password !== "string" || password.length > 128)
          return json(res, 400, { error: "Enter your username and password." }), true;
        const user = await store.userByName(username);
        const ok = await checkPassword(password, user ? user.pass_hash : DUMMY_HASH);
        if (!user || !ok) return json(res, 401, { error: "Wrong username or password." }), true;
        return await startSession(req, res, user), true;
      }

      if (route === "POST /api/logout") {
        const token = readCookie(req, COOKIE);
        if (token) await store.deleteSession(sha256(token));
        return json(res, 200, { ok: true }, { "Set-Cookie": sessionCookie(req, "", 0) }), true;
      }

      const user = await currentUser(req);
      if (!user) return json(res, 401, { error: "Sign in first." }), true;

      if (route === "POST /api/scores") {
        if (limited(`score:${user.id}`, 30, 60_000)) return json(res, 429, { error: "Slow down." }), true;
        const { game } = body;
        const score = Number(body.score);
        if (!(game in SCORED_GAMES)) return json(res, 400, { error: "That game doesn't have a leaderboard." }), true;
        if (!Number.isInteger(score) || score < 0 || score > SCORED_GAMES[game]) return json(res, 400, { error: "That score doesn't look right." }), true;
        const r = await store.submit(user.id, game, score);
        return json(res, 200, { ...r, rank: await store.rank(game, r.best) }), true;
      }

      if (route === "POST /api/change-password") {
        if (limited(`pw:${ip}`, 8, 600_000)) return json(res, 429, { error: "Too many tries. Wait a few minutes." }), true;
        const { current, next } = body;
        if (typeof current !== "string" || !(await checkPassword(current, user.pass_hash)))
          return json(res, 401, { error: "Your current password is wrong." }), true;
        const problem = passwordProblem(next);
        if (problem) return json(res, 400, { error: problem }), true;
        await store.setPassword(user.id, await hashPassword(next));
        await store.endOtherSessions(user.id, sha256(readCookie(req, COOKIE) || ""));
        return json(res, 200, { ok: true }), true;
      }

      // Achievement badges earned on this device, shown on the public profile
      if (route === "POST /api/badges") {
        if (limited(`badges:${user.id}`, 20, 60_000)) return json(res, 429, { error: "Slow down." }), true;
        const ids = body.badges;
        if (!Array.isArray(ids) || ids.length > 60 || !ids.every(x => typeof x === "string" && /^[a-z0-9-]{1,24}$/.test(x)))
          return json(res, 400, { error: "Bad badges." }), true;
        const merged = [...new Set([...badgeList(user), ...ids])].slice(0, 60);
        await store.setBadges(user.id, merged);
        return json(res, 200, { badges: merged }), true;
      }

      if (route === "POST /api/delete-account") {
        if (limited(`delete:${ip}`, 5, 600_000)) return json(res, 429, { error: "Too many tries. Wait a few minutes." }), true;
        if (typeof body.password !== "string" || !(await checkPassword(body.password, user.pass_hash)))
          return json(res, 401, { error: "Wrong password." }), true;
        await store.deleteUser(user.id);
        return json(res, 200, { ok: true }, { "Set-Cookie": sessionCookie(req, "", 0) }), true;
      }

      return json(res, 404, { error: "Not found." }), true;
    } catch (e) {
      console.error("API error:", e);
      return json(res, 500, { error: "Something went wrong. Try again." }), true;
    }
  };
}
