# Epoch II — Atlas Layout Recommendations

> Recommendations for dropping replacement art into `public/assets/`.  
> **This document does not generate or overwrite PNGs.** Coordinate JSON updates with art drops. Verify against `src/ui/renderer.ts` / `src/ui/assets.ts` before shipping.

---

## Terrain — keep separate files

Keep one file per biome (current loader expects discrete paths):

| File | Size |
|------|------|
| `terrain_ocean.png` | 64×32 |
| `terrain_grassland.png` | 64×32 |
| `terrain_plains.png` | 64×32 |
| `terrain_forest.png` | 64×32 |
| `terrain_hills.png` | 64×32 |
| `terrain_mountains.png` | 64×32 |
| `terrain_desert.png` | 64×32 |
| `terrain_swamp.png` | 64×32 |
| `terrain_river.png` | 64×32 |

Opaque iso diamond; transparent outside. No atlas packing required.

---

## Units — `units.png` + `units.json`

### Renderer indexing (verified)

From `src/ui/renderer.ts` + `unitFrameIndex` in `src/ui/assets.ts`:

1. `idx = types.indexOf(typeId)`
2. `col = idx % cols`, `row = floor(idx / cols)`
3. Source rect: `(col * frameW, row * frameH, frameW, frameH)`

**Today:** `frameW/H: 32`, `cols: 4`, 12 types → sheet **128×96** (4×3).

### Recommended expansion (preserve existing order, append Bot extras)

Keep the first 12 ids identical to current `units.json` so existing frames stay valid while new art is authored. Append naval / air / spy / Bot melee extras after `tank`.

**Proposed `types[]` (21 entries), `cols: 4` → 6 rows (24 slots, 3 unused):**

| idx | col,row | typeId |
|-----|---------|--------|
| 0 | 0,0 | settler |
| 1 | 1,0 | warrior |
| 2 | 2,0 | archer |
| 3 | 3,0 | spearman |
| 4 | 0,1 | horseman |
| 5 | 1,1 | swordsman |
| 6 | 2,1 | knight |
| 7 | 3,1 | musketman |
| 8 | 0,2 | cannon |
| 9 | 1,2 | rifleman |
| 10 | 2,2 | cavalry |
| 11 | 3,2 | tank |
| 12 | 0,3 | phalanx |
| 13 | 1,3 | legion |
| 14 | 2,3 | musketeer |
| 15 | 3,3 | trireme |
| 16 | 0,4 | caravel |
| 17 | 1,4 | battleship |
| 18 | 2,4 | fighter |
| 19 | 3,4 | bomber |
| 20 | 0,5 | diplomat |
| — | 1–3,5 | *(empty / reserved)* |

**Sheet size:** `4 × 32` by `6 × 32` → **`units.png` 128×192**.

**Recommended `units.json`:**

```json
{
  "frameW": 32,
  "frameH": 32,
  "cols": 4,
  "types": [
    "settler",
    "warrior",
    "archer",
    "spearman",
    "horseman",
    "swordsman",
    "knight",
    "musketman",
    "cannon",
    "rifleman",
    "cavalry",
    "tank",
    "phalanx",
    "legion",
    "musketeer",
    "trireme",
    "caravel",
    "battleship",
    "fighter",
    "bomber",
    "diplomat"
  ]
}
```

**Note:** Gameplay unlocks for naval/air/spy (`UNIT_TYPES` in `src/game/types.ts`) are separate from the atlas. Art can land ahead of design; do not rename existing type ids. Use `diplomat` as the spy/diplomat frame id unless design prefers `spy` (then use that single id consistently in JSON + code).

Leave unused cells fully transparent.

---

## Cities — `cities.png` + `cities.json`

### Renderer indexing (verified — do not flip axes)

From `src/ui/renderer.ts`:

```text
sx = city.civId * frameW   // column = civ
sy = tier * frameH         // row = tier
tier = min(3, floor((city.size - 1) / 3))
```

Matches generator: sheet width = `civs * 48`, height = `tiers * 48`.

**Layout: 4 columns (civs) × 4 rows (tiers)** → **`cities.png` 192×192**.

