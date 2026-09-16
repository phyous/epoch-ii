# UX — Science Advisor research picker (Epoch II)

**Status:** Batch Science Picker brief — Philip 2026-09-16 PT  
**Owner:** Art Director (interaction design) · Game Dev (ship) · Art re-audit after  
**Priority:** **P0** — first-city + post-discovery research must ask the player; silent Alphabet is wrong  
**Theme:** [Oak & Brass Advisor UI](./THEME_OAK_BRASS.md) — parchment `#E4D09E`, ink `#14100C`, brass `#B49440` / hi `#DCBC60`, oak buttons, night-steel shell  
**Layout lock:** top rail + right sidebar (unchanged).  
**IP:** Original Epoch chrome only — Civ-homage *behavior*, **no** Civ trademarks or copied Civ UI art.

Companion: full tree stays `showTech` (deep Research). This doc adds the **blocking compact picker**.

---

## What’s wrong now

| Behavior | Code | vs goal |
|----------|------|---------|
| New civ starts researching Alphabet | `blankCiv` → `researching: 'alphabet'` | Silent auto-pick; player never asked |
| Null research → first available | `ensureResearching(civ)` auto-sets `avail[0]` | Same — human never chooses |
| Tech complete → next avail[0] | `advanceResearch` after clear | Silent chain of discoveries |
| Full Research = pan/zoom tree | `showTech` with rates + “Research this” | Fine as **deep** view; never forced as interrupt |
| HUD / Advisors already warn | HUD name; Science Advisor if `!researching` | Warns after the fact; soft-lock beakers if ignored |

**Philip callout (primary):** redesign closer to original Civ — **ask what to research**, especially on the **first turn after founding the first city**.

---

## Goals

1. **Blocking Science Advisor picker** when player has `researching === null` **and** `availableTechs(civ).length > 0`.
2. **Do not auto-pick for human.** AI keeps auto-pick (`ai.ts`).  
3. Compact **list picker** is the interrupt; full tree remains voluntary / deep browse.  
4. Tiny Duel / scenarios that pre-set `researching` stay valid — picker only when null.  
5. Oak & Brass chrome; selected = blue `--accent`; gold only **after** Begin Research confirmed. No neon green.

---

## Triggers (player civ only)

Open the picker when **all** of:

- Civ is the human player  
- `civ.researching === null`  
- `availableTechs(civ).length > 0`

### When to fire

| Trigger | Notes |
|---------|--------|
| **A. First city founded** | **Primary.** After `foundCity` succeeds for player and this is the first player city (`cities.filter(c => c.civId === pid).length === 1`), if still null research → open picker before returning control. Same path if new game somehow already has a city and researching is null. |
| **B. Tech completed** | When `advanceResearch` returns a done tech id for the player: leave `researching` null (no avail[0]); queue discovery toast/log, then open picker with lead “We have discovered X. What next?” |
| **C. Soft surfaces (optional P0)** | Opening Advisors while null, or End Turn while null + beakers would apply: surface picker (or hard block End Turn with “Choose research first”) so beakers never idle forever without a prompt. Prefer open picker over silent idle. |
| **D. HUD / Science deep-link** | If player opens Research with null target, prefer picker first (or tree with picker stacked — see UI). Selecting “Research this” in tree must satisfy the same contract as Begin Research. |

**Do not** open for AI civs. **Do not** open when no available techs (all researched / gated — rare mid-game stall).

---

## Anti-auto-pick rules (Game Dev intent)

### Human

1. `blankCiv` (and any fresh human civ init): `researching: null` (not `'alphabet'`).  
2. `ensureResearching(civ)` for player: **only** clear invalid targets (`researching` already in `techs` → null + progress 0). **Do not** assign `avail[0]`.  
3. Prefer API shape: `ensureResearching(civ, { autoPick?: boolean })` with default `autoPick: false` for shared call sites, **or** split helpers (`clearInvalidResearch` vs `ensureResearchingAuto`). Intent: human path never silent-picks.  
4. `advanceResearch` on complete: set `researching = null`, do **not** assign next for human. Return `done` so UI opens picker.  
5. Beakers with null research: apply 0 progress (idle). HUD must show **“No research”** (not a fake Alphabet). Optional: still accumulate nothing; never invent a target.

