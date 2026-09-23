# Headless simulation

`npx tsx scripts/sim/run.ts <seed> <turns> <mapSize>` — plays every seat (including the
human seat) with the built-in AI and prints empire stats every 25 turns. `LOG=1` dumps the game log.

Use this to measure balance/AI changes; the numbers are deterministic per seed as long as
engine code uses `game.rng` rather than `Math.random`.
