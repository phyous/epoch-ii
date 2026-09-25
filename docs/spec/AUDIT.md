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
| 3 | (planned) | East–west map wrap (MAP-02/10) |
| 3 | (planned) | Presentation set pieces and visual direction (`docs/design/DIRECTION.md`) |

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
