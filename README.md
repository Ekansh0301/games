# Games

A small collection of browser games. Each one is a single HTML file that runs entirely in your browser, with no install and no build step.

**Play:** https://ekansh0301.github.io/games/

| Game | Path |
|------|------|
| Aether Vanguard 3D (starfighter combat) | `aether-vanguard/` |
| Avengers: Doomsday, Penrose Walker (offline edition) | `penrose-walker/` |
| Reality Bender: Doom's Labyrinth | `reality-bender/` |
| The Backrooms: Descent | `backrooms-descent/` |
| The Backrooms: Level 0 | `backrooms-level-0/` |

## Controls

Keyboard and mouse on a desktop browser work best. Controls are shown inside each game.

## Run locally

```bash
git clone https://github.com/Ekansh0301/games.git
cd games
python3 -m http.server 8000
# open http://localhost:8000
```

Some games load three.js from a CDN, so an internet connection is needed on first load.

## Adding a game

Create a folder with an `index.html`, add a card to the root `index.html`, and push. GitHub Pages redeploys automatically.

## Notes

These are fan-made projects and are not affiliated with or endorsed by any franchise they reference.
