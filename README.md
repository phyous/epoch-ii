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

**Mouse and keyboard**

| Input | Action |
|--------|--------|
| Click tile | Select a unit or city. With a unit selected: move, attack, or enter a city |
| Right-click / Shift+right-click | Goto to that tile / Fortify or wake |
| Drag, WASD, arrow keys | Pan the map |
| `+` / `-` / mouse wheel | Zoom (the wheel zooms toward the cursor) |
| Enter | End the turn when no unit needs orders; otherwise cycle to the next unit |
| Tab / `.` | Next unit that needs orders |
| Space | Skip the selected unit's remaining moves |
| C | Center the map on the selection |
| B | Found a city (Settlers); Rebase (aircraft) |
| F / U | Fortify / Wake (U upgrades an awake unit; Shift+U always upgrades) |
| G | Goto mode: click a destination, then click again to confirm |
| I / M / R / L / O | Irrigate / Mine / Road / Railroad / Fortress (Engineers: O transforms terrain) |
| K | Automated terrain work (Settlers, Engineers) |
| J / H / P | Join city / Rehome / Pillage |
| X | Explore; Paradrop (Paratroopers) |
| Esc | Close a dialog or cancel a targeting mode |

**Touch (phones and tablets)**

| Gesture | Action |
|--------|--------|
| Tap | Select, or move to an adjacent tile |
| Tap a distant tile | Preview the route and turn count; tap again (or **Go**) to confirm |
| Tap an enemy | Show the combat odds; tap again to attack |
| Long-press | Tile info: terrain, yields, improvements, units (pick one from a stack) |
| Drag / pinch | Pan / zoom |
| Action bar | Main orders stay visible; the rest sit behind **More ▸** and **Build ▸** |

**Ships and aircraft.** With a loaded transport selected, tap or click a free land tile next to it to land all cargo there. Use **Unload** to highlight the landing tiles first. The cargo chips in the action bar select one unit aboard, which then lands on the tile you tap. Landing Corps can attack straight from the ship; other units must land first. Aircraft that land on a Carrier become its cargo. They sail with it, refuel on deck, and launch when you pick them from the carrier's air wing and tap a target. **Rebase** and **Paradrop** highlight the valid tiles; tap one to confirm.

## Features

- **Map.** Isometric pixel-art map: ocean, grassland, plains, forest, hills, mountains, desert, swamp, tundra, glacier and jungle, with rivers, special resources, tribal villages, fog of war, national borders, a minimap, pollution and global warming. Map sizes run from tiny to large, and every map is reproducible from its seed.
- **Civilizations.** 19 playable civilizations with historical leaders and personalities, plus Barbarians. Barbarians have four activity levels (off, sedentary, restless, raging). They arrive by land and sea and stir up uprisings. Their leaders can be captured for a ransom and have their own sprite.
- **Calendar and victory.** The game uses the Civ II calendar, from 4000 BC to 2020 AD (about 445 turns). You win by conquest, by landing a spaceship first (the Epoch Spire opens the race; trusses, drives and habitat modules set flight time and success odds; losing the capital loses the ship), or by holding the highest score in 2020.
- **Cities.** Cities have a food box, shields and trade, a work radius you can edit, and entertainer, taxman and scientist specialists. Other city rules: happiness and civil disorder, corruption, and unit support in shields. You can queue builds and buy production at Civ II prices (not on the turn a project completes, except for defenders when enemies are near). Other features: caravans (trade routes, help build wonders), Coinage, and 30 buildings plus 26 wonders.
- **Research.** 89 advances. A Civ II-style cost that rises with the advances you know, scaled by map size and difficulty. Library, University, Research Lab and the science wonders add their bonuses (they do not compound). You can set multi-step research goals in a zoomable tech tree. Typical pace on small and medium maps: Gunpowder around 1000–1400 AD, Industrialization around 1750–1850, Space Flight around 1950–2000.
- **Governments.** Autocracy, Monarchy, Senate, Commonwealth, Collective and Creed, each with its own rate caps, corruption, support, war weariness and martial law. Changing government means a revolution with a period of anarchy.
- **Units and combat.** 51 unit types across land, sea and air: Settlers and Engineers with multi-turn terrain work, transports and carriers, fighters and bombers with fuel, paratroopers, cruise missiles, spies and caravans. Combat uses hit points, firepower and veteran levels, with terrain, river, fortification and walls bonuses. Other rules: zones of control, pillaging, upgrading units for gold, and odds previews before every attack.
- **Diplomacy and espionage.** Leader attitudes, a global reputation, and a negotiation screen: cease-fire, peace and alliance; trading techs, gold and maps; tribute and embassies. Every answer comes with the leader's reason. AI leaders make contact, trade, threaten and gang up on a runaway leader, and a Senate can force peace. Envoys and agents can investigate, steal technology, sabotage, incite revolts and establish embassies.
- **AI.** The AI settles land and keeps terrain crews on its worked tiles (about one per two cities, plus Engineers). It builds by era, raises garrisons, buys defenders in emergencies, plans wars and naval invasions, bombards the coast, uses caravans for wonders, and runs the space race.
- **Interface.** Advisors (domestic, trade, military, science), a turn report, a searchable Civilopedia (titles and body text), an advisor log, save and load (a quick slot, 3 manual slots and 3 rotating autosaves; loading asks first while a game is in progress), original music and sound effects, and phone-first layouts.

