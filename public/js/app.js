import { games } from "./games.js";
import * as progress from "./progress.js";

/* ---------- Admin game settings (hide, feature, tags, game of the day) ---------- */
const siteInfo = await Promise.race([
  fetch("/api/status", { credentials: "same-origin" }).then(r => r.ok ? r.json() : null).catch(() => null),
  new Promise(r => setTimeout(() => r(null), 1500)),
]);
const site = (siteInfo && siteInfo.site) || {};
for (const [name, o] of Object.entries(site.games || {})) {
  const i = games.findIndex(g => g.name === name);
  if (i < 0) continue;
  if (o.hidden) { games.splice(i, 1); continue; }
  if (o.badge) games[i].badge = o.badge === "none" ? "" : o.badge;
  if (o.featured === true && !games[i].featured) games[i].featured = true;
  if (o.featured === false) games[i].featured = false;
}
games.forEach((g, i) => g.rank = i);

/* ---------- Player spotlight (picked by the owner) ---------- */
if (site.spotlight && site.spotlight.username) {
  const el = document.getElementById("spotlight"), sp = site.spotlight;
  const e = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  el.href = `/profile.html?u=${encodeURIComponent(sp.username)}`;
  el.innerHTML = `<span class="sl-ic">🌟</span><span class="sl-t"><small>Player spotlight</small><b>${e(sp.username)}</b>${sp.text ? `<em>${e(sp.text)}</em>` : ""}</span><span class="sl-go">View profile →</span>`;
  el.classList.remove("hidden");
}

/* ---------- Helpers ---------- */
const $ = id => document.getElementById(id);
const store = {
  get: (k, d) => { try { const v = JSON.parse(localStorage.getItem("nyxar_" + k)); return v ?? d; } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem("nyxar_" + k, JSON.stringify(v)); } catch {} },
};
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const byName = n => games.find(g => g.name === n);

function toast(msg) {
  const t = document.createElement("div");
  t.className = "toast"; t.textContent = msg;
  $("toasts").appendChild(t);
  setTimeout(() => { t.classList.add("out"); setTimeout(() => t.remove(), 300); }, 2200);
}

/* ---------- Logos ---------- */
const initials = name => name.split(/\s+/).map(w => w[0]).join("").slice(0, 2).toUpperCase();
function logoHTML(g) {
  if (!g.logo) return `<span class="monogram">${esc(initials(g.name))}</span>`;
  return `<img src="${esc(g.logo)}" alt="${esc(g.name)}" loading="lazy" data-initials="${esc(initials(g.name))}" onerror="logoFail(this)">`;
}
window.logoFail = function (img) {
  const span = document.createElement("span");
  span.className = "monogram"; span.textContent = img.dataset.initials;
  img.replaceWith(span);
};
const isExternal = g => /^https?:\/\//.test(g.url);
const hostedSlug = g => (g.url.match(/^\/games\/([\w-]+)\/$/) || [])[1];
const playUrl = g => hostedSlug(g) ? `/play.html?g=${hostedSlug(g)}` : g.url;
const linkAttrs = g => `href="${esc(playUrl(g))}"` + (isExternal(g) ? ` target="_blank" rel="noopener noreferrer"` : "");
const BADGES = { hot: "🔥 Hot", new: "New", here: "▶ Plays here", cloud: "☁ Cloud" };
const grad = g => `linear-gradient(135deg, ${g.colors[0]}, ${g.colors[1]})`;

/* ---------- State ---------- */
let favs = store.get("favs", []);
let recent = store.get("recent", []);
let category = "All";
let sortMode = store.get("sort", "popular");
if (!["popular", "az", "za", "here", "most"].includes(sortMode)) sortMode = "popular";
let view = store.get("view", "grid");

const starFill = `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z"/></svg>`;
const starLine = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z"/></svg>`;
const playIcon = `<svg viewBox="0 0 24 24" fill="#000"><path d="M7 4.5v15a1 1 0 0 0 1.5.86l12.5-7.5a1 1 0 0 0 0-1.72L8.5 3.64A1 1 0 0 0 7 4.5z"/></svg>`;

