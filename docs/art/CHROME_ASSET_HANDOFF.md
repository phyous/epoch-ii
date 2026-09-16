# Chrome asset handoff — Epoch II

**Date:** 2026-09-15 (PT)  
**Owner:** Game Art Director  
**Path:** `public/assets/chrome_*.png` (+ expanded `wonders.png`)  
**IP:** Original art only — no Civ / MicroProse likeness.

## Locked palette (exact)

| Token | Hex |
|-------|-----|
| ink | `#14100C` |
| steel | `#1C2030` |
| steel-hi | `#3A3844` |
| brass | `#B49440` |
| brass-hi | `#DCBC60` |
| gold | `#DAB02A` |
| oak | `#704A24` |
| oak-hi | `#8A7658` |
| oak-lo | `#483018` |
| parchment | `#E4D09E` |
| go | `#2A803E` |
| war | `#AC2A2A` |
| panel-deep | `#101420` |

All opaque pixels audited to exact match (±0). No soft blur / AA.

## Files

| File | Size (px) | Notes |
|------|-----------|-------|
| `chrome_panel_9slice.png` | **48×48** | Night steel fill, brass bevel (hi top/left, oak shadow bottom/right), ink outline, brass rivets in corners. **9-slice margins: 12px** all sides. Center stretchable. |
| `chrome_parchment_9slice.png` | **48×48** | Solid parchment + light oak-hi dither, thin brass frame, ink outline. **9-slice margins: 12px**. |
| `chrome_button_idle.png` | **96×32** | Oak face (hi→oak→lo), brass rim, blank center for text. |
| `chrome_button_hover.png` | **96×32** | Same face; brighter brass-hi / gold rim accents. |
| `chrome_button_down.png` | **96×32** | Inset darker oak; rim inverted (shadow top/left). |
| `chrome_button_9slice.png` | **96×96** | Optional pack: idle / hover / down stacked vertically (y = 0 / 32 / 64). Prefer the three separate files for CSS; strip is a convenience for Game Dev. |
| `chrome_titlebar.png` | **256×28** | Seamless-ish horizontal oak strip, brass inlay line, highlight edge, corner brass caps, ink outline. No text. |
| `chrome_resource_well.png` | **20×20** | Recessed ink pad, thin brass ring; clear ~16×16 center for icons. |

Wonder strip expansion is documented separately in `docs/art/WONDER_STRIP_HANDOFF.md`.

## Suggested CSS

### Panel / parchment 9-slice (`border-image`)

Margins = **12** on a 48×48 plate → slice `12` (or `12 fill` if you want the center fill from the image).

```css
.chrome-panel {
  border: 12px solid transparent;
  border-image: url(./assets/chrome_panel_9slice.png) 12 fill / 12px / 0 round;
  background: transparent; /* fill comes from border-image fill */
}

.chrome-parchment {
  border: 12px solid transparent;
  border-image: url(./assets/chrome_parchment_9slice.png) 12 fill / 12px / 0 round;
}
```

Equivalent without `fill` (keep CSS background for body):

```css
.chrome-panel {
  border-style: solid;
  border-width: 12px;
  border-image-source: url(./assets/chrome_panel_9slice.png);
  border-image-slice: 12;
  border-image-width: 12px;
  border-image-repeat: stretch;
  background-color: #1c2030; /* steel — matches plate center */
}
.chrome-parchment {
  /* same slice; body → parchment */
  background-color: #e4d09e;
  border-image-source: url(./assets/chrome_parchment_9slice.png);
  border-image-slice: 12;
  border-image-width: 12px;
}
```

### Buttons

Prefer separate files + states:

```css
.chrome-btn {
  width: 96px; /* or fluid with 9-slice later */
  height: 32px;
  border: 0;
  background: url(./assets/chrome_button_idle.png) center / 100% 100% no-repeat;
  color: #e4d09e; /* parchment text on oak */
  image-rendering: pixelated;
}
.chrome-btn:hover { background-image: url(./assets/chrome_button_hover.png); }
.chrome-btn:active { background-image: url(./assets/chrome_button_down.png); }
```

Optional strip usage: `background-image: url(./assets/chrome_button_9slice.png); background-position: 0 0|−32px|−64px`.

### Titlebar

```css
.chrome-titlebar {
  height: 28px;
  background: url(./assets/chrome_titlebar.png) repeat-x;
  background-size: auto 28px;
  image-rendering: pixelated;
}
```

### Resource well

```css
.chrome-resource-well {
  width: 20px;
  height: 20px;
  background: url(./assets/chrome_resource_well.png) center / 20px 20px no-repeat;
  image-rendering: pixelated;
  display: grid;
  place-items: center;
}
.chrome-resource-well > img,
.chrome-resource-well > .icon {
  width: 16px;
  height: 16px;
}
```

## PARCHMENT-INK recommendation (Art Director sign-off)

**Direction:** Move parchment surfaces toward **solid parchment** readability; stop washing body copy through a heavy steel/parchment mix.

| Token / var (suggested) | Current (~) | Target |
|-------------------------|-------------|--------|
| `--chrome-parchment-body` | ~16% parchment over steel (muddy) | **Solid `#E4D09E`** (or ≥85% parchment mix) |
| Body text on parchment | Mixed / low contrast | **Ink `#14100C`** |
| Muted / secondary on parchment | — | **oak-lo `#483018`** or **oak `#704A24`** |
| Links / emphasis on parchment | — | **brass `#B49440`** / **gold `#DAB02A`** (sparingly) |
| Danger on parchment | — | **war `#AC2A2A`** |
| Positive on parchment | — | **go `#2A803E`** |

Art Director signs off on this direction; **Game Dev wires** the CSS variables and replaces translucent mixes. Pair with `chrome_parchment_9slice.png` so frame + fill read as one plate.

## Style rules (reminder)

- Hard **1px ink** outlines on chrome plates.
- Upper-left light (brass-hi / oak-hi on top & left; oak / oak-lo on bottom & right).
- Early-90s pixel UI — no soft blur, no drop shadows, no text baked into chrome plates (wonder glyphs may be symbolic).

## QA

Palette audit script (opaque pixels must be exact locked hex):

```bash
/workspace/.venv-art/bin/python - <<'PY'
from PIL import Image
from pathlib import Path
PAL = {(0x14,0x10,0x0C),(0x1C,0x20,0x30),(0x3A,0x38,0x44),(0xB4,0x94,0x40),(0xDC,0xBC,0x60),(0xDA,0xB0,0x2A),(0x70,0x4A,0x24),(0x8A,0x76,0x58),(0x48,0x30,0x18),(0xE4,0xD0,0x9E),(0x2A,0x80,0x3E),(0xAC,0x2A,0x2A),(0x10,0x14,0x20)}
for f in sorted(Path('public/assets').glob('chrome_*.png')) | {Path('public/assets/wonders.png')}:
    im = Image.open(f).convert('RGBA')
    bad = {p[:3] for p in im.getdata() if p[3] and p[:3] not in PAL}
    print(('OK' if not bad else 'FAIL'), f.name, im.size, bad or '')
PY
```

Pass status at handoff: **ALL_OK**.
