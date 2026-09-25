# Epoch II — Design Direction

*The spec the build agents follow. Read with `CRITIQUE.md`. The reference implementation of every
token and component is `docs/design/mock/epoch-ds.css`. Mockups are in `docs/design/mock/*.png`.*

---

## 0. North star

> **A candle-lit map room.** The world is the lit table: pixel art, full-bleed and never boxed.
> Around it are dark **oak** fittings with **brass** hardware. Documents are **parchment** laid on
> the table. Great moments are **ceremonies**: the lights dim, the art steps forward, and a line of
> serif prose tells you what just happened.

Four rules settle most arguments:

1. **The map is sacred.** Chrome floats at the edges. Nothing permanent covers more than 20% of the map on any
   viewport. There is no fixed sidebar.
2. **One material per job.** Oak is for controls and HUD. Parchment is for reading and deciding. Abyss (near-black
   blue-slate with brass hatching) is for the unknown and for viewports. **No navy chrome.**
3. **One hue, one meaning.** Brass means *act here*. Verdigris green means *good or peace*. Madder red means *danger or war*.
   Lapis means *science or info*. Ochre means *attention*. Murex means *diplomacy*. Yields use their icon colours.
4. **Every important event gets a beat.** It shows art, then words, then the choice, and it is always skippable.

---

## 1. Typography

### 1.1 Families (free, OFL, self-hosted)

| Role | Family | Weights | Used for |
|---|---|---|---|
| **Display** | **Cinzel** | 600, 700 | Window titles, screen titles, city and leader names, moment headlines. It echoes the Roman capitals of the logo. **Never below 16 px and never for body text.** |
| **Narrative serif** | **Alegreya** | 400, 400 italic, 500 italic, 700 | Leader speech, advisor lines, flavour quotes, Civilopedia prose. It is calligraphic and bookish. |
| **UI sans** | **Alegreya Sans** | 400, 500, 700, 800 | Everything else: labels, numbers, buttons, lists, HUD, map labels. It is a humanist sans from the same family, so it pairs with the serif without clashing. |

Why this pairing: Cinzel supplies the "carved in stone" era cue. Alegreya and Alegreya Sans are one
superfamily designed for long reading and small sizes, and they have real lining and tabular figures. That is
the "90s strategy with craft" feel without pastiche.

**Self-hosting.** The files are already in `docs/design/mock/fonts/` (latin subset, woff2, about 25 kB each).

1. Copy them to `src/ui/fonts/`. Importing them from CSS lets Vite fingerprint them and respect `base: './'`.
2. Add a new `src/ui/fonts.css` that contains the `@font-face` block from `epoch-ds.css` with paths changed to
   `./fonts/…`, and import it **first** in `src/main.ts`.
3. Use `font-display: swap`. Preload the two faces used in the first paint (Alegreya Sans 700 and Cinzel 700)
   with `<link rel="preload" as="font" type="font/woff2" crossorigin>` in `index.html`.
4. Add `latin-ext` files only if civ or city names need them. Check `CIVS[]`; today they are ASCII.
5. Licence: SIL OFL 1.1. Add `src/ui/fonts/OFL.txt` and a line in Credits.
6. **Canvas.** `renderer.ts` must use the same families: `ctx.font = '800 13px "Alegreya Sans"'`. Gate the first
   map render on `document.fonts.load('800 13px "Alegreya Sans"')` so the first frame does not flash the fallback font.
   Replace every `"Segoe UI"` literal.

### 1.2 Type scale

Use the role classes (`.t-hero … .t-eyebrow`). Never write raw `font-size` outside `theme.css`.

| Token | px | Family and weight | Line height | Tracking | Role |
|---|---|---|---|---|---|
| `--fs-hero` | 64 | Cinzel 700 | 1.05 | +0.02em | Victory, era change |
| `--fs-display` | 44 | Cinzel 700 | 1.1 | +0.02em | Wonder, tech and city-founded headline |
| `--fs-h1` | 32 | Cinzel 700 | 1.15 | +0.03em | Screen title (City name, Research) |
| `--fs-h2` | 24 | Cinzel 600 | 1.2 | +0.04em | Window title (22 px in title bars) |
| `--fs-h3` | 20 | Alegreya Sans 800 | 1.25 | 0 | Card titles, the current build item |
| `--fs-lead` | 18 | Alegreya 400 / 500 italic | 1.45 | 0 | Speech, quotes, intro lines |
| `--fs-body` | 16 | Alegreya Sans 400 / 700 | 1.4 | 0 | Default text and controls. **Minimum body size on touch.** |
| `--fs-small` | 14 | Alegreya Sans 400 / 700 | 1.4 | 0 | Dense lists, tables, tooltips |
| `--fs-caption` | 13 | Alegreya Sans 400 / 500 | 1.35 | 0 | Meta and helper text. **Smallest size for sentences.** |
| `--fs-micro` | 11 | Alegreya Sans 800, UPPERCASE | 1.2 | +0.14em | Eyebrows, section labels, badges only |

- Figures: `font-variant-numeric: lining-nums tabular-nums` everywhere, so HUD numbers do not jitter.
- Map labels (canvas): city names 13 px Alegreya Sans 800, 12 px on phones. The stack badge is 11 px 800.
- **Replace Unicode UI symbols** (`→ ✓ ▸ × ∞`) with glyphs (§6). Keep `·` as the separator. Write `—` only in prose.
- **Years** are always rendered by one helper: `3950 BC`, `AD 810`. Never `-4000` or bare `1750`.

---

## 2. Spacing

A 4 px grid with nine steps. Use tokens only.

