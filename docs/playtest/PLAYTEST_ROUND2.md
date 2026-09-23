# Epoch II — Playtest Round 2 (integrated build, mostly on a phone)

**Build:** detached worktree `/tmp/epoch-wt-playtest2` @ `6bf5b92` (the Merge great/rules2 commit), `vite build` + `vite preview` on port 4211.
**How it was played:** Playwright Chromium (headless) with persistent pages.
- **Main game:** iPhone 390×844, `hasTouch`/`isMobile`, DPR 3. Every action was a real `touchscreen.tap`. Pans, pinch-free drags and long-presses used CDP touch events.
- **Settings:** Small map, 3 opponents, Prince. I played the Romans from **T1 to T254 (1750 AD)**.
- **Second game:** Medium map, 5 opponents, Prince, Greeks, played from **T1 to T155** in portrait. I also checked the landscape layout (844×390) in this game.
- **Third game:** Desktop 1280×800 with mouse and keyboard, T1 to T27.
- **Routine turns:** a small autoplayer handled them, and it acted only through the UI: it tapped Next Unit and the action-bar buttons, did Goto by tapping tiles, answered pickers by tapping rows, bought items from the city sheet, and did upgrades through the stack picker. `window.__epochApp` / `__epochGame` were used only to **read** state (for example, to decide where a settler should go) and to take measurements.
- **Console:** `console.error`/`warning` and `pageerror` were captured for the whole session across all three games. **There were zero console errors and zero page errors in about 440 played turns.**

Screenshots are in `docs/playtest/shots/` (36 JPEGs, q70, CSS-pixel scale).

---

## TOP-15 PRIORITIZED FIX LIST (good → GREAT)

