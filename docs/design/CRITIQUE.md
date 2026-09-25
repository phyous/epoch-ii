# Epoch II — Presentation Critique

*Art direction review, 2026-09-25, branch `great/design`, build from `main` @ 2322929.*

Evidence: 136 captures in `docs/design/current/` (`NN-screen-{phone,phoneland,tablet,desktop}.jpg`).
Viewports: 390×844 touch @3x, 844×390 touch @3x, 768×1024 touch @2x, 1440×900 @2x.
Game states: new game (turn 1), mid game (turn 91, 250 BC), late game (turn 251, AD 1750),
forced victory and defeat. Staging and capture scripts are in `docs/design/tools/`.

---

## The one-paragraph verdict

The pixel art is good. Units, terrain, city tiers and the wonder strip are
charming, readable and consistent, and the map holds up next to anything in the genre. The
**interface around the art does not match that quality.** It reads as a well-meaning admin panel wearing a
wood-grain skin: system fonts, about fifty font sizes, three unrelated surface
colours (oak, navy steel, parchment), and buttons in five or six styles. Nearly every
screen is a parchment rectangle filled with smaller parchment rectangles. The game is also
**completely silent at the moments that matter.** Discovering a technology, finishing a wonder,
founding a city or winning the game each produces a toast, a log line or a small modal. Civ II
made those moments *events*. Epoch II has the rules depth to earn them, but the presentation
does not deliver them yet.

---

## What is good and must be kept

1. **The pixel-art world.** Terrain transitions, rivers, coasts with foam, forests, snow and
   hills are rich and cohesive (`30-late-map-desktop.jpg`, `mock/assets/map-rich-desktop.png`).
   The unit sheet (`units.png`) has clear silhouettes and consistent upper-left light. City
   sprites visibly grow and modernise by era. **Do not restyle the world. Restyle the frame
   around it.**
2. **The wonder icon strip** (`wonders.png`, 26 × 32 px). Its night-sky backdrop plates are
   distinctive. At 4× or 8× they are good enough to anchor a wonder-completion moment.
3. **The leader portraits** (`public/assets/leaders/*.png`). Painted, warm, consistent crop.
   They already carry the diplomacy screen (`18-diplo-audience-desktop.jpg`). They are the
   biggest emotional asset in the build.
4. **The title logo plate** (`title_banner.png`). Carved oak with gilt letters and oak leaves,
   which is exactly right. The painted title splash (`title_splash.png`, a walled city at dusk)
   is the best single image in the game, but today it is **buried**. It is dimmed, overlaid with
   repeating terrain-tile textures (the diamond pattern visible across `01-title-desktop.jpg`),
   and covered by a parchment box. Keep the painting and the slow drift. Remove the overlays.
5. **The city work-radius view** (`13-city-desktop.jpg`). An isometric crop of the real map
   with worked-tile diamonds and yield pips is the correct idea, and better than Civ II's flat grid.
6. **The phone action bar** (`11-mid-unit-actionbar-phone.jpg`). A unit strip plus five big
   thumb targets, with *Next Unit* bottom-right and a count badge. The ergonomics are
   fundamentally right, so keep the pattern and refine the skin.
7. **Honest, explanatory copy.** "Why this mood?", attack odds with "if you lose…", and
   government comparison dots. The game teaches well. Keep the words and give them better
   typography.
8. **Contrast discipline.** `theme.css` documents 4.5:1 ink on every surface, and
   `e2e/tools/visual-audit.mjs` measures it. Keep that audit as a gate for the new tokens.

---

## What looks amateur or inconsistent

### 1. Typography: the biggest single problem

- **No typeface.** `style.css` sets `"Segoe UI", "Geneva", system-ui`. On a Mac the whole game
  renders in SF/Geneva, and on Windows in Segoe. The canvas also hard-codes `"Segoe UI"` for city
  plates, floaters and stack badges (`renderer.ts`), so the map and the HTML UI can even disagree
  on one machine. Nothing in the type says "90s strategy with craft".