| Token | px | Typical use |
|---|---|---|
| `--sp-0` | 2 | Icon and number nudge |
| `--sp-1` | 4 | Chip internals |
| `--sp-2` | 8 | Icon-to-label gap, tight lists |
| `--sp-3` | 12 | Control padding, HUD gaps |
| `--sp-4` | 16 | Card padding, phone screen gutter |
| `--sp-5` | 24 | Window padding, section gap |
| `--sp-6` | 32 | Column gap on desktop |
| `--sp-7` | 48 | Moment layouts |
| `--sp-8` | 64 | Hero spacing |

Rules:

- **One frame per level.** A window has a frame. Sections inside it are separated by **space plus a
  hairline**, not by boxes. Use a `.card` only for a thing you can act on or compare, such as a
  government option, a trade split or a save slot.
- Touch targets are ≥ 44×44 CSS px. Primary actions on phone are ≥ 52 px tall.
- Phone gutter is 16. Desktop window padding is 24. Moment layouts centre on a 48 grid.

---

## 3. Colour tokens

These replace the `:root` block in `src/ui/theme.css`. Keep the existing *role* token names (`--ink`,
`--surface`, `--accent-brass`, `--positive`…) as aliases so nothing breaks, and point them at these.

### 3.1 Materials

| Token | Hex | Notes |
|---|---|---|
| `--oak-950` | `#0d0906` | Outlines, frame gaps |
| `--oak-900` | `#150f0a` | Tooltip and notification ground |
| `--oak-800` | `#1e160f` | HUD base |
| `--oak-700` | `#2a1f15` | HUD bar top |
| `--oak-600` | `#3a2b1d` | Secondary button bottom |
| `--oak-500` | `#523d29` | Secondary button top |
| `--oak-400` | `#6e5238` | Disabled plates |
| `--brass-100` | `#fbeec4` | Moment headline ink |
| `--brass-200` | `#f3d98b` | Titles on oak |
| `--brass-300` | `#e8c56a` | Glyphs on oak |
| `--brass-400` | `#d4a94a` | Primary plate, active tab, focus |
| `--brass-500` | `#b08632` | Frames |
| `--brass-600` | `#86631f` | Hairline frames on oak |
| `--brass-700` | `#5a410f` | Brass ink on parchment (links, ghost) |
| `--parch-50…400` | `#fbf4e0` `#f4e8c8` `#eadaaf` `#dcc690` `#c4a86f` | Parchment gradient, then recessed, then rules |
| `--ink-900 / 700 / 500` | `#1f170f` `#4b3a27` `#6e5a41` | Parchment ink, strong to muted (500 is ≥ 4.5:1 on parch-100) |
| `--ink-on-oak / -muted` | `#f4e8c8` / `#c7b08a` | Oak ink |
| `--abyss-900 / 700` | `#0a0f16` / `#131c27` | Unexplored and off-map, the tech-tree board and the city land well |

**Remove**: `#1c2030`, `#262a3a` and `#12151f` (navy steel) from every context. The HUD sidebar, turn report,
toasts and tech board become oak or abyss.

### 3.2 Semantic

| Meaning | 600 (on parchment) | 400 (on oak) | 200 (tint) |
|---|---|---|---|
| **Go**: confirm, peace, positive | `#2f6b3a` | `#4f9a5b` | `#bfe2b4` |
| **War**: destructive, negative | `#8e2419` | `#c2493a` | `#f1c1b6` |
| **Lapis**: science, info, link | `#24497f` | `#4a78b8` | `#c3d6ef` |
| **Ochre**: warning, attention | `#8a5a0e` | `#d49323` | `#f4dca8` |
| **Murex**: diplomacy | `#6b2c64` | `#a2579a` | — |

**Primary actions are brass, not green.** Green is only a *state* (peace, positive delta, a growing food bar).

### 3.3 Yields (match the pixel icons)

`--y-food #7cc25a`, `--y-shield #d68a45` (copper, *not* blue; the icon is a brown shield),
`--y-trade #f0cf5a`, `--y-gold #e9b52f`, `--y-science #7fb6ea`, `--y-happy #f3d15c`, `--y-unhappy #e0614e`.
Use them for bars and deltas, never as button fills.

### 3.4 Civ colours

Keep `CIVS[].color` for banners, borders and the minimap. On parchment, use `colorDark` for text.

### 3.5 Contrast gate

Extend `e2e/tools/visual-audit.mjs` to the new tokens: ink ≥ 4.5:1 on its surface, disabled ≥ 3:1, and
brass-400 focus ring ≥ 3:1 against both oak-800 and parch-100.

---

## 4. Elevation and borders

| Level | Token | Where |
|---|---|---|
| e0 | none | Content on a surface |
| e1 | `--e1` (inset highlight + 1 px shadow) | Cards on parchment |
| e2 | `--e2` | Floating HUD pieces, tooltips, toasts, notifications |
| e3 | `--e3` | Windows, the unit card, the minimap |
| e4 | `--e4` | Moments and sheets |

**Frames.** A window's outer frame is the triple ring `--frame-brass`: 1 px oak-950, 1 px brass-500, 1 px oak-950. It is
the only "fancy" border. Everything inside uses `--hairline-parch` (1 px, 28% brown) or `--hairline-oak`.
Radii: controls 2 px, cards 4 px, windows 4 px, sheets 8 px top, pills only for chips.

**Textures.** Parchment gets a subtle SVG grain (`--grain`) over a radial gradient (lighter at the top).
Oak gets `--woodgrain`, a horizontal turbulence at 7%. Both are pure CSS with no image requests. The existing
`chrome_*_9slice.png` files may be dropped.

---

## 5. Components

Every spec below is implemented in `mock/epoch-ds.css`. Port the classes as they are.

### 5.1 Buttons (`.btn`)

