# Headless simulation

`npx tsx scripts/sim/run.ts <seed> <turns> <mapSize>` — plays every seat (including the
human seat) with the built-in AI and prints empire stats every 25 turns. `LOG=1` dumps the game log.

Use this to measure balance/AI changes; the numbers are deterministic per seed as long as
engine code uses `game.rng` rather than `Math.random`.

`npx tsx scripts/sim/batch.ts <from> <to> <turns> <size> [difficulty] [barbarians]` — runs a seed
range and prints per-game captures, wars, cease-fires/peace, alliances, tribute, tech trades,
naval invasions (launched/landed/captures) and bombardments, plus a markdown summary table.
The human seat answers AI envoys like an AI would. `DIPLO=1` prints every envoy and its answer.

`npx tsx scripts/sim/pacing.ts <from> <to> <turns> <size>` — plays to 2020 AD (500 turns max) and
prints the first year any civ reaches Monarchy, Gunpowder, Railroad, Industrialization, Electricity,
Computers and Space Flight, the first launch, the end (victory type and year), barbarian activity,
wonders, and the average ms per `endTurn` around T100/T200/T300. Tuning knobs: `RC_BASE`, `RC_PER`,
`RC_CURVE` (research cost), `RC_SCALE` (the map size's research scale), `SCI_LIBRARY=50` etc.
(science bonus percentages).

`npx tsx scripts/sim/perf.ts <seed> <turns> <size> [profileFromTurn]` — ms per `endTurn` (10-turn
windows ending at T100/T200/T300), the slowest turn, seat-0 AI time and the cost of one autosave.
With `profileFromTurn` it also writes `/tmp/epoch-perf-<size>-<seed>.cpuprofile` (open in Chrome
DevTools or speedscope).

Checks: `rules-check.ts`, `rules2-check.ts`, `content-check.ts` and `gaps-check.ts` exit non-zero on
failure.
