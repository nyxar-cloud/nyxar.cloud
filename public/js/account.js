// Shared account code: sign in / sign up / account sheet, used on every page.
// Usage: import { account } from "/js/account.js"; account.open(); account.onChange(fn);

import { unlockedIds, summary, fmtTime } from "/js/progress.js";
const GAME_NAMES = { "2048": "2048", "hextris": "Hextris", "clumsy-bird": "Clumsy Bird", "radius-raid": "Radius Raid", "breakout": "Breakout", "tower": "Tower Blocks", "dino": "Dino Run", "snake": "Snake" };
export { GAME_NAMES };

const css = `
.acct-overlay { position: fixed; inset: 0; z-index: 60; background: rgba(0,0,0,.6); backdrop-filter: blur(6px);
  display: grid; place-items: center; padding: 18px; opacity: 0; pointer-events: none; transition: opacity .25s; }
.acct-overlay.open { opacity: 1; pointer-events: auto; }
.acct { width: min(400px, 100%); max-height: 92vh; overflow-y: auto; background: #0e0c18; border: 1px solid rgba(255,255,255,.1);
  border-radius: 24px; padding: 26px; color: #eeedf7; box-shadow: 0 30px 90px rgba(0,0,0,.6);
  transform: translateY(14px) scale(.98); transition: transform .3s cubic-bezier(.2,.8,.2,1); font-family: "Inter", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
.acct-overlay.open .acct { transform: none; }
.acct-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 18px; }
.acct-head h2 { font-size: 1.35rem; letter-spacing: -.5px; }
.acct-x { width: 34px; height: 34px; border-radius: 10px; border: 1px solid rgba(255,255,255,.1); background: rgba(255,255,255,.04); color: #eeedf7; cursor: pointer; font-size: 1rem; }
.acct-tabs { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; padding: 4px; border-radius: 13px; background: rgba(255,255,255,.04); border: 1px solid rgba(255,255,255,.08); margin-bottom: 18px; }
.acct-tabs button { padding: 9px; border-radius: 10px; border: 0; background: none; color: #8c89a8; font-weight: 600; cursor: pointer; font-family: inherit; font-size: .92rem; }
.acct-tabs button.on { background: rgba(255,255,255,.09); color: #eeedf7; }
.acct label { display: block; font-size: .78rem; font-weight: 700; letter-spacing: .6px; text-transform: uppercase; color: #8c89a8; margin: 14px 0 7px; }
.acct input { width: 100%; padding: 12px 14px; border-radius: 12px; background: rgba(255,255,255,.04); border: 1px solid rgba(255,255,255,.1); color: #eeedf7; font-size: 1rem; outline: none; font-family: inherit; }
.acct input:focus { border-color: var(--accent, #8b5cf6); }
.acct .small { font-size: .8rem; color: #8c89a8; margin-top: 7px; line-height: 1.5; }
.acct .err { color: #fca5a5; font-size: .88rem; margin-top: 12px; min-height: 1.2em; }
.acct .primary { width: 100%; margin-top: 16px; padding: 13px; border-radius: 12px; border: 0; cursor: pointer; font-weight: 700; font-size: 1rem; font-family: inherit;
  background: linear-gradient(135deg, var(--accent, #8b5cf6), var(--accent2, #22d3ee)); color: #fff; }
.acct .primary:disabled { opacity: .6; cursor: default; }
.acct .ghost { width: 100%; margin-top: 10px; padding: 12px; border-radius: 12px; border: 1px solid rgba(255,255,255,.1); background: rgba(255,255,255,.04); color: #eeedf7; cursor: pointer; font-weight: 600; font-family: inherit; font-size: .92rem; text-align: center; text-decoration: none; display: block; }
.acct .danger { color: #fca5a5; border-color: rgba(239,68,68,.3); background: rgba(239,68,68,.06); }
.acct .who { display: flex; align-items: center; gap: 14px; margin-bottom: 18px; }
.acct .avatar { width: 56px; height: 56px; border-radius: 18px; display: grid; place-items: center; font-weight: 900; font-size: 1.3rem; color: #fff;
  background: linear-gradient(135deg, var(--accent, #8b5cf6), var(--accent2, #22d3ee)); flex-shrink: 0; }
.acct .who b { font-size: 1.15rem; display: block; }
.acct .who span { color: #8c89a8; font-size: .85rem; }
.acct .bests { display: grid; gap: 8px; }
.acct .best { display: flex; justify-content: space-between; padding: 11px 14px; border-radius: 12px; background: rgba(255,255,255,.04); border: 1px solid rgba(255,255,255,.07); font-size: .92rem; }
.acct .best b { font-variant-numeric: tabular-nums; }
.acct .none { color: #8c89a8; font-size: .9rem; padding: 6px 0; }
.acct h3 { font-size: .78rem; font-weight: 700; letter-spacing: .6px; text-transform: uppercase; color: #8c89a8; margin: 18px 0 10px; }
.acct-stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-top: 16px; }
.acct-stats div { background: rgba(255,255,255,.04); border: 1px solid rgba(255,255,255,.07); border-radius: 12px; padding: 10px; text-align: center; }
.acct-stats b { display: block; font-size: 1.1rem; }
.acct-stats span { font-size: .72rem; color: #8c89a8; }
.acct form[data-pwform] { margin: 4px 0 6px; padding: 12px; border-radius: 14px; background: rgba(255,255,255,.03); }
.acct .admin-link { background: linear-gradient(135deg, rgba(139,92,246,.35), rgba(34,211,238,.2)); border-color: rgba(139,92,246,.6); }
.acct .opt { color: #8c89a8; font-weight: 500; }
.acct .linkbtn { background: none; border: 0; color: #a5b4fc; cursor: pointer; font: inherit; font-size: .84rem; padding: 0; margin-top: 10px; text-decoration: underline; text-underline-offset: 3px; }
.acct form[data-form] .linkbtn { display: block; margin: 12px auto 0; }
.acct .small a { color: #a5b4fc; }
.acct .mailbox { padding: 12px; border-radius: 14px; background: rgba(255,255,255,.03); border: 1px solid rgba(255,255,255,.07); }
.acct .mailbox .inline { display: flex; gap: 8px; }
.acct .mailbox .inline input { flex: 1; min-width: 0; margin: 0; }
.acct .mailbox .inline .primary { width: auto; margin: 0; padding: 0 16px; }
.acct .mailrow { display: flex; justify-content: space-between; align-items: center; gap: 10px; padding: 12px; border-radius: 14px; background: rgba(255,255,255,.03); font-size: .9rem; overflow-wrap: anywhere; }
.acct .mailrow .linkbtn { margin: 0; flex-shrink: 0; }
.acct .ok { font-style: normal; color: #4ade80; font-size: .8rem; margin-left: 6px; }
.acct .off { text-align: center; color: #8c89a8; line-height: 1.6; padding: 10px 0; }
`;