| Variant | Look | Use |
|---|---|---|
| `--primary` | Brass plate, oak-900 ink, light top edge, 1 px brass-700 outline | **One per view.** The action the player most likely wants (Research X, Propose peace, Buy, Continue). |
| `--secondary` | Oak plate, parchment ink, brass inner hairline | Alternatives (Change, Take leave, Cancel) |
| `--danger` | Madder plate, cream ink | Declare war, Disband, Sell, Quit. Always paired with confirm or undo. |
| `--ghost` | Text only, brass-700 on parchment or brass-200 on oak, underline offset 4 px | Tertiary (Why this mood?, Open full tree) |
| `--icon` | 44 square, 24 glyph, no label | Close, zoom, prev/next. Must have `aria-label` and a tooltip on desktop. |

- Sizes: `--sm` 32 px (desktop dense only), default 44 px, `--lg` 52 px (phone primaries, dialog footers).
- States: hover lifts brightness 6%. Active is `translateY(1px) scale(.98)` over 120 ms. Focus-visible is a 2 px brass-400
  ring with 2 px offset. **Disabled is the same shape** at 60% opacity with desaturation. It is not a different colour family.
- Footer order: destructive far left, then spacer, secondary, and **primary rightmost**. On phone the
  footer is a sticky dock with primary on the right and ≥ 52 px tall.
- A keyboard hint appears as `.kbd` in the top-right corner of action tiles (desktop only).

### 5.2 Windows (desktop and tablet) and sheets (phone)

**Anatomy:** frame → title bar (oak, 56 px, Cinzel 22 brass-200, optional meta on the right, 44 px close) → body
(parchment, 24 padding) → optional footer (hairline top, right-aligned actions).

| Size | Width | Use |
|---|---|---|
| `sm` | 440 | Confirmations (Revolution?, Disband?) |
| `md` | 640 | Science picker, Options, Save/Load |
| `lg` | 960 | Diplomacy list, Government, Advisors, Pedia |
| `full` | viewport − 64 | City, Research tree, Audience |

- **Below 700 px wide, every window becomes a sheet.** `sm` and `md` are bottom sheets with a grabber, max
  height 88%, sticky header and sticky footer dock. `lg` and `full` are full-screen with a sticky
  header (back chevron on the left) and a sticky dock. The body scrolls, never the page.
- Landscape phone (height < 480): sheets are right-side panels 420 wide, full height (`01b-title-options-phoneland` is currently cut off).
- Enter: fade 160 ms, plus a scale from .98 on desktop or a slide up from 24 px on phone. Exit: 120 ms.
- Only one window at a time. Opening a window from another pushes it on a stack; Back or Esc pops.

### 5.3 Cards, lists, tabs, chips

- **Card**: 4 px radius, e1, 16 padding, 55% white wash on parchment. On oak it is a 22% black well with a brass hairline.
- **List row**: ≥ 48 px, 12 gap, hairline between rows, leading 32 px icon, trailing caption right-aligned (two lines allowed).
- **Tabs**: text tabs 16/700, ink-500, selected ink-900 with a 3 px brass-500 underline. Use them for *views of one thing*
  (City: Production · Citizens · Buildings · Units). Avoid chunky segmented plates; they read as buttons.
- **Chip**: 26 px pill, 13/700, a 10% tint plus a 35% inset outline of the semantic colour. On oak: parchment ink
  with a brass outline. Diplomacy traits become neutral chips (no red or cyan web badges).

### 5.4 Tooltip, toast, notification

- **Tooltip** (desktop hover, touch long-press): oak-900, brass-600 hairline, e2, max 260 px, 14 px text,
  title 15/800 brass-200. Delay 350 ms in, 0 ms out. Arrow 12 px.
- **Toast**: transient confirmation of *your own* action ("Game saved"). Oak, 14 px, bottom-centre on desktop and
  **top-centre below the HUD on phone** (never in the thumb zone). 2.5 s, or 4 s if it has an Undo.
- **Notification** (world events: growth, disorder, audience requests, completed builds): a right-edge stack.
  Desktop: 44 px pill with icon disc, text and time. Phone: 44 px disc only, with a red dot when unread.
  Tap jumps the camera or opens the item. Swipe right dismisses. Max 5, then "+N".

### 5.5 Progress bars

A 10 px track (14 px `--thick` in the city screen) with inset shadow. The fill is the yield colour with a top sheen.
**Next-turn projection** is a hatched segment (`> b`) after the fill, so the player sees what End Turn will add.
Label format: `38 / 60` on the left and `3 turns` on the right, never both in one string.

### 5.6 HUD pieces

- **Well**: 36 px (38 on phone) recessed black-on-oak, icon + tabular number + delta in go-200 or war-200.
- **Next-action disc** (`.disc`): 116 px on desktop, 96 px on phone. Brass boss with an engraved glyph and a two-line label.
  States in priority order: **Choose research → Choose production (city) → Unit needs orders (N) → End turn → Waiting…**
  (during the AI turn, with a slow rotating ring). Enter or tap performs the state. It replaces the green "Unit Needs
  Orders" button and the separate End Turn.
- **City banner** (canvas): a size square in the civ colour, then the name plate on 92% oak-950, 22 px tall, 13/800.
  Own cities add a 3 px production bar under the plate. Stats rows are **gone** from the map; hover or long-press
  shows them. Place the banner *below* the city sprite and never over a unit. In cities, draw the fortified
  unit as a small shield badge on the banner (Civ II style) instead of standing it on the city sprite.

### 5.7 Iconography rules

1. **Game nouns use pixel art**: yields, moods, units, buildings, wonders and resources. Scale **1×, 2×, 3× or 4× only**
   (never 1.5×, 2.25× and so on) with `image-rendering: pixelated`.