|  | col0 Aurora | col1 Solara | col2 Verdant | col3 Obsidian |
|--|-------------|-------------|--------------|---------------|
| **row0 tier0** | roofBlue | roofRed | roofGreen | roofPurple |
| **row1 tier1** | … | … | … | … |
| **row2 tier2** | … | … | … | … |
| **row3 tier3** | … | … | … | … |

Roof hexes: Aurora `#2A489E`, Solara `#A82A24`, Verdant `#247034`, Obsidian `#622A8A`.

**`cities.json` (unchanged shape):**

```json
{ "frameW": 48, "frameH": 48, "civs": 4, "tiers": 4 }
```

If art is authored as “tiers across, civs down,” **repack before ship**—renderer expects civ on X, tier on Y.

---

## Icons — `icons.png` + `icons.json`

Horizontal strip, **16×16** cells, order = `icons.json` `icons[]`.

Current list (14):  
`food`, `shield`, `trade`, `gold`, `science`, `happy`, `unhappy`, `move`, `fortify`, `endturn`, `tech`, `diplo`, `save`, `load`

**Sheet:** `14 × 16` → **`icons.png` 224×16** (matches current placeholder dimensions).

```json
{
  "size": 16,
  "icons": [
    "food", "shield", "trade", "gold", "science",
    "happy", "unhappy", "move", "fortify", "endturn",
    "tech", "diplo", "save", "load"
  ]
}
```

Index = position in array; sx = `index * 16`.

---

## Wonders — `wonders.png`

Current placeholder: **96×32** = three **32×32** icons in a row.

Recommended order matching `BUILDINGS` wonder ids:

| sx | id | Name |
|----|----|------|
| 0 | oracle | Oracle of Epochs |
| 32 | colossus | Colossus of Dawn |
| 64 | apollo | Epoch Spire |

Keep **96×32** unless UI code is updated to a different cell size. No wonders.json today—document order in art handoff if packing changes.

---

## Fog / unexplored

| File | Size | Notes |
|------|------|-------|
| `fog.png` | 64×32 | Diamond; `#101420` @ ~78%, edge `#242C3C` @ ~55% |
| `unexplored.png` | 64×32 | Diamond; opaque near-black void |

Drawn full-tile via `drawImage` in renderer (no atlas slice).

---

## Improvements — `improvements.png`

Horizontal strip of **64×32** diamonds (current **256×32**). Renderer source X offsets:

| sx | Improvement |
|----|-------------|
| 0 | irrigation |
| 64 | mine |
| 128 | fortress |
| 192 | road |

Semi-transparent overlays OK; must align to same iso diamond footprint as terrain. Optional future: add railroad as a 5th cell (sx 256) only with a renderer update.

---

## Other UI files (replace in place)

| File | Current size | Notes |
|------|--------------|-------|
| `ui_panel.png` | 96×96 | 9-slice / stretch friendly |
| `ui_button.png` | 96×28 | Default |
| `ui_button_hover.png` | 96×28 | Hover |
| `minimap_frame.png` | 160×120 | Bezel; center clear for minimap |
| `title_banner.png` | 480×120 | Title only; optional refresh |

---

## Slice / pack notes (after generation)

1. Export masters at exact cell sizes (no fractional scale). Prefer nearest-neighbour resize only if forced.
2. Trim to transparent outside sprite; keep 1px `#14100C` outline inside the cell.
3. Pack units left→right, top→bottom with `cols: 4`; update `units.json` `types` in lockstep.
4. Pack cities with **civ = column**, **tier = row** (verify once in-game: Aurora hamlet top-left).
5. Pack icons in JSON order as a single horizontal strip.
6. Do not modify game code in the art-docs pass; when expanding units, plan a follow-up that adds `UNIT_TYPES` + tech unlocks for new ids.
7. Visual QA at game zoom: terrain abut seams, unit feet on tile center, city roofs readable by civ colour, icons legible at 16px.

---

## Quick verify checklist

- [ ] `rg -n "sx = city.civId|sy = tier" src/ui/renderer.ts` still matches packed cities
- [ ] `units.json` types order matches packed cells
- [ ] `icons.json` length × 16 = `icons.png` width
- [ ] Improvements sx 0/64/128/192 still correct
- [ ] No Civ trademarks in any frame

*Art direction only — replace assets via intentional pipeline after review.*
