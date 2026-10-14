# Headless simulation

`npx tsx scripts/sim/run.ts <seed> <turns> <mapSize>` — plays every seat (including the
human seat) with the built-in AI and prints empire stats every 25 turns. `LOG=1` dumps the game log.

Use this to measure balance/AI changes; the numbers are deterministic per seed as long as
engine code uses `game.rng` rather than `Math.random`.

`npx tsx scripts/sim/batch.ts <from> <to> <turns> <size> [difficulty] [barbarians]` — runs a seed
range and prints per-game captures, wars, cease-fires/peace, alliances, tribute, tech trades,
naval invasions (launched/landed/captures) and bombardments, plus a markdown summary table.
The human seat answers AI envoys like an AI would. `DIPLO=1` prints every envoy and its answer.
`PASSIVE=1` makes seat 0 a peaceful builder (never starts wars, like many human players); the
second table then lists each game's rolled AI temperaments, AI-vs-AI wars, wars with seat 0, wars
involving seat 0's nearest neighbour, AI-vs-AI captures and war declarations / tribute demands
sent to seat 0. `WORLD="landform=archipelago,climate=wet,age=3"` sets the New Game world options
(landmass, landform, climate, temperature, age). `FLAT=1` plays on a Flat World map (the default
is a round world that wraps east–west, MAP-02).

Maps: `node scripts/check-map.mjs` checks the generator's invariants. `npx tsx scripts/map-preview.ts
<outDir> <sizes> <seeds> [k=v,...]` writes coloured PNG + ASCII previews (see docs/mapgen/).

`npx tsx scripts/sim/pacing.ts <from> <to> <turns> <size>` — plays to 2020 AD (500 turns max) and
prints the first year any civ reaches Monarchy, Gunpowder, Railroad, Industrialization, Electricity,
Computers and Space Flight, the first launch, the end (victory type and year), barbarian activity,
wonders, and the average ms per `endTurn` around T100/T200/T300. Tuning knobs: `RC_BASE`, `RC_PER`,
`RC_CURVE` (research cost), `RC_SCALE` (the map size's research scale), `SCI_LIBRARY=50` etc.
(science bonus percentages), `RC_ERA="0:1,10:1.15,…"` (era cost curve knots). It also prints the
average city size at T50/T100, the first AI Factory / Power Plant years, the polluted share of
land at 1750/1800/1900/2000 and the number of global-warming events.

`npx tsx scripts/sim/combat-odds.ts [trials]` — classic matchups: the old one-round odds, the exact
multi-round odds (DP over HP states) with a Monte-Carlo check, the chance that 2 or 3 attackers in a
row kill the defender, and the winner's average HP left. `MD=1` adds a markdown table.

`npx tsx scripts/sim/perf.ts <seed> <turns> <size> [profileFromTurn]` — ms per `endTurn` (10-turn
windows ending at T100/T200/T300), the slowest turn, seat-0 AI time and the cost of one autosave.
With `profileFromTurn` it also writes `/tmp/epoch-perf-<size>-<seed>.cpuprofile` (open in Chrome
DevTools or speedscope).

Checks: `rules-check.ts`, `rules2-check.ts`, `shield-net-check.ts`, `content-check.ts`, `gaps-check.ts`,
`engine3-check.ts`, `wrap-check.ts` (moves, paths, vision, ZOC, city radius, continents, trade,
nukes and saves across the east–west seam) and `geo-check.ts` exit non-zero on failure.

Round worlds: all map geometry goes through `src/game/geo.ts`. `geo-check.ts` greps `src/` for raw
`tiles[y±d][x±d]` / `tiles[y]?.[x]` lookups, `Math.abs` x-deltas, tile `hypot`, `x >= width`
bounds checks and camera clamps, and fails unless the line is allowlisted (its ALLOW list, or a
`// geo-ok: reason` comment). `seam-ai.ts <from> <to> <turns> <size>` counts AI unit steps, attacks
and cities across the seam.