function cardHTML(g, i) {
  const on = favs.includes(g.name);
  const badge = BADGES[g.badge] ? `<span class="tag-badge ${g.badge}">${BADGES[g.badge]}</span>` : "";
  return `
    <a class="card" ${linkAttrs(g)} data-game="${esc(g.name)}" style="animation-delay:${Math.min(i, 12) * 35}ms">
      <div class="thumb" style="background:${grad(g)}">
        ${badge}
        <div class="game-logo">${logoHTML(g)}</div>
        <div class="play-ov"><span>${playIcon}</span></div>
      </div>
      <div class="info">
        <div style="min-width:0"><h3>${esc(g.name)}</h3><p>${g.keys ? `<span class="kb" title="Needs a keyboard">⌨</span>` : ""}${esc(g.tag)}</p></div>
        <button class="fav ${on ? "on" : ""}" data-name="${esc(g.name)}" title="${on ? "Unfavorite" : "Favorite"}">${on ? starFill : starLine}</button>
      </div>
    </a>`;
}

function sorted(list) {
  const l = [...list];
  if (sortMode === "az") l.sort((a, b) => a.name.localeCompare(b.name));
  else if (sortMode === "za") l.sort((a, b) => b.name.localeCompare(a.name));
  else if (sortMode === "here") l.sort((a, b) => (b.badge === "here") - (a.badge === "here") || a.rank - b.rank);
  else if (sortMode === "most") { const s = progress.stats(); l.sort((a, b) => (s.time[b.name] || 0) - (s.time[a.name] || 0) || (s.plays[b.name] || 0) - (s.plays[a.name] || 0) || a.rank - b.rank); }
  else l.sort((a, b) => a.rank - b.rank);
  return l;
}

function render() {
  const list = sorted(games.filter(g => category === "All" || g.cat === category));
  $("grid").className = "grid" + (view === "list" ? " list" : "");
  $("grid").innerHTML = list.map(cardHTML).join("");
  $("empty").classList.toggle("hidden", list.length > 0);
  $("count").textContent = `· ${list.length}`;
  renderRows();
}
function renderRows() {
  const favList = favs.map(byName).filter(Boolean);
  $("favSection").classList.toggle("hidden", !favList.length);
  $("favRow").innerHTML = favList.map(cardHTML).join("");
  const recList = recent.map(byName).filter(Boolean);
  $("recentSection").classList.toggle("hidden", !recList.length);
  $("recentRow").innerHTML = recList.map(cardHTML).join("");
}

/* ---------- Card interactions ---------- */
document.addEventListener("click", e => {
  const favBtn = e.target.closest(".fav");
  if (favBtn) {
    e.preventDefault(); e.stopPropagation();
    const n = favBtn.dataset.name;
    const adding = !favs.includes(n);
    favs = adding ? [...favs, n] : favs.filter(f => f !== n);
    store.set("favs", favs);
    document.querySelectorAll(`.fav[data-name="${CSS.escape(n)}"]`).forEach(b => {
      b.classList.toggle("on", adding);
      b.innerHTML = adding ? starFill : starLine;
      b.title = adding ? "Unfavorite" : "Favorite";
      if (adding) { b.classList.remove("burst"); void b.offsetWidth; b.classList.add("burst"); }
    });
    renderRows();
    toast(adding ? `⭐ Added ${n} to favorites` : `Removed ${n} from favorites`);
    return;
  }
  const card = e.target.closest("[data-game]");
  if (card) markPlayed(card.dataset.game);
});

function markPlayed(name) {
  recent = [name, ...recent.filter(r => r !== name)].slice(0, 8);
  store.set("recent", recent);
  setTimeout(renderRows, 150);
}
$("clearRecent").onclick = () => { recent = []; store.set("recent", recent); renderRows(); toast("Cleared recent games"); };