### AI

- Keep existing auto-pick in `ai.ts` (and any AI-only `ensureResearching(..., { autoPick: true })` / `avail[0]` after complete).  
- Barbarians / null-research NPCs: unchanged.

### Scenarios

- Tiny Duel (and any scenario) **may** set `researching` explicitly for combat/test pacing.  
- Picker fires **only when null**. Do not strip scenario-set research on load.

---

## Picker UI (P0) — compact modal, not the tree

### Chrome

Reuse advisors / shared modal shell:

- `.modal` + `.civ2-titlebar` + oak footer buttons  
- 9-slice / bevel when Batch 11 assets wire; CSS bevel fallback OK  
- Body: parchment inset on night-steel (`--chrome-parchment` / parchment-body)  
- Ink text `#14100C` on parchment rows when parchment-ink pass lands; until then existing parchment-on-steel readable contrast

### Layout

```
┌─ Science Advisor ──────────────────────────────── ✕? ─┐
│ Sire, what shall we research?                          │
│ (or) We have discovered Alphabet. What next?           │
├────────────────────────────────────────────────────────┤
│ ▸ Alphabet          20 · ~4 turns                      │
│   Writing, Map Making foundations…                     │
│   Bronze Working    20 · ~4 turns                      │
│   …                                                    │
│   Masonry           …                                  │
│   Pottery           …                                  │
│   Warrior Code      …                                  │
│   (scroll — available advances only)                   │
├────────────────────────────────────────────────────────┤
│  [ Open full tree… ]              [ Begin Research ]   │
└────────────────────────────────────────────────────────┘
```

### Anatomy

| Element | Spec |
|---------|------|
| **Titlebar** | “Science Advisor” or “Choose Research” (Epoch voice). Prefer Science Advisor to match Advisors card. |
| **Lead line** | First ask: *“Sire, what shall we research?”* · After discovery: *“We have discovered {Name}. What next?”* |
| **List** | Scrollable rows of **`availableTechs(civ)` only** (starting set: Alphabet, Bronze Working, Masonry, Pottery, Warrior Code, …). No locked nodes. |
| **Row** | **Name** · **cost** · **~turns** at current beaker income · one-line unlock blurb (from tech `desc` / unlock summary, ~60 chars). |
| **Selection** | Click row → selected state. Double-click row = Begin Research. |
| **Primary** | Oak deep-link style **“Begin Research”** — enabled only when a row is selected; sets `civ.researching`, resets progress if needed, dismisses picker. |
| **Secondary** | Text/link **“Open full tree…”** → existing `showTech`. Picker remains the gate: either keep picker open under/after tree, or treat tree “Research this” as confirming the pick and dismissing both. Beakers must not apply until a confirmed target exists. |
| **Dismiss** | **Cannot dismiss without a pick** while available techs exist. Esc / ✕: no-op or toast *“You must choose an advance.”* No Cancel that leaves null. (If zero available — don’t show picker.) |

### Visual states

| State | Treatment |
|-------|-----------|
| **Available row** | Parchment on steel card, `--bevel-section` |
| **Selected row** | Blue `--accent` ring (same as tech-tree selected) — **not** gold yet |
| **Confirmed researching** | Gold / brass-hi only on HUD + tree **after** Begin Research |
| **Never** | Neon green fills for selected/current |

---

## Full tree stays (deep Research)

`showTech` remains:

- Pan/zoom tech tree, edges, era layout  
- Sci / Lux / Tax rates  
- Detail pane + “Research this” / “Currently researching”  
- Voluntary browse anytime via HUD science / Advisors Open Tech  

