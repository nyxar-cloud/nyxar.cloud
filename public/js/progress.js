// Play stats and achievements. Everything here is saved on this device (localStorage).
// When signed in, earned badges are also copied to the account so they show on the public profile.
import { games } from "/js/games.js";

const KEY = "nyxar_stats";
const hosted = games.filter(g => /^\/games\/[\w-]+\/$/.test(g.url));

const blank = () => ({ plays: {}, time: {}, bests: {}, days: [], pc: 0, random: 0, theme: 0, longest: 0,
  bestRank: 0, saved: 0, night: 0, unlocked: {} });

export function stats() {
  try { return { ...blank(), ...(JSON.parse(localStorage.getItem(KEY)) || {}) }; } catch { return blank(); }
}
function save(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch {} }
const today = () => new Date().toISOString().slice(0, 10);
function update(fn) { const s = stats(); fn(s); save(s); return s; }

const favCount = () => { try { return (JSON.parse(localStorage.getItem("nyxar_favs")) || []).length; } catch { return 0; } };
const totalTime = s => Object.values(s.time).reduce((a, b) => a + b, 0);
const played = s => Object.keys(s.plays).length;
const best = (s, slug) => s.bests[slug] || 0;

export const ACHIEVEMENTS = [
  { id: "first-game",  icon: "🎮", name: "Player one",    desc: "Play your first game",                 goal: 1,    value: played },
  { id: "explorer",    icon: "🧭", name: "Explorer",      desc: "Play 5 different games",               goal: 5,    value: played },
  { id: "globetrotter",icon: "🌍", name: "Globetrotter",  desc: "Play 12 different games",              goal: 12,   value: played },
  { id: "completionist",icon:"💯", name: "Completionist", desc: "Play every game that runs on nyxar",   goal: hosted.length, value: s => hosted.filter(g => s.plays[g.name]).length },
  { id: "regular",     icon: "📅", name: "Regular",       desc: "Visit nyxar on 3 different days",      goal: 3,    value: s => s.days.length },
  { id: "loyal",       icon: "🔥", name: "Loyal",         desc: "Visit nyxar on 10 different days",     goal: 10,   value: s => s.days.length },
  { id: "hour",        icon: "⏱️", name: "Clocked in",    desc: "Play for an hour in total",            goal: 60,   value: s => Math.floor(totalTime(s) / 60), unit: "min" },
  { id: "marathon",    icon: "🏃", name: "Marathon",      desc: "Play one game for 20 minutes straight",goal: 20,   value: s => Math.floor(s.longest / 60), unit: "min" },
  { id: "collector",   icon: "⭐", name: "Collector",     desc: "Favorite 5 games",                     goal: 5,    value: () => favCount() },
  { id: "shuffle",     icon: "🎲", name: "Feeling lucky", desc: "Open a random game",                   goal: 1,    value: s => s.random },
  { id: "stylist",     icon: "🎨", name: "Stylist",       desc: "Change your theme",                    goal: 1,    value: s => s.theme },
  { id: "hacker",      icon: "💻", name: "Hacker",        desc: "Boot up the nyxar PC",                 goal: 1,    value: s => s.pc },
  { id: "night-owl",   icon: "🦉", name: "Night owl",     desc: "Play a game after 10 pm",              goal: 1,    value: s => s.night },
  { id: "on-board",    icon: "🏆", name: "On the board",  desc: "Save a score to a leaderboard",        goal: 1,    value: s => s.saved },
  { id: "top-ten",     icon: "🥈", name: "Top ten",       desc: "Reach the top 10 of any leaderboard",  goal: 1,    value: s => s.bestRank && s.bestRank <= 10 ? 1 : 0 },
  { id: "champion",    icon: "👑", name: "Champion",      desc: "Reach #1 on any leaderboard",          goal: 1,    value: s => s.bestRank === 1 ? 1 : 0 },
  { id: "tiles",       icon: "🔢", name: "Tile master",   desc: "Score 5,000 in 2048",                  goal: 5000, value: s => best(s, "2048") },
  { id: "hexpert",     icon: "⬢",  name: "Hexpert",       desc: "Score 1,000 in Hextris",               goal: 1000, value: s => best(s, "hextris") },
  { id: "flappy",      icon: "🐦", name: "Frequent flyer",desc: "Score 20 in Clumsy Bird",              goal: 20,   value: s => best(s, "clumsy-bird") },
  { id: "runner",      icon: "🦖", name: "Runner",        desc: "Run 1,000 in Dino Run",                goal: 1000, value: s => best(s, "dino") },
  { id: "snake",       icon: "🐍", name: "Long boi",      desc: "Grow to 20 in Snake",                  goal: 20,   value: s => best(s, "snake") },
  { id: "builder",     icon: "🏗️", name: "Builder",       desc: "Score 300 in Tower Blocks",            goal: 300,  value: s => best(s, "tower") },
  { id: "bricks",      icon: "🧱", name: "Wrecking ball", desc: "Score 1,000 in Breakout",              goal: 1000, value: s => best(s, "breakout") },
  { id: "raider",      icon: "🚀", name: "Raider",        desc: "Score 50,000 in Radius Raid",          goal: 50000,value: s => best(s, "radius-raid") },
];
export const BADGE_IDS = new Set(ACHIEVEMENTS.map(a => a.id));