// 3D tilt + spotlight
document.addEventListener("pointermove", e => {
  const card = e.target.closest(".card");
  document.querySelectorAll(".card.tilting").forEach(c => { if (c !== card) { c.classList.remove("tilting"); c.style.transform = ""; } });
  if (!card || document.body.classList.contains("calm") || card.closest(".list")) return;
  const r = card.getBoundingClientRect();
  const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
  card.style.setProperty("--mx", x * 100 + "%");
  card.style.setProperty("--my", y * 100 + "%");
  card.style.transform = `perspective(700px) rotateX(${(.5 - y) * 8}deg) rotateY(${(x - .5) * 8}deg) translateY(-6px)`;
  card.classList.add("tilting");
});

/* ---------- Chips, sort, view ---------- */
const cats = ["All", ...new Set(games.map(g => g.cat))];
$("chips").innerHTML = cats.map(c => `<button class="chip ${c === "All" ? "active" : ""}" data-cat="${esc(c)}">${esc(c)}</button>`).join("");
$("chips").addEventListener("click", e => {
  const chip = e.target.closest(".chip"); if (!chip) return;
  category = chip.dataset.cat;
  document.querySelectorAll(".chip").forEach(c => c.classList.toggle("active", c === chip));
  render();
});
$("sort").value = sortMode;
$("sort").onchange = e => { sortMode = e.target.value; store.set("sort", sortMode); render(); };
function setView(v) {
  view = v; store.set("view", v);
  $("viewGrid").classList.toggle("active", v === "grid");
  $("viewList").classList.toggle("active", v === "list");
  render();
}
$("viewGrid").onclick = () => setView("grid");
$("viewList").onclick = () => setView("list");

/* ---------- Search with suggestions ---------- */
const input = $("search"), sug = $("suggest");
let sel = 0, matches = [];
function updateSuggest() {
  const q = input.value.trim().toLowerCase();
  if (!q) { sug.classList.remove("open"); return; }
  matches = games
    .filter(g => g.name.toLowerCase().includes(q) || g.tag.toLowerCase().includes(q) || g.cat.toLowerCase().includes(q))
    .sort((a, b) => {
      const ia = a.name.toLowerCase().indexOf(q), ib = b.name.toLowerCase().indexOf(q);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
    })
    .slice(0, 6);
  sel = 0;
  sug.innerHTML = matches.length
    ? matches.map((g, i) => `
        <a ${linkAttrs(g)} data-game="${esc(g.name)}" class="${i === 0 ? "sel" : ""}">
          <span class="mini" style="background:${grad(g)}">${logoHTML(g)}</span>
          <span>${esc(g.name)}</span><small>${esc(g.cat)}</small>
        </a>`).join("")
    : `<div class="none">No games found for "${esc(input.value)}"</div>`;
  sug.classList.add("open");
}
function moveSel(d) {
  const items = sug.querySelectorAll("a"); if (!items.length) return;
  sel = (sel + d + items.length) % items.length;
  items.forEach((a, i) => a.classList.toggle("sel", i === sel));
}
input.addEventListener("input", updateSuggest);
input.addEventListener("focus", updateSuggest);
input.addEventListener("keydown", e => {
  if (e.key === "ArrowDown") { e.preventDefault(); moveSel(1); }
  else if (e.key === "ArrowUp") { e.preventDefault(); moveSel(-1); }
  else if (e.key === "Enter") { const a = sug.querySelectorAll("a")[sel]; if (a) a.click(); }
});
document.addEventListener("click", e => { if (!e.target.closest(".search-wrap")) sug.classList.remove("open"); });

/* ---------- Random game ---------- */
function randomGame() {
  const g = games[Math.floor(Math.random() * games.length)];
  toast(`🎲 How about ${g.name}?`);
  progress.bump("random"); setTimeout(() => progress.check(toast), 2200);
  const card = document.querySelector(`#grid [data-game="${CSS.escape(g.name)}"]`);
  if (card) {
    card.scrollIntoView({ behavior: "smooth", block: "center" });
    card.animate([{ boxShadow: "0 0 0 0 var(--accent)" }, { boxShadow: "0 0 0 6px var(--accent)" }, { boxShadow: "0 0 0 0 transparent" }], { duration: 1400, delay: 400 });
  }
}
$("randomBtn").onclick = randomGame;

