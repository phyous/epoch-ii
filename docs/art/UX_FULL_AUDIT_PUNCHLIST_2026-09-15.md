# Epoch II — Full UX / Art Audit Punchlist (2026-09-15 PT)

**Theme:** [Oak & Brass Advisor UI](./THEME_OAK_BRASS.md)  
**Layout lock:** top rail + right sidebar (do not redesign layout).  
**Bar:** mid-90s Civ-homage feel — denser, clearer hierarchy, less flat grey boxes. Original art only.  
**Owners:** **Art** (specs/prompts/audit) · **Game Dev** (CSS/HTML/renderer) · **Overseer** (image gen).  
**Prior context:** Batch 11 chrome CSS PARTIAL · Batch 12 city PASS · Batch 13 leaders 0–18 PNG + title splash PASS / banner FAIL.

Prior incremental list retained at `UX_ART_PUNCHLIST_2026-09-15.md` (batches 1–13). **This doc is the actionable full-surface audit** for the next ship wave.

---

## Top 10 P0 (implement first)

1. **BUG-TITLE-MODALS** — Title **Credits** + **Options** render as a crushed vertical strip (Philip screenshots). Fix modal min-width + Oak & Brass panel anatomy (outer bevel, title bar, body, Esc/✕, footer). Already filed to Game Dev as BUG-TITLE-MODALS.
2. **TITLE-BANNER** — Dedicated ~840×160 EPOCH II wordmark plate (current file still == splash). Interim: Game Dev CSS brass wordmark + h1 (banner `<img>` dropped). Re-enable `.title-banner` when real plate lands.
3. **CHROME-9SLICE** — Author + wire `chrome_*` 9-slices (panel / parchment / button / titlebar); kill flat leftover plates as primary chrome.
4. **DIPLO-PORTRAIT** — Show leader bust (64–96px) + oak/brass frame on each contacted civ row.
5. **PORTRAIT-RENDER** — Remove `image-rendering: pixelated` on `.civ-portrait-img` (painted art, not sprites).
6. **TECH-CLIP** — Fix tech tree lower-edge clip on deep nodes; ensure Current vs Selected colors stay gold vs blue.
7. **COMBAT-FEEDBACK** — Brief combat panel / floating ATK→DEF (carry #54/#26); log-only is insufficient.
8. **WONDER-STRIP** — Expand `wonders.png` beyond 3 shared frames (#53).
9. **ADVISOR-LINKS** / **HUD-WELL** — Urgency color + deep links on advisor cards; resource inset wells on top rail.
10. **PARCHMENT-INK** — Plan solid parchment body + dark ink text pass (today 16% tint is intentional but caps “cabinet” read).

---

## 1. Title splash

| ID | Fix | Pri | Owner |
|----|-----|-----|-------|
| T-00 | **BUG-TITLE-MODALS (P0):** Credits + Options modals crush into a thin vertical strip. Enforce modal min-width (~420px+), shared Oak & Brass shell (bevel, titlebar, Esc/✕, footer oak buttons). | P0 | Game Dev |
| T-01 | **Banner FAIL:** `title_banner.png` still MD5-identical to splash. Generate dedicated **~840×160** brass/oak/parchment **EPOCH II** wordmark plate. Do **not** mark done until bytes differ. | P0 | Overseer → Game Dev |
| T-02 | Interim CSS brass wordmark + h1 is OK; re-enable `.title-banner` when plate lands; quiet HTML title if art carries wordmark. | P0 | Game Dev |
| T-03 | Splash **PASS** content: empire dusk vista 1280×720 real PNG. Keep as `.title-layer-splash` backdrop; optional densify vignette so menu contrast AA. | P2 | Art / Game Dev |
| T-04 | Parallax terrain layers OK as filler — reduce opacity further if they fight the painted splash. | P2 | Game Dev |

---

## 2. New Game / setup wizard

| ID | Fix | Pri | Owner |
|----|-----|-----|-------|
| S-01 | Portrait slot already wires `leaders/{id}.png` — **PASS** path. Fix `image-rendering: pixelated` → `auto` on `.civ-portrait-img`. | P0 | Game Dev |
| S-02 | Strengthen oak/brass frame: ensure `--bevel-section` + 2px `--chrome-brass` always visible on selected; civ color ribbon under bust (optional `--civ-color` bar). | P1 | Game Dev |
| S-03 | Civ list selected row = gold current treatment (`rgba(220,188,96,0.12)` + 2px `#DCBC60`), not flat highlight. | P1 | Game Dev |
| S-04 | Difficulty / map labels already title-cased with blurbs (Batch 2) — re-verify Advanced seed collapsed; no raw enums. | P2 | Game Dev |
| S-05 | Setup panel max-width / padding denser: portrait column 168px OK; tighten form gap toward 8/12 rhythm. | P2 | Game Dev |

---

## 3. In-game HUD (rails, status, End Turn, coach, minimap)

| ID | Fix | Pri | Owner |
|----|-----|-----|-------|
| H-01 | Top rail: resource clusters → **inset wells** (CSS inset ink pad + brass ring now; PNG well when ready). | P0 | Game Dev (+ Overseer well) |
| H-02 | Dual End Turn — already PASS pattern (toast primary when idle; header secondary / Needs Orders). Re-audit only if regression. | — | — |
| H-03 | Coach strip wood treatment present — ensure dismiss persists; first-run copy still Select/Move/B/F/Space/Tab/Enter. | P2 | Game Dev |
| H-04 | Minimap: frame asset used but thin — rebuild ornate `minimap_frame.png`; keep gold viewport + player markers (Batch 9 PASS). | P1 | Overseer → Game Dev |
| H-05 | Status parchment strip: replace any remaining emoji; icons from `icons.png` only. | P1 | Game Dev |
| H-06 | Sidebar default empire glance (science ETA, gold net, next unit) when no selection — carry empty-panel density if still sparse. | P1 | Game Dev |
| H-07 | Mute toggles present — ensure oak button chrome matches rail (not floating flat). | P2 | Game Dev |
| H-08 | Map void / fog — prior PASS soft navy; watch letterbox uses `--chrome-steel` / `--panel-deep` only. | P2 | Game Dev |

---

## 4. City screen (Batch 12 shipped — polish)

| ID | Fix | Pri | Owner |
|----|-----|-----|-------|
| C-01 | Tile delta / bld tooltips / prod icons / yield ledger — **PASS**. Leave functional. | — | — |
| C-02 | Densify prod list: raise visible rows (~8–10 in ~200px scroll); unify unit/building/wonder row height; active = brass-hi ring. | P1 | Game Dev |
| C-03 | City panel navy fills → parchment-body / oak section bevels (Batch 12 nit). | P1 | Game Dev |
| C-04 | Drop dead `.resource-panel` CSS if unused after ledger. | P2 | Game Dev |
| C-05 | Optional lux icon in trade split; building icon sheet backlog if letter-plate buildings remain. | P2 | Art / Game Dev |
| C-06 | City modal uses shared shell — confirm footer oak plate on Close / Next city actions. | P2 | Game Dev |

---

## 5. Tech tree

| ID | Fix | Pri | Owner |
|----|-----|-----|-------|
| R-01 | Lower-edge clip on deep nodes — add bottom pad / scrollport so last era fully visible (Batch 9 non-blocking → promote). | P0 | Game Dev |
| R-02 | Current = gold researching; Selected = blue `--accent` — keep; never neon green. | P1 | Game Dev |
| R-03 | Node cards: `--bevel-section` + oak/parchment; replace any leftover flat `#334`-style borders. | P1 | Game Dev |
| R-04 | Rate chips (Sci/Lux/Tax) reachable from HUD science click — already intended; verify focus lands on rates. | P1 | Game Dev |
| R-05 | Wonder/tech icons: use wonder frames when researching wonder-gated techs. | P2 | Game Dev |

---

## 6. Government picker

| ID | Fix | Pri | Owner |
|----|-----|-----|-------|
| G-01 | 2×3 grid + gold Current + Low/Med/High — **PASS** (Batch 8). | — | — |
| G-02 | Cards: ensure `--bevel-section` / oak-parchment fill (not navy stack) after palette remap — re-spot if any card still flat steel-only. | P1 | Game Dev |
| G-03 | Optional compare strip Current vs Selected meters (UX_GOV P2). | P2 | Game Dev |
| G-04 | Anarchy cost note in header when switching — confirm visible. | P2 | Game Dev |

---

## 7. Diplomacy

| ID | Fix | Pri | Owner |
|----|-----|-----|-------|
| D-01 | Add `leaders/{id}.png` bust 64–96px + brass ring per contacted row (setup already has loader — reuse `bindLeaderPortrait`). | P0 | Game Dev |
| D-02 | Attitude: bar or labeled band — not raw integer alone (Batch 2 partial). | P1 | Game Dev |
| D-03 | War confirm + gift stepper — shipped; hide Alliance until embassy/peace — verify. | P1 | Game Dev |
| D-04 | Unmet civs: hide or single “Not contacted” line — no full row chrome (#32). | P1 | Game Dev |
| D-05 | Row chrome: `--bevel-section` parchment inset (palette remap PASS — watch regressions). | P2 | Game Dev |

---

## 8. Civilopedia

| ID | Fix | Pri | Owner |
|----|-----|-----|-------|
| P-01 | Terrain blurbs Food/Shields/Trade — **PASS**. Keep list/detail vocabulary identical. | — | — |
| P-02 | Entry rows: icon + name; detail pane parchment; shared modal shell. | P1 | Game Dev |
| P-03 | Category tabs use brass active (match prod-tabs), not flat underline only. | P1 | Game Dev |
| P-04 | Wire unit/building/wonder art in detail when atlas frame exists. | P2 | Game Dev |

---

## 9. Advisors / victory / pause / options

| ID | Fix | Pri | Owner |
|----|-----|-----|-------|
| A-01 | Advisors: urgency color (war=`--chrome-war`, warn=gold, ok=go) + deep-link buttons (Open city / Tech / Gov). | P0 | Game Dev |
| A-02 | Advisor bust slots (3–4 original) when Art delivers — optional frame. | P2 | Overseer / Art |
| V-01 | Victory/defeat: banner/stats/Play Again shipped — swap in real `title_banner` when T-01 lands; wonder art accent. | P1 | Game Dev |
| O-01 | Options modal uses shared titlebar/✕ — verify Esc; audio rows oak chrome. | P2 | Game Dev |
| O-02 | No dedicated Pause screen — Esc closes modals; optional Pause overlay later (P2). | P2 | Game Dev |

---

## 10. Modal chrome (cross-cutting)

| ID | Fix | Pri | Owner |
|----|-----|-----|-------|
| M-01 | Shared `.modal` + `.civ2-titlebar` + `.modal-x` + oak footer — **PASS structure**. | — | — |
| M-02 | When 9-slices land: `border-image` / background 9-slice on `.modal` and buttons; retire CSS-only bevel as primary (keep as fallback). | P0 | Game Dev + Overseer |
| M-03 | Titlebar left emblem slot 16px (optional icon per modal type). | P2 | Game Dev |
| M-04 | Enforce spacing rhythm 4/8/12/16 on modal padding/gaps when editing. | P1 | Game Dev |
| M-05 | Solid parchment + dark ink text pass (`--chrome-parchment` body, `--chrome-ink` text) — gated behind contrast QA. | P0 | Game Dev (plan) / Art |

---

## Asset needs (original only)

### Must generate

| Asset | Spec | Pri | Owner |
|-------|------|-----|-------|
| `public/assets/title_banner.png` | ~**840×160** EPOCH II wordmark plate (oak/brass/parchment). **Currently FAIL — identical to splash.** | P0 | Overseer |
| `chrome_panel_9slice.png` | 48×48, 12px corners, steel+brass | P0 | Overseer |
| `chrome_parchment_9slice.png` | 48×48 parchment | P0 | Overseer |
| `chrome_button.png` + `_hover` + `_down` | 96×32 oak+brass | P0 | Overseer |
| `chrome_titlebar.png` | 256×28 stretch-X | P1 | Overseer |
| `chrome_resource_well.png` | 20×20 | P1 | Overseer |
| `chrome_rivet.png` | 4×4 | P2 | Overseer |
| Rebuild `minimap_frame.png` | Ornate brass fit | P1 | Overseer |
| `wonders.png` expand | More frames than 3 | P0 | Overseer / Art |
| Optional portrait frame PNG | 128/256 oak-brass | P2 | Overseer |

### Icons

| Need | Notes | Pri |
|------|-------|-----|
| Building icons | Prod list still letter-plate for some blds | P2 |
| Advisor severity pips | Or reuse happy/unhappy | P2 |
| Combat spark 8×8 | Gold/red locked palette | P2 |

### Do **not**

- Copy Civ II / MicroProse chrome, advisor frames, or logos.  
- Mark `title_banner` done while bytes == splash.  
- Invent hex outside STYLE_GUIDE / chrome tokens.

---

## Leader spot-check (summary)

Full notes: [`LEADER_AUDIT_2026-09-15.md`](./LEADER_AUDIT_2026-09-15.md).

- **Format:** All `0–18.png` are real **256×256 PNG** (PNG signature, not JPEG-as-png).  
- **First-4 prior PASS:** 0 Caesar, 1 Cleopatra, 3 Alexander, 7 Elizabeth — stand.  
- **Sample audit PASS:** 2 Mao, 4 Lincoln, 5 Montezuma, 6 Hammurabi, 8 Napoleon, 9 Frederick (*not* Washington — Prussian blue + Black Eagle star), 12 Genghis, 14 Catherine, 16 Shaka (nit: no headring), 18 Brennus.  
- **FAIL list:** *(none this pass)*  
- **Nits:** bg hue variance; Shaka missing headring/earplug cue; Frederick powdered wig can read “period general” to some players but costume matches lock; `.civ-portrait-img { image-rendering: pixelated }` hurts painted busts.

---

## Suggested ship order

1. T-01/T-02 title banner plate + unhide  
2. S-01 portrait render + D-01 diplo busts  
3. M-02 / chrome 9-slice gen + wire (parallel Overseer)  
4. R-01 tech clip · A-01 advisor links · H-01 resource wells  
5. Combat feedback · wonder strip · parchment-ink plan  

Layout stays top rail + right sidebar throughout.

---

*Art Director full audit · 2026-09-15 PT · no commit/push from this pass.*

### TITLE-BANNER update (2026-09-15 ~17:00 PT)
- `title_banner.png` **PASS**: real PNG **840×160**, SHA-256 `626f24ab…`, not splash duplicate. Oak plate + brass frame + EPOCH II wordmark. Nit: painted plaque (not pixel chrome) — OK for title; keep in-game HUD pixel.
- T-01/T-02 can close once live Pages shows `.title-banner` (Overseer shipping).

### Re-audit P0 ships (2026-09-15 ~17:04 PT)
- **TITLE-BANNER** live Pages: **PASS** (plate visible over menu; CDN SHA matches box).
- **BUG-TITLE-MODALS** Options: **PASS** — centered readable ~360px frame, titlebar+✕, sliders, Done (not crushed strip). Credits shot pending same shell.
- **PORTRAIT-RENDER**: CSS `.civ-portrait-img { image-rendering: auto }` on box **PASS**; setup Caesar bust reads smooth in audit shot. Confirm on Pages when that deploy lands.

- **BUG-TITLE-MODALS** Credits: **PASS** (14-title-credits-modal.png). Setup portrait smooth: **PASS** (15-setup-portrait-smooth.png).

### Visual batch P0 re-audit (2026-09-15 ~17:17 PT)
- **TECH-CLIP**: **PASS** scroll — deep modern nodes reachable (17). Selected CSS = `--accent` blue; researching gold. Nit: Available green can read like “selected” — keep Selected ring clearly blue on live.
- **DIPLO-PORTRAIT**: structure PASS; visual shot 20 shows contacted Cleopatra row — confirm 80px painted bust vs CSS fallback on next pass (vision ambiguous).
- **HUD-WELL**: **PASS** — year/gold/science/turn ink pads + brass (21).
- **ADVISOR-LINKS**: **PASS** — cards + urgency tones + tips; Libraries tip OK post-Writing (22).
- **COMBAT-FEEDBACK**: code **PASS** (oak/brass panel ATK→DEF); visual not captured this pass (needs a fight).
- Asset P0s still open: CHROME-9SLICE, WONDER-STRIP, PARCHMENT-INK (Overseer).

## Visual re-audit correction (2026-09-15 evening) — Tiny Duel live

Screens: `epoch-ii-ux-shots/full-ux-audit/16–22`.

| ID | Verdict | Notes |
|----|---------|-------|
| TECH-CLIP | **PASS** | Tree pans; deep nodes fully visible with margin |
| TECH Selected accent | **FAIL** | Plastics selected stayed **green** (Available), not blue `--accent`. Cause: `.tech-node.tech-available` comes **after** `.tech-node.selected` in CSS (same specificity) — Available wins. Fix: re-assert `.tech-node.tech-available.selected` (and discovered/locked if needed) with `--accent`, or move `.selected` after state classes. Researching gold OK. |
| DIPLO-PORTRAIT | **FAIL** | Contacted Cleopatra row shows civ-swatch only — **no** 80px `.diplo-bust`. Live bundle *contains* bust HTML+CSS+`bindLeaderPortrait`; visual still missing. Verify DOM client rect / layout collapse. |
| HUD-WELL | **PASS** | Year/gold/science/turn read as inset brass/oak wells |
| ADVISOR-LINKS | **FAIL** | No visible urgency pips or Open Tech/Gov/Diplo deep-link buttons in live shot, despite bundle emitting them. Verify render + visibility. |
| COMBAT-FEEDBACK | **UNTESTED** | Needs a fight capture |

Prior structure-PASS notes for Selected / Diplo / Advisors are **superseded** by this visual batch.

### TECH Selected re-audit (post-deploy)
**PASS** — Medicine Available+selected: blue `--accent` ring (shot `23-tech-selected-blue.png`). Available fill stays green; researching gold OK.

### Asset P0 delivery
**DELIVERED** to Overseer/Game Dev: CHROME-9SLICE + resource well + WONDER-STRIP expand + PARCHMENT-INK direction (see CHROME_ASSET_HANDOFF.md / WONDER_STRIP_HANDOFF.md). Wiring/deploy pending.

### Diplo+Advisor+chrome local re-audit (fix2)
- DIPLO-PORTRAIT: **PASS** (local) — Cleopatra 80px bust in oak/brass frame (`fix2-diplo.png`)
- ADVISOR-LINKS: **PASS** (local) — pips + deep links (`fix2-advisors-modal.png`)
- Chrome/parchment/wonder: wired on box; **live deploy pending** (Pages still 16% parchment + 3-frame wonder order)

### Live wire re-audit (preview CdhrWy1L / DKAMGsHu)
| Item | Verdict |
|------|--------|
| DIPLO bust | **PASS** (`01-diplo-bust.png`) |
| ADVISORS pips/links | **FAIL** — bottom deep-links clipped (`02-advisors.png`) |
| TECH Selected | **PASS** |
| Parchment/chrome/HUD wells | **PASS** |
| Wonder distinct frames | **PASS** (Sky Gardens / Ironworks) |
| COMBAT feedback | **PASS** (`07-combat.png`) |

### Advisors clip re-audit (ab01f2c2 / Bct1Qcwd)
| Item | Verdict |
|------|--------|
| ADVISORS deep-links | **PASS** — Military/Trade Open Diplo/Rome fully inside modal (`advisors-clip-live/02-advisors.png`) |

---

## Batch Science Picker (2026-09-16 PT) — P0

**Brief:** [`UX_SCIENCE_PICKER_REDESIGN.md`](./UX_SCIENCE_PICKER_REDESIGN.md)  
**Philip:** Ask what to research (Civ-homage interrupt); especially after founding first city. No silent Alphabet.  
**Theme:** Oak & Brass · layout lock unchanged · original art only.

| ID | Fix | Pri | Owner |
|----|-----|-----|-------|
| SP-01 | **Anti-auto-pick (human):** `blankCiv.researching = null` (not `'alphabet'`). `ensureResearching` clears invalid only for player — no `avail[0]`. Prefer `ensureResearching(civ, { autoPick })` or split helper. | P0 | Game Dev |
| SP-02 | **`advanceResearch` on complete:** leave `researching` null for human; do **not** auto-assign next. AI keeps auto-pick (`ai.ts`). | P0 | Game Dev |
| SP-03 | **Blocking Science Advisor picker** when player `researching === null` && available techs exist. Compact list modal (not full tree): lead line, rows (name · cost · ~turns · blurb), **Begin Research**, Esc/✕ blocked until pick. | P0 | Game Dev |
| SP-04 | **Triggers:** (1) after founding **first** player city; (2) after tech discovery; (3) Advisors / End Turn while null surfaces picker (no soft-lock beakers). | P0 | Game Dev |
| SP-05 | **Tree bridge:** “Open full tree…” → existing `showTech`; “Research this” in tree also confirms pick and dismisses picker gate. Tree stays deep Research screen. | P0 | Game Dev |
| SP-06 | **Visual:** parchment/oak/brass rows; selected = blue `--accent`; gold researching only after confirm; no neon green. HUD shows “No research” when null. | P0 | Game Dev · Art re-audit |
| SP-07 | **Scenarios:** Tiny Duel may pre-set `researching`; picker only when null — don’t break combat tests. | P0 | Game Dev |
| SP-08 | **Art re-audit shots:** first-city picker · post-discovery picker · tree still works. | P0 | Art |

**Acceptance (short):** Fresh game → first city → picker, no silent Alphabet · tech done → picker, no silent next · AI still auto-picks · Tiny Duel OK if researching set.
