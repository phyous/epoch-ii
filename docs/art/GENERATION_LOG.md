# Epoch II — Art Generation Log

**Date:** 2026-09-15 (PT)  
**Pipeline:** `scripts/pack-rich-art.mjs` (palette-locked rewrite after AUDIT_2026-09-15)  
**Output:** `public/assets/` (game) · `art-raw/` · `art-raw/gen/` (masters)

## GenerateImage status

`CallDynamicTool` / MCP `cursor` `GenerateImage` was **not available** in the executor subagent (MCP catalog empty; server `cursor` unreachable / not supported in this context). Art was authored as **original locked-palette pixel sprites** via Node + `pngjs`, matching `STYLE_GUIDE.md` hex roles, sizes, lighting, and `PROMPT_SHEETS.md` subjects — not Civ II / MicroProse assets.

**No midtone inventing:** `lighten` / `darken` / `lerp` removed from packing. Lighting uses ordered Bayer dither between **exact** locked stops only.

## Audit fixes (2026-09-15 re-pack)

| Issue | Fix | Verify |
|-------|-----|--------|
| `unexplored.png` 100% `#06080E` | Fill `#101420` / `#1C2030` / `#242C3C` + 1px `#14100C` diamond edge | 0% off; outline 128 px |
| `ui_button` / hover 75% midtones | Fills only `uiBg #1C2030`, border `#B49440`, hi `#DCBC60`, outline | 0% off |
| `title_banner` `#181C30` drift | Panel fill → locked `uiBg #1C2030` (+ parchment/gold) | 0% off |
| Terrain dither midtones | Bayer between locked biome stops only | 0% off all 9 |
| Cities wall `#CEBA92` / roof lights | Walls `#C6B28A`/`#8A7658`; roofs exact civ hex; SE shade via cloth dither | 0% off |
| `agent` bb width 17 px | Widened cloak/hood/cape → **26×29** | opaque 554, outline 235 |
| Improvements no outline | `outlineSprite` per 64×32 cell | **1057** `#14100C` px |

## Prompt sheet coverage

| Sheet | Subjects | Status |
|-------|----------|--------|
| A terrain | ocean…river (9) | Packed → `terrain_*.png` 64×32 diamonds |
| B cities | 4 civs × 4 tiers | Packed → `cities.png` 192×192 |
| C units | Live `UNIT_TYPES` (22) + ATLAS extras raw-only | See below |
| D UI | panel, button, hover, minimap | Done |
| E icons | 14 ids | `icons.png` 224×16 |
| F wonders/fog | oracle, colossus, apollo; fog; unexplored | Done |
| Extra | improvements strip, title banner | Done |

## Units packing (live UNIT_TYPES)

| idx | typeId |
|-----|--------|
| 0–11 | settler … tank |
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

- Sheet: **128×192**, `cols: 4`, frames 32×32 (slots 22–23 empty)  
- ATLAS extras also under `art-raw/gen/unit_{phalanx,legion,musketeer,diplomat}.png`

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

### `art-raw/` + `art-raw/gen/`
- Mirrors of all public PNGs + per-frame `unit_*.png`, `city_*_t*.png`

## Palette verify (post-fix)

All `public/assets/*.png`: **0% off-palette** (exact RGB match to STYLE_GUIDE locked set, including alpha variants of fog/uiBg/shadow).

## Build

`npm run build` — **pass** (tsc + vite).

## E2E / screenshots

`npm run e2e` — **8/8 passed** (~12:29 PT).

- `docs/screenshots/title.png`
- `docs/screenshots/in-game.png`
- `docs/screenshots/victory.png`

## Before → after (Art Director)

- **Before:** procedural noise terrain; unexplored 100% wrong hex; UI buttons invented midtones; city wall lights; thin agent; improvements without outline.  
- **After:** locked-palette-only dither; richer unit silhouettes/weapons/hulls; cities with exact roofs/walls; agent readable; audit redo list cleared for re-measure.