/* ---------- Featured carousel ---------- */
// Game of the day: a different hosted game each day, same for everyone
const hosted = games.filter(g => hostedSlug(g));
const dayNum = Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / 86400000);
const gotd = games.find(g => site.gotd && g.name === site.gotd) || (hosted.length ? hosted[dayNum % hosted.length] : null);
const feat = [...(gotd ? [{ ...gotd, gotd: true }] : []), ...games.filter(g => g.featured && g !== gotd)];
const blurb = g => typeof g.featured === "string" ? g.featured : `${g.tag}. ${g.keys ? "Grab a keyboard and" : "Tap in and"} play it right here on nyxar.`;
let slideIdx = 0, slideTimer;
const arrowL = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="m15 18-6-6 6-6"/></svg>`;
const arrowR = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="m9 18 6-6-6-6"/></svg>`;
$("featured").innerHTML = feat.map((g, i) => `
  <div class="slide ${i === 0 ? "active" : ""}" style="background:linear-gradient(120deg, ${g.colors[0]}, ${g.colors[1]})">
    <div class="text">
      <span class="badge">${g.gotd ? "📅 Game of the day" : g.badge === "here" ? "▶ Plays on nyxar" : g.badge === "cloud" ? "☁ Cloud gaming" : "🔥 Featured"}</span>
      <h2>${esc(g.name)}</h2>
      <p>${esc(blurb(g))}</p>
      <a class="play-btn" ${linkAttrs(g)} data-game="${esc(g.name)}">${playIcon} Play now</a>
    </div>
    <div class="big-logo">${logoHTML(g)}</div>
  </div>`).join("") + `
  <div class="feat-controls">
    <div class="dots">${feat.map((_, i) => `<button class="${i === 0 ? "active" : ""}" data-i="${i}" aria-label="Slide ${i + 1}"></button>`).join("")}</div>
    <div class="arrows"><button id="prevSlide" aria-label="Previous">${arrowL}</button><button id="nextSlide" aria-label="Next">${arrowR}</button></div>
  </div>`;

let paused = false;
function showSlide(i) {
  slideIdx = (i + feat.length) % feat.length;
  document.querySelectorAll(".slide").forEach((s, j) => s.classList.toggle("active", j === slideIdx));
  document.querySelectorAll(".dots button").forEach((d, j) => {
    d.classList.remove("active"); void d.offsetWidth;
    d.classList.toggle("active", j === slideIdx);
  });
  autoplay();
}
function autoplay() {
  clearTimeout(slideTimer);
  slideTimer = setTimeout(function next() {
    if (paused) { slideTimer = setTimeout(next, 500); return; }
    showSlide(slideIdx + 1);
  }, 6000);
}
$("featured").addEventListener("mouseenter", () => paused = true);
$("featured").addEventListener("mouseleave", () => paused = false);
document.querySelector(".dots").addEventListener("click", e => { if (e.target.dataset.i) showSlide(+e.target.dataset.i); });
$("prevSlide").onclick = () => showSlide(slideIdx - 1);
$("nextSlide").onclick = () => showSlide(slideIdx + 1);
let touchX = null;
$("featured").addEventListener("touchstart", e => touchX = e.touches[0].clientX, { passive: true });
$("featured").addEventListener("touchend", e => {
  if (touchX === null) return;
  const dx = e.changedTouches[0].clientX - touchX;
  if (Math.abs(dx) > 40) showSlide(slideIdx + (dx < 0 ? 1 : -1));
  touchX = null;
});
autoplay();

/* ---------- Stats line ---------- */
const nHere = games.filter(g => g.badge === "here").length, nCloud = games.filter(g => g.badge === "cloud").length;
$("stats").innerHTML = `<span><b>${games.length}</b> games</span><span><b>${nHere}</b> play here</span><span><b>${nCloud}</b> cloud</span>`;

