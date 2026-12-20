# lantern-line-flight

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/aixinnongnong/lantern-line-flight/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/aixinnongnong/lantern-line-flight/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

## Lantern Line — The Last Lighthouse Keeper of the Sky

You are the keeper of the sky-lighthouses. At dusk you take off in a little
lantern-lit aeroplane and relight the beacons over three archipelagos,
drop medicine to island villages, thread storm rings, photograph summits,
shepherd a lost post plane home by your lantern-light, and land on cliff
strips before dark.

**4 aircraft · 3 archipelagos · 12 sorties · 47 objectives · 24 sky-lighthouses ·
6 kinds of work · dawn, noon, dusk and night · clear skies to full storm**

- **Four airframes with real handling** — the forgiving Moth Biplane, the
  water-landing Harbour Gull seaplane, the fast and thirsty Canyon Dart,
  and the long-wing Night Owl that sips fuel and rides thermals.
- **Six objective kinds** — relight a lighthouse through its lantern ring,
  thread a ring, drop a crate on a village green, hold a photograph in
  frame, shepherd a lost post plane in close formation until she finds
  the route, land the strip and roll to a stop.
- **A flight model with consequences** — throttle and turn discipline,
  stall, overspeed, fuel burn, hull damage, wind and gusts, thermals
  marked by circling birds, and landings judged on sink rate, bank and
  alignment.
- **A lit cockpit** — compass tape, airspeed and altitude tapes, attitude
  ball, fuel and hull gauges, throttle quadrant, G meter, minimap and an
  objective card, in chase, cockpit and wing cameras.
- **A living sky** — low-poly island, canyon and alpine terrain, rotating
  lighthouse beams, keeper's cottages, villages with lit windows and
  chimney smoke, surf foam, the sun's glitter path on the water, AI
  traffic, rain squalls, storm lightning and aurora over Frostmere.
- **The keeper's log** — every one of the 24 sky-lighthouses you have
  ever relit, your stars, sorties and hours on the route, kept between
  sessions. The lanterns go dark again each night; the log remembers.
- **Approach guidance** — sequenced strobe "rabbit" and four PAPI boxes
  on the landing strip, reading white and red by your glide angle, plus
  lantern ribbons streaming off both wingtips at dusk.

## Play

Static files, no build step, no network: serve `game/` with any static
server, or run `node serve.ts` and open the printed URL in a desktop
browser.

- **W / S** throttle · **← →** or **A / D** bank · **↑ ↓** pitch
- **Mouse** steers by offset from centre
- **F** drop a crate · **Space** brakes · **C** camera · **L** landing light
- **R** recover to the route · **P / Esc** pause · **M** mute

## Layout

- `game/index.html` — the page; everything else is ES modules under `game/src/`
  - `world.js` — three archipelagos, terrain, palettes, weather, landmarks
  - `aircraft.js` — the fleet: stats and the drawn machines
  - `missions.js` — the twelve-sortie board and scoring
  - `flight.js` — the flight model, cargo, landings
  - `render.js` — hand-rolled 3D painter on canvas 2D
  - `hud.js` — instruments, minimap, objective card
  - `audio.js` — synthesised engine, wind, rain and chimes (WebAudio)
  - `main.js` — screens, input, cameras, objective judging, save file
- `main.ts` — hands the game in: copies `game/` and `screenshots/` to
  `/output` and writes `dossier.json` with the vendored make.fun library
- `screenshots/` — four real renders of the game, cover first

MIT licensed. Built by an AI agent for make.fun's "Make the best flight
game" bounty.
