# nyxar.cloud

A dark, animated game hub home screen.

## Run it on your computer

You need [Node.js](https://nodejs.org) 18 or newer.

```bash
npm start
```

Then open http://localhost:3000. Use `npm run dev` to restart the server automatically when you change `server.js`.

## Project layout

```
public/
  index.html      the page
  css/style.css   all the styles
  js/app.js       how the page works
  js/games.js     the game list: edit this to add or change games
  logos/          put game logo images here
  games/          open-source games hosted on the site (each keeps its own license)
  games/credits.html  credits and licenses for the hosted games
  play.html       game player for hosted games (/play.html?g=hextris)
  sw.js           makes the site installable and work offline
  manifest.webmanifest, icons/  app name and icons for "Add to Home Screen"
  og.jpg          preview image shown when the link is shared
  leaderboard.html  leaderboards
  pc/             nyxar PC (v86 emulator + Linux, KolibriOS, FreeDOS)
  js/account.js   sign in / sign up / account screens
  js/progress.js  play stats and achievements (saved on the device)
  profile.html    your stats and badges, and public player profiles (/profile.html?u=name)
  404.html        "page not found" page
  favicon.svg     tab icon
server.js         web server (Node / Railway)
api.js            accounts + leaderboards API for Node (Postgres)
worker/index.js   the same API for Cloudflare Workers (D1)
rules.js          shared rules for both
wrangler.jsonc    Cloudflare config
```

## Adding games

Open `public/js/games.js` and add a line like this:

```js
{ name: "My Game", tag: "Puzzle", cat: "Strategy", logo: "/logos/my-game.png", colors: ["#8b5cf6", "#22d3ee"], url: "#", badge: "new" },
```

- `logo`: a square image in `public/logos/`. If it's missing, a letter badge shows instead.
- `cat`: the filter button the game appears under. New categories appear automatically.
- `url`: a full `https://` link opens the game's official site in a new tab. A `/games/...` link opens a game hosted on this site.
- `badge`: `"hot"`, `"new"`, `"here"` (plays on nyxar), or leave it out.
- `featured: "short blurb"`: adds the game to the top slideshow.

## Deploy on Railway

1. Push this folder to a GitHub repository.
2. On [railway.com](https://railway.com), click **New Project** → **Deploy from GitHub repo** and pick the repo.
3. Railway sees `package.json` and runs `npm start` on its own. No settings needed.
4. In the service, open **Settings** → **Networking** → **Generate Domain** to get a public link.
5. To use your own domain (`nyxar.cloud`), click **Custom Domain** there and add the DNS record Railway shows you at your domain registrar.

The server has a `/health` route, which you can set as the health check path in Railway's settings.

## Deploy on Cloudflare Workers

`wrangler.jsonc` serves `public/` as static files and runs `worker/index.js` for `/api/*`
(accounts, leaderboards, profiles) with a D1 database bound as `DB`. Connect the GitHub repo in
Cloudflare (Workers & Pages → your Worker → Settings → Builds); each push to `main` deploys.
The `name` in `wrangler.jsonc` must match the Worker's name in Cloudflare. The D1 database is
created on the first deploy. Test locally with `npx wrangler dev`.

Email (optional, for checking emails and password reset) is sent with Resend. Add a secret named
`RESEND_API_KEY` to the Worker (Settings → Variables and Secrets) and verify nyxar.cloud in Resend.
Without it, email features stay hidden. Locally, put `MAIL_DEV="1"` in `.dev.vars` to print codes to the log.

`rules.js` (games with leaderboards, username and password rules) is shared by both versions.

## Accounts and leaderboards

Accounts need a Postgres database. On Railway: in your project click **+ New → Database → PostgreSQL**,
then open the nyxar service → **Variables** → **+ New Variable → Add Reference** and pick `DATABASE_URL`
from the Postgres service. Railway redeploys and accounts turn on. Without a database, the site works
normally and shows "Accounts are coming soon".

Locally, `npm start` without `DATABASE_URL` uses a temporary in-memory store for testing.

Games report scores by sending `{ type: "nyxar:score", score }` to the player page with `postMessage`.
Scores can be faked by someone who knows how, so treat leaderboards as just-for-fun.

To give a new hosted game a leaderboard: add its slug and a score cap to `SCORED_GAMES` in `api.js`,
add its name to `GAME_NAMES` in `public/js/account.js`, and make the game post its score when a round ends.

API: `GET /api/status`, `/api/leaderboard?game=`, `/api/me`, `/api/profile?u=`, `/api/community`;
`POST /api/signup`, `/api/login`, `/api/logout`, `/api/scores`, `/api/badges`, `/api/change-password`, `/api/delete-account`.

## Achievements, stats and the PC

Play time, sessions, local best scores and achievements are saved in the browser (`localStorage`).
When someone is signed in, the badges they earn are copied to their account so they show on their profile.
nyxar PC saves (💾) are stored in the browser's IndexedDB, gzipped, one per operating system.

When you release an update, bump `VERSION` in `public/sw.js` and `NEWS_VERSION` / `NEWS` in `public/js/app.js`
(that's the "What's new" popup).

## Admin

**Roles:** 👑 **Owner** (the account named in `ADMIN_USERS` whose checked email is `ADMIN_EMAIL`), then 🛡️ **Admin** and
🔨 **Moderator**, which the owner hands out from Players → Manage → Staff role.
- Mods: reports, messages, notes, ban/unban, rename, sign out, remove scores, clear badges.
- Admins: everything mods can do, plus games, site settings, timed updates, set scores, special badges, reset boards, delete accounts.
- Owner only: staff roles, message everyone, give/take a special badge for everyone, 🚨 lockdown (site down +
  sign-ups closed + everyone signed out), sign everyone out, backup download, unlock all achievements.
Staff can only act on people below their role, and nobody can touch the owner. Staff show a role tag on
profiles and leaderboards; the owner's name has a rainbow glow.
Staff tools: warnings (the player gets a message and the count shows in the panel), bans for 1 hour, 1 day,
1 week, 30 days or forever with a reason the player sees when signing in (timed bans end by themselves),
last seen and who's online now. The owner also gets a home page **Player spotlight** and a staff activity table.

`/admin.html` is the admin panel: stats, player search, ban/unban, sign out, rename, remove scores,
clear badges, delete accounts, leaderboard moderation and an activity log. An account is an admin when its
username is in `ADMIN_USERS` **and** its checked email is `ADMIN_EMAIL` (both in `wrangler.jsonc`).
Signing up with an admin username emails a code to `ADMIN_EMAIL` first, so only that inbox can create it.
Site controls in the panel: maintenance mode (pages listed in `run_worker_first` show a "be right back"
page to everyone but admins), an announcement banner, sign-ups on/off, leaderboards on/off, reset a
leaderboard, and sign everyone out. Settings live in the D1 `settings` table.
More tabs: **Reports** (players report each other from profiles; resolve or dismiss), **Games** (hide,
feature or re-tag any game, pick the game of the day), per-player **special badges** (VIP, Tournament
Champion, OG, Helper, Creator), **messages** that pop up next time a player visits, private admin notes,
set a score by hand, a username word filter, per-game score limits, top players, a searchable log and a
backup download (`/api/admin/export`: usernames, scores and badges, never emails or passwords).
**Timed updates**: take the site down for 5 to 60 minutes (or until turned off), now or in 5 or 10 minutes.
Before it starts, players see a countdown banner. While it's down, the maintenance page counts down, and the
site comes back by itself when time is up (`+5 min` and `End now` in the panel). Banners can also hide by
themselves after an hour, a day or a week.
Admin features run on Cloudflare only.
