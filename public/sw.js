// nyxar.cloud service worker: makes the site installable and lets
// the home screen and games you've played open without internet.
// Pages always try the network first so updates show up right away.
const VERSION = "nyxar-v10";
const CORE = ["/", "/index.html", "/play.html", "/leaderboard.html", "/pc/", "/css/style.css", "/js/app.js", "/js/games.js", "/js/account.js", "/js/progress.js", "/profile.html",
              "/favicon.svg", "/icons/icon-192.png", "/manifest.webmanifest", "/404.html"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", e => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin) return; // leave other sites alone
  if (url.pathname.startsWith("/api/")) return; // accounts and scores always come live from the server

  const isCode = req.mode === "navigate" || /\.(html|js|css|webmanifest)$/.test(url.pathname);
  if (isCode) {
    // Network first, fall back to the saved copy when offline
    e.respondWith(fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: req.mode === "navigate" && url.pathname === "/play.html" })
      .then(r => r || caches.match("/"))));
  } else {
    // Images, sounds, fonts: use the saved copy, refresh it in the background
    e.respondWith(caches.match(req).then(hit => {
      const net = fetch(req).then(res => {
        if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(req, copy)); }
        return res;
      }).catch(() => hit);
      return hit || net;
    }));
  }
});