const state = { user: null, best: {}, badges: [], enabled: null, mail: false, loaded: false };
let forgotName = "", lastEmail = "";
const listeners = new Set();
let overlay, view = "login";

export async function api(path, body) {
  const opts = body === undefined ? { credentials: "same-origin" }
    : { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
  const res = await fetch(path, opts);
  let data = {};
  try { data = await res.json(); } catch {}
  if (!res.ok) throw Object.assign(new Error(data.error || "Something went wrong."), { status: res.status });
  return data;
}

const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmt = n => Number(n).toLocaleString();
function emit() { for (const fn of listeners) { try { fn(state); } catch {} } }

// Messages sent to this player from the admin panel
function showNotices(list) {
  const o = document.createElement("div");
  o.style.cssText = "position:fixed;inset:0;z-index:80;background:rgba(0,0,0,.65);backdrop-filter:blur(6px);display:grid;place-items:center;padding:18px;font-family:system-ui,-apple-system,'Segoe UI',sans-serif";
  o.innerHTML = `<div role="dialog" aria-modal="true" style="width:min(420px,100%);background:#0e0c18;border:1px solid rgba(255,255,255,.12);border-radius:22px;padding:24px;color:#eeedf7;box-shadow:0 30px 90px rgba(0,0,0,.6)">
    <div style="font-size:2rem">📬</div><h2 style="margin:8px 0 4px;font-size:1.3rem">Message from nyxar</h2>
    <p style="margin:0 0 14px;color:#8c89a8;font-size:.85rem">From the nyxar team</p><div data-list></div>
    <button style="width:100%;margin-top:16px;padding:13px;border:0;border-radius:12px;background:#fff;color:#000;font:700 1rem inherit;cursor:pointer">Got it</button></div>`;
  const box = o.querySelector("[data-list]");
  for (const n of list) {
    const d = document.createElement("div");
    d.style.cssText = "padding:12px 14px;margin-top:8px;border-radius:12px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.08);line-height:1.5;white-space:pre-wrap;overflow-wrap:anywhere";
    d.textContent = n.text;
    box.appendChild(d);
  }
  o.querySelector("button").onclick = async () => { o.remove(); try { await api("/api/notices/seen", {}); } catch {} };
  document.body.appendChild(o);
}

// Announcement banner set from the admin panel
function bannerCSS() {
  if (document.getElementById("nyx-banner-css")) return;
  const st = document.createElement("style"); st.id = "nyx-banner-css";
  st.textContent = `.nyx-banner{position:relative;z-index:25;display:flex;align-items:center;gap:10px;padding:10px 16px;font:500 .9rem system-ui,-apple-system,"Segoe UI",sans-serif;color:#fff;
    background:linear-gradient(90deg,#4f46e5,#0891b2)}.nyx-banner.warn{background:linear-gradient(90deg,#b45309,#b91c1c)}.nyx-banner.party{background:linear-gradient(90deg,#db2777,#7c3aed,#0891b2)}
    .nyx-banner p{flex:1;margin:0;line-height:1.4}.nyx-banner button{background:rgba(255,255,255,.18);border:0;color:#fff;width:28px;height:28px;border-radius:8px;cursor:pointer;flex-shrink:0}`;
  document.head.appendChild(st);
}

// Heads-up before a timed update starts: counts down, then shows the "be right back" page
let soonTimer = 0;
function showSoon(site) {
  clearInterval(soonTimer); document.getElementById("nyx-soon")?.remove();
  if (!(site.maintenanceIn > 0)) return;
  const end = Date.now() + site.maintenanceIn;
  const b = document.createElement("div");
  b.id = "nyx-soon"; b.className = "nyx-banner warn"; b.setAttribute("role", "status");
  bannerCSS(); b.innerHTML = `<span>🛠️</span><p></p>`;
  const tick = () => {
    const s = Math.max(0, Math.round((end - Date.now()) / 1000));
    b.querySelector("p").textContent = s ? `nyxar is updating in ${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}. Finish up your game, it'll be back soon!` : "Updating now…";
    if (!s) { clearInterval(soonTimer); setTimeout(() => location.reload(), 3000); }
  };
  tick(); soonTimer = setInterval(tick, 1000);
  document.body.prepend(b);
}

function showBanner(site) {
  showSoon(site);
  const text = (site.banner || "").trim();
  document.getElementById("nyx-banner")?.remove();
  if (!text) return;
  const key = "nyxar_banner_hidden";
  try { if (localStorage.getItem(key) === text) return; } catch {}
  const b = document.createElement("div");
  bannerCSS(); b.id = "nyx-banner"; b.className = `nyx-banner ${site.bannerLevel || "info"}`; b.setAttribute("role", "status");
  b.innerHTML = `<span>${site.bannerLevel === "warn" ? "⚠️" : site.bannerLevel === "party" ? "🎉" : "📣"}</span><p></p><button aria-label="Hide">✕</button>`;
  b.querySelector("p").textContent = text;
  b.querySelector("button").onclick = () => { b.remove(); try { localStorage.setItem(key, text); } catch {} };
  const soon = document.getElementById("nyx-soon");
  if (soon) soon.after(b); else document.body.prepend(b);
}

async function load() {
  try {
    const s = await api("/api/status");
    state.enabled = s.accounts; state.mail = !!s.email; state.site = s.site || {};
    showBanner(state.site);
    if (s.accounts) {
      const me = await api("/api/me");
      state.user = me.user; state.best = me.best || {}; state.badges = me.badges || [];
      syncBadges();
      if (me.notices && me.notices.length) setTimeout(() => showNotices(me.notices), 900);
    }
  } catch { state.enabled = false; }
  state.loaded = true;
  emit();
}

// Copy badges earned on this device to the account (shown on the public profile)
async function syncBadges() {
  if (!state.enabled || !state.user) return;
  const missing = unlockedIds().filter(id => !state.badges.includes(id));
  if (!missing.length) return;
  try { state.badges = (await api("/api/badges", { badges: missing })).badges; } catch {}
}
window.addEventListener("nyxar:badges", syncBadges);

function ensureDom() {
  if (overlay) return;
  const style = document.createElement("style"); style.textContent = css; document.head.appendChild(style);
  overlay = document.createElement("div");
  overlay.className = "acct-overlay";
  overlay.innerHTML = `<div class="acct" role="dialog" aria-modal="true" aria-label="Account"></div>`;
  overlay.addEventListener("click", e => { if (e.target === overlay) close(); });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && overlay.classList.contains("open")) close(); });
  document.body.appendChild(overlay);
}