2. **UI verbs use engraved glyphs**: the `glyphs.ts` set, redrawn to a 24 grid with **2.25 px stroke and round caps and
   joins** (see `mock/glyphs.js`). They read as engraved brass beside the pixel art. The current 1.5 px square-cap
   hairlines look like a different product.
3. Never mix Unicode symbols into controls.
4. Desktop top-bar navigation is **icon plus label** (Science, Diplomacy, Government, Advisors, Pedia). File actions
   (save, load, options, audio) move into the ☰ menu.

---

## 6. HUD layout and map overlays

### 6.1 Desktop and tablet ≥ 1024 (mock: `hud-desktop.png`)

```
┌ crest │ AD 810 T141 │ gold 312 +18 │ Philosophy ▓▓▓░ 6t │ ☺14 ☹3 ──── Science Diplomacy Government Advisors Pedia │ ☰ ┐  60px oak
│ [+]                                                                        [Mao requests audience] │
│ [−]                         FULL-BLEED MAP                                 [Neapolis grew]          │
│ [◎]                                                                        [Rome needs production]  │
│                                                                                           (NEXT)    │
│ ┌ Horseman  Veteran ─────────┐                                                        ┌ WORLD ──┐ │
│ │ ATK 2 DEF 1 MOV 2/2 HP ▓▓▓ │                                                        │ minimap │ │
│ │ Explore Goto Fortify …     │                                                        └─────────┘ │
└────────────────────────────────────────────────────────────────────────────────────────────────────┘
```

- **No sidebar.** The minimap is 300×180, bottom-right, collapsible to a 44 px button. The unit card is 468 wide, bottom-left.
  When no unit is selected, the card shows the **city card** (if a city is selected) or collapses to nothing.
- Map controls (zoom, centre) are a quiet column top-left. The tile tooltip is on hover.
- The status bar ("Year -4000. Caesar rises.") is **removed**. Its messages become notifications or toasts.
- Tablet 768–1023: the same layout. The nav collapses to icons plus labels under the icons (12/700). The research
  well keeps a fixed 220 px (this fixes the stretched pill).

### 6.2 Phone portrait (mock: `hud-phone.png`)

```
 status bar
┌ ☰ │ AD 810 │ gold 312 +18 │ Philosophy ▓▓░ 6t ┐   52px floating oak bar, 8px inset
                                        (Mao)      right-edge notification discs
          FULL-BLEED MAP                (food)
                                        (shield)
 (◎)
 (▦)                                  ( NEXT )   96px disc, overlaps the panel edge
┌ (Horseman) HORSEMAN Vet  ATK 2 DEF 1 MOV 2/2 ┐
│ [Explore] [Go to] [Fortify] [Skip] [More]    │  58px tiles, the primary tile is brass
└──────────────────────── home indicator ──────┘
```

- The bottom 220 px is the thumb zone: all per-turn actions live here. The top bar is read-only apart from ☰.
- Centre and minimap buttons are bottom-left above the panel. **Drop the zoom buttons on touch**: pinch works
  and double-tap zooms. Keep them behind an Options toggle for accessibility.
- `More` opens a bottom sheet of all orders in a 4-column grid with labels.
- Landscape phone: the panel becomes a left rail (unit card on top, actions in a 2×3 grid) and the disc sits bottom-right.

### 6.3 Map overlays

| Overlay | Spec |
|---|---|
| **Terra incognita** | Unexplored and off-map areas are abyss-900 with a 28 px brass hatch at 5–8% and a soft radial light (`.s-abyss`). The explored edge fades over 1 tile with a 24 px feather, like a chart edge, not a hard black cut. Optional later: a hand-drawn compass rose where a large unexplored area touches the screen corner. |
| **Fog (seen, not visible)** | Keep today's darkening. Add 10% desaturation so fog reads as "remembered". |
| **Borders** | A 2 px solid civ line on the outer edge plus an 8% civ-colour inner wash for the first half-tile. Replace dashes. |
| **Selection** | A brass-200 diamond outline with an 18% fill that pulses opacity .6 → 1 over 1.2 s (static if reduced motion). |
| **Movement range** | Dots become small brass diamonds, and tiles that are 1 turn away get a 6% brass wash. |
| **Goto path** | A dashed brass line with turn numbers in 18 px oak discs at each turn break. |
| **Yields (city radius)** | Keep pips. Use 2× pixel icons, a 90% oak-950 backing and centre them in the diamond. |
| **Combat odds** | An attached card, not a floater: "68% to win" in 20/800, bar, and the Attack button in the card. |

---

## 7. Moments of delight

All moments share one **Moment shell**: a full-screen layer over a blurred (6 px), 35%-brightness map,
with **Skip** in the top-right, click-anywhere-to-advance, and Esc or Enter to skip to the final state.
The shell queues moments raised during End Turn and plays them *after* the turn report, in priority
order: victory, then era, then wonder, then tech, then city founded. Similar moments are batched: "3 advances discovered" becomes one
card with three plates. A setting controls it: **Moments: Full / Brief / Off** (Brief is a 1.2 s version
with no stagger, Off is a toast).

