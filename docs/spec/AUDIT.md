# Civ II parity audit — consolidated baseline (2026-09-25)

Four audits covered all 805 spec items (`docs/spec/CIV2_SPEC.md`). Per-group detail and evidence are in `docs/spec/audit/A1..A4.md`; executable checks are in `scripts/audit/` and `e2e/audit-a4.spec.ts`.

| Group | Scope | Items | PASS | PARTIAL | MISSING | BUG | DIVERGENT-OK |
|---|---|---|---|---|---|---|---|
| A1 | Engine core: tech, science, government, happiness, economy, city, pollution, trade | 213 | 119 | 69 | 19 | 3 | 3 |
| A2 | Military: units, combat, movement, orders, nukes, barbarians, espionage | 189 | 90 | 56 | 39 | 2 | 2 |
| A3 | World and endgame: buildings, wonders, map, terrain, improvements, spaceship, victory, setup, AI, diplomacy | 242 | 86 | 101 | 49 | 3 | 3 |
| A4 | UI and presentation: menus, city screen, presentation, map view, advisors, Civilopedia, saves, cheats | 161 | 52 | 40 | 63 | 2 | 4 |
| **Total** | | **805** | **347** | **266** | **170** | **10** | **12** |

Baseline parity: 359 of 805 items (45%) pass or intentionally diverge.

## Build waves

| Wave | Branch | Scope |
|---|---|---|
| 1 | great/build1 | A1 engine core |
| 1 | great/build2 | A2 military, plus keyboard unit movement, allied moves, airbases, airlift, nukes and Manhattan Project |
| 1 | great/build3 | A3 world and endgame, plus score, Hall of Fame, difficulty levels, civs, map sizes, spaceship and diplomacy |
| 2 | great/build4 | A4 UI: menus, hotkeys, reports, city screen, confirmations, Civilopedia, saves, cheats |
| 3 | great/wrap, great/tune | East–west map wrap (MAP-02/10); AI tuning and A3 leftovers |
| 3 | great/moments, great/design1 | Presentation set pieces and the design foundation (`docs/design/DIRECTION.md`) |
| 4 | great/gaps2 | Full re-audit; City View, era sprites, sound and era music, herald, launch/arrival and end animations, editors and cheats, tutorial, instant advice, remaining engine rows |

## Progress after build waves 1–4 (2026-09-25)

Statuses as recorded in `docs/spec/audit/A1..A4.json`. A1's JSON still lists 12 PARTIAL rows whose features later landed in builds 2 and 3; its executable check now passes 200 of 201.

| Group | Items | PASS | PARTIAL | MISSING | BUG | DIVERGENT-OK |
|---|---|---|---|---|---|---|
| A1 | 213 | 198 | 12 | 0 | 0 | 3 |
| A2 | 189 | 187 | 0 | 0 | 0 | 2 |
| A3 | 242 | 186 | 33 | 18 | 2 | 3 |
| A4 | 161 | 123 | 14 | 20 | 0 | 4 |
| **Total** | **805** | **694** | **59** | **38** | **2** | **12** |

Parity: 706 of 805 items (88%) pass or intentionally diverge, up from 359 (45%).

In flight:
- east–west wrap (MAP-02/10)
- AI tuning and A3 leftovers
- the design foundation

Next: presentation set pieces (A4 PRES), HUD and city-screen layout (DIRECTION.md tasks 7–36), and a full re-audit.

## gaps2 re-audit and final builds (2026-09-25)

Every non-PASS row in A1–A4 was re-verified against the code, with evidence, in both the JSON and the Markdown. The executable checks agree with the JSON:
- `scripts/audit/A1.check.ts`: 202/202 pass.
- `scripts/audit/A2.check.ts`: all results match.
- `scripts/audit/A3.check.ts`: 238/238 pass.
- `e2e/audit-a4.spec.ts`: each probe's desk and phone result matches its A4 status.

Many rows had been closed by later waves but were still marked open: builds 1–3, wrap, tune and moments.

**Totals as the JSON recorded them before gaps2:**

| Group | Items | PASS | PARTIAL | MISSING | BUG | DIVERGENT-OK |
|---|---|---|---|---|---|---|
| A1 | 213 | 198 | 12 | 0 | 0 | 3 |
| A2 | 189 | 187 | 0 | 0 | 0 | 2 |
| A3 | 242 | 209 | 23 | 7 | 0 | 3 |
| A4 | 161 | 133 | 13 | 11 | 0 | 4 |
| **Total** | **805** | **727** | **48** | **18** | **0** | **12** |

**True totals at the start of gaps2 (re-audit, before any gaps2 build):**

| Group | Items | PASS | PARTIAL | MISSING | BUG | DIVERGENT-OK |
|---|---|---|---|---|---|---|
| A1 | 213 | 209 | 1 | 0 | 0 | 3 |
| A2 | 189 | 187 | 0 | 0 | 0 | 2 |
| A3 | 242 | 234 | 6 | 0 | 0 | 2 |
| A4 | 161 | 136 | 12 | 9 | 0 | 4 |
| **Total** | **805** | **766** | **19** | **9** | **0** | **11** |

Parity: 777 of 805 (96.5%).

**After gaps2:**

| Group | Items | PASS | PARTIAL | MISSING | BUG | DIVERGENT-OK |
|---|---|---|---|---|---|---|
| A1 | 213 | 210 | 0 | 0 | 0 | 3 |
| A2 | 189 | 187 | 0 | 0 | 0 | 2 |
| A3 | 242 | 239 | 0 | 0 | 0 | 3 |
| A4 | 161 | 154 | 3 | 0 | 0 | 4 |
| **Total** | **805** | **790** | **3** | **0** | **0** | **12** |

Parity: 802 of 805 items (99.6%) pass or intentionally diverge.

**Remaining PARTIAL (all P2 presentation):**
- **ADV-08 and PRES-05:** the advisers and the High Council have no era costumes. This needs five busts × three moods redrawn for each era; the High Council advisers also do not argue.
- **PRES-23:** cities change with era and culture (map sprites and City View), but citizens and advisers do not.

## Era art (great/eraart, 2026-09-25)

The last three PARTIAL rows are closed: advisers in four era costumes (ADV-08), a High Council that argues from game state (PRES-05), and citizens that change with the era (PRES-23). Details are in `docs/spec/audit/A4.md` ("Era art").

| Group | Items | PASS | PARTIAL | MISSING | BUG | DIVERGENT-OK |
|---|---|---|---|---|---|---|
| A1 | 213 | 210 | 0 | 0 | 0 | 3 |
| A2 | 189 | 187 | 0 | 0 | 0 | 2 |
| A3 | 242 | 239 | 0 | 0 | 0 | 3 |
| A4 | 161 | 157 | 0 | 0 | 0 | 4 |
| **Total** | **805** | **793** | **0** | **0** | **0** | **12** |

Parity: 805 of 805 items (100%) pass or intentionally diverge.
