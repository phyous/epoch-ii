# Title / setup splash — art brief (Epoch II)

**Goal:** Pimp title + New Game so they feel like a mid-90s boxed strategy game, not a CSS placeholder.  
**IP:** Original only — era homage, **no** Civ II title art, logos, or Motif widgets.

## Current
- `title_banner.png` + plain `.title-bg` gradient + CSS portrait blobs on setup.

## A. Title banner (replace `title_banner.png`)
| | |
|--|--|
| Size | ~**840×160** (or 420×80 @2x) wide plate |
| Content | Ornamental **EPOCH II** wordmark on oak/brass/parchment plate (see `PROMPT_CHROME.md` §G) |
| Style | Pixel-ornament frame OK **or** painted plate matching leader-portrait warmth — pick one and stick; prefer **pixel brass/oak plate** to match in-game chrome |
| Negatives | No “Civilization”, no globe-with-spear Civ logo likeness, no subtitle competing with HTML `.game-title` if both shown — either art carries title **or** HTML does (prefer art banner + quieter HTML) |

## B. Title background vista (new `title_vista.png` or CSS `background-image`)
| | |
|--|--|
| Size | **1280×800** (or 1920×1080), will letterbox |
| Subject | Wide **isometric empire dusk tableau**: grassland + river + distant walled city (original architecture), tiny unit silhouettes, warm gold horizon, night-steel sky — evokes early-90s iso strategy box art |
| Medium | Soft-painted OR chunky pixel landscape; **must not clash** with pixel HUD — if painted, keep shapes simple and slightly posterized toward palette |
| Palette | ocean/grass/gold/`#1C2030` sky; parchment haze |
| Overlay | Keep lower 40% darker for menu readability; leave center-upper for banner |
| Negatives | No readable real-world flags, no Civ II box-art composition copy, no photoreal photos, no UI chrome baked into the vista |

## C. New Game setup panel
- Leader bust slot: **256→ display ~128–160px** with oak/brass CSS frame (Batch 11 tokens)
- Side list: civ/leader names; selected row brass highlight
- Optional: small civ color ribbon under bust using `CivDef.color`

## Prompt — vista
```
Wide strategy-game title background, early-90s isometric empire-builder box-art mood, original world. Dusk horizon with gold sun haze over grassland and a winding river, distant original walled city with blue-red rooftops, tiny soldier silhouettes on a road, dark night-steel sky #1C2030 fading to warm parchment haze. Soft painted-poster shapes (slightly posterized), not photoreal, not anime. 1280x800 landscape. Quiet lower third for menu. No text, no logos, no Civilization or MicroProse marks, no real national flags.
```

## Prompt — banner
Use `PROMPT_CHROME.md` §G (title plate) or:
```
Pixel art game title plate banner 840x160, brass and oak ornamental frame, parchment center with EPOCH II in classical pixel caps gold #DAB02A with ink outline #14100C, early-90s empire-builder, original design not Civilization logo.
```

## Acceptance
- Title screen reads “boxed game” at a glance
- Banner + vista + menu hierarchy clear; text contrast AA on buttons
- Setup shows real leader art for every playable civ
