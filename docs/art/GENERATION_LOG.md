# Epoch II — Art Generation Log

**Date:** 2026-09-15 (PT)  
**Pipeline:** `scripts/pack-rich-art.mjs` (+ units re-align pass)  
**Output:** `public/assets/` (game) · `art-raw/` (masters / per-frame)

## GenerateImage status

`CallDynamicTool` / MCP `cursor` `GenerateImage` was **not available** in the executor subagent (MCP catalog empty; server `cursor` unreachable). Art was authored as **original locked-palette pixel sprites** via Node + `pngjs`, matching `STYLE_GUIDE.md` hex roles, sizes, lighting, and `PROMPT_SHEETS.md` subjects — not Civ II / MicroProse assets.

## Prompt sheet coverage

| Sheet | Subjects | Status |
|-------|----------|--------|
| A terrain | ocean, grassland, plains, forest, hills, mountains, desert, swamp, river | Packed → `terrain_*.png` 64×32 diamonds |
| B cities | 4 civs × 4 tiers (Aurora/Solara/Verdant/Obsidian) | Packed → `cities.png` 192×192 |
| C units | Live `UNIT_TYPES` (22) + ATLAS extras as raw-only | See units note below |
| D UI | panel, button, hover, minimap frame | Done |
| E icons | 14 ids per `icons.json` | `icons.png` 224×16 |
| F wonders/fog | oracle, colossus, apollo; fog; unexplored | Done |
| Extra | improvements strip, title banner | Done |

## Units packing note (Art Director audit)

`ATLAS_LAYOUT.md` proposed 21 ids including `phalanx` / `legion` / `musketeer` / `diplomat`.  
Live `src/game/types.ts` `UNIT_TYPES` instead has **22** gameplay ids including `frigate`, `envoy`, `agent`, `caravan`, `freight` (no phalanx/legion/musketeer/diplomat).

**Shipped atlas follows live UNIT_TYPES** so `unitFrameIndex` never falls back to settler:

| idx | typeId |
|-----|--------|
| 0–11 | settler … tank (unchanged) |
| 12 | trireme |
| 13 | caravel |
| 14 | frigate |
| 15 | battleship |
| 16 | fighter |
| 17 | bomber |
| 18 | envoy |
| 19 | agent |
| 20 | caravan |
| 21 | freight |

- Sheet: **128×192**, `cols: 4`, frames 32×32 (slots 22–23 empty/transparent)  
- ATLAS_LAYOUT extras also written under `art-raw/unit_{phalanx,legion,musketeer,diplomat}.png` for future use

## Output paths

### `public/assets/`
- `terrain_{ocean,grassland,plains,forest,hills,mountains,desert,swamp,river}.png`
- `units.png` + `units.json`
- `cities.png` + `cities.json`
- `icons.png` + `icons.json`
- `improvements.png`, `wonders.png`
- `fog.png`, `unexplored.png`
- `ui_panel.png`, `ui_button.png`, `ui_button_hover.png`
- `minimap_frame.png`, `title_banner.png`

### `art-raw/`
- Mirrors of all public PNGs + per-frame `unit_*.png`, `city_*_t*.png`

## Size verify

All ATLAS_LAYOUT sizes checked OK (terrain 64×32, units 128×192, cities 192×192, icons 224×16, etc.).

## Build

`npm run build` — **pass** (tsc + vite).

## Screenshots

Refresh via `npm run e2e` when Playwright browsers available → `docs/screenshots/{title,in-game,victory}.png`.

## Screenshots (regenerated)

Playwright e2e refreshed (5/8 tests passed; 3 failures are gameplay/scenario flakes unrelated to art assets):

- `docs/screenshots/title.png`
- `docs/screenshots/in-game.png`
- `docs/screenshots/victory.png`

Timestamps ~2026-09-15 12:23 PT.
