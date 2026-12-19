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
  404.html        "page not found" page
  favicon.svg     tab icon
server.js         small web server (no packages needed)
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