### Scripts and checks

| Command | What it does |
|--------|--------|
| `npm run build` | Type-check and build the production bundle |
| `npx tsx scripts/sim/rules-check.ts` | Core rules: combat, movement, ZOC, governments, happiness, support |
| `npx tsx scripts/sim/rules2-check.ts` | Civ II rules depth: goto, calendar, buying, rates, terrain jobs, caravans, sea raids |
| `npx tsx scripts/sim/content-check.ts` | Content integrity: units, wonders, terrain, art sheets, the space race |
| `npx tsx scripts/sim/gaps-check.ts` | Carriers, choose-tile unload, amphibious attack, spy moves, emergency buying, research scale, compact saves |
| `npx tsx scripts/sim/run.ts <seed> <turns> <size>` | One AI-vs-AI game with stats every 25 turns |
| `npx tsx scripts/sim/batch.ts <from> <to> <turns> <size>` | Seed range: wars, diplomacy, invasions, terrain work at T150 |
| `npx tsx scripts/sim/pacing.ts <from> <to> <turns> <size>` | The year each era is reached, space launch, barbarians, wonders, ms per endTurn |
| `npx tsx scripts/sim/perf.ts <seed> <turns> <size> [profileFrom]` | ms per endTurn at T100/T200/T300, autosave cost, optional CPU profile |
| `npx tsx scripts/sim/combat-odds.ts` | Win odds for classic matchups (closed form and Monte Carlo) |
| `node scripts/check-map.mjs` | River density and connectivity on seeded maps |
| `npm run e2e` | Playwright UI tests (desktop and phone) |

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

- Single player only: no hot-seat or network play, and no scenario editor. The only built-in scenario is Tiny Duel.
- Balance is tuned by headless simulation, not by long human playtesting. Pacing targets small and medium maps. Large maps use a heavier research cost but have had less tuning.
- Several Civ II systems are simplified: trade routes, pollution and global warming, spy missions, the effects of some wonders, and air fuel (counted in steps, refuelled only in cities and on carriers).
- There are no nuclear weapons and no Fundamentalism government (Creed plays that role). Diplomacy covers the main treaties but not every Civ II option (for example, no shared vision and no AI-to-AI tribute).
- The AI is competent but not human-level. It rarely uses aircraft or carriers, and late-game government changes can stall its research.
- Saves live in the browser's `localStorage`. They are not synced across devices, and clearing site data deletes them.

## Save format

Saves include `saveVersion: 2`. Manual and autosave slots are LZ-compressed. Map tiles store per-civ fog as bitmasks and leave out default flags. Loading an older save migrates any missing fields (government, veteran status, cargo and fuel, pollution, trade routes, attitude and embassy arrays, aircraft on carriers).

## Screenshots

| Title | In-game | Victory |
|-------|---------|---------|
| ![title](docs/screenshots/title.png) | ![in-game](docs/screenshots/in-game.png) | ![victory](docs/screenshots/victory.png) |

## License

Code and original assets: all rights reserved by the project author unless otherwise noted. Homage only — do not ship proprietary Civ content.