function render() {
  const box = overlay.querySelector(".acct");
  const head = title => `<div class="acct-head"><h2>${title}</h2><button class="acct-x" data-close aria-label="Close">✕</button></div>`;

  if (state.enabled === false) {
    box.innerHTML = head("Accounts") + `<p class="off">Accounts are coming soon 🚧<br>Your favorites, stats and badges are still saved on this device.</p>
      <a class="ghost" href="/profile.html">🏅 Your stats & badges</a>`;
  } else if (state.user) {
    const rows = Object.entries(state.best);
    const sum = summary();
    box.innerHTML = head("Your account") + `
      <div class="who"><div class="avatar">${esc(state.user.username.slice(0, 2).toUpperCase())}</div>
        <div><b>${esc(state.user.username)}</b><span>Joined ${new Date(state.user.since).toLocaleDateString([], { month: "long", year: "numeric" })}</span></div></div>
      <div class="acct-stats"><div><b>${sum.earned}</b><span>Badges</span></div><div><b>${fmtTime(sum.total)}</b><span>Played</span></div><div><b>${sum.games}</b><span>Games</span></div></div>
      ${state.mail ? emailBox() : ""}
      <h3>Your best scores</h3>
      <div class="bests">${rows.length ? rows.map(([g, s]) => `<div class="best"><span>${esc(GAME_NAMES[g] || g)}</span><b>${fmt(s)}</b></div>`).join("")
        : `<div class="none">No scores yet. Play ${Object.values(GAME_NAMES).join(", ")} to get on the leaderboards.</div>`}</div>
      ${state.user.admin ? `<a class="ghost admin-link" href="/admin.html" style="margin-top:16px">${state.user.role === "owner" ? "👑 Owner panel" : state.user.role === "mod" ? "🔨 Mod panel" : "🛡️ Admin panel"}</a>` : ""}
      <a class="ghost" href="/profile.html?u=${encodeURIComponent(state.user.username)}" ${state.user.admin ? "" : `style="margin-top:16px"`}>👤 Your profile & badges</a>
      <a class="ghost" href="/leaderboard.html">🏆 View leaderboards</a>
      <button class="ghost" data-act="settings" ${window.__nyxarOpenSettings ? "" : "hidden"}>⚙️ Settings</button>
      <button class="ghost" data-act="pw">🔑 Change password</button>
      <form data-pwform hidden>
        <label for="pw-cur">Current password</label>
        <input id="pw-cur" name="current" type="password" autocomplete="current-password" maxlength="128" required>
        <label for="pw-new">New password</label>
        <input id="pw-new" name="next" type="password" autocomplete="new-password" minlength="6" maxlength="128" required>
        <div class="err" data-err></div>
        <button class="primary" type="submit">Save new password</button>
      </form>
      <button class="ghost" data-act="logout">Sign out</button>
      <button class="ghost danger" data-act="delete">Delete account</button>`;
  } else if (view === "forgot" || view === "reset") {
    const reset = view === "reset";
    box.innerHTML = head("Reset password") + (reset ? `
      <p class="small">If <b>${esc(forgotName)}</b> has an email, we sent it a 6-digit code. Check your spam folder too.</p>
      <form data-resetform>
        <label for="rs-code">Code</label>
        <input id="rs-code" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}" required>
        <label for="rs-pass">New password</label>
        <input id="rs-pass" name="password" type="password" autocomplete="new-password" minlength="6" maxlength="128" required>
        <div class="err" data-err></div>
        <button class="primary" type="submit">Set new password</button>
      </form>
      <button class="ghost" data-view="forgot">Send a new code</button>` : `
      <p class="small">Enter your username. If your account has an email, we'll send it a code to reset your password.</p>
      <form data-forgotform>
        <label for="fg-user">Username</label>
        <input id="fg-user" name="username" autocomplete="username" autocapitalize="off" spellcheck="false" maxlength="16" required value="${esc(forgotName)}">
        <div class="err" data-err></div>
        <button class="primary" type="submit">Send code</button>
      </form>
      <p class="small" style="margin-top:12px">No email on your account? Then we can't reset it, sorry. You can make a new account.</p>`) + `
      <button class="ghost" data-view="login">← Back to sign in</button>`;
    setTimeout(() => box.querySelector("input")?.focus(), 50);
  } else {
    const signup = view === "signup";
    box.innerHTML = head(signup ? "Create an account" : "Welcome back") + `
      <div class="acct-tabs"><button data-view="login" class="${signup ? "" : "on"}">Sign in</button><button data-view="signup" class="${signup ? "on" : ""}">Create account</button></div>
      <form data-form>
        <label for="acct-user">Username</label>
        <input id="acct-user" name="username" autocomplete="username" autocapitalize="off" spellcheck="false" maxlength="16" required>
        ${signup ? `<p class="small">3–16 letters, numbers or _. This shows on leaderboards, so don't use your real name.</p>` : ""}
        <label for="acct-pass">Password</label>
        <input id="acct-pass" name="password" type="password" autocomplete="${signup ? "new-password" : "current-password"}" maxlength="128" required>
        ${signup ? `<p class="small">At least 6 characters.${state.mail ? "" : " There's no email, so write it down. We can't reset it."}</p>` : ""}
        ${signup && state.mail ? `<label for="acct-email">Email <span class="opt">(optional)</span></label>
        <input id="acct-email" name="email" type="email" autocomplete="email" autocapitalize="off" spellcheck="false" maxlength="254">
        <p class="small">Only used to reset your password. Never shown to anyone. Under 13? Ask a parent first.</p>` : ""}
        ${signup && state.site && state.site.signups === false ? `<p class="small" style="color:#fca5a5">⏸️ Sign-ups are closed right now. Check back later!</p>` : ""}
        <div class="err" data-err></div>
        <button class="primary" type="submit">${signup ? "Create account" : "Sign in"}</button>
        ${!signup && state.mail ? `<button type="button" class="linkbtn" data-view="forgot">Forgot password?</button>` : ""}
      </form>
      <p class="small" style="text-align:center;margin-top:14px">Accounts save your scores to the leaderboards. ${state.mail ? "Email is optional." : "No email or personal info needed."} <a href="/privacy.html">Privacy</a></p>`;
    setTimeout(() => box.querySelector("#acct-user")?.focus(), 50);
  }
}

function emailBox() {
  const u = state.user;
  if (u.email && u.emailVerified) return `<h3>Email</h3>
    <div class="mailrow"><span>📧 ${esc(u.email)} <em class="ok">✓ Checked</em></span><button class="linkbtn" data-act="mail-remove">Remove</button></div>`;
  if (u.email) return `<h3>Email</h3>
    <form data-verifyform class="mailbox">
      <p class="small" style="margin:0 0 8px">We sent a 6-digit code to <b>${esc(u.email)}</b>. Enter it to finish adding your email.</p>
      <div class="inline"><input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}" placeholder="123456" required aria-label="Code"><button class="primary" type="submit">Check</button></div>
      <div class="err" data-err></div>
      <button type="button" class="linkbtn" data-act="mail-resend">Send again</button> · <button type="button" class="linkbtn" data-act="mail-change">Use a different email</button>
    </form>`;
  return `<h3>Email</h3>
    <form data-mailform class="mailbox">
      <p class="small" style="margin:0 0 8px">Add an email so you can reset your password if you forget it. Never shown to anyone.</p>
      <div class="inline"><input name="email" type="email" autocomplete="email" maxlength="254" placeholder="you@example.com" required aria-label="Email"><button class="primary" type="submit">Add</button></div>
      <div class="err" data-err></div>
    </form>`;
}

async function onClick(e) {
  const t = e.target.closest("[data-close],[data-view],[data-act]");
  if (!t) return;
  if (t.dataset.close !== undefined) return close();
  if (t.dataset.view) { view = t.dataset.view; return render(); }
  const act = t.dataset.act;
  if (act === "mail-resend") {
    if (!lastEmail) { state.user = { ...state.user, email: null, emailVerified: false }; render(); return; }
    try { await api("/api/email", { email: lastEmail }); toast("📧 Sent a new code"); } catch (err) { toast(err.message); }
    return;
  }
  if (act === "mail-change") { state.user = { ...state.user, email: null, emailVerified: false }; render(); return; }
  if (act === "mail-remove") {
    const pw = prompt("Remove the email from your account?\n\nType your password to confirm:");
    if (!pw) return;
    try { state.user = (await api("/api/email/remove", { password: pw })).user; render(); toast("Email removed"); } catch (err) { alert(err.message); }
    return;
  }
  if (act === "pw") { const f = overlay.querySelector("[data-pwform]"); f.hidden = !f.hidden; if (!f.hidden) f.current.focus(); }
  if (act === "settings") { close(); window.__nyxarOpenSettings && window.__nyxarOpenSettings(); }
  if (act === "logout") { try { await api("/api/logout", {}); } catch {} state.user = null; state.best = {}; view = "login"; render(); emit(); toast("Signed out"); }
  if (act === "delete") {
    const pw = prompt("This deletes your account and all your scores for good.\n\nType your password to confirm:");
    if (!pw) return;
    try { await api("/api/delete-account", { password: pw }); state.user = null; state.best = {}; view = "login"; render(); emit(); toast("Account deleted"); }
    catch (err) { alert(err.message); }
  }
}

async function onSubmit(e) {
  const f = e.target;
  const step = async (fn) => {
    e.preventDefault();
    const err = f.querySelector("[data-err]"), btn = f.querySelector("button[type=submit]");
    btn.disabled = true; err.textContent = "";
    try { await fn(); } catch (ex) { err.textContent = ex.message; }
    btn.disabled = false;
  };
  if (f.matches("[data-mailform]")) return step(async () => {
    const email = f.email.value.trim();
    state.user = (await api("/api/email", { email })).user; lastEmail = email; render(); toast("📧 Code sent. Check your inbox.");
  });
  if (f.matches("[data-verifyform]")) return step(async () => {
    state.user = (await api("/api/email/verify", { code: f.code.value.trim() })).user; render(); toast("✅ Email added");
  });
  if (f.matches("[data-forgotform]")) return step(async () => {
    forgotName = f.username.value.trim();
    await api("/api/forgot", { username: forgotName }); view = "reset"; render();
  });
  if (f.matches("[data-resetform]")) return step(async () => {
    const data = await api("/api/reset", { username: forgotName, code: f.code.value.trim(), password: f.password.value });
    state.user = data.user; state.best = data.best || {};
    try { state.badges = (await api("/api/me")).badges || []; } catch {}
    view = "login"; emit(); render(); toast("🔑 Password reset. You're signed in.");
  });
  if (e.target.matches("[data-pwform]")) {
    e.preventDefault();
    const f = e.target, err = f.querySelector("[data-err]"), btn = f.querySelector("button");
    btn.disabled = true; err.textContent = "";
    try { await api("/api/change-password", { current: f.current.value, next: f.next.value }); f.reset(); f.hidden = true; toast("🔑 Password changed. Other devices were signed out."); }
    catch (ex) { err.textContent = ex.message; }
    btn.disabled = false;
    return;
  }
  if (!e.target.matches("[data-form]")) return;
  e.preventDefault();
  const btn = f.querySelector("button[type=submit]"), err = f.querySelector("[data-err]");
  btn.disabled = true; err.textContent = "";
  try {
    const body = { username: f.username.value.trim(), password: f.password.value };
    if (view === "signup" && f.email && f.email.value.trim()) { body.email = f.email.value.trim(); lastEmail = body.email; }
    if (view === "signup" && f.code) body.code = f.code.value.trim();
    const data = await api(view === "signup" ? "/api/signup" : "/api/login", body);
    if (data.needCode) {
      // Admin accounts: a code was emailed to the admin inbox
      if (!f.code) {
        err.insertAdjacentHTML("beforebegin", `<label for="acct-code">Code</label><input id="acct-code" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" required>`);
        btn.textContent = "Finish";
      }
      err.textContent = "";
      toast("📧 " + data.message); f.code.focus(); btn.disabled = false;
      return;
    }
    state.user = data.user; state.best = data.best || {}; state.badges = [];
    try { const me = await api("/api/me"); state.badges = me.badges || []; if (me.notices && me.notices.length) setTimeout(() => showNotices(me.notices), 600); } catch {}
    syncBadges();
    emit(); render();
    toast(view === "signup" ? (body.email ? "🎉 Account made! Check your email for a code." : `🎉 Welcome to nyxar, ${data.user.username}!`) : `👋 Welcome back, ${data.user.username}`);
  } catch (ex) { err.textContent = ex.message; btn.disabled = false; }
}

