# Wonder strip handoff — `public/assets/wonders.png`

**Date:** 2026-09-15 (PT)  
**Owner:** Game Art Director (Epoch II)  
**Contract:** horizontal strip, **32×32** frames, `background-position: -{sx}px 0` (single row).

## Sheet

| Property | Value |
|----------|-------|
| File | `public/assets/wonders.png` |
| Size | **224×32** (was 96×32) |
| Frame size | 32×32 |
| Frame count | **7** |
| Layout | One row, left → right |
| JSON | None (order documented here) |

## Frame order

| Index | sx | Building id | Display name | Notes |
|------:|---:|-------------|--------------|-------|
| 0 | 0 | `oracle` | Oracle of Epochs | Pediment temple / columns (replaces prior frame 0; locked-palette redraw) |
| 1 | 32 | `colossus` | Colossus of Dawn | Outstretched statue silhouette (replaces prior frame 1) |
| 2 | 64 | `apollo` | Epoch Spire | Spire / beacon (kept as frame **2** to match old strip slot; was previously the 3rd cell) |
| 3 | 96 | `great_library` | Archive of Ages | Arched archive / shelves |
| 4 | 128 | `hanging_gardens` | Sky Gardens | Terraced green gardens |
| 5 | 160 | `sun_temple` | Sun Temple | Disc + stepped platform |
| 6 | 192 | `ironworks` | Ironworks | Forge / anvil house |

Order choice: **keep historical frames 0–2 as oracle → colossus → apollo**, then append remaining `BUILDINGS` wonders to the right. This does **not** match raw `BUILDINGS` array order (where `apollo` is last); it preserves the existing three-slot visual contract.

## Code contract (Game Dev action required)

`src/ui/app.ts` → `wonderFrameSx()` currently:

```ts
const order = ['oracle', 'colossus', 'apollo'];
// Extra wonders share frames until sheet expands (hash % 3)
```

**Update to:**

```ts
const order = [
  'oracle',
  'colossus',
  'apollo',
  'great_library',
  'hanging_gardens',
  'sun_temple',
  'ironworks',
];
// sx = index * 32; remove hash fallback once all wonder ids are in `order`
```

- CSS already uses `background-position: -${wonderFrameSx(id)}px 0` on `.wonder-art` — **no CSS packing change** for a longer horizontal strip.
- `.wonder-art` / `.prod-wonder-icon` assume 32×32 cells; unchanged.
- Until Game Dev lands the `order` update, extra wonders still hash onto frames 0–2 (shared placeholders).

## Art notes

- Original Epoch II glyphs only — no Civ / MicroProse likeness.
- Hard 1px `#14100C` outlines; upper-left light; symbolic (not photoreal).
- Drawn on the **chrome locked palette** (same 13 hexes as chrome plates) so the strip passes the chrome palette audit. Prior placeholder cells used off-palette blues/metals and were redrawn.
- Transparent outside glyphs.

## Related docs

- `docs/art/ATLAS_LAYOUT.md` — Wonders section still lists 96×32 / three frames; update when integrating.
- `docs/art/CHROME_ASSET_HANDOFF.md` — chrome plates shipped in the same pass.