- **About 50 distinct `font-size` values** across the CSS, from 0.62rem to 4.2rem. The most common
  are 0.72, 0.78, 0.8, 0.68, 0.75, 0.7, 0.85, 0.82 and 0.74rem: nine sizes packed into a 3 px band (10.9–13.6 px).
  That is size noise, not hierarchy.
- **No display face.** Modal titles ("Science Advisor", "Revolution?", "Victory") use the
  same system sans in a letter-spaced caps bar. Every window looks equally important, and
  *Victory* looks like *Options*.
- **Underlined links as body text.** The Advisors overview (`20-advisors-desktop.jpg`)
  underlines about 70% of its lines. It reads as a 1998 intranet page, not an advisor.
- **Tiny grey helper text.** The combat card's `Def −5 HP · Atk −10 HP · Attacker fallen`
  (`26-combat-result-desktop.jpg`) is pale grey on parchment and almost illegible.
- **The year is inconsistent.** The HUD says "4000 BC" and the status bar says "Year -4000"
  (`03-turn1-desktop.jpg`). The victory card says "Year: 1750" with no era.

### 2. Spacing rhythm

- **194 distinct `padding`/`gap` declarations** and **392 `!important`s** across the seven
  stylesheets. `responsive.css` (1,116 lines) exists largely to override `style.css` (3,711
  lines). Every screen has its own local rhythm.
- **Card-in-card-in-card.** City screen: window → section card → sub-card → bar. Each level adds
  a 1 px oak border and about 12 px padding, so on a phone, 40% of the width is frames
  (`13-city-phone`). Civ II's city screen had *one* frame and let the art breathe.
- **Dead zones.** The desktop sidebar below the Orders panel is 400 px of empty navy
  (`03-turn1-desktop.jpg`). The victory modal is small, centred and surrounded by an unchanged map.
- **Tablet top bar is broken.** At 768 px the research pill stretches the whole bar with
  "Horseback Ri…" at the left and "(~10 turns)" at the far right (`10-mid-map-tablet.jpg`).

### 3. Colour system: three chromes and no rule

- The HUD bar is **oak-brown gradient**, the sidebar and turn-report shell are **navy steel
  `#1c2030`**, the windows are **parchment**, and the tech tree is a **navy well**. The comment
  in `theme.css` rationalises this as "three contexts", but on screen it reads as three games.
  Navy has no place in "Oak & Brass". It is left over from the earlier placeholder art
  (`STYLE_GUIDE.md` still says "dark navy HUD").
- **290 distinct hex values** in the CSS. Brass alone appears as `#e8c86a`, `#dcbc60`,
  `#b49440`, `#5e420a`, `#dab02a` and more.
- **Primary is green, and so is "go", "food", "positive" and "Discovered".** The *New Game*
  button, *Found City*, *Open City*, the food bar, discovered techs and positive modifiers are all
  green. Colour does not mean anything specific.
- **Disabled vs secondary.** "Continue" and "Load Game" (disabled) are dark slate, while "Tiny
  Duel" (enabled) is striped oak (`01-title-desktop.jpg`). Disabled looks like a different
  button family instead of a quieter version of the same one.
- **Semantic chips clash.** The diplomacy trait chips (`AGGRESSIVE` red, `PERFECTIONIST` cyan)
  are web-app badges on painted parchment.

### 4. Iconography: three families

- **Pixel icons** at 16 px (`icons.png`, `city-ui/*.png`) for yields and moods. These are good.
- **Line glyphs** at 24 px (`glyphs.ts`) for HUD and actions: thin, square-capped, drawn at
  about 1.5 px after scaling. Beside the chunky pixel art they look like a different product.
- **Unicode** (`→`, `✓`, `∞`, `▸`, `×`) for arrows, checks and disclosure triangles, rendered in
  whatever the system font provides.
- The desktop top-right has **twelve identical 32 px icon squares with no labels**
  (`03-turn1-desktop.jpg`). It is a toolbar puzzle, and the only way to learn it is by hovering.