| Moment | Trigger | Sequence (ms) | Content | Sound |
|---|---|---|---|---|
| **Tech discovered** (mock `discovery-phone.png`) | The player learns an advance | 0 dim, 150 rays fade in, 250 plate scales .8→1 (spring), 450 eyebrow, 550 title, 700 quote, 850 unlock chips stagger 60, 1000 "study next" list | Diamond plate showing the *most exciting unlock's* art (wonder, unit or building) at an integer scale; name; flavour quote (new `flavor` field on techs); unlock chips; **next-research choice inline** (this replaces the science picker for this case) | `stinger-tech` at 0 |
| **Wonder completed** (mock `wonder-desktop.png`) | Any wonder completes (rival wonders get the Brief version) | 0 dim to night, 200 stars and rays, 400 arched plinth rises 24 px, 900 name letter-spaced from +.2em to +.02em, 1300 city and year, 1600 quote, 1900 effect chip, 2200 ledger strip slides up | Wonder sprite at **10×** in an arch; the world ledger of 26 wonders (yours in brass, rivals in their civ colour, unbuilt dark) | `stinger-wonder` |
| **City founded** | Settler founds a city | On the map, *not* modal: 0 camera eases to the tile (300), 300 dust puff, 450 city sprite drops 8 px and bounces, 600 banner unfurls (clip left→right 250), 850 name typed in Cinzel on a parchment ribbon above for 1.5 s | The name ribbon offers "Rename" as a ghost button. The City window is **not** auto-opened; the next-action disc becomes "Choose production". | new `sfx-city-found` (hammer and cheer) |
| **City grew** | Size +1 | Banner size square pops (scale 1.35→1, 250 spring) and a "+1" floater in food green rises 20 px over 900 ms | — | soft `sfx-city-grow` chime, max 1 per turn |
| **Combat** | Any fight you see | Attacker lunges 40% toward the target (160 ease-out, back 200). Hit flash: target tinted white for 60 ms per round, up to 4 visible rounds at 90 ms. HP bars drain with lag. The loser fades and sinks 6 px over 300. Damage floaters appear. The odds card shows the result. | Total ≤ 900 ms. Fast combat (option) is ≤ 300 ms. | melee or ranged SFX per round with ±8% pitch variation |
| **Unit movement** | Move and goto | Units **walk** tile to tile, 140 ms per tile with ease-in-out and a 2 px hop. The camera follows only if the unit leaves the middle 60%. | AI moves are shown only inside your vision, at 2× speed. | `sfx-unit-move` per path, not per tile |
| **Turn transition** | End Turn | Disc → "Waiting…" with a rotating ring. After the AI: a **year ribbon** slides down from the top bar ("AD 790 → AD 810", Cinzel 20, 900 ms, then retracts), then queued moments, then the turn report card. | — | `sfx-end-turn` (new: a quill scratch and a low bell) |
| **Era change** | First tech of a new era | A full-screen parchment title card: "The Medieval Age", hero 64, over the title splash tinted to era | — | the era's music bed crossfades |
| **Victory / defeat** | Game ends | Full-screen, not a modal. Title splash (victory) or the burning variant with a red grade (defeat), hero title, then a **history chart** (score per civ over time), the top 5 cities, your wonders ledger and a timeline of milestones (first city, each wonder, each war) | — | `stinger-victory` / `stinger-defeat` |

### 7.1 Advisors with faces

- Five **original** painted advisors, in the same style lock as `docs/art/LEADER_PORTRAITS.md` (painted bust,
  256 master, warm Rembrandt light) but **fictional**: the Steward (domestic), the Scholar (science), the
  Marshal (military), the Envoy (foreign), the Merchant (trade). Each has three expression variants: calm,
  pleased and worried. That makes 15 images.
- Advisors screen: each card leads with the portrait (96 px, arched brass frame), then **one sentence of advice in the
  serif voice** ("Sire, Pisae will riot next turn unless we raise luxuries."). The facts follow as a compact list, not underlined links.
  The expression is driven by the advisor's state (for example, the Marshal is worried when a city is undefended).