/* ---------- Clock & greeting ---------- */
let use24 = store.get("clock24", false);
let userName = store.get("name", "");
function tick() {
  const now = new Date(), h = now.getHours();
  $("clock").textContent = now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit", hour12: !use24 });
  $("date").textContent = now.toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" });
  const part = h < 5 ? "Up late" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
  const emoji = h < 5 ? "🌌" : h < 12 ? "🌅" : h < 18 ? "☀️" : "🌙";
  $("greeting").innerHTML = userName ? `${part}, <b>${esc(userName)}</b> ${emoji}` : `${part} ${emoji}`;
}
tick(); setInterval(tick, 1000);
$("year").textContent = new Date().getFullYear();

/* ---------- Settings ---------- */
const themes = [
  ["#8b5cf6", "#22d3ee"], ["#ec4899", "#f97316"], ["#22c55e", "#06b6d4"], ["#3b82f6", "#a855f7"],
  ["#ef4444", "#f59e0b"], ["#14b8a6", "#84cc16"], ["#f43f5e", "#8b5cf6"], ["#e5e7eb", "#9ca3af"],
];
let theme = store.get("theme", 0);
function applyTheme(i) {
  theme = themes[i] ? i : 0; store.set("theme", theme);
  document.documentElement.style.setProperty("--accent", themes[theme][0]);
  document.documentElement.style.setProperty("--accent2", themes[theme][1]);
  document.querySelectorAll(".swatch").forEach((s, j) => s.classList.toggle("active", j === theme));
}
$("swatches").innerHTML = themes.map((t, i) =>
  `<div class="swatch" data-i="${i}" style="background:linear-gradient(135deg, ${t[0]}, ${t[1]})"></div>`).join("");
$("swatches").addEventListener("click", e => { if (e.target.dataset.i) { applyTheme(+e.target.dataset.i); progress.bump("theme"); progress.check(toast); } });
applyTheme(theme);

$("nameInput").value = userName;
$("nameInput").addEventListener("input", e => { userName = e.target.value.trim(); store.set("name", userName); tick(); });
$("clock24").checked = use24;
$("clock24").onchange = e => { use24 = e.target.checked; store.set("clock24", use24); tick(); };
let calm = store.get("calm", false);
$("calmToggle").checked = calm;
document.body.classList.toggle("calm", calm);
$("calmToggle").onchange = e => { calm = e.target.checked; store.set("calm", calm); document.body.classList.toggle("calm", calm); };
$("resetBtn").onclick = () => {
  if (!confirm("Reset all settings, favorites, recent games, stats and badges on this device?")) return;
  Object.keys(localStorage).filter(k => k.startsWith("nyxar_")).forEach(k => localStorage.removeItem(k));
  location.reload();
};

const openPanel = () => { $("panel").classList.add("open"); $("overlay").classList.add("open"); };
const closePanel = () => { $("panel").classList.remove("open"); $("overlay").classList.remove("open"); };
$("openSettings").onclick = openPanel;
$("closeSettings").onclick = closePanel;
$("overlay").onclick = closePanel;

/* ---------- Keyboard ---------- */
document.addEventListener("keydown", e => {
  const typing = ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName);
  if (e.key === "Escape") { input.blur(); sug.classList.remove("open"); closePanel(); return; }
  if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === "/") { e.preventDefault(); input.focus(); }
  else if (e.key.toLowerCase() === "r") randomGame();
  else if (e.key === "ArrowRight") showSlide(slideIdx + 1);
  else if (e.key === "ArrowLeft") showSlide(slideIdx - 1);
});

/* ---------- Scroll effects ---------- */
function spy() {
  $("header").classList.toggle("scrolled", scrollY > 10);
  $("toTop").classList.toggle("show", scrollY > 600);
  const favVisible = !$("favSection").classList.contains("hidden");
  const gamesTop = $("games").getBoundingClientRect().top;
  const favTop = favVisible ? $("favSection").getBoundingClientRect().top : Infinity;
  const at = gamesTop < 200 ? "games" : favTop < 200 ? "favorites" : "home";
  document.querySelectorAll("[data-nav]").forEach(a => a.classList.toggle("active", a.dataset.nav === at));
}
addEventListener("scroll", spy, { passive: true });
document.querySelectorAll("[data-nav]").forEach(a => a.addEventListener("click", e => {
  e.preventDefault();
  const to = a.dataset.nav;
  if (to === "home") return scrollTo({ top: 0, behavior: "smooth" });
  if (to === "favorites" && $("favSection").classList.contains("hidden")) return toast("⭐ Tap the star on a game to add favorites");
  const el = to === "games" ? $("games") : $("favSection");
  scrollTo({ top: el.getBoundingClientRect().top + scrollY - 80, behavior: "smooth" });
}));

