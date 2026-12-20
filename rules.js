// Rules shared by the Node server (api.js) and the Cloudflare Worker (worker/index.js).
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

export const SESSION_DAYS = 30;
export const COOKIE = "nyx_session";
export const RESERVED = new Set(["admin", "administrator", "nyxar", "moderator", "mod", "staff", "support", "root", "system", "owner", "official"]);
// Basic filter for usernames (checked against a squashed lowercase version)
export const BLOCKED = ["fuck", "shit", "bitch", "cunt", "nigg", "fag", "retard", "porn", "sex", "dick", "pussy", "cock", "whore", "slut", "rape", "nazi", "hitler", "kkk", "penis", "vagina", "anal", "cum", "tits", "boob"];

export function usernameProblem(name) {
  if (typeof name !== "string") return "Pick a username.";
  if (!/^[A-Za-z0-9_]{3,16}$/.test(name)) return "Usernames are 3–16 letters, numbers or _.";
  const squashed = name.toLowerCase().replace(/_/g, "").replace(/0/g, "o").replace(/1/g, "i").replace(/3/g, "e").replace(/4/g, "a").replace(/5/g, "s").replace(/7/g, "t");
  if (RESERVED.has(name.toLowerCase())) return "That username is reserved.";
  if (BLOCKED.some(w => squashed.includes(w))) return "Please pick a different username.";
  return null;
}
export function passwordProblem(pw) {
  if (typeof pw !== "string" || pw.length < 6) return "Passwords need at least 6 characters.";
  if (pw.length > 128) return "That password is too long.";
  return null;
}

export const BADGE_RE = /^[a-z0-9-]{1,24}$/;
export const NAME_RE = /^[A-Za-z0-9_]{3,16}$/;
// Badges only admins can give (stored separately so players can't give them to themselves)
export const SPECIAL_BADGES = ["vip", "champ", "og", "helper", "creator"];
export const REPORT_REASONS = ["name", "cheating", "harassment", "other"];