### 5. Buttons

The captures show **at least six button looks**: green gradient (primary), striped oak plate
(`menu-btn`), flat dark slate (disabled and some secondary), brass-outlined dark (action bar),
thin-bordered small oak (`Later` / `Yes — choose government`, which are *tiny* for a decision that
costs three turns of anarchy), and madder-bordered "Sell" outline chips. Sizes range from 28 px to 56 px
tall without a scale. Dialog footers put actions in a **brown gradient tray**, left- or
right-aligned depending on the screen, and sometimes with the primary on the left
(`06-turn2-report`: *Open full tree…* is emphasised, *Begin Research* is quiet).

### 6. Modal anatomy

One skeleton serves both a two-line yes/no prompt and the 60-field City screen: an oak
title bar with caps text and ×, then a parchment body, then an optional gradient tray. There is
**no size system** (sm, md, lg, full), **no sheet variant** on phones (windows are simply
squeezed full-width), and **no sticky header or footer**. On phone, the City screen scrolls about
3,000 px with production controls at the bottom (`13b-city-scrolled-phone`), and the
landscape title Options window is cut off at the top (`01b-title-options-phoneland`).

### 7. Motion: almost none, and none of it meaningful

There are 14 `@keyframes` in total: a loading drift, a title parallax, an end-turn pulse, a status
flash, the coach-mark fade and the combat card in/out. Windows appear and disappear instantly.
The map pans without easing. Units teleport between tiles. Nothing animates on growth, on
completion or on turn change. Reduced motion is handled for the splash and title only.

### 8. Feedback on actions

| Event | What happens now | What it feels like |
|---|---|---|
| **Tech discovered** | The science picker opens: *"We have discovered Bronze Working. What next?"* (`16-science-picker`). A beep. | A form. The discovery is a subordinate clause. |
| **Wonder completed** | A log line, the `stingerWonder` sound and a production toast. | Missed entirely. Civ II played a *movie*. |
| **City founded** | The City window opens immediately (`04-after-found`). | Paperwork before celebration. No banner, no name moment. |
| **City grew** | A turn-report line. | Invisible. |
| **Combat** | A canvas floater "Defeat" plus a small parchment card bottom-left (`26-combat-result`). No lunge, no hit flash, no HP drain. | Readable but lifeless. |
| **Turn transition** | Instant. A turn-report card slides in (good) over an unchanged map. | No sense of time passing, and no year ceremony. |
| **Victory / defeat** | A 790 px modal reusing the title logo, four stat boxes and two buttons (`40-victory`, `41-defeat`). | The anticlimax of a 250-turn game. |

### 9. Map readability

- **The void.** Unexplored and off-map space is flat `#0d0c0b`. On turn 1 the world is a
  postage stamp floating in black (`03-turn1-desktop.jpg`). On a small map the camera shows the
  map edge as a hard black wedge (`10-mid-map-desktop.jpg`, `30-late-map-phone`). Civ II's black
  was at least framed by chrome. Here it is most of the screen.
- **City plates fight units.** Name plates are heavy black boxes with a coloured size square
  and two stat rows. When a unit is fortified in a city, the unit sprite sits *on* the city sprite
  and the plate sits under both, so the city is almost invisible
  (`mock/assets/map-rich-desktop.png`: 16 Roman cities, 16 identical warrior-on-castle stacks).
- **Borders** are 2 px dashed civ-colour lines. They are readable but noisy, and in contested
  areas dashes of three colours overlap. A soft inner tint plus a solid outer line reads better.
- **Fog vs unexplored** are distinguishable. That works. Keep it.

### 10. HUD density

- **Desktop** spends a fixed 350 px right column on a minimap (good) and an "Orders" card that
  is mostly empty, which takes 24% of the width away from the map. The top bar shows civ, year, gold, research and turn,
  then twelve unlabeled icons, then a green *Unit Needs Orders* button acting as End Turn.