| # | Sev | Fix | Why it matters |
|---|-----|-----|----------------|
| 1 | **P1** | **Report AI attacks on the player.** Put "Persian Catapult destroyed your Spearman — 6 units lost in the stack at (22,9)" in the turn report, with a map pin, and replay the combat card for AI attacks. | At T110 a Persian catapult wiped my 6-unit army. **The turn report and the combat feedback said nothing.** The log line "Catapult defeated Spearman!" names no nation, so `showTurnReport` filters it out (it keeps only combat that names me or my cities). This is the single worst "what just happened?" moment in the game. |
| 2 | **P1** | **Make combat multi-round, as in Civ II:** damage = firepower per round, 10 HP ⇒ about 10 rounds. Right now `ROUND_DAMAGE = 10` and ancient units have 10 HP, so every fight is **one coin flip**. | Odds equal the raw per-round p (a Catapult at 83% vs an Elephant lost; the winner took −0 HP). At T112 **all 74 units in the world were at full HP.** No wounded winners means healing, barracks, veterans and HP bars barely matter, and the "strength" feel of Civ II is gone. |
| 3 | **P1** | **Phone action bar still hides buttons.** With 6 actions (for example a Settler inside a city: Open City / Skip / Goto / Join / Build / More), `btn-sheet-more` (x284, w50) sits **under** Next Unit (x292, w92). Tapping "More" selects another unit. | The first-round issue "action bar hid buttons" is **not fully fixed**. It reproduced 6+ times in the game (shots 01, 32). Wrap to a second row, or fold extra actions into More. |
| 4 | **P1** | **Let the player select units inside their own cities.** A tap on your own city always opens the city sheet, so fortified or sentried units in a city are unreachable except through an undiscoverable long-press. The long-press popup also opens under the finger, and in emulation lifting the finger clicked row 1. | Moving 5 units out of a city took **25 taps** (long-press → row → Goto → tile → Go, per unit). Add a "Units here" strip to the city sheet and a "Move stack / Select all" command in the stack picker. |
| 5 | **P1** | **The small-map world goes dormant.** In 254 turns: 0 AI-vs-AI wars, 0 naval invasions (`diplo.stats.invasionsLaunched = 0`, `shipsBuilt = 1`), 0 tribute demands and 3 tech trades. The only war was the one I started. | All 3 small-map leaders rolled "Measured" and the peace lasted 120+ turns. The medium map (Tokugawa, Genghis) was the opposite: 5 wars, three of my cities captured by T112, a tribute demand and an alliance offer. **Guarantee at least one aggressive or opportunistic rival per game, and let AIs fight each other.** |
| 6 | **P1** | **City names repeat after 8 cities.** Each civ has only 8 names in `CITY_NAMES` (wrapped with `idx % names.length`). | In the medium game I had **two Athens, two Spartas and two Corinths**. "Athens has fallen to the Japanese!" was ambiguous. AI empires with 12 or more cities hit this too. Ship 25–40 names per civ, then use "New X". |
| 7 | **P1** | **Pollution and global warming arrive about 150 years early.** AI cities had Factory + Power Plant by 1700 AD. At 1750 AD, **167 of 768 tiles (22%) were polluted**, "Climate stress" events began in 1595 AD, and cities across the map starved (Pisae 10→4, Warwick 8→5). | Tech pace outruns the calendar (Transport and Destroyer at 1550 AD). Late-game pacing feels broken, and the AI never cleans its pollution. Slow research after Gunpowder, raise the pollution thresholds, and have the AI build Engineers to clean. |
| 8 | **P1** | **The tech tree on phones.** In portrait the detail pane covers the lower ~55% of the tree, and nodes behind it can't be tapped (the tap lands on the pane). In **landscape the tree canvas is entirely hidden** (shot 24), and the goal button sits below the pane's fold. | The tech goal is a core loop, and choosing one on a phone takes 4–8 taps and drags. Use a collapsible bottom sheet for details, show the path inline, and put a sticky "Set goal" button. |
| 9 | P2 | **Explain the odds.** The attack preview is truncated on the phone ("40% to win vs Archer — de…"), and it gives no modifier breakdown. | "ATK 8 → DEF 20.3" came from Archer 2 × Fortified 1.5 × Walls 3 × Hills 1.5 × Veteran 1.5. Players need to see *why*, for example "Walls ×3 — bring Artillery / Howitzer". |
| 10 | P2 | **Fix wonder-race messages and penalties.** The production picker lead says "*Pompeii finished Beacon of the Straits*" when Pompeii **lost** the race (T137, T148: 4 cities at once). Losing a race to **your own** city costs half the shields, with no warning that another of your cities is already building that wonder. | Civ II lets you switch between wonders without penalty and marks "(building in Rome)". Mark it, block duplicates, or move the shields for free. |
| 11 | P2 | **Goto keeps breaking.** Goto stops whenever any enemy is "sighted", including the static garrison of the city that is the Goto's own target. The preview promised "1 turn · then attack Caesarea", but the unit stopped after 1 tile. A distant barbarian trireme also stopped a transport. Sentried units next to an enemy city wake every turn (4 log lines per turn). | Only interrupt a Goto for *new, mobile* threats within 1–2 tiles, never for the target itself. |
| 12 | P2 | **Naval UX.** Tapping your own transport's tile selects the transport instead of boarding it; boarding works only through Goto. Units in port don't board a departing ship. **Unload** drops one unit per tap and picks the tile itself. | The amphibious landing worked (T221, next to Susa) but took about 30 taps. Add "Board" when a transport is adjacent or in port, "Unload all" with a tile choice, and auto-board sentried units in port as Civ II does. |
| 13 | P2 | **Civ II capture and diplomacy rules are missing.** A captured city loses no population, pays no plunder gold and yields no tech. Learning Monarchy brings no "Start revolution?" prompt. Rush-buying is disabled during anarchy. The diplomacy list says "Peace" while the audience says "Treaty: No treaty" (and `diplo.treaties = {}`). Attitude "Icy (−13)" has no reasons. | These small rules carry Civ II's texture. Each one is cheap to add. |
| 14 | P2 | **Readability.** Civ colours collide: Chinese `#d94a4a` vs Japanese `#e05070`, and English `#c0c0d8` vs Russian `#e8e8e8`, whose white-dashed borders looked the same on the small map. City labels overlap when zoomed out. The Domestic Advisor's "Pollution tiles: 9" counts the whole world, not your empire. The city list doesn't flag stagnant cities (Neapolis stayed size 1–2 at +0 food for 150 turns). | Assign distinct colours at game setup, cull or shrink labels by zoom, and add "Stagnant / Starving / Disorder" chips to the city list. |
| 15 | P2 | **Early-game pacing.** At T50 (1550 BC) all 5 of my cities were **size 1** and the AI capitals were size 2–3. At T75 the biggest city was size 3. | The "tedious early game" complaint is only partly fixed. Huts and trades help, but the long wait between settlers still drags. Consider +1 food on the city centre under Despotism (Civ II gets this through auto-irrigation), a smaller size-1 food box, or cheaper settlers before T50. |