export function progress(a, s = stats()) {
  const v = Math.max(0, a.value(s) || 0);
  return { value: Math.min(v, a.goal), goal: a.goal, done: !!s.unlocked[a.id] || v >= a.goal };
}

// Unlock anything newly earned. Shows a toast for each and tells listeners.
export function check(toast = window.__nyxarToast) {
  const s = stats(), fresh = [];
  for (const a of ACHIEVEMENTS) if (!s.unlocked[a.id] && (a.value(s) || 0) >= a.goal) { s.unlocked[a.id] = Date.now(); fresh.push(a); }
  if (!fresh.length) return [];
  save(s);
  fresh.forEach((a, i) => setTimeout(() => toast && toast(`${a.icon} Achievement unlocked: ${a.name}`), i * 2300));
  window.dispatchEvent(new CustomEvent("nyxar:badges", { detail: fresh.map(a => a.id) }));
  return fresh;
}
export const unlockedIds = () => Object.keys(stats().unlocked).filter(id => BADGE_IDS.has(id));

// ---- Recording ----
export function visit() {
  update(s => { const d = today(); if (!s.days.includes(d)) s.days = [...s.days, d].slice(-400); });
}
export function recordPlay(name) {
  update(s => {
    s.plays[name] = (s.plays[name] || 0) + 1;
    const h = new Date().getHours();
    if (h >= 22 || h < 4) s.night = 1;
  });
  visit();
}
export function recordTime(name, sec, sessionSec = 0) {
  update(s => { s.time[name] = (s.time[name] || 0) + sec; s.longest = Math.max(s.longest, sessionSec); });
}
export function recordScore(slug, score) {
  let newBest = false;
  update(s => { if (score > (s.bests[slug] || 0)) { s.bests[slug] = score; newBest = true; } });
  return newBest;
}
export function recordRank(rank) {
  update(s => { s.saved = 1; if (rank > 0 && (!s.bestRank || rank < s.bestRank)) s.bestRank = rank; });
}
export function bump(key) { update(s => { s[key] = (s[key] || 0) + 1; }); }

export function resetStats() { try { localStorage.removeItem(KEY); } catch {} }

export function fmtTime(sec) {
  sec = Math.round(sec);
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60), h = Math.floor(m / 60);
  return h ? `${h}h ${m % 60}m` : `${m}m`;
}
export const summary = (s = stats()) => ({
  total: totalTime(s), games: played(s), days: s.days.length,
  plays: Object.values(s.plays).reduce((a, b) => a + b, 0),
  earned: ACHIEVEMENTS.filter(a => progress(a, s).done).length,
});

// Badges only admins can give out
export const SPECIAL = {
  vip:     { icon: "⭐", name: "VIP",                 desc: "A nyxar VIP" },
  champ:   { icon: "👑", name: "Tournament Champion", desc: "Won a nyxar tournament" },
  og:      { icon: "🎖️", name: "OG",                  desc: "One of the first nyxar players" },
  helper:  { icon: "🛠️", name: "Helper",              desc: "Helps make nyxar better" },
  creator: { icon: "🎨", name: "Creator",             desc: "Makes cool stuff for nyxar" },
};

// Owner perk: unlock every achievement on this device
export function unlockAll() {
  update(s => { for (const a of ACHIEVEMENTS) if (!s.unlocked[a.id]) s.unlocked[a.id] = Date.now(); });
  try { window.dispatchEvent(new Event("nyxar:badges")); } catch {}
}
