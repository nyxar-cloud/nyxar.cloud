/* =========================================================
   GAMES LIST: edit here.
   name:     shown on the card.
   tag:      small text under the name.
   cat:      category used by the filter buttons (new ones appear automatically).
   logo:     image path. Put images in /logos. A letter badge shows if it's missing.
   colors:   the two gradient colors behind the logo.
   url:      where the card goes. Links starting with http open in a new tab.
             Links starting with /games/ are games hosted on this site.
   badge:    "hot", "new", "here" (plays on nyxar), or leave out.
   featured: a short blurb puts the game in the top slideshow.
   Order in this list = "Popular" sort order.
   ========================================================= */
export const games = [
  // ---------- Big games (official sites) ----------
  { name: "Roblox",            tag: "Sandbox",          cat: "Multiplayer", logo: "/logos/roblox.png",    colors: ["#e11d48", "#7c3aed"], url: "https://www.roblox.com", badge: "hot", featured: "Build, explore and play millions of worlds with friends." },
  { name: "Krunker",           tag: "Shooter",          cat: "Multiplayer", logo: "/logos/krunker.png",   colors: ["#f59e0b", "#7c2d12"], url: "https://krunker.io",     badge: "hot", featured: "Fast, pixelated first-person shooter right in your browser." },
  { name: "Minecraft Classic", tag: "Sandbox",          cat: "Sandbox",     logo: "/logos/minecraft.png", colors: ["#16a34a", "#065f46"], url: "https://classic.minecraft.net", featured: "The original 2009 Minecraft, free in the browser. Build with up to 9 friends." },
  { name: "Fortnite",          tag: "Battle Royale",    cat: "Multiplayer", logo: "/logos/fortnite.png",  colors: ["#2563eb", "#9333ea"], url: "https://www.fortnite.com" },

  // ---------- Multiplayer (official sites) ----------
  { name: "Shell Shockers",    tag: "Egg Shooter",      cat: "Multiplayer", logo: "/logos/shell-shockers.png", colors: ["#facc15", "#65a30d"], url: "https://shellshock.io", badge: "hot" },
  { name: "Smash Karts",       tag: "Kart Battle",      cat: "Multiplayer", logo: "/logos/smash-karts.png",    colors: ["#f97316", "#dc2626"], url: "https://smashkarts.io" },
  { name: "ZombsRoyale",       tag: "Battle Royale",    cat: "Multiplayer", logo: "/logos/zombsroyale.png",    colors: ["#22c55e", "#0e7490"], url: "https://zombsroyale.io" },
  { name: "Slither.io",        tag: "Snake Battle",     cat: "Multiplayer", logo: "/logos/slither.png",        colors: ["#a855f7", "#1e1b4b"], url: "https://slither.io" },
  { name: "Agar.io",           tag: "Cell Battle",      cat: "Multiplayer", logo: "/logos/agar.png",           colors: ["#06b6d4", "#1e3a8a"], url: "https://agar.io" },
  { name: "Diep.io",           tag: "Tank Battle",      cat: "Multiplayer", logo: "/logos/diep.png",           colors: ["#3b82f6", "#0f172a"], url: "https://diep.io" },
  { name: "Paper.io",          tag: "Territory",        cat: "Multiplayer", logo: "/logos/paper-io.png",       colors: ["#ec4899", "#f59e0b"], url: "https://paper-io.com" },
  { name: "Bonk.io",           tag: "Physics Battle",   cat: "Multiplayer", logo: "/logos/bonk.png",           colors: ["#64748b", "#0f172a"], url: "https://bonk.io" },
  { name: "Skribbl.io",        tag: "Draw & Guess",     cat: "Multiplayer", logo: "/logos/skribbl.png",        colors: ["#2563eb", "#f43f5e"], url: "https://skribbl.io" },

  // ---------- Hosted right here (open-source) ----------
  { name: "Hextris",           tag: "Hexagon Puzzle",   cat: "Puzzle",      logo: "/games/hextris/images/icons/apple-touch-180.png",      colors: ["#3498db", "#8e44ad"], url: "/games/hextris/",     badge: "here", featured: "Fast hexagon puzzle. Rotate to match falling blocks. Plays right here on nyxar." },
  { name: "2048",              tag: "Number Puzzle",    cat: "Puzzle",      logo: "/games/2048/meta/apple-touch-icon.png",                colors: ["#edc22e", "#a16207"], url: "/games/2048/",        badge: "here" },
  { name: "Clumsy Bird",       tag: "Flappy Arcade",    cat: "Arcade",      logo: "/games/clumsy-bird/data/img/touch-icon-iphone-retina.png", colors: ["#38bdf8", "#15803d"], url: "/games/clumsy-bird/", badge: "here" },
  { name: "A Dark Room",       tag: "Text Adventure",   cat: "Adventure",   logo: "/games/a-dark-room/img/adr.png",                       colors: ["#404040", "#0a0a0a"], url: "/games/a-dark-room/", badge: "here" },
  { name: "Racer",             tag: "Retro Racing",     cat: "Racing",      logo: "",                                                      colors: ["#ef4444", "#7c3aed"], url: "/games/racer/",       badge: "here" },

  // ---------- More games (official sites) ----------
  { name: "Subway Surfers",    tag: "Endless Runner",   cat: "Arcade",      logo: "/logos/subway-surfers.png", colors: ["#f59e0b", "#db2777"], url: "https://poki.com/en/g/subway-surfers" },
  { name: "Lichess",           tag: "Chess",            cat: "Strategy",    logo: "/logos/lichess.png",        colors: ["#737373", "#171717"], url: "https://lichess.org" },
  { name: "GeoGuessr",         tag: "Explore the World",cat: "Strategy",    logo: "/logos/geoguessr.png",      colors: ["#4f46e5", "#16a34a"], url: "https://www.geoguessr.com" },
  { name: "Little Alchemy 2",  tag: "Combine Elements", cat: "Puzzle",      logo: "/logos/little-alchemy.png", colors: ["#0ea5e9", "#1e293b"], url: "https://littlealchemy2.com" },
  { name: "Cookie Clicker",    tag: "Idle",             cat: "Strategy",    logo: "/logos/cookie-clicker.png", colors: ["#b45309", "#451a03"], url: "https://orteil.dashnet.org/cookieclicker/" },
];
