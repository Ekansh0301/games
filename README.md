# Browser Arcade

Five free browser games. Each is a static ES-module project with no build step and no external dependencies, so everything runs offline once loaded.

**Play:** https://ekansh0301.github.io/games/

| Game | Genre | Folder |
|------|-------|--------|
| Aether Vanguard | 3D space combat | `aether-vanguard/` |
| The Backrooms: Level 0 | First-person horror | `backrooms-level-0/` |
| The Backrooms: Descent | First-person horror | `backrooms-descent/` |
| Penrose Walker | Isometric impossible-geometry puzzle | `penrose-walker/` |
| Reality Bender | Isometric rotate-the-world puzzle | `reality-bender/` |

## Features common to every game

- Title screen, pause menu (Esc or P), settings and a how-to-play overlay
- Volume, quality and reduced-motion settings, saved in your browser's localStorage
- Best scores, times and progress saved per game
- Fullscreen button, keyboard-operable menus, focus styles and aria labels
- Pauses and mutes automatically when the tab is hidden
- Touch support (the 3D games have a virtual stick and look zone)

## Project layout

```
index.html            hub page
css/hub.css
img/                  game thumbnails used by the hub
shared/vendor/        three.js r128 (used by the 3D games)
<game>/
  index.html          markup only
  css/                base, hud, menus and so on
  js/                 native ES modules (main.js is the entry point)
```

## Run locally

ES modules need a web server, so opening `index.html` from disk will not work.

```bash
git clone https://github.com/Ekansh0301/games.git
cd games
python3 -m http.server 8000
# open http://localhost:8000
```

## Adding a game

Create a folder with an `index.html`, add a card to the root `index.html`, and push. GitHub Pages redeploys automatically.

## Notes

These are original, fan-made projects. Three.js is MIT licensed (see `shared/vendor/`).