/* ---------- Accounts ---------- */
window.__nyxarOpenSettings = openPanel;
window.__nyxarToast = toast;
import("/js/account.js").then(({ account, GAME_NAMES }) => {
  const open = () => account.open();
  $("acctBtn").onclick = open;
  $("tabMe").onclick = () => account.state.enabled === false ? openPanel() : open();
  account.onChange(s => {
    const u = s.user;
    $("acctBtn").classList.toggle("hidden", s.enabled === false);
    $("acctName").textContent = u ? u.username : "Sign in";
    $("tabMeLabel").textContent = u ? u.username : "Me";
    if (u) $("acctAv").textContent = u.username.slice(0, 2).toUpperCase();
    else $("acctAv").innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>`;
    $("acctAv").classList.toggle("in", !!u);
    const n = Object.keys(s.best || {}).length;
    $("exBoards").textContent = u ? (n ? `You're on ${n} leaderboard${n === 1 ? "" : "s"}. See where you rank.` : "Play a scored game to get on the board.") : `Sign in and compete for the top score in ${Object.keys(GAME_NAMES).length} games.`;
    if (s.enabled === false) $("exBoards").textContent = "Top scores from nyxar players. Coming soon.";
  });
});
$("exCloud").onclick = () => {
  const chip = [...document.querySelectorAll(".chip")].find(c => c.dataset.cat === "Cloud Gaming");
  if (chip) chip.click();
  scrollTo({ top: $("games").getBoundingClientRect().top + scrollY - 80, behavior: "smooth" });
};

/* ---------- Install as app ---------- */
if ("serviceWorker" in navigator) {
  const reg = () => navigator.serviceWorker.register("/sw.js").catch(() => {});
  if (document.readyState === "complete") reg(); else addEventListener("load", reg);
}
$("toTop").onclick = () => scrollTo({ top: 0, behavior: "smooth" });

/* ---------- Starfield (with mouse parallax) ---------- */
const c = $("stars"), ctx = c.getContext("2d");
let bg = store.get("bg", store.get("stars", true) ? "stars" : "off");
if (!["stars", "aurora", "grid", "off"].includes(bg)) bg = "stars";
let stars = [], starsOn = bg === "stars", mouse = { x: 0, y: 0 }, cam = { x: 0, y: 0 };
function applyBg(v) {
  bg = v; store.set("bg", v); starsOn = v === "stars";
  if (!starsOn) ctx.clearRect(0, 0, c.width, c.height);
  document.body.dataset.bg = v;
  document.querySelectorAll("#bgPick [data-bg]").forEach(b => b.classList.toggle("on", b.dataset.bg === v));
}
$("bgPick").addEventListener("click", e => { const b = e.target.closest("[data-bg]"); if (b) { applyBg(b.dataset.bg); progress.bump("theme"); progress.check(toast); } });
applyBg(bg);
addEventListener("pointermove", e => { mouse.x = e.clientX / innerWidth - .5; mouse.y = e.clientY / innerHeight - .5; });
function resize() {
  const dpr = Math.min(devicePixelRatio || 1, 2);
  c.width = innerWidth * dpr; c.height = innerHeight * dpr;
  c.style.width = innerWidth + "px"; c.style.height = innerHeight + "px";
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  stars = Array.from({ length: Math.round(innerWidth * innerHeight / 7000) }, () => ({
    x: Math.random() * innerWidth, y: Math.random() * innerHeight,
    z: Math.random() * .8 + .2, a: Math.random(), tw: Math.random() * .02 + .005
  }));
}
let shooting = null;
function draw() {
  if (starsOn) {
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    cam.x += (mouse.x - cam.x) * .05; cam.y += (mouse.y - cam.y) * .05;
    ctx.fillStyle = "#fff";
    for (const s of stars) {
      if (!calm) { s.y += s.z * .25; if (s.y > innerHeight) { s.y = 0; s.x = Math.random() * innerWidth; } }
      s.a += s.tw; if (s.a > 1 || s.a < .15) s.tw *= -1;
      const px = s.x - cam.x * 30 * s.z, py = s.y - cam.y * 30 * s.z;
      ctx.globalAlpha = Math.max(0, Math.min(1, s.a)) * s.z;
      ctx.beginPath(); ctx.arc(px, py, s.z * 1.4, 0, Math.PI * 2); ctx.fill();
    }
    // occasional shooting star
    if (!calm && !shooting && Math.random() < .003) shooting = { x: Math.random() * innerWidth * .7, y: Math.random() * innerHeight * .4, life: 1 };
    if (shooting) {
      const { x, y, life } = shooting, len = 120;
      const g = ctx.createLinearGradient(x, y, x - len, y - len * .4);
      g.addColorStop(0, `rgba(255,255,255,${life})`); g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.globalAlpha = 1; ctx.strokeStyle = g; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - len, y - len * .4); ctx.stroke();
      shooting.x += 9; shooting.y += 3.6; shooting.life -= .02;
      if (shooting.life <= 0) shooting = null;
    }
    ctx.globalAlpha = 1;
  }
  requestAnimationFrame(draw);
}
addEventListener("resize", resize); resize(); draw();

