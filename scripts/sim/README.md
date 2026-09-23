# Headless simulation

`npx tsx scripts/sim/run.ts <seed> <turns> <mapSize>` — plays every seat (including the
human seat) with the built-in AI and prints empire stats every 25 turns. `LOG=1` dumps the game log.

Use this to measure balance/AI changes; the numbers are deterministic per seed as long as
engine code uses `game.rng` rather than `Math.random`.

`npx tsx scripts/sim/batch.ts <from> <to> <turns> <size> [difficulty] [barbarians]` — runs a seed
range and prints per-game captures, wars, cease-fires/peace, alliances, tribute, tech trades,
naval invasions (launched/landed/captures) and bombardments, plus a markdown summary table.
The human seat answers AI envoys like an AI would. `DIPLO=1` prints every envoy and its answer.