---

## 1. First-round issues: status

| First-round issue | Status | Evidence |
|---|---|---|
| **P0: Taps on foreign cities did nothing** | ✅ **Fixed** | A tap on a foreign city with a unit selected shows an odds preview with **Declare war / Attack** (shots 11, 22). With the city emptied, a tap shows "**100% Capture Caesarea**" and captures it (shot 10). Goto to a foreign city previews "then attack Persepolis" (shot 09). |
| **P0: Goto that ended by boarding a ship crashed End Turn** | ✅ **Fixed** | A Cannon and two Catapults used Goto onto a Transport (T220). The ship then used Goto across the sea and I unloaded. Many End Turns followed with no crash, and no `pageerror` all session. |
| Action bar hid buttons | ⚠️ **Partly fixed** | Build and More sheets exist and most units fit. With 6 primary actions, More is rendered **under** Next Unit (shots 01, 32). |
| No cause explanations | ✅ **Mostly fixed** | "Why this mood?" breakdown (shot 18), "Rome must grow to size 2 before completing Settler", "Celebration: 1 more happy needed", foresight ⚠ lines in the turn report, and a clear combat card for *your* attacks (shot 12). **Still missing:** causes for AI attacks (fix #1), odds modifiers (#9) and attitude reasons (#13). |
| Lifeless AI | ⚠️ **Map-dependent** | Small map, 3 "Measured" AIs: quiet, with no AI-initiated war in 254 turns. It did counter-attack hard when I attacked: it wiped my stack and took Caesarea. Medium map: very alive (see §5). |
| Tedious early game | ⚠️ **Improved, still slow** | See fix #15 and §5. |

---

## 2. Bugs and stuck states (full list)

| Sev | Issue | Repro | Viewport | Expected | Actual | Shot |
|---|---|---|---|---|---|---|
| P1 | AI attack on your stack is silent | End a turn with your stack next to an armed AI city at war (T109→110). | any | Turn report says "Persian Catapult destroyed 6 of your units at (22,9)". | Report: "Ravenna built Marketplace." only. Log: "Catapult defeated Spearman! / 6 units destroyed in the stack." with no nationality. | — |
| P1 | One-round combat | Any fight with 10-HP units. | any | About 10 rounds; winners are often damaged. | 1 round; winner at full HP; odds = p. | 12 |
| P1 | "More" hidden under Next Unit | Select a Settler inside a city (6 actions). | 390×844 | All actions reachable. | More at x284–334 is under Next Unit at x292–384; a tap cycles units. | 01, 32 |
| P1 | Can't select units in your own city by tap | Tap your city that has units. | phone and desktop | Unit list or cycling. | City sheet opens. Only a long-press (not taught; the coach says "tile info") gives a stack picker. | 13 |
| P1 | Duplicate city names | Found a 9th city. | any | New unique name. | "Athens", "Sparta" and "Corinth" repeated (medium game). | 25 |
| P1 | Landscape tech tree unusable | Open Research in 844×390. | landscape | Tree visible. | Only the rate bar and detail pane are visible, with no canvas. | 24 |
| P1 | Portrait tech tree: pane covers nodes | Tap a node in the lower half of the tree. | 390×844 | The node is selected. | The tap hits the detail pane, so you must drag the tree up. The goal button is below the pane's fold. | 19, 03 |
| P2 | Wrong "finished" text after losing a wonder race | Build the same wonder in 2+ cities. | any | "Pompeii lost the race for Beacon…" | Picker lead: "Pompeii finished Beacon of the Straits. What shall we build next?" | — |
| P2 | Half the shields lost when your own city wins a wonder | Same as above. | any | Civ II: switching wonder → wonder is free; warn about the duplicate. | "Production idle (half the shields lost)". | — |
| P2 | Goto aborted by the target's garrison | Goto a foreign city 2+ tiles away. | any | "…then attack" happens. | "Goto Horseman stopped: Persian Catapult sighted at (21,14)" (the target itself). | 09 |
| P2 | Odds text truncated, no modifiers | Tap an enemy city on the phone. | 390 | Full sentence plus breakdown. | "40% to win vs Archer — de…" | 11 |
| P2 | Board by tap selects the ship | Unit next to your transport at sea; tap the ship tile. | any | Unit boards. | Transport gets selected. Goto works. | — |
| P2 | Diplomacy wording mismatch | Diplomacy list vs audience. | any | Same state. | List: "Peace". Audience: "Treaty: No treaty". | 06 |
| P2 | Research resets to none when you acquire the tech you were researching | Trade for Writing while researching it (T50). | any | Carry beakers to the next goal step. | Picker pops, research = null. | — |
| P2 | No revolution prompt when a government tech is learned | Learn Monarchy (T~20). | any | "Start a revolution?" | Nothing. You have to find Government in the drawer. | — |
| P2 | Stagnant cities not flagged | Neapolis at +0 food for 150 turns. | any | "Stagnant" chip in the city list and turn report. | Only "capped" (aqueduct) is shown. | 17, 18 |
| P3 | Autosave slots not sorted | Save/Load after several turns. | any | Newest first. | Autosave 1 = T50, 2 = T48, 3 = T49. | 07 |
| P3 | Domestic Advisor "Pollution tiles: 9" is global | T151. | any | Your tiles. | All 9 were Russian or unowned. | 16 |
| P3 | Game log capped at 100 entries | Open the full log at T200. | any | Searchable history. | Only the last ~5 turns. | — |
| P3 | Pedia list says "HP 2" and detail says "Hit points 20" | Pedia → Units → Settler. | any | One unit scale. | Mixed scales. | 20 |
| P3 | "Tap…" wording on desktop | City grid hint and Goto preview. | 1280 | "Click". | "Tap a tile…", "tap again to go". | 35 |
| P3 | City-lost modal is a full-screen, mostly empty sheet | Lose a city. | 390 | Compact card with the cause. | Large empty sheet, no attacker or unit info. | 14 |
| P3 | Quit says "unsaved progress lost" although it autosaves every turn | Options → Quit. | any | "Last autosave: T251". | Scary wording. Continue restored T251 correctly. | 28 |
| P3 | Stale toast | After pillaging at T102, the toast showed "Saved to Slot 1" from T50. | 390 | — | Old toast text. | — |
| P3 | Initial vision only about 1 tile around the start | T1. | any | Civ II: radius 2 around the city. | 3×3 to 4×4 revealed. | 02 |

**Stuck states:** none in the game itself. Two "stuck" results came from my own autoplayer: it kept re-selecting a fortified unit, where Next Unit handled it correctly. No softlocks, no blocked End Turn, no error overlays.

---

## 3. Mobile friction (taps)

The autoplayer made the choices a player would and counted every tap, drag and long-press.

| Window | Taps / turn (avg) | What they were |
|---|---|---|
| T44–T50 (5 cities, ~13 units) | **15.5** | Settler Goto (Goto → tile → Go = 3), 1–2 production pickers (tab + row + Begin = 2–3 each), buy round, End Turn, closing the turn report. |
| T151–T176 (8 cities) | **10.9** | About 2 production pickers per turn, caravan Goto + Help Wonder, buying, End Turn. |
| T222–T251 (8 cities, 26 units) | **10.0** | Pickers, buying, upgrades (4 taps each: long-press → row → Upgrade → Confirm). |

A lean human turn at T50 is about **6–10 taps**, and at T150 about **10–12**.

**Biggest multipliers:**
- **The production picker is modal and fires for every completed item.** At T148, 5 cities popped a picker in one turn, costing 15 taps. Suggestions: "repeat last", auto-pick from the queue, a governor, or a batched "3 cities need orders" sheet.
- **Moving units out of cities:** 5 taps per unit (fix #4).
- **Buying:** open city → scroll to production → Buy = 3+ taps plus a scroll, because production is below the fold of the city sheet (shots 30, 31). Put a Buy button in the production picker and in the city list.
- **Upgrades need two taps** (Upgrade → "Confirm 25g?"). That's fine, but there's no "Upgrade all of this type" (Civ II with Leonardo does it for free).
- **Transport operations:** about 30 taps for one 3-unit landing (fix #12).
- **Tech goal:** 4–8 taps plus drags, and blocked in landscape (fix #8).

**What works well on the phone:** the Goto preview + Go confirm (shot 02), the two-tap attack with an odds banner, capture by tap, the confirm step for government changes (shot 05), the Upgrade confirm, the turn report with ⚠ foresight lines, and the save/load sheet.

---

## 4. Missing Civ II depth and feel

- **Combat:** one-round resolution (fix #2). Walls ×3 plus Hills plus Veteran makes a walled city with an **Archer** defender (DEF 20.3) nearly immune to Cannons (ATK 8). That's technically Civ II maths, but with one-round coin flips it feels random. In Civ II, Artillery and Howitzers answer walls; say so in the odds breakdown.
- **Capture:** no −1 size, no plunder, no tech steal.
- **Wonder switching:** penalized, where Civ II makes it free (fix #10).
- **Government:** no revolution prompt when a government tech is learned. Rush-buy is blocked during anarchy. Anarchy is a fixed 3 turns (Civ II uses random 1–4 plus the Statue of Zeus/Liberty effects). The **Senate forcing a cease-fire** (T243) did fire and felt authentic.
- **Units:** gold upgrades aren't Civ II (only Leonardo upgrades there). They're convenient, but Leonardo's Workshop then loses value.
- **Naval:** no auto-boarding in port; unload is one unit per tap.
- **Map:** Small is 32×24 and Medium 48×36; Civ II is roughly 40×50 and 50×80. The small world felt claustrophobic: 4 civs in 768 tiles, and the Russians settled 3 tiles from my capital.
- **Score:** `pop×10 + cities×20 + wonders×50 + techs×5` misses Civ II's happy/content citizen weighting and pollution penalty.
- **Good additions that do feel like Civ II:** We Love the Leader Day, caravans helping wonders (Help Wonder button, +shields), Coinage, the switch penalty between categories (−50%), the Senate, stack kills, pillage, fortify bonuses, walls, and specials.

---

## 5. Pacing, balance and AI, as experienced

**Small map (Romans, 3 AIs: English, Persians, Russians — all "Measured"):**

| Turn | Year | State |
|---|---|---|
| T1–T24 | | Monarchy by T20 through hut techs and trades, which is fast. Only 3 cities. |
| T50 | 1550 BC | 5 cities, all size 1. AI capitals size 2–3. Scores roughly level. |
| T75 | 650 BC | 8 cities, max size 3. |
| T88 | | Pyramids (Terraces of Toil). I lost the Hanging Gardens race to York. |
| T102 | 21 AD | I declared war on Persia. Walled Persepolis repelled everything. |
| T110 | | The AI Catapult wiped my 6-unit stack, silently (fix #1). |
| T118 | | **Persia captured Caesarea** and sacked 4 buildings. |
| T120 | | I retook it by tap. |
| T122 | | Persia offered a cease-fire. |
| T151 | 1000 AD | I led 870 / 820 / 805 / 515. Calendar on track with Civ II. |
| T212 | 1550 AD | Transport and Destroyer available. AI cities already had Factory + Power Plant. |
| T221 | | Amphibious landing next to Susa; assault failed against walls. |
| T243 | | The Senate forced a cease-fire. |
| T251 | 1750 AD | 22% of tiles polluted, desertification, starvation everywhere. Final score lead 1280 vs 1105. |

The small world **only reacted to me.** No AI started a war, AIs never fought each other, there were no invasions, and no demands.

**Medium map (Greeks, 5 AIs):**
- T72: Tokugawa declared war, with a sharp speech (shot 26).
- T92: Barbarians took Pharsalos.
- T95: Japan took **Athens, my capital**.
- T106: Japan took Eretria.
- T109: Genghis demanded 20 gold in tribute; I refused.
- T112: Japan took Delphi.
- T115: Xerxes proposed an alliance against the Mongols; I accepted.
- T119: England declared war.
- T121: The Mongols took Sparta.
- T126–T140: cease-fires, then peace with Japan.
- T145: Barbarians took Delphi (II).

**This world feels alive and dangerous, arguably too punishing on Prince for an unguided player.** The gap between the two maps comes from personality rolls and AI density; see fix #5.

**Balance notes:**
- Tribute demands are tiny (20 gold).
- AI garrisons stayed Archers into 1600 AD in Persia, which lagged in tech.
- The AI English used Freight to rush wonders — good.
- Research outpaces the calendar from the Renaissance on, which drives the pollution collapse (fix #7).

---

## 6. Information design

**Strong:**
- The city sheet's yield ledger (food produced vs eaten, shields with ETA, trade split).
- The "Why this mood?" breakdown.
- The celebration hint.
- The government comparison cards (shot 05).
- The Advisors: Overview, Cities (sortable), Military (counts, upkeep, wounded) (shots 16, 17).
- The turn report with a jump-to arrow.
- The Space Race screen explains its requirements before it opens (shot 21).
- Leader audiences show treaty, attitude, military comparison, "their word" and treasury (shot 06).

**Weak:**
- AI-caused events have no subject ("Catapult defeated Spearman!").
- No odds breakdown.
- Attitude numbers have no reasons.
- World and empire stats are mixed (pollution).
- Stagnation isn't flagged.
- Duplicate city names.
- Colour collisions (shot 34).
- Label overlap when zoomed out (shot 27).
- Production is below the fold of the phone city sheet (shot 31).
- The log is capped at 100 lines.

---

## 7. Performance

End Turn was measured from the tap to the turn-counter increment, minus the 250 ms tap settle, including AI turns and the UI refresh. Headless Chromium, M-series Mac.

| Game | T≈50 | T≈150 | T≈250 |
|---|---|---|---|
| Small (4 civs) | 150–310 ms | 55–240 ms | **~100 ms** (clean: 108 / 101 / 102) |
| Medium (6 civs + barbarians) | 115–205 ms (T61–64, clean) | **119–146 ms** (T152–154, clean) | — (game reached T155) |

- **End Turn never felt slow.** No turn took over 350 ms, even with three browsers running at once.
- **Panning:** a 1-second finger drag on a DPR-3 canvas (1170×2532 backing store) with headless *software* rendering. Small T251: median frame **33 ms** (~30 fps), p95 133 ms. Medium T152: median **67 ms** (~15 fps), p95 133 ms.
- Absolute numbers will be better on real GPUs. The **2× cost from small to medium** suggests redrawing the whole visible map each frame. Cache the terrain layer per zoom level, or cap the backing store at DPR 2 on phones.
- Continue from the title loaded the T251 autosave in **287 ms**.

---

## 8. Everything exercised (coverage checklist)

- ✅ New game (small and medium, Prince), found city, Explore (warriors and horsemen), Auto work (settler), huts popped (gold and techs by T12).
- ✅ 8 cities on the small map (a 9th would have been named "Rome" again), 10 on the medium map.
- ✅ Tech goal through the tree (Monarchy, Trade, Philosophy… Automobile). Revolution to Monarchy (T24) and Senate (T176) through the confirm flow.
- ✅ Wonders: Terraces of Toil, Oracle, Archive of Ages, Beacon, Rampart, Star Vault, Choir, Drillfield (8 wonders). Caravans helped 8+ times.
- ✅ Build queue (+ enqueue), Buy (many), Coinage.
- ✅ Diplomacy: tech swap (Monarchy→Writing accepted, Seafaring refused), bought a tech for 140 gold, sold one, peace treaty. AI cease-fire offer accepted. Tribute demand refused (medium). Alliance accepted (medium). War declarations received (medium).
- ✅ War: odds preview, declare war through the attack, stack kill (received), capture a city by tap, Goto to a foreign city, pillage, upgrades (Warrior→Pikeman→Musketman, Catapult→Cannon), amphibious landing with a Transport.
- ✅ Advisors (Overview, Cities, Military), tech tree on the phone (portrait and landscape), Space screen, Civilopedia, Save to slots 1 and 2, Load an autosave, Quit → Continue.
- ✅ Landscape 844×390 (map, city, diplomacy, tech) and desktop 1280×800 (keyboard Tab/B, right-click Goto, city screen).
- ❌ Not reached: victory, the space race (it opens with the Epoch Spire and Space Flight; the small game was at Automobile in 1750 AD), nuclear or air units.