/* ---------- Stats, badges, what's new ---------- */
progress.visit();
const sum = progress.summary();
$("exBadges").textContent = sum.earned ? `${sum.earned} of ${progress.ACHIEVEMENTS.length} badges earned. Keep going!` : `${progress.ACHIEVEMENTS.length} badges to earn as you play.`;
setTimeout(() => progress.check(toast), 2500);

const NEWS_VERSION = 5;
const NEWS = [
  ["📧", "Email on accounts", "Add an email so you can reset your password if you forget it."],
  ["🚩", "Report players", "See a rude name or a fake score? Hit 🚩 on their profile."],
  ["⭐", "Special badges", "VIP, OG, Helper, Creator and Tournament Champion, given out by the nyxar team."],
  ["📬", "Messages", "The nyxar team can send you a note. It pops up next time you visit."],
  ["⏳", "Update countdowns", "When nyxar is about to update, you get a heads-up timer so you can finish your game."],
  ["📅", "Game of the day", "A fresh pick on the home page, sometimes chosen by the team."],
];
function showNews() {
  const o = document.createElement("div");
  o.className = "news-overlay";
  o.innerHTML = `<div class="news" role="dialog" aria-modal="true" aria-label="What's new">
    <div class="news-top"><span>Update ${NEWS_VERSION}</span><h2>What's new on nyxar</h2></div>
    <ul>${NEWS.map(([i, t, d]) => `<li><span class="ni">${i}</span><div><b>${t}</b><small>${d}</small></div></li>`).join("")}</ul>
    <button class="news-go">Let's go</button></div>`;
  const close = () => { o.classList.remove("open"); setTimeout(() => o.remove(), 250); store.set("news", NEWS_VERSION); };
  o.addEventListener("click", e => { if (e.target === o || e.target.closest(".news-go")) close(); });
  document.addEventListener("keydown", function esc(e) { if (e.key === "Escape") { close(); document.removeEventListener("keydown", esc); } });
  document.body.appendChild(o);
  requestAnimationFrame(() => o.classList.add("open"));
}
$("newsBtn").onclick = () => { closePanel(); showNews(); };
$("newsFoot").onclick = showNews;
// Show it once after each update
if (store.get("news", 0) < NEWS_VERSION) setTimeout(showNews, 1400);

/* ---------- Go ---------- */
setView(view);
// app.js waits for /api/status first, so "load" may already have fired by now
const hideSplash = () => setTimeout(() => $("splash").classList.add("hide"), 500);
if (document.readyState === "complete") hideSplash(); else addEventListener("load", hideSplash);
