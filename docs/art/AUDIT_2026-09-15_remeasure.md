# Epoch II — Re-measure Audit (2026-09-15 PT)

Follow-up to `AUDIT_2026-09-15.md` after Bot’s palette-snap pack. Exact RGB vs locked STYLE_GUIDE palette (opaque a≥200). **No assets modified in this pass.**

Pipeline note (from Bot): still locked-palette pngjs / packer, not diffusion — measured as shipped.

---

## What landed

| Check | Result |
|-------|--------|
| Files with off-palette opaque px | **0 / 21** |
| Terrain 9× | 0.0% off; `#14100C` outline 128 px/tile (hills 252) |
| `unexplored.png` | 0.0% off; outline **128** px (was 100% `#06080E`, 0 outline) |
| `ui_button.png` / hover | 0.0% off (was 75.3%) |
| `title_banner.png` | 0.0% off (was 42.3%) |
| `cities.png` | 0.0% off; `#CEBA92` **0** px; roof exact hex present all civ×tier |
| `units.png` | 0.0% off; agent bb **26×29** (was 17×28); op 554; outline 235 |
| `improvements.png` | 0.0% off; outline **1057** px (was 0) |
| Icons / wonders / panel / fog / minimap | still 0.0% off |

City roofs (exact locked hex): Aurora/Solara/Verdant/Obsidian each show roofExact 82→214 across tiers 0→3. Civ column mapping intact.

Unit frames: all 22 populated; opaque 390–673; bbs 23×29 … 32×30 range.

---

## What drifted

Nothing on exact locked-palette match.

Minor non-blocking notes (not redo blockers):
- `fog.png` still has **0** `#14100C` outline px (soft fog edge is intentional-looking; unexplored now carries the hard diamond).
- Art richness is procedural/chunky, not diffusion — expected given GenerateImage gap; palette lock is satisfied.

---

## Missing / atlas notes

Unchanged: live 22-id `UNIT_TYPES` atlas is correct; ATLAS extras remain raw-only.

---

## Redo first

**None for palette.** Optional later: richer authored pass if GenerateImage lands — not required for lock compliance.

---

## Holding?

**Yes.** Palette lock holds across the full `public/assets/` set. Prior redo list cleared.
