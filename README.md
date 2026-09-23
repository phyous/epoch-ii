# Epoch II

An **original** browser homage to classic 1990s turn-based empire building (Civ II–era feel) — isometric map, cities, units, tech, diplomacy, governments, naval/air ops, espionage, and AI opponents.

> **IP note:** Epoch II is a fan homage with **100% original** code, pixel art, names, and design. It is **not** affiliated with Civilization, MicroProse, Firaxis, or Take-Two. No proprietary assets, trademarks, or copyrighted material are used beyond the word “homage” here.

![Title](docs/screenshots/title.png)

## Quick start

```bash
npm install
npm run dev          # http://localhost:5173
```

```bash
npm run build        # production bundle → dist/
npm run preview      # serve dist/
npm run e2e          # Playwright proof (build + preview + tests)
```

**Tiny Duel (near-endgame scenario):** open `/?scenario=tiny`  
**Science victory demo:** `/?scenario=tiny&autowin=1`

## Controls

| Input | Action |
|--------|--------|
| Click tile | Select unit / city, or move / attack |
| WASD / Arrows | Pan map |
| `+` / `-` / scroll wheel | Zoom (wheel zooms toward cursor) |
| Enter | End turn when idle; cycle + hint while units need orders |
| Tab / `.` | Cycle next unit needing orders |
| Space | Skip selected unit’s remaining moves, then next |
| B | Found city (Settler) |
| F / Right-click | Fortify |
| U | Wake fortified unit |
| I / M / R / L / O | Irrigate / Mine / Road / Rail / Fortress (Settler) |
| Esc | Close modal |

## Features shipped

1. **Isometric map** — ocean, grassland, plains, forest, hills, mountains, desert, swamp, river; fog of war; pollution smokestacks; click, pan, zoom  
2. **19 playable civilizations** — classic Civ II–style roster (Romans, Egyptians, Chinese, Greeks, Americans, Aztecs, Babylonians, English, French, Germans, Indians, Japanese, Mongols, Persians, Russians, Spanish, Zulus, Vikings, Celts) with historical leaders; **Barbarians** (Attila) non-playable. City roof art cycles 4 tint columns via `civId % 4`.  
3. **Units** — settlers, warriors → tanks; **naval** Trireme→Caravel→Frigate→Battleship (embark/disembark); **air** Fighter/Bomber with fuel & rebase; Envoy/Agent; Caravan/Freight  
4. **Cities** — founding, food/shields/trade, build queue, growth (aqueduct cap), happiness/corruption  
5. **Governments** — Autocracy, Monarchy, Senate, Commonwealth, Collective, Creed; revolution/anarchy; support & yield modifiers  
6. **Economy** — food→growth, shields→production, trade→gold/science; unit support; **building maintenance & sell**; science slider; **trade routes**  
7. **Tech tree** — expanded toward classic breadth (Map Making, Flight, Espionage, Collectivism, …); research UI  
8. **Wonders** — Oracle of Epochs, Colossus of Dawn, Archive of Ages, Sky Gardens, Sun Temple, Ironworks, **Epoch Spire** (science win)  
9. **City improvements** — granary, temple, colosseum, cathedral, factory, power plant, airport, port, police, courthouse, recycling, …  
10. **Diplomacy** — leader personalities (aggressive/peaceful, expansionist/perfectionist, militaristic/civilized), attitude that reacts to borders, troops, gifts, trades and common enemies, a global reputation hurt by broken treaties and sneak attacks, and a negotiation screen (cease-fire → peace → alliance, tech swaps, gold for tech, tribute, maps, embassies) where every answer comes with the leader's reason. AI leaders contact you (peace offers, tribute demands, tech swaps, alliances); a Senate/Assembly forbids sneak attacks and accepts AI cease-fires for you. AIs make war and peace among themselves and gang up on a runaway leader  
11. **Espionage** — investigate, steal tech, sabotage, incite revolt, establish embassy; counterspy chance  
12. **Combat** — terrain & city/walls bonuses; **HP** + **veterancy** (barracks → veteran on build; promotions from wins)  
13. **Pollution** — late-game smokestacks; settler cleanup; lite global warming terrain flips  
14. **Barbarians** — New Game Off / Sedentary / Restless / Raging; spawn on unsettled/unexplored land; raid; can take empty cities (scaled by setting + difficulty)  
15. **Richer AI** — era-aware builds, naval expansion when coastal, targets weak cities, military research when at war  
16. **Advisors** — domestic, science, military, trade summary panels
17. **Civilopedia** — searchable in-game encyclopedia (units, buildings, techs, governments, terrain)
18. **Sound** — original WebAudio beeps (end turn / combat / city / tech)
19. **Victory** — conquest and science/wonder (Epoch Spire); save/load via `localStorage` (v2 migration)
20. **Seeded RNG** shown on New Game  

## Architecture

```
src/game/   map, pathfinding, combat, tech, economy, diplomacy, government,
            espionage, pollution, trade, barbarians, advisors, pedia, sound, ai, victory, save, game
src/ui/     assets loader, isometric renderer, app (HUD / screens)
public/assets/   original 16-bit-style pixel sheets (generated)
scripts/generate-assets.mjs   procedural pixel-art pipeline
e2e/        Playwright proofs
```

Stack: **Vite + TypeScript + HTML Canvas** (no Phaser). No backend.

## Art

Original isometric diamond tiles, unit sprites (including naval/air/spy/trade placeholders), city tiers, fog, UI chrome, and wonder icons are generated by `scripts/generate-assets.mjs`. Regenerate with:

```bash
node scripts/generate-assets.mjs
```

A separate art pass may refine sprites later — gameplay does not block on art.

## Limitations vs a full boxed classic

- Balance is tuned for a polished core loop, not exhaustive Civ II parity  
- Air fuel and coastal trireme rules are simplified  
- Diplomacy has no multi-item bundles (one exchange per proposal) and no AI-to-AI tribute  
- No music / speech beyond short WebAudio cues  
- AI is competent but not human-level  
- Some wonder/building edge cases are lite  

## Save format

Saves include `saveVersion: 2`. Loading older saves migrates missing fields (government, veteran, cargo/fuel, pollution, trade routes, attitude/embassy arrays).

## Screenshots

| Title | In-game | Victory |
|-------|---------|---------|
| ![title](docs/screenshots/title.png) | ![in-game](docs/screenshots/in-game.png) | ![victory](docs/screenshots/victory.png) |

## License

Code and original assets: all rights reserved by the project author unless otherwise noted. Homage only — do not ship proprietary Civ content.