- **Phone** is lean and mostly right, but the top bar is five cramped wells, the zoom, centre and
  map buttons sit top-right (the hardest reach on a phone), and toasts ("Game loaded") land in the middle of the thumb zone, above the action bar.

### 11. Mobile thumb reach

The bottom action bar is excellent. Everything else is poor: the menu (top-left), the zoom and minimap
buttons (top-right), window close buttons (top-right), and the primary actions of long windows
(bottom of a 3,000 px scroll). Dialog buttons are 32 px tall in places (`Later`,
`Open full tree…`). The government picker is a desktop table squeezed to 390 px.

### 12. Empty and loading states

- There *is* a painted loading splash, which is good. But empty states are bare strings:
  "Nothing to trade.", "No routes", "Empty" ×6 in Save/Load, and "No rival ship parts reported." They have no
  illustration, no tone and no next step.
- **The AI turn has no state.** End Turn blocks synchronously and then jumps.

### 13. Sound and "juice"

There is a proper audio kit (title loop, two era beds, five stingers, UI and combat SFX), which
puts the game ahead of most homages. But the sounds are fired at moments that have no visuals, so
a stinger plays over a static screen. There is also no ambient layer (sea, wind, market), no
per-event SFX for growth or founding (both reuse `sfxCity`), and no pitch or volume variation.

---

## Against Civ II: what made it memorable

| Civ II | Why it stuck | Epoch II today | Gap |
|---|---|---|---|
| **The advisors' faces**: five live-action advisors who argued with each other | Personality. The game *talked back*. | Four parchment cards with green squares (`20-advisors`) | **Large.** No faces, no voice. |
| **Throne Room** | A reward loop outside the rules, where your empire got *prettier* | None | **Total.** |
| **Wonder movies** | 10-second spectacle, and a reason to race | Log line plus stinger | **Total.** |
| **City view** (the isometric townscape of your buildings) | Your choices made visible | A 64 px city sprite in a box (`13-city`) | **Large.** The buildings sheet exists and is unused here. |
| **"Your civilization has discovered…"** with a scholar picture and a scroll | Every tech felt like a gift | "What next?" form | **Large.** |
| **Leader audience**: full-screen leader in a throne setting with mood | Tension | Painted portrait in a data table (`18-diplo-audience`) | **Medium.** The portrait is there, but the setting is a spreadsheet. |
| **Demographics and the "Top 5 cities" / "Greatest civ" reports** | Pride | Score in a box at the end | **Medium.** |

## Against modern mobile strategy

| Game | Lesson to steal |
|---|---|
| **Polytopia** | One accent colour and one font. Every tap has a 150 ms squash. Tech discovery is a full-screen card with a single big button. Turn end is one huge bottom-right button. |
| **Unciv** | Tap-to-select then tap-to-move with a ghost path (Epoch has this). Notifications are a stacked right-edge list, each tappable to jump the camera. |
| **Civ VI mobile / Switch** | A single bottom-right "Next action" disc that changes label and icon: *Choose research → Unit needs orders → End turn*. Unit card bottom-left, action row above it. Minimap bottom-right. Full-screen, art-led moments for eras, wonders and techs, with a skip button. |

Epoch II already has the tap and path flow and the bottom action row. It lacks the **single
"what's next" disc**, **edge notifications** and **full-screen art moments**.

---

## Priority summary

1. **Type and tokens.** Two web fonts, one scale, one colour system. This lifts every screen at once.
2. **Moments.** Tech, wonder, city founding, turn change and victory become skippable
   full-screen events built from existing art.
3. **Frame.** Oak and brass chrome everywhere (no navy), a single-frame window anatomy, bottom sheets on
   phones, and a Civ VI–style next-action disc.
4. **Map polish.** Terra-incognita treatment for the void, lighter city banners, water shimmer and
   eased unit moves.
5. **Personality.** Original advisor portraits and a palace-progression screen.

The prioritised task list is in `DIRECTION.md` §12.