**Relationship:** Picker = **interrupt** when null. Tree = **voluntary** + post-choice browsing. Do not replace the tree with the list; do not force the full tree as the first-city interrupt (too heavy).

If player opens tree from picker and clicks “Research this” on an available node → set researching, close tree + picker (one confirmation path).

---

## HUD / Advisors / End Turn

- HUD science well: show researching name + ETA when set; when null show **“No research”** (warn tone / gold urgency pip OK).  
- Science Advisor card: keep warn when `!researching`; deep link should open **picker** (not only tree) when null.  
- End Turn with null + available techs: open picker (or block with same modal) — do not soft-lock beakers forever without asking.

---

## Implementation notes (Game Dev)

### Touchpoints

| Area | File / symbol | Change |
|------|---------------|--------|
| Init | `game.ts` `blankCiv` | `researching: null` |
| Ensure | `tech.ts` `ensureResearching` | Player: clear invalid only; AI/autoPick opt-in |
| Advance | `tech.ts` `advanceResearch` | On done: leave null for human; no `avail[0]` |
| AI | `ai.ts` | Keep auto-pick (unchanged intent) |
| Found city | `game.ts` `foundCity` + `app.ts` after player found | If first player city + null → `showSciencePicker()` |
| UI modal | `app.ts` (new `showSciencePicker`) + `style.css` | Compact list modal; blocking dismiss |
| Tree bridge | `showTech` “Research this” | Also dismisses pending picker / satisfies gate |
| Advisors | `advisors.ts` / Advisors Open Tech | Null → picker |
| Scenarios | Tiny Duel init | May keep explicit researching; picker only if null |

### Turns estimate

Reuse existing beaker / ETA helpers used by HUD / `showTech` (same formula as Current: Mysticism (~N turns)). Don’t invent a second math path.

### Blurbs

Prefer existing tech `desc` or a short unlock string already used in pedia/tree detail. Truncate; no new lore pass required for P0.

### testids

- `data-testid="science-picker"` modal root  
- `data-testid="science-pick-{techId}"` rows  
- `data-testid="science-begin"` primary  
- `data-testid="science-open-tree"` secondary  

---

## Acceptance

1. **Fresh game:** found first city → Science Advisor picker appears; researching was null (no silent Alphabet).  
2. **Begin Research** → HUD shows chosen tech; gold researching treatment only after confirm.  
3. **Completing a tech** → researching left null → picker with “We have discovered X…”; no silent next tech.  
4. **Cannot** dismiss picker via Esc/✕ while available techs exist without choosing.  
5. **End Turn / Advisors** while null → player is asked (picker) or HUD clearly “No research” and End Turn surfaces picker — no endless silent beaker waste without prompt.  
6. **AI** still picks automatically.  
7. **Tiny Duel:** if scenario sets researching, no forced picker; combat testing unbroken.  
8. **Full tree** still opens, pans, rates work; “Research this” can confirm pick.  
9. **Palette:** parchment/oak/brass; selected blue `--accent`; no neon green; no Civ chrome copies.  

### Art re-audit shots

- First-city picker (starting available list)  
- Post-discovery picker (lead line with discovered name)  
- Tree still works (select + Research this / rates)  
- HUD “No research” vs active researching  

---

## Out of scope (this batch)

- Redesigning the full tech tree layout / TECH-CLIP (separate punchlist R-01)  
- New advisor portrait busts  
- Changing tech costs / starting available set  
- Auto-recommend “best” tech for human  

---

## Suggested ship order

1. Anti-auto-pick (`blankCiv` null + `ensureResearching` / `advanceResearch` human rules)  
2. `showSciencePicker` blocking list + Begin Research  
3. Wire first-city + post-discovery + Advisors/End Turn surfaces  
4. Tree “Research this” dismisses picker gate  
5. Art re-audit shots  

*Art Director · 2026-09-16 PT · implementation-ready for Game Dev.*