- Advisors also speak in the turn report and the science moment (the Scholar's face on the plate edge).
- Stretch goal: when two advisors disagree, show both faces side by side (a nod to Civ II's council).

### 7.2 The Palace (Throne Room successor)

- Triggers: at each city milestone (3, 6, 10, 15, 20 cities), each wonder and each era, the player earns **one
  palace improvement** and chooses where it goes.
- Screen: a single pixel-art isometric palace compound on a 5-plot grid (Keep, Hall, Gardens, Walls, Monument).
  Each plot has 5 tiers × 3 styles (Classical, Eastern, Northern), drawn to the city-sprite palette.
- Entry: from Advisors, and as a moment ("The people honour you: improve your palace"), always skippable
  ("Later" keeps the point).
- Art need: 5 plots × 5 tiers × 3 styles = 75 sprites at 64–128 px. Start with Classical only (25).

### 7.3 Ambient map life (canvas; pauses when the tab is hidden; off with reduced motion)

- **Water shimmer**: a 4-frame palette-cycle of the ocean highlight colours (`oceanLite ↔ oceanFoam`) every 450 ms,
  or a scrolling 2 px sparkle mask. Budget: < 0.5 ms per frame; redraw only visible ocean tiles on a timer, not every frame.
- **Coast foam**: a 2-frame alternation at 800 ms.
- **City smoke**: tier 2+ cities emit 1–2 grey pixel puffs that rise 10 px and fade over 2.5 s. Industrial-era cities get darker smoke.
- **Units idle**: a 1 px breathing bob every 1.6 s on the *selected* unit only.
- **Cloud shadows** (stretch): a very faint 3% dark blob drifting across the map at 6 px/s.

---

## 8. Motion principles

| Token | ms | Use |
|---|---|---|
| `--t-fast` | 120 | Press, hover, toggle |
| `--t-base` | 200 | Window and sheet enter, tab change, tooltip |
| `--t-slow` | 320 | Panel slide, camera ease, banner unfurl |
| `--t-moment` | 600 | Moment element entries (staggered) |

- Easing: `--ease-out` (0.2, 0.8, 0.2, 1) for anything entering. `--ease-in` for exits (and exits are 30% shorter).
  `--ease-spring` (0.34, 1.56, 0.64, 1) only for *celebration* pops such as size badges and plates.
- **Nothing blocks input for more than 300 ms** unless it is a moment, and moments skip on any key or tap.
- Camera pans ease over 300 ms (distance ≤ 8 tiles) or cut with a 120 ms crossfade (further).
- Animate only `transform` and `opacity` in DOM. On canvas, use a single `requestAnimationFrame` loop that sleeps
  when nothing animates. Today the renderer redraws on a signature check, so keep that and add an "animating until" timestamp.
- **Reduced motion** (`prefers-reduced-motion: reduce` **or** the in-game "Reduce motion" option, which must exist):
  moments cross-fade in 150 ms with no rays, stagger or scale. Units teleport with a 100 ms fade. Ambient map
  life is off. The selection pulse is static. Screen shake does not exist anywhere.

---

## 9. Sound cues

Existing assets are listed in `public/assets/audio/EVENT_MAP.md`. Keep all of them. Add the rows marked **new**.

| Event | Cue | Notes |
|---|---|---|
| UI press | `sfx-ui-click` | −6 dB; ±5% pitch variation |
| Window open / close | `sfx-ui-open-modal` / `sfx-ui-cancel` | |
| Primary confirm | `sfx-ui-confirm` | |
| Unit select / move | `sfx-unit-select` / `sfx-unit-move` | Move plays once per order |
| Combat round | `sfx-combat-melee` / `-ranged` | ±8% pitch, 70 ms gap, max 4 per fight |
| **City founded** (new) | `sfx-city-found` | Hammer knocks and a distant cheer, 1.2 s |
| **City grew** (new) | `sfx-city-grow` | A soft bell. Replaces the reuse of `sfxCity`. |
| **Building complete** (new) | `sfx-build-done` | A mallet and chime. Batch to one per turn. |
| Tech discovered | `stinger-tech` | Start at t=0 of the moment. Duck the music by 8 dB for 3 s. |
| Wonder completed | `stinger-wonder` | Duck music −12 dB. The rival version plays at −10 dB. |
| **Era change** (new) | `stinger-era` | Crossfade to the next era bed (only antiquity beds exist: commission medieval, industrial and modern) |
| War declared | `stinger-war-declared` | Switch to the war bed |
| **End turn** (new) | `sfx-end-turn` | A quill scratch and a low bell |
| **Ambient** (new) | `amb-sea`, `amb-wind`, `amb-town` | A −24 dB bed chosen by what is on screen (coast ratio, city count). Off by default on phone. |
| Victory / defeat | `stinger-victory` / `-defeat` | |

Mixing: music −14 LUFS, SFX peaks −6 dBFS, stingers duck music automatically. There are three sliders (Music,
Effects, Ambience) and mute toggles in the ☰ menu.

---

## 10. Screen-by-screen notes (beyond the mocks)

| Screen | Direction |
|---|---|
| **Title** (`title-desktop.png`) | Full-bleed `title_splash.png` with the slow drift, a left scrim, the logo plate at 470 px, and **Continue as the brass primary with save details**. Other items are large text rows with glyphs. **Remove the tiled-terrain overlay layers and the parchment box.** Phone: the logo is centred at the top, the menu is a bottom stack, and the splash is cropped to the city. |
| **New game** | Leader carousel: the portrait large at 256 in an arch, with civ name and trait chips. Settings in two columns of `select`s styled as oak wells. World options are collapsed. The Start button is a brass primary in a sticky dock. |
| **City** (`city-desktop.png`, `city-phone.png`) | Three columns on desktop: Growth / Trade / Citizens / Garrison ‖ the land (city radius) plus **the town**, a Civ II–style illustrated strip that places each built improvement's sprite on a horizon ‖ Building now / queue / improvements. Phone: land on top, yields overlaid, tabs, and a sticky Change/Buy dock. |
| **Production picker** | A sheet with tabs (Units · Buildings · Wonders), rows with a 32 px sprite, a one-line effect, a cost bar and turns. The advisor's pick is pinned first with the Scholar or Steward face. |
| **Research** | The tech board moves onto **abyss** (not navy) with brass connectors. Nodes are 180×44 oak plates: discovered have a brass check, available are bright, locked are 50%. The detail panel is parchment. Add era columns with Cinzel headers. |
| **Diplomacy** (`audience-desktop.png`) | The list becomes a row of leader medallions (arched portraits with an attitude ring colour). The audience is a *scene*: portrait in an arch, civ-colour drapes, speech in serif, and a terms panel with an attitude meter and acceptance odds. |
| **Government** | Six cards in a 3×2 grid, each with an original emblem (commissioned pixel art, 64 px), four dot-meters and a "Choose" button. The comparison table sits behind a "Compare" toggle. The revolution confirmation is an `sm` window with the anarchy cost in ochre. |
| **Advisors** | See §7.1. The tabs are the five faces. |
| **Civilopedia** | Two panes (list and article). Articles use the serif body and a big sprite at 4×. **Fix the phone list overlap** (`21-pedia-phone`: rows collide). |
| **Spaceship** | An abyss viewport with an isometric pixel ship assembled from part sprites (`ss_structure`, `ss_component`, `ss_module` already exist). Launch is brass. Odds use a meter. |
| **Turn report** | An oak card at the top-centre (desktop) or top (phone). It lists up to 5 items with icons, each tappable to jump, plus "Full log". It auto-dismisses when the player acts on the map. |
| **Save / Load** | Slots as cards with a **minimap thumbnail** (render the minimap canvas to a data URL on save), civ crest, turn and year, and relative time. Empty slots are a dashed card: "Empty slot · Save here". |
| **Options** | An `md` window or sheet with section headers (Audio · Display · Gameplay · Accessibility). Add *Moments*, *Reduce motion*, *Fast combat* and *Text size (100/115/130%)*. |
| **Empty states** | Every empty list gets an icon, one serif line and an action. Example: Trade routes: caravan sprite, "No caravans on the road yet.", [Build caravan in Rome]. |
| **Loading** | Keep the splash drift. Add a rotating tip line in serif ("Wonders completed early echo through the ages.") and a brass progress bar. |

---

## 11. Accessibility and quality bars

- Contrast is measured (§3.5). Focus is always visible. Every icon button has a label.
- Text size option: 100 / 115 / 130%, applied through a `--ui-scale` multiplier on the type tokens.
- Colour is never the only signal: war and peace chips carry words, and borders keep civ-coloured *labels* on hover.
- Hit targets are ≥ 44 px on touch. Primary actions sit in the bottom 40% on phone.
- Performance: an ambient map costs < 1 ms per frame on a mid phone. Moments hold 60 fps on an iPhone 12 and are
  guarded by `matchMedia('(prefers-reduced-motion)')` and the option.

---

## 12. Prioritised task list

Ordered by **impact ÷ effort**. Effort: S ≈ ½ day, M ≈ 1–2 days, L ≈ 3–5 days. Every task ends with
screenshots at the four viewports (`docs/design/tools/capture.mjs`) and a passing `visual-audit`.

| # | Task | Scope | Acceptance criteria | Effort |
|---|---|---|---|---|
| 1 | **Self-host the font pairing** | `src/ui/fonts/`, `fonts.css`, `index.html` preload, `main.ts` import | Cinzel, Alegreya and Alegreya Sans load from the bundle with no network font requests. No FOUT on the title in a 4G-throttled test. OFL notice in Credits. | S |
| 2 | **Type tokens and role classes** | `theme.css`; sweep `style.css`, `responsive.css`, `screens.css`, `ui3.css`, `diplomacy.css` | ≤ 10 distinct font sizes in built CSS (`grep` gate in CI). All window titles in Cinzel. Body ≥ 16 px on touch. Captions ≥ 13 px. | M |
| 3 | **Canvas uses the UI font** | `renderer.ts` | No `"Segoe UI"` literal remains. City labels, floaters and badges use Alegreya Sans. First render awaits `document.fonts.load`. | S |
| 4 | **Colour tokens v2; navy removed** | `theme.css` (plus the aliases) | No `#1c2030`, `#262a3a` or `#12151f` in built CSS. Sidebar, report, toasts and tech board are oak or abyss. Contrast audit passes. | M |
| 5 | **Button system** | `theme.css` and every `menu-btn` / `button` site | Five variants and three sizes. At most one primary per view (spot-check 12 screens). Disabled uses the same shape. Footers ordered destructive / secondary / primary. | M |
| 6 | **Year formatting helper everywhere** | `fmtYear` usages, status bar, victory | No negative or era-less years anywhere (grep test plus capture review). | S |
| 7 | **Window and sheet anatomy** | Modal host in `app.ts`, `screens.ts`, CSS | Four sizes. Below 700 px every window is a sheet with sticky header and dock. Landscape phone uses side panels. Esc and Back pop a stack. `01b-title-options-phoneland` is no longer cropped. | L |
| 8 | **Next-action disc** | `mountPlayUI`, end-turn logic, CSS | One control cycles Research → Production → Unit (N) → End turn → Waiting. Enter triggers it. The green "Unit Needs Orders" button and separate End Turn are removed. e2e updated. | M |
| 9 | **Desktop HUD without sidebar** | `mountPlayUI`, `responsive.css` | The map is full-bleed at 1440×900. Unit card bottom-left, minimap bottom-right (collapsible), labelled nav top-right, ☰ holds file and audio items. The status bar is removed. Matches `hud-desktop.png`. | L |
| 10 | **Phone HUD refinement** | Same as above | Floating top bar and right-edge notification discs. Centre and minimap buttons bottom-left. No zoom buttons by default on touch. Toasts are top-centre. Matches `hud-phone.png`. | M |
| 11 | **Tech discovery moment** | New `moments.ts` shell plus tech moment; `game.playerJustDiscovered` hook; `flavor` strings in `tech.ts` | Plays after End Turn, is skippable (tap, Esc, Skip), batches several discoveries, includes next-research choice inline, honours reduced motion and the Moments option. | M |
| 12 | **Terra incognita** | `renderer.ts` background and fog edge | No flat black on any capture. Unexplored is abyss with hatching and a 1-tile feathered edge. Turn-1 capture reads as a chart, not a void. | M |
| 13 | **City banners v2** | `renderer.ts` `drawCityPlate` | 22 px banner with size square, name and production bar. Stats rows appear on hover or long-press only. Fortified units are drawn as a banner shield, and the city sprite stays visible. | M |
| 14 | **Wonder moment and ledger** | `moments.ts`, wonders completion hook | 10× sprite in an arch, name, city and year, effect, and a 26-slot ledger. Rival completions use the Brief variant. Stinger is synced. | M |
| 15 | **Title screen v2** | `showTitle`, `style.css` title rules | Tiled-terrain layers are removed. Full-bleed splash with scrim. Continue is the brass primary with save details. Matches `title-desktop.png`. The phone layout is centred. | S |
| 16 | **Engraved glyph set** | `glyphs.ts` | Every glyph is redrawn at 2.25 stroke with round caps. No Unicode arrows, checks or crosses in controls. The icon-only desktop toolbar is gone (task 9). | S |
| 17 | **Unit movement tween and combat beat** | `renderer.ts`, combat feedback | Units walk 140 ms per tile. Combat lunges, flashes and drains ≤ 900 ms. Fast combat ≤ 300 ms. Reduced motion teleports with a fade. | L |
| 18 | **Window and sheet motion** | CSS plus the modal host | Enter is 200 ms ease-out and exit 140 ms ease-in. Nothing animates layout properties. Reduced motion gives an opacity-only 150 ms fade. | S |
| 19 | **City screen v2 (desktop)** | `showCity`, `screens.css` | Three-column layout per `city-desktop.png`. One frame level. Growth and production bars show a next-turn projection. | L |
| 20 | **City screen v2 (phone)** | Same as above | Land on top, tabs (Production · Citizens · Buildings · Units), sticky Change/Buy dock. No section requires more than 1 screen of scroll. Matches `city-phone.png`. | M |
| 21 | **The town strip** | `showCity` plus a small layout helper | Built improvements appear as sprites on a horizon band (era-tinted sky), coastal cities show sea, and hovering or tapping a building shows effect and upkeep. | M |
| 22 | **Audience scene** | `diplomacyUi.ts`, `diplomacy.css` | Arch portrait, civ drapes, serif speech, attitude meter and per-option acceptance odds. Matches `audience-desktop.png`. On phone: portrait header, speech, terms sheet. | M |
| 23 | **Turn transition ribbon** | End turn flow | "Waiting…" disc during the AI, then a year ribbon (900 ms), then moments, then the report. Input unlocks within 300 ms of the report. | S |
| 24 | **City founded and growth beats** | `renderer.ts` floaters, found flow | Banner unfurl, name ribbon with Rename, no auto-open of the city window, a size-pop on growth, and new SFX wired. | M |
| 25 | **Notifications stack** | New component; replaces status bar and toasts for world events | Right edge, tap to jump, swipe to dismiss, max 5 then +N. The e2e covers "Rome needs production" jumping to Rome. | M |
| 26 | **Moments settings and reduced motion** | Options, `moments.ts`, CSS | Moments Full / Brief / Off, Reduce motion and Fast combat options exist and persist. OS reduced-motion is respected by default. | S |
| 27 | **Research board restyle** | `showTech`, CSS | Abyss board, oak nodes, brass connectors, era column headers in Cinzel, and a parchment detail panel. | M |
| 28 | **Save / Load cards with thumbnails** | `showSaves`, `save.ts` meta | Each slot shows a minimap thumbnail, crest, year and relative time. Empty slots use a dashed "Save here" card. | M |
| 29 | **Empty and loading states** | All lists; loading splash | Every empty state has icon, serif line and action (audit 10 known empties). The loading screen has rotating tips and a brass bar. | S |
| 30 | **Water shimmer and coast foam** | `renderer.ts` terrain pass | Animated at ≤ 0.5 ms per frame measured with `e2e/tools/pan-bench.mjs`. It pauses on hidden tabs and turns off with reduced motion. | M |
| 31 | **City smoke and selection pulse** | `renderer.ts` | Tier 2+ cities puff and the selection diamond pulses. Both are off with reduced motion. | S |
| 32 | **Victory and defeat screen** | `showEndScreen` | Full-screen, with a score-history chart, top 5 cities, wonders ledger and milestone timeline. Victory uses the splash and defeat a red-graded variant. | L |
| 33 | **Original advisor portraits** (art) | `public/assets/advisors/` plus the advisors screen | Five fictional advisors × 3 expressions following the leader style lock. The advisors screen leads with face plus one serif advice line, with no underlined link text. | L (art) |
| 34 | **Palace progression** (art + feature) | New screen, milestone hooks, 25 Classical sprites | A milestone grants a palace point, the player chooses a plot, and the palace persists in saves. It is reachable from Advisors. It is a skippable moment. | L |
| 35 | **Era change card and era music beds** (art + audio) | `moments.ts`, audio | An era title card plays on the first tech of a new era. Medieval, industrial and modern beds crossfade. | M |
| 36 | **Ambient audio layer** | `sound.ts` | Sea, wind and town beds are chosen by viewport content at −24 dB with their own slider, off by default on phone. | M |

**Suggested sprints.** Tasks 1–6 are *Foundation*, about one week, and every screen improves. Tasks 7–16 are
*Frame and first delight*. Tasks 17–29 are *Depth*. Tasks 30–36 are *Life and personality*.

---

## 13. Mock index

| File | Viewport | Shows |
|---|---|---|
| `mock/title-desktop.jpg` | 1440×900 | Title v2: full-bleed splash, Continue primary |
| `mock/hud-desktop.jpg` | 1440×900 | Sidebar-free HUD, labelled nav, unit card, next-action disc, notifications, city banners v2, terra incognita |
| `mock/hud-phone.jpg` | 390×844 @2x | Floating top bar, notification discs, thumb-zone action panel, disc |
| `mock/city-desktop.jpg` | 1440×900 | Three-column city, land well plus the town strip |
| `mock/city-phone.jpg` | 390×844 @2x | Land-first city, tabs, sticky dock |
| `mock/discovery-phone.jpg` | 390×844 @2x | Tech discovery moment with inline next choice |
| `mock/wonder-desktop.jpg` | 1440×900 | Wonder moment with ledger |
| `mock/audience-desktop.jpg` | 1440×900 | Diplomacy audience scene |

The HTML sources sit next to the PNGs and share `epoch-ds.css` and `glyphs.js`. The map backdrops in `mock/assets/` are
the game's own renderer output (HUD hidden, city plates suppressed) captured by `docs/design/tools/backdrop.mjs`.
Re-render with `node docs/design/tools/render-mocks.mjs`.
