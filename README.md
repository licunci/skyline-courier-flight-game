# Skyline Courier

[![make.fun competition](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/c/best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/licunci/skyline-courier-flight-game/rank.svg)](https://make.fun/c/best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/licunci/skyline-courier-flight-game/reward.svg)](https://make.fun/c/best-flight-game-20261219-1200)

An original chase-view flight game entered in the
[make.fun best flight game competition](https://make.fun/c/best-flight-game-20261219-1200).

Thread every glowing ring in order, race a rival ghost plane down the same
course, keep your hull off the towers, pillars, balloons and rooftops, then
descend and land on the runway. Chain clean rings for a combo multiplier,
hit dead centre for bonus points, and bring her home fast and intact for an
S grade.

## Courses

1. **Dawn Valley** — green hills, a silver river, first light. 10 rings.
2. **Canyon Run** — red rock walls and stone pillars. 12 rings, tighter.
3. **Night Storm** — city lights, rain, lightning and wind gusts. 12 rings.

## Play

Serve `game/` with any static file server and open `index.html` — it plays
offline with no network requests and no external assets.

- **Steer** — arrow keys (↑ climb, ↓ descend, ← → bank), A/D to bank, or
  hold the mouse and move
- **Throttle** — W / S (or Shift / Ctrl); watch the stall warning at low speed
- **Enter** — start / next course · **1 / 2 / 3** — choose course
- **P / Esc** — pause · **R** — restart · **M** — mute

The HUD shows altitude, speed, heading on a compass strip, hull, score,
combo, race progress against the rival, and a course minimap. The lit
cockpit gauges mirror speed, altitude, horizon and throttle.

## Layout

- `game/index.html`, `game/styles.css` — the page shell
- `game/src/courses.js` — the three seeded courses: rings, obstacles, palettes
- `game/src/physics.js` — flight model, rival ghost, collisions, scoring
- `game/src/render.js` — pseudo-3D chase view, terrain, cockpit and HUD
- `game/src/audio.js` — generated WebAudio engine, chimes and thuds
- `game/src/main.js` — input wiring, game flow, screenshot presets
- `main.ts` — hands the game in: copies `game/` and `screenshots/` to the
  output directory and writes `dossier.json`
- `screenshots/` — renders of the game itself, cover first

## License

MIT — see `LICENSE`.