function toast(msg) {
  if (window.__nyxarToast) return window.__nyxarToast(msg);
  let t = document.getElementById("acct-toast");
  if (!t) {
    t = document.createElement("div"); t.id = "acct-toast";
    t.style.cssText = "position:fixed;bottom:24px;left:50%;transform:translateX(-50%);z-index:70;background:rgba(20,18,32,.96);border:1px solid rgba(255,255,255,.1);padding:11px 18px;border-radius:12px;font:500 .9rem system-ui,sans-serif;color:#eeedf7;transition:opacity .3s;pointer-events:none";
    document.body.appendChild(t);
  }
  t.textContent = msg; t.style.opacity = "1"; clearTimeout(t._h); t._h = setTimeout(() => t.style.opacity = "0", 2200);
}

function open(which) {
  ensureDom();
  if (which) view = which;
  render();
  overlay.classList.add("open");
  if (!overlay._wired) { overlay.addEventListener("click", onClick); overlay.addEventListener("submit", onSubmit); overlay._wired = true; }
}
function close() { overlay && overlay.classList.remove("open"); }

// Send a score; returns the server's answer or null when not signed in / off
async function submitScore(game, score) {
  if (!state.loaded) await ready;
  if (!state.enabled || !state.user) return null;
  const r = await api("/api/scores", { game, score });
  state.best[game] = r.best; emit();
  return r;
}

const ready = load();
export const account = {
  state, ready, open, close, submitScore, toast,
  onChange(fn) { listeners.add(fn); if (state.loaded) fn(state); return () => listeners.delete(fn); },
};
