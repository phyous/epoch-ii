# Civilization II: complete feature specification

Reference spec for the Epoch II parity audit. Scope: Civ II (1996) plus the Multiplayer Gold / Fantastic Worlds-era base rules. Scenario-only content and multiplayer networking are out of scope.

Sources: civilization.fandom.com (MediaWiki API: Civ2 pages and `Module:Data/Civ2/*` data tables) plus analyst knowledge of the game. Rules are summarised in our own words. **(?)** marks facts that are uncertain or where sources disagree; verify these before treating a mismatch as a bug.

Machine-readable twin: `docs/spec/civ2_spec.json` (items, tables, Civ II to Epoch II mapping, unmapped lists).

**Priorities:** P0 = core loop / defines Civ II; P1 = important depth; P2 = flavour / polish; P3 = obscure, cheat or editor.

**Item format:** `ID` title (Epoch: name) [priority] (?): rule. *Accept:* testable acceptance line. For content items (units, buildings, wonders, advances, governments) the Epoch name is the in-game equivalent from `src/game/types.ts`. For mechanics it is only a hint: the Epoch II field or module that appears to implement the rule (for example `shieldCat`, `raptureGrow`). It does not confirm parity; the audit must verify it. No Epoch entry means nothing was identified, not that the feature is missing.

## Summary: items per system and priority

| Prefix | System | P0 | P1 | P2 | P3 | Total |
|---|---|---|---|---|---|---|
| MAP | Map, world generation & calendar | 7 | 13 | 4 | 2 | 26 |
| GEN | New game, options, difficulty & civs | 7 | 5 | 15 | 1 | 28 |
| TER | Terrain, rivers & specials | 9 | 3 | 2 | 1 | 15 |
| TIMP | Terrain improvements & settler work | 5 | 11 | 1 | 0 | 17 |
| CITY | Cities: founding, growth, production, capture | 20 | 14 | 4 | 1 | 39 |
| HAP | Happiness, disorder & We Love the King Day | 14 | 4 | 2 | 0 | 20 |
| ECON | Trade, taxes, corruption & upkeep | 7 | 6 | 0 | 0 | 13 |
| SCI | Science & research rules | 4 | 7 | 1 | 3 | 15 |
| TECH | Advances (tech tree entries) | 1 | 89 | 0 | 0 | 90 |
| BLD | City improvements | 17 | 26 | 0 | 0 | 43 |
| WON | Wonders of the World | 6 | 31 | 0 | 0 | 37 |
| UNIT | Unit rules | 8 | 15 | 1 | 1 | 25 |
| UT | Unit types | 12 | 37 | 3 | 0 | 52 |
| MOVE | Movement, ZOC, transport, air & goto | 7 | 4 | 4 | 0 | 15 |
| CBT | Combat | 9 | 11 | 3 | 1 | 24 |
| NUKE | Nuclear weapons, SDI & meltdown | 0 | 7 | 2 | 0 | 9 |
| ORD | Unit orders & hotkeys | 16 | 11 | 3 | 0 | 30 |
| GOV | Governments, revolution & senate | 9 | 5 | 1 | 0 | 15 |
| DIP | Diplomacy & reputation | 8 | 13 | 5 | 3 | 29 |
| AI | AI behaviour, personalities & attitudes | 1 | 9 | 1 | 1 | 12 |
| ESP | Espionage (Diplomat & Spy) | 6 | 6 | 6 | 2 | 20 |
| TRD | Trade routes, caravans & commodities | 3 | 4 | 2 | 1 | 10 |
| BAR | Barbarians & villages | 3 | 5 | 2 | 4 | 14 |
| POL | Pollution & global warming | 2 | 5 | 4 | 0 | 11 |
| SPC | Spaceship | 7 | 3 | 4 | 1 | 15 |
| VIC | Victory, score & Hall of Fame | 7 | 9 | 3 | 1 | 20 |
| UI | Menus & hotkeys | 10 | 20 | 15 | 6 | 51 |
| ADV | Advisors & world reports | 0 | 3 | 10 | 1 | 14 |
| CSC | City screen | 8 | 6 | 9 | 1 | 24 |
| MV | Map view & status window | 5 | 8 | 1 | 1 | 15 |
| PED | Civilopedia | 0 | 4 | 4 | 0 | 8 |
| PRES | Presentation: intro, throne room, council, movies, sound | 0 | 5 | 18 | 2 | 25 |
| SAVE | Save / load / autosave | 2 | 2 | 1 | 1 | 6 |
| CHT | Cheat menu & editors | 0 | 0 | 0 | 18 | 18 |
| **All** |  | 220 | 401 | 131 | 53 | 805 |

Uncertain items (flagged (?)): 131.

## The defining experience: 20 things a Civ II veteran would miss first

1. Isometric map with civ-coloured unit shields, order letters and health bars (MV-01, UNIT-11)
2. Hit points and firepower combat (Phalanx no longer beats a Battleship) (CBT-01, CBT-02)
3. Full 51-unit roster incl. Fanatics, Nuclear Msl, AEGIS, Stealth, Partisans (UT-*)
4. All 28 wonders with their exact Civ II effects (Magellan, Eiffel, Bach, KRC, Manhattan, UN included) (WON-*)
5. 89-advance tech tree with Civ II prerequisites and Future Tech (TECH-*)
6. Seven governments with rate caps, martial law, war weariness, senate, Democracy collapse (GOV-*)
7. We Love the King Day celebrations and rapture growth (HAP-14, HAP-15)
8. 21-tile fat-cross city screen with clickable tiles, specialists, Happy panel, Buy/Change (CSC-*)
9. Six difficulty levels up to Deity, with content base 6..1 (GEN-02, GEN-03)
10. Caravans: trade routes with commodities and help-build-wonder (TRD-*)
11. Diplomats/Spies: embassy, steal tech, sabotage, incite revolt, bribe, poison, suitcase nuke (ESP-*)
12. Diplomacy meetings with leader portraits, tribute demands, cease-fire/peace/alliance and reputation (DIP-*)
13. Advisors F1-F6 and world reports F7-F12 (Wonders, Top 5 Cities, Score, Demographics, Spaceships) (UI, ADV)
14. High Council live-action advisers and Wonder movies (PRES-05, PRES-06)
15. Throne Room rewards (PRES-03)
16. Pollution, global warming, nuclear fallout and SDI (POL-*, NUKE-*)
17. Spaceship race with structurals/components/modules and Apollo Program (SPC-*)
18. Settlers/Engineers terraforming: irrigation, mines, roads, railroads, farmland, transform, fortress, airbase (TIMP-*)
19. Civilopedia with stats and flavour text for everything (PED-*)
20. Score, Civilization Rating, retirement at 2020 AD and Hall of Fame (VIC-*)

## Civ II to Epoch II name mapping

Built from `src/game/types.ts`. "-" means no Epoch II equivalent was identified. "Diff" compares numbers (A/D/M, cost, HP/FP, prerequisites) against Civ II.

### Governments

| Civ II | Epoch II |
|---|---|
| Anarchy | Anarchy |
| Despotism | Autocracy |
| Monarchy | Monarchy |
| Communism | Collective |
| Fundamentalism | Creed |
| Republic | Senate |
| Democracy | Commonwealth |

### Unmapped Civ II content (no Epoch II equivalent found)

- **Units:** Fanatics, Nuclear Msl
- **Improvements:** Hydro Plant, Nuclear Plant, SDI Defense, Solar Plant, Superhighways, Supermarket
- **Wonders:** Magellan's Expedition, Eiffel Tower, Manhattan Project, United Nations, King Richard's Crusade (only loose analogue: Ironworks), J. S. Bach's Cathedral (only loose analogue: Sun Temple)
- **Advances:** none
- **Governments:** none
- **Civilizations:** Carthaginians, Sioux
- **Difficulty:** Emperor, Deity
- **Specials:** Shield (grassland)

### Epoch II content with no Civ II counterpart

- **Units:** Legion, Tank
- **Improvements:** Gene Clinic, Atomics Lab
- **Wonders:** Crossroads Bazaar, Verdant Accord
- **Advances:** none

## Reference tables

### Units

HP shown x10 (as in play). Range = air turns of fuel. Hold = cargo slots. Epoch column: A/D/M, cost, HP, FP, prerequisite.

| Unit | Dom | A | D | M | HP | FP | Cost | Rng | Hold | Requires | Obsolete by | Upgrades to | Notes | Epoch II | Epoch stats | Diff |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| AEGIS Cruiser | S | 8 | 8 | 5 | 30 | 2 | 100 |  |  | Rocketry | - | - | x5 defence vs air and missiles; sees 2. | Shield Cruiser | 8/8/5 c100 hp30 fp2 req Rocketry | same |
| Alpine Troops | G | 5 | 5 | 1 | 20 | 1 | 50 |  |  | Tactics | - | - | All terrain as road. | Alpine Troops | 5/5/1 c50 hp20 fp1 req Tactics | same |
| Archers | G | 3 | 2 | 1 | 10 | 1 | 30 |  |  | Warrior Code | Gunpowder | Musketeers |  | Archer | 3/2/1 c20 hp10 fp1 req Warrior Code | cost |
| Armor | G | 10 | 5 | 3 | 30 | 1 | 80 |  |  | Mobile Warfare | - | - |  | Armor | 12/6/3 c90 hp30 fp1 req Mobile Warfare | A/D/M,cost |
| Artillery | G | 10 | 1 | 1 | 20 | 2 | 50 |  |  | Machine Tools | Robotics | Howitzer |  | Artillery | 10/1/1 c50 hp20 fp2 req Machine Tools | same |
| Battleship | S | 12 | 12 | 4 | 40 | 2 | 160 |  |  | Automobile | - | - | Sees 2. | Battleship | 12/12/4 c140 hp40 fp2 req Automobile | cost |
| Bomber | A | 12 | 1 | 8 | 20 | 2 | 120 | 2 |  | Advanced Flight | Stealth | - | Range 2 turns; cannot be attacked except by fighters; sees 2. | Bomber | 12/1/8 c120 hp20 fp2 req Flight | prereq |
| Cannon | G | 8 | 1 | 1 | 20 | 1 | 40 |  |  | Metallurgy | Machine Tools | Artillery |  | Cannon | 8/1/1 c50 hp20 fp1 req Metallurgy | cost |
| Caravan | G | 0 | 1 | 1 | 10 | 1 | 50 |  |  | Trade | Corporation | Freight | Trade route / help wonder; ignores ZOC. | Caravan | 0/1/1 c40 hp10 fp1 req Trade | cost |
| Caravel | S | 2 | 1 | 3 | 10 | 1 | 40 |  | 3 | Navigation | Magnetism | Galleon | Carries 3. | Caravel | 2/1/3 c40 hp10 fp1 req Navigation | same |
| Carrier | S | 1 | 9 | 5 | 40 | 2 | 160 |  |  | Advanced Flight | - | - | Carries 8 air units. | Carrier | 1/9/5 c160 hp40 fp2 req Advanced Flight | same |
| Catapult | G | 6 | 1 | 1 | 10 | 1 | 40 |  |  | Mathematics | Metallurgy | Cannon |  | Catapult | 6/1/1 c40 hp10 fp1 req Mathematics | same |
| Cavalry | G | 8 | 3 | 2 | 20 | 1 | 60 |  |  | Tactics | Mobile Warfare | - | Mounted. | Cavalry | 8/3/2 c60 hp20 fp1 req Tactics | same |
| Chariot | G | 3 | 1 | 2 | 10 | 1 | 30 |  |  | Wheel | Polytheism | Elephant | Mounted. | Chariot | 3/1/2 c30 hp10 fp1 req The Wheel | same |
| Cruise Msl | A | 18 | 0 | 12 | 10 | 3 | 60 | 1 |  | Rocketry | - | - | One-shot; range 1 turn. | Cruise Missile | 18/0/10 c60 hp10 fp3 req Rocketry | A/D/M |
| Cruiser | S | 6 | 6 | 5 | 30 | 2 | 80 |  |  | Steel | Rocketry | AEGIS Cruiser | Sees 2; detects subs. | Cruiser | 6/6/5 c80 hp30 fp2 req Steel | same |
| Crusaders | G | 5 | 1 | 2 | 10 | 1 | 40 |  |  | Monotheism | Leadership | Dragoons | Mounted. | Crusader | 5/1/2 c40 hp10 fp1 req Monotheism | same |
| Destroyer | S | 4 | 4 | 6 | 30 | 1 | 60 |  |  | Electricity | - | - | Sees 2; detects submarines. | Destroyer | 4/4/8 c60 hp30 fp1 req Electricity | A/D/M |
| Diplomat (?) | G | 0 | 1 | 2 | 10 | 1 | 30 |  |  | Writing | Espionage | Spy | Espionage missions (consumed); ignores ZOC. (?) wiki data says 0; original rules believed D1 | Envoy | 0/1/2 c30 hp10 fp1 req Writing | same |
| Dragoons | G | 5 | 2 | 2 | 20 | 1 | 50 |  |  | Leadership | Tactics | Cavalry | Mounted. | Dragoons | 5/1/2 c50 hp20 fp1 req Leadership | A/D/M |
| Elephant | G | 4 | 1 | 2 | 10 | 1 | 40 |  |  | Polytheism | Monotheism | Crusaders | Mounted. | War Elephant | 4/1/1 c40 hp10 fp1 req Polytheism | A/D/M |
| Engineers | G | 0 | 2 | 2 | 20 | 1 | 40 |  |  | Explosives | - | - | Settler abilities at double speed; can Transform terrain. | Engineers | 0/2/2 c40 hp20 fp1 req Explosives | same |
| Explorer | G | 0 | 1 | 1 | 10 | 1 | 30 |  |  | Seafaring | Guerrilla Warfare | - | All terrain as road; ignores ZOC. | Explorer | 0/1/1 c30 hp10 fp1 req Seafaring | same |
| Fanatics | G | 4 | 4 | 1 | 20 | 1 | 20 |  |  | Fundamentalism | - | - | Buildable only under Fundamentalism; no shield upkeep there. | - |  | MISSING |
| Fighter | A | 4 | 3 | 10 | 20 | 2 | 60 | 1 |  | Flight | Stealth | - | Range 1 turn; can attack air units; sees 2. | Fighter | 4/3/6 c60 hp20 fp2 req Flight | A/D/M |
| Freight | G | 0 | 1 | 2 | 10 | 1 | 50 |  |  | Corporation | - | - | As Caravan, 50% more trade revenue. | Freight | 0/1/2 c50 hp10 fp1 req Industrialization | prereq |
| Frigate | S | 4 | 2 | 4 | 20 | 1 | 50 |  | 2 | Magnetism | Electricity | - | Carries 2. | Frigate | 4/2/4 c50 hp20 fp1 req Magnetism | same |
| Galleon | S | 0 | 2 | 4 | 20 | 1 | 40 |  | 4 | Magnetism | Industrialization | Transport | Carries 4. | Galleon | 0/2/4 c40 hp20 fp1 req Magnetism | same |
| Helicopter | A | 10 | 3 | 6 | 20 | 2 | 100 |  |  | Combined Arms | - | - | Can stay aloft but loses HP each turn outside a city; anyone can attack it; sees 2; detects subs. | Helicopter | 10/3/6 c100 hp20 fp2 req Combined Arms | same |
| Horsemen | G | 2 | 1 | 2 | 10 | 1 | 20 |  |  | Horseback Riding | Chivalry | Knights | Mounted. | Horseman | 2/1/2 c20 hp10 fp1 req Horseback Riding | same |
| Howitzer | G | 12 | 2 | 2 | 30 | 2 | 70 |  |  | Robotics | - | - | Ignores City Walls. | Howitzer | 12/2/2 c70 hp30 fp2 req Robotics | same |
| Ironclad | S | 4 | 4 | 4 | 30 | 1 | 60 |  |  | Steam Engine | Electricity | Destroyer |  | Ironclad | 4/4/4 c60 hp30 fp1 req Steam Engine | same |
| Knights | G | 4 | 2 | 2 | 10 | 1 | 40 |  |  | Chivalry | Leadership | Dragoons | Mounted. | Knight | 4/2/2 c40 hp10 fp1 req Chivalry | same |
| Legion | G | 4 | 2 | 1 | 10 | 1 | 40 |  |  | Iron Working | Gunpowder | Musketeers |  | Swordsman | 4/2/1 c40 hp10 fp1 req Iron Working | same |
| Marines | G | 8 | 5 | 1 | 20 | 1 | 60 |  |  | Amphibious Warfare | - | - | May attack from a ship. | Landing Corps | 8/5/1 c60 hp20 fp1 req Amphibious Warfare | same |
| Mech. Inf | G | 6 | 6 | 3 | 30 | 1 | 50 |  |  | Labor Union | - | - |  | Mech. Infantry | 6/6/3 c50 hp30 fp1 req Labor Union | same |
| Musketeers | G | 3 | 3 | 1 | 20 | 1 | 30 |  |  | Gunpowder | Conscription | Riflemen |  | Musketman | 3/3/1 c40 hp20 fp1 req Gunpowder | cost |
| Nuclear Msl | A | 99 | 0 | 16 | 10 | 1 | 160 | 1 |  | Rocketry | - | - | One-shot nuke; requires Manhattan Project somewhere; range 1 turn. | - |  | MISSING |
| Paratroopers | G | 6 | 4 | 1 | 20 | 1 | 60 |  |  | Combined Arms | - | - | Paradrop up to 10 tiles from a city/airbase. | Paratroopers | 6/4/1 c60 hp20 fp1 req Combined Arms | same |
| Partisans | G | 4 | 4 | 1 | 20 | 1 | 50 |  |  | Guerrilla Warfare | - | - | Ignores ZOC; all terrain as road; spawn when a qualifying city is captured. | Partisan | 4/4/1 c50 hp20 fp1 req Guerrilla Warfare | same |
| Phalanx | G | 1 | 2 | 1 | 10 | 1 | 20 |  |  | Bronze Working | Feudalism | Pikemen |  | Spearman | 1/2/1 c20 hp10 fp1 req Bronze Working | same |
| Pikemen | G | 1 | 2 | 1 | 10 | 1 | 20 |  |  | Feudalism | Gunpowder | Musketeers | x2 defence vs mounted units. | Pikeman | 1/2/1 c20 hp10 fp1 req Feudalism | same |
| Riflemen | G | 5 | 4 | 1 | 20 | 1 | 40 |  |  | Conscription | - | - |  | Rifleman | 5/4/1 c50 hp20 fp1 req Conscription | cost |
| Settlers (?) | G | 0 | 1 | 1 | 20 | 1 | 30 |  |  | - | Explosives | Engineers | Founds cities, joins cities, terraforms, cleans pollution; costs 1 pop; eats 1-2 food. (?) wiki data says 40; rules.txt memory says 30 | Settler | 0/1/1 c30 hp20 fp1 req - | same |
| Spy | G | 0 | 0 | 3 | 10 | 1 | 30 |  |  | Espionage | - | - | Advanced missions, may survive; ignores ZOC; sees 2. | Agent | 0/1/3 c60 hp10 fp1 req Espionage | A/D/M,cost |
| Stlth Bmbr | A | 14 | 5 | 12 | 20 | 2 | 160 | 2 |  | Stealth | - | - | Range 2. | Stealth Bomber | 18/5/10 c160 hp20 fp2 req Stealth | A/D/M |
| Stlth Ftr | A | 8 | 4 | 14 | 20 | 2 | 80 | 1 |  | Stealth | - | - | Range 1; attacks air. | Stealth Fighter | 8/4/8 c80 hp20 fp2 req Stealth | A/D/M |
| Submarine | S | 10 | 2 | 3 | 30 | 2 | 60 |  |  | Combustion | - | - | Invisible to most; carries 8 missiles; attacks ships only. | Submarine | 12/2/3 c60 hp30 fp2 req Combustion | A/D/M |
| Transport | S | 0 | 3 | 5 | 30 | 1 | 50 |  | 8 | Industrialization | - | - | Carries 8. | Transport | 0/3/5 c50 hp30 fp1 req Industrialization | same |
| Trireme | S | 1 | 1 | 3 | 10 | 1 | 40 |  | 2 | Map Making | Navigation | Caravel | Carries 2; must end turn next to land or may be lost (human only). | Trireme | 1/1/3 c40 hp10 fp1 req Map Making | same |
| Warriors | G | 1 | 1 | 1 | 10 | 1 | 10 |  |  | - | Feudalism | Pikemen |  | Warrior | 1/1/1 c10 hp10 fp1 req - | same |
| Barbarian Leader (?) | G | 0 | 0 | 1 | 10 | 1 | 0 |  |  | - | - | - | Barbarian-only; captured alone for ransom. (?) stats approximate | barbarian leader flag | Explorer stats | n/a |

### City improvements

| Improvement | Cost | Upkeep | Requires | Needs | Effect | Notes | Epoch II | Epoch stats | Diff |
|---|---|---|---|---|---|---|---|---|---|
| Airport | 160 | 3 | Radio | - | Air units built here are veteran; air units staying a full turn are fully repaired; enables airlift (one unit per turn). |  | Airport | c120 up2 req Flight; Build/rebase air units | cost,upkeep,prereq |
| Aqueduct | 80 | 2 | Construction | - | Lets the city grow past size 8. |  | Aqueduct | c80 up2 req Construction; City may grow past 8 | same |
| Bank | 120 | 3 | Banking | Marketplace | +50% tax and luxury (stacks with Marketplace). |  | Bank | c90 up2 req Banking; +50% gold | cost,upkeep |
| Barracks | 40 | 1 | - | - | Ground units built here are veteran; ground units resting a turn are fully repaired. |  | Barracks | c18 up1 req -; New units start veteran (land units); units here fully heal each turn | cost |
| Capitalization | N/a | N/a | Corporation | - | Converts all shield output to gold each turn. | Not a building: shields become gold each turn. | Coinage | c0 up0 req -; Converts the city's shields into gold every turn (never completes) | cost,upkeep,prereq |
| Cathedral | 120 | 3 | Monotheism | - | 3 unhappy become content (+1 after Theology, -1 after Communism). |  | Cathedral | c100 up2 req Theology; -3 unhappy | cost,upkeep,prereq |
| City Walls | 80 | 0 | Masonry | - | Triples defence vs land attacks (not Howitzer); city loses no population when a defender dies. |  | Walls | c40 up1 req Masonry; Triples defense vs land attacks; no stack loss | cost,upkeep |
| Coastal Fortress | 80 | 1 | Metallurgy | - | Doubles defence vs ship attacks; stops ship bombardment advantage. | Coastal only. | Coastal Battery | c60 up1 req Metallurgy; Doubles defense vs ships | cost |
| Colosseum | 100 | 4 | Construction | - | 3 unhappy become content (4 after Electronics). |  | Colosseum | c70 up2 req Construction; -2 unhappy | cost,upkeep |
| Courthouse | 80 | 1 | Code of Laws | - | Halves corruption/waste; makes the city costlier to incite; +1 happy under Democracy. |  | Courthouse | c60 up1 req Code of Laws; Halves corruption | cost |
| Factory | 200 | 4 | Industrialization | - | +50% shields; adds pollution. |  | Factory | c120 up3 req Industrialization; +50% shields | cost,upkeep |
| Granary | 60 | 1 | Pottery | - | City keeps half its food box after growing; buffers famine. |  | Granary | c40 up1 req Pottery; Keeps 50% of stored food when the city grows | cost |
| Harbor | 60 | 1 | Seafaring | - | +1 food on worked ocean tiles. | Coastal only. | Harbor | c60 up1 req Seafaring; +1 food on worked ocean tiles | same |
| Hydro Plant | 240 | 4 | Electronics | Factory | Adds 50% to Factory/Mfg Plant output; halves factory pollution; no meltdown risk. |  | - |  | MISSING |
| Library | 80 | 1 | Writing | - | +50% science. |  | Library | c50 up1 req Writing; +50% science | cost |
| Manufacturing Plant | 320 | 6 | Robotics | Factory | Another +50% shields (on top of Factory); more pollution. |  | Manufacturing Plant | c220 up4 req Robotics; +25% shields (needs Factory) | cost,upkeep |
| Marketplace | 80 | 1 | Currency | - | +50% tax and luxury. |  | Marketplace | c50 up1 req Currency; +50% gold | cost |
| Mass Transit | 160 | 4 | Mass Production | - | Removes pollution caused by population. |  | Mass Transit | c120 up2 req Mass Production; No pollution from population | cost,upkeep |
| Nuclear Plant | 160 | 2 | Nuclear Power | Factory | As Hydro Plant but meltdown risk in disorder until Fusion Power. |  | - |  | MISSING |
| Offshore Platform | 160 | 3 | Miniaturization | - | +1 shield on worked ocean tiles. | Coastal only. | Offshore Platform | c120 up3 req Miniaturization; +1 shield on worked ocean tiles | cost |
| Palace | 100 | 0 | Masonry | - | Marks the capital; no corruption there; corruption elsewhere scales with distance to it. | Free in first city; only one; building it elsewhere moves the capital. | Palace | c100 up0 req -; Capital; +1 science; +2 free shields; reduces corruption | prereq |
| Police Station | 60 | 2 | Communism | - | Each unit abroad causes 1 less unhappy (Republic/Democracy). | Also -1 unhappy per unit abroad (Republic/Democracy). | Police Station | c70 up1 req Communism; Unit unrest −1 (Senate) / −2 (Commonwealth); −2 unhappy under Collective | cost,upkeep |
| Port Facility | 80 | 3 | Amphibious Warfare | - | Ships built here are veteran; ships resting a turn fully repaired. | Coastal only. | Port Facility | c60 up1 req Map Making; Coastal: build ships faster | cost,upkeep,prereq |
| Power Plant | 160 | 4 | Refining | Factory | Adds 50% to Factory/Mfg Plant output (pollutes). |  | Power Plant | c100 up2 req Electronics; +50% factory shields; pollution | cost,upkeep,prereq |
| Recycling Center | 200 | 2 | Recycling | - | Cuts production pollution to one third. |  | Recycling Center | c80 up1 req Recycling; Cuts city pollution | cost,upkeep |
| Research Lab | 160 | 3 | Computers | University | Another +50% science (with Library and University). |  | Research Lab | c120 up3 req Computers; +50% science (needs University) | cost |
| SAM Missile Battery | 100 | 2 | Rocketry | - | Doubles defence vs air and missiles (not nukes). |  | Flak Battery | c70 up2 req Rocketry; Doubles defense vs air | cost |
| SDI Defense | 200 | 4 | Laser | - | Blocks nuclear attacks within 3 tiles; doubles defence vs missiles. |  | - |  | MISSING |
| SS Component | 160 | 0 | Plastics | - | Spaceship propulsion part: thrust or fuel (built in pairs). | Thrust or fuel; needs Apollo. Max 16. | Drive Component | c160 up0 req Plastics; Spaceship drive: each pair cuts travel time | same |
| SS Module | 320 | 0 | Superconductor | - | Spaceship habitation, life support or solar panel. | Habitation / life support / solar; needs Apollo. Max 12. | Habitat Module | c320 up0 req Superconductor; Spaceship habitat / life support: raises success chance | same |
| SS Structural | 80 | 0 | Space Flight | - | Spaceship frame that connects other parts. | Needs Apollo Program built by any civ. Max 39. | Space Truss | c80 up0 req Space Flight; Spaceship frame: 2 per drive component, 3 per habitat module | same |
| Sewer System | 120 | 2 | Sanitation | Aqueduct | Lets the city grow past size 16 (see note). | Growth cap: needed beyond size 16 in original rules (wiki page says 12). | Sewer System | c100 up2 req Sanitation; City may grow past 12 | cost |
| Solar Plant | 320 | 4 | Environmentalism | Factory | Adds 50% to Factory/Mfg Plant output with no factory pollution; lowers global warming risk. |  | - |  | MISSING |
| Stock Exchange | 160 | 4 | Economics | Bank | Another +50% tax and luxury (with Marketplace and Bank). |  | Stock Exchange | c120 up3 req The Corporation; +50% gold (needs Bank) | cost,upkeep,prereq |
| Superhighways | 200 | 5 | Automobile | - | +50% trade on tiles with roads/railroads (not farmland) and better trade route income. | +50% trade on road/rail tiles (not farmland); raises trade route revenue. | - |  | MISSING |
| Supermarket | 80 | 3 | Refrigeration | - | Farmland tiles give +50% food. | Farmland +50% food; city tile counts as farmland. | - |  | MISSING |
| Temple | 40 | 1 | Ceremonial Burial | - | 1 unhappy becomes content (2 after Mysticism); Oracle doubles it. | 1 content (+1 with Mysticism); doubled by Oracle. | Temple | c30 up1 req Ceremonial Burial; -1 unhappy | cost |
| University | 160 | 3 | University | Library | Another +50% science (with Library). |  | University | c100 up2 req University; +50% science | cost,upkeep |

### Wonders of the World

| Wonder | Era | Cost | Requires | Obsolete | Scope | Effect | Epoch II | Epoch stats / note |
|---|---|---|---|---|---|---|---|---|
| Pyramids | Ancient | 200 | Masonry | - | civ (granary reading) / city (+25% reading) | (?) Wiki data: acts as a Granary in every city. Original manual text: +25% shields in its city. | Terraces of Toil | Epoch uses +25% shields (original Civ II manual text); wiki data says Granary in every city; c220 req Masonry obs -; Wonder: +25% shields in host city |
| Hanging Gardens | Ancient | 200 | Pottery | Railroad | civ | +1 content in every city (+3 in its own city, per wiki). | Sky Gardens | Epoch: +1 content all cities; Civ II: +1 all, +3 in host city (wiki); c200 req Pottery obs Railroad; Wonder: +1 content in all your cities (+1 happy in host city) |
| Colossus | Ancient | 200 | Bronze Working | Flight | city | +1 trade on every tile already producing trade in its city. | Colossus of Dawn | c200 req Bronze Working obs -; Wonder: +1 trade on ocean tiles worked by your cities |
| Lighthouse | Ancient | 200 | Map Making | Magnetism | civ | Triremes safe at sea; new ships veteran; +1 move for ships. | Beacon of the Straits | c200 req Map Making obs Magnetism; Wonder: Triremes sail open ocean; new ships veteran; +1 move for ships |
| Great Library | Ancient | 300 | Literacy | Electricity | civ | Gives any advance already known by two or more other civs. | Archive of Ages | c250 req Literacy obs -; Wonder: +1 science in all cities; learn any tech known by 2+ civs you have met |
| Oracle | Ancient | 300 | Mysticism | Theology | civ | Doubles the effect of Temples in all your cities. | Oracle of Epochs | Epoch: +2 happy in all cities, no obsolescence; Civ II: doubles Temples, obsolete with Theology; c200 req Mysticism obs -; Wonder: +2 happy in all your cities |
| Great Wall | Ancient | 300 | Masonry | Metallurgy | civ | Acts as City Walls in all your cities; doubles defence vs barbarians; AI more inclined to peace. | Rampart of Ages | c260 req Construction obs Metallurgy; Wonder: acts as Walls in all your cities; ×2 defense vs barbarians |
| Sun Tzu's War Academy | Renaissance | 300 | Feudalism | Mobile Warfare | civ | New ground units veteran; ground units that win combat become veteran. | Drillfield of the Strategist | c280 req Feudalism obs Mobile Warfare; Wonder: new land units are veterans in all your cities |
| King Richard's Crusade | Renaissance | 300 | Engineering | Industrialization | city | +1 shield on every worked tile of its city. | Ironworks | loose analogue only (Epoch Ironworks: Industrialization, +50% shields); c280 req Industrialization obs -; Wonder: +50% shields in host city |
| Marco Polo's Embassy | Renaissance | 200 | Trade | Communism | civ | Embassy with every civ. | Caravanserai of Envoys | c240 req Trade obs Communism; Wonder: embassy with every civilization |
| Michelangelo's Chapel | Renaissance | 400 | Monotheism | - | civ | Counts as a Cathedral in every city. | Choir of Vaults | c360 req Monotheism obs -; Wonder: counts as a Cathedral in every city |
| Copernicus' Observatory | Renaissance | 300 | Astronomy | - | city | +50% science in its city. | Star Vault | c280 req Astronomy obs -; Wonder: +50% science in host city |
| Magellan's Expedition | Renaissance | 400 | Navigation | - | civ | +2 moves for all your ships. | - |  |
| Shakespeare's Theatre | Renaissance | 300 | Medicine | - | city | No unhappy citizens in its city. | Grand Playhouse | c300 req Medicine obs -; Wonder: no unhappy citizens in host city |
| Leonardo's Workshop | Industrial | 400 | Invention | Automobile | civ | Upgrades one obsolete unit per turn to its modern replacement. | Tinker's Workshop | c380 req Invention obs Automobile; Wonder: upgrades one obsolete unit each turn |
| J. S. Bach's Cathedral | Industrial | 400 | Theology | - | continent (manual) / civ (observed) | 2 fewer unhappy in every city (manual says same continent; observed empire-wide). | Sun Temple | loose analogue only (Epoch Sun Temple: Theology, temples calm 2); c220 req Theology obs -; Wonder: temples calm 2 unhappy |
| Isaac Newton's College | Industrial | 400 | Theory of Gravity | - | city | +100% science in its city. | Orrery of Laws | c360 req Theory of Gravity obs -; Wonder: +100% science in host city |
| Adam Smith's Trading Company | Industrial | 400 | Economics | - | civ | Pays upkeep of every building that costs 1 gold. | Counting House of Plenty | c400 req Economics obs -; Wonder: pays the upkeep of every 1-gold building |
| Darwin's Voyage | Industrial | 400 | Railroad | - | once | Grants two immediate advances (research boost). | Voyage of Origins | c420 req Railroad obs -; Wonder: grants two free advances on completion |
| Statue of Liberty | Industrial | 400 | Democracy | - | civ | Choose any government, even unresearched, and change without anarchy. | Hall of Free Assembly | Epoch effect differs (no war weariness; 1-turn revolutions); c400 req Democracy obs -; Wonder: Senate/Commonwealth suffer no war weariness or unrest from units abroad; revolutions last 1 turn |
| Eiffel Tower | Industrial | 300 | Steam Engine | - | civ | (?) Improves how other civs see you: reputation reset and faster forgiveness (AI attitude boost). | - |  |
| Women's Suffrage | Modern | 600 | Industrialization | - | civ | Counts as a Police Station in every city. | Suffrage Monument | c450 req Industrialization obs -; Wonder: counts as a Police Station in every city |
| Hoover Dam | Modern | 600 | Electronics | - | civ (manual: continent) | Counts as a Hydro Plant in every city (manual: same continent). | Great Turbine Dam | c520 req Electronics obs -; Wonder: Power Plant effect in all your cities on its continent (no plant pollution) |
| Manhattan Project | Modern | 600 | Nuclear Fission | - | world | Lets every civ with Rocketry build Nuclear Missiles. | - |  |
| United Nations | Modern | 600 | Communism | - | civ | Embassy with all civs; enemies pressured to accept peace; Democracy senate only 50% binding. | - |  |
| Apollo Program | Modern | 600 | Space Flight | - | world | Reveals all cities/map to everyone; allows all civs with the techs to build spaceship parts. | Epoch Spire | c600 req Space Flight obs -; Wonder: opens the space race for every civ with Space Flight; you see every city |
| SETI Program | Modern | 600 | Computers | - | civ | Counts as a Research Lab in every city. | Listening Array | c560 req Computers obs -; Wonder: +50% science in all your cities |
| Cure for Cancer | Modern | 600 | Genetic Engineering | - | civ | +1 happy (content to happy) in every city of the owner. | Panacea Institute | c560 req Genetic Engineering obs -; Wonder: +1 happy citizen in all your cities |

### Advances

AI = AI priority value; Civ = civilised(+)/militaristic(-) modifier (both from rules data).

| Advance | Era | Cat | Requires | Enables | Obsoletes | AI | Civ | Epoch II | Epoch requires | Diff |
|---|---|---|---|---|---|---|---|---|---|---|
| Advanced Flight | Modern | Applied | Machine Tools + Radio | Bomber; Carrier | - | 4 | -2 | Advanced Flight | Machine Tools + Radio | same |
| Alphabet | Ancient | Academic | - |  | - | 5 | 1 | Alphabet | - | same |
| Amphibious Warfare | Modern | Military | Navigation + Tactics | Marines; Port Facility | - | 3 | -2 | Amphibious Warfare | Navigation + Tactics | same |
| Astronomy | Renaissance | Academic | Mathematics + Mysticism | Copernicus' Observatory | - | 4 | 1 | Astronomy | Mathematics + Mysticism | same |
| Atomic Theory | Industrial Revolution | Academic | Physics + Theory of Gravity |  | - | 4 | -1 | Atomic Theory | Physics + Theory of Gravity | same |
| Automobile | Modern | Applied | Combustion + Steel | Battleship; Superhighways | Leonardo's Workshop | 6 | -1 | Automobile | Combustion + Steel | same |
| Banking | Renaissance | Economic | Republic + Trade | Bank | - | 4 | 1 | Banking | Republic + Trade | same |
| Bridge Building | Ancient | Applied | Construction + Iron Working | Allows the construction of Roads on rivers. | - | 4 | 0 | Bridge Building | Construction + Iron Working | same |
| Bronze Working | Ancient | Applied | - | Phalanx; Colossus | - | 6 | -1 | Bronze Working | - | same |
| Ceremonial Burial | Ancient | Social | - | Temple | - | 5 | 0 | Ceremonial Burial | - | same |
| Chemistry | Renaissance | Academic | Medicine + University |  | - | 5 | -1 | Chemistry | Medicine + University | same |
| Chivalry | Renaissance | Military | Feudalism + Horseback Riding | Knights | - | 4 | -2 | Chivalry | Feudalism + Horseback Riding | same |
| Code of Laws | Ancient | Social | Alphabet | Courthouse | - | 4 | 1 | Code of Laws | Alphabet | same |
| Combined Arms | Modern | Military | Advanced Flight + Mobile Warfare | Paratroopers; Helicopter | - | 5 | -1 | Combined Arms | Advanced Flight + Mobile Warfare | same |
| Combustion | Industrial Revolution | Applied | Explosives + Refining | Submarine | - | 5 | -1 | Combustion | Explosives + Refining | same |
| Communism | Industrial Revolution | Social | Industrialization + Philosophy | Communism gov; Police Station; United Nations; Reduces the effect of Cathedral by -1. | Marco Polo's Embassy | 5 | 0 | Communism | Industrialization + Philosophy | same |
| Computers | Modern | Applied | Mass Production + Miniaturization | Research Lab; SETI Program | - | 4 | 1 | Computers | Mass Production + Miniaturization | same |
| Conscription | Industrial Revolution | Military | Democracy + Metallurgy | Riflemen | - | 7 | -1 | Conscription | Democracy + Metallurgy | same |
| Construction | Ancient | Applied | Currency + Masonry | Aqueduct; Colosseum; Allows construction of Forts. | - | 4 | 0 | Construction | Currency + Masonry | same |
| Corporation | Industrial Revolution | Economic | Economics + Industrialization | Freight; Capitalization | - | 4 | 0 | The Corporation | Economics + Industrialization | same |
| Currency | Ancient | Economic | Bronze Working | Marketplace | - | 4 | 1 | Currency | Bronze Working | same |
| Democracy | Industrial Revolution | Social | Banking + Invention | Democracy gov; Statue of Liberty | - | 5 | 1 | Democracy | Banking + Invention | same |
| Economics | Industrial Revolution | Economic | Banking + University | Stock Exchange; Adam Smith's Trading Co. | - | 4 | 1 | Economics | Banking + University | same |
| Electricity | Industrial Revolution | Applied | Magnetism + Metallurgy | Destroyer | Great Library | 4 | 0 | Electricity | Magnetism + Metallurgy | same |
| Electronics | Modern | Applied | Corporation + Electricity | Hydro Plant; Hoover Dam; Improves effect of Colosseum. | - | 4 | 1 | Electronics | Corporation + Electricity | same |
| Engineering | Ancient | Applied | Construction + Wheel | King Richard's Crusade | - | 4 | 0 | Engineering | Construction + Wheel | same |
| Environmentalism | Modern | Social | Recycling + Space Flight | Solar Plant | - | 3 | 1 | Environmentalism | Recycling + Space Flight | same |
| Espionage | Modern | Military | Communism + Democracy | Spy | - | 2 | -1 | Espionage | Communism + Democracy | same |
| Explosives | Industrial Revolution | Applied | Chemistry + Gunpowder | Engineers | - | 5 | 0 | Explosives | Chemistry + Gunpowder | same |
| Feudalism | Ancient | Military | Monarchy + Warrior Code | Pikemen; Sun Tzu's War Academy | - | 4 | -1 | Feudalism | Monarchy + Warrior Code | same |
| Flight | Industrial Revolution | Applied | Combustion + Theory of Gravity | Fighter | Colossus | 4 | -1 | Flight | Combustion + Theory of Gravity | same |
| Fundamentalism | Industrial Revolution | Social | Conscription + Monotheism | Fundamentalism gov; Fanatics | - | 3 | -2 | Fundamentalism | Conscription + Theology | prereq differs |
| Fusion Power | Modern | Academic | Nuclear Power + Superconductor | Eliminates Meltdown risk for Nuclear Plant.;  Space Ship thrust component gains +25% speed boost. | - | 3 | 0 | Fusion Power | Nuclear Power + Superconductor | same |
| Future Technology | Modern | Academic | Fusion Power + Recycling | This advance can be researched repeatedly for 5 Civilization points each time it is researched. | - | 1 | 0 | Future Technology | Fusion Power + Recycling | same |
| Genetic Engineering | Modern | Academic | Corporation + Medicine | Cure for Cancer | - | 3 | 2 | Genetic Engineering | Corporation + Medicine | same |
| Guerrilla Warfare | Modern | Military | Communism + Tactics | Partisans | - | 4 | 1 | Guerrilla Warfare | Communism + Tactics | same |
| Gunpowder | Renaissance | Military | Invention + Iron Working | Musketeers | - | 8 | -2 | Gunpowder | Invention + Iron Working | same |
| Horseback Riding | Ancient | Military | - | Horsemen | - | 4 | -1 | Horseback Riding | - | same |
| Industrialization | Industrial Revolution | Economic | Banking + Railroad | Transport; Factory; Women's Suffrage | King Richard's Crusade | 6 | 0 | Industrialization | Banking + Railroad | same |
| Invention | Renaissance | Applied | Engineering + Literacy | Leonardo's Workshop | - | 6 | 0 | Invention | Engineering + Literacy | same |
| Iron Working | Ancient | Applied | Bronze Working + Warrior Code | Legion | - | 5 | -1 | Iron Working | Bronze Working + Warrior Code | same |
| Labor Union | Modern | Social | Guerrilla Warfare + Mass Production | Mech. Inf. | - | 4 | -1 | Labor Union | Guerrilla Warfare + Mass Production | same |
| Laser | Modern | Academic | Mass Production + Nuclear Power | SDI Defense | - | 4 | 0 | Laser | Mass Production + Nuclear Power | same |
| Leadership | Renaissance | Military | Chivalry + Gunpowder | Dragoons | - | 5 | -1 | Leadership | Chivalry + Gunpowder | same |
| Literacy | Ancient | Academic | Code of Laws + Writing | Great Library | - | 5 | 2 | Literacy | Code of Laws + Writing | same |
| Machine Tools | Industrial Revolution | Applied | Steel + Tactics | Artillery | - | 4 | -2 | Machine Tools | Steel + Tactics | same |
| Magnetism | Renaissance | Academic | Iron Working + Physics | Galleon; Frigate | Lighthouse | 4 | -1 | Magnetism | Iron Working + Physics | same |
| Map Making | Ancient | Economic | Alphabet | Trireme; Lighthouse | - | 6 | -1 | Map Making | Alphabet | same |
| Masonry | Ancient | Applied | - | Palace; City Walls; Pyramids; Great Wall | - | 4 | 1 | Masonry | - | same |
| Mass Production | Modern | Applied | Automobile + Corporation | Mass Transit | - | 5 | 0 | Mass Production | Automobile + Corporation | same |
| Mathematics | Ancient | Academic | Alphabet + Masonry | Catapult | - | 4 | -1 | Mathematics | Alphabet + Masonry | same |
| Medicine | Renaissance | Economic | Philosophy + Trade | Shakespeare's Theatre | - | 4 | 0 | Medicine | Philosophy + Trade | same |
| Metallurgy | Renaissance | Military | Gunpowder + University | Cannon; Coastal Fortress | Great Wall | 6 | -2 | Metallurgy | Gunpowder + University | same |
| Miniaturization | Modern | Applied | Electronics + Machine Tools | Offshore Platform | - | 4 | 1 | Miniaturization | Electronics + Machine Tools | same |
| Mobile Warfare | Modern | Military | Automobile + Tactics | Armor | Sun Tzu's War Academy | 8 | -1 | Mobile Warfare | Automobile + Tactics | same |
| Monarchy | Ancient | Social | Ceremonial Burial + Code of Laws | Monarchy gov | - | 5 | 1 | Monarchy | Ceremonial Burial + Code of Laws | same |
| Monotheism | Renaissance | Social | Philosophy + Polytheism | Crusaders; Cathedral; Michelangelo's Chapel | - | 5 | 1 | Monotheism | Philosophy + Polytheism | same |
| Mysticism | Ancient | Social | Ceremonial Burial | Oracle; Improves the effect of Temples. | - | 4 | 0 | Mysticism | Ceremonial Burial | same |
| Navigation | Renaissance | Economic | Astronomy + Seafaring | Caravel; Magellan's Expedition; The chance of a trireme being lost at sea is reduced. | - | 6 | -1 | Navigation | Astronomy + Seafaring | same |
| Nuclear Fission | Modern | Academic | Atomic Theory + Mass Production | Manhattan Project | - | 6 | -2 | Nuclear Fission | Atomic Theory + Mass Production | same |
| Nuclear Power | Modern | Academic | Electronics + Nuclear Fission | Nuclear Plant; All naval units gain +1 movement. | - | 3 | 0 | Nuclear Power | Electronics + Nuclear Fission | same |
| Philosophy | Renaissance | Social | Literacy + Mysticism | First Civilization to discover this Advance, immediately recieves another free Advance. | - | 6 | 1 | Philosophy | Literacy + Mysticism | same |
| Physics | Renaissance | Academic | Literacy + Navigation |  | - | 4 | -1 | Physics | Literacy + Navigation | same |
| Plastics | Modern | Applied | Refining + Space Flight | SS Component | - | 4 | 1 | Plastics | Refining + Space Flight | same |
| Plumbing | Renaissance | Applied | - |  | - | 4 | 0 | - |  | n/a (unused) |
| Polytheism | Ancient | Social | Ceremonial Burial + Horseback Riding | Elephant | - | 4 | 0 | Polytheism | Ceremonial Burial + Horseback Riding | same |
| Pottery | Ancient | Economic | - | Granary; Hanging Gardens | - | 4 | 1 | Pottery | - | same |
| Radio | Modern | Applied | Electricity + Flight | Airport; Allows the construction of Airbases. | - | 5 | -1 | Radio | Electricity + Flight | same |
| Railroad | Industrial Revolution | Economic | Bridge Building + Steam Engine | Darwin's Voyage; Allows construction of Railroads. | Hanging Gardens | 6 | 0 | Railroad | Bridge Building + Steam Engine | same |
| Recycling | Modern | Social | Democracy + Mass Production | Recycling Center | - | 2 | 1 | Recycling | Democracy + Mass Production | same |
| Refining | Industrial Revolution | Applied | Chemistry + Corporation | Power Plant | - | 4 | 0 | Refining | Chemistry + Corporation | same |
| Refrigeration | Modern | Economic | Electricity + Sanitation | Supermarket; Allows the construction of Farmland. | - | 3 | 1 | Refrigeration | Electricity + Sanitation | same |
| Republic | Ancient | Social | Code of Laws + Literacy | Republic gov | - | 5 | 1 | The Republic | Code of Laws + Literacy | same |
| Robotics | Modern | Military | Computers + Mobile Warfare | Howitzer; Manufacturing Plant | - | 5 | -2 | Robotics | Computers + Mobile Warfare | same |
| Rocketry | Modern | Military | Advanced Flight + Electronics | AEGIS Cruiser; Cruise Msl.; Nuclear Msl.; SAM Missile Battery | - | 6 | -2 | Rocketry | Advanced Flight + Electronics | same |
| Sanitation | Industrial Revolution | Economic | Engineering + Medicine | Sewer System | - | 4 | 2 | Sanitation | Engineering + Medicine | same |
| Seafaring | Ancient | Economic | Map Making + Pottery | Explorer; Harbor; The chance of a trireme being lost at sea is reduced. | - | 4 | 1 | Seafaring | Map Making + Pottery | same |
| Space Flight | Modern | Academic | Computers + Rocketry | SS Structural; Apollo Program | - | 4 | 1 | Space Flight | Computers + Rocketry | same |
| Stealth | Modern | Military | Robotics + Superconductor | Stlth Ftr.; Stlth Bmbr. | - | 3 | -2 | Stealth | Robotics + Superconductor | same |
| Steam Engine | Industrial Revolution | Academic | Invention + Physics | Ironclad; Eiffel Tower | - | 4 | -1 | Steam Engine | Invention + Physics | same |
| Steel | Industrial Revolution | Applied | Electricity + Industrialization | Cruiser | - | 4 | -1 | Steel | Electricity + Industrialization | same |
| Superconductor | Modern | Academic | Laser + Plastics | SS Module | - | 4 | 1 | Superconductor | Laser + Nuclear Power | prereq differs |
| Tactics | Industrial Revolution | Military | Conscription + Leadership | Alpine Troops; Cavalry | - | 6 | -1 | Tactics | Conscription + Leadership | same |
| Theology | Renaissance | Social | Feudalism + Monotheism | J. S. Bach's Cathedral; Improves the effect of Cathedral by +1. | Oracle | 3 | 2 | Theology | Feudalism + Monotheism | same |
| Theory of Gravity | Renaissance | Academic | Astronomy + University | Isaac Newton's College | - | 4 | 0 | Theory of Gravity | Astronomy + University | same |
| Trade | Ancient | Economic | Code of Laws + Currency | Caravan; Marco Polo's Embassy | - | 4 | 2 | Trade | Code of Laws + Currency | same |
| University | Renaissance | Academic | Mathematics + Philosophy | University | - | 5 | 1 | University | Mathematics + Philosophy | same |
| Warrior Code | Ancient | Military | - | Archers | - | 4 | -1 | Warrior Code | - | same |
| Wheel | Ancient | Applied | Horseback Riding | Chariot | - | 4 | -1 | The Wheel | Horseback Riding | same |
| Writing | Ancient | Academic | Alphabet | Diplomat; Library | - | 4 | 2 | Writing | Alphabet | same |

### Governments

| Government | Epoch II | Max rate | Corruption | Free units | Settler food | Martial law | Unhappy from units abroad | Trade bonus | Tile penalty | Celebration | Special |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Anarchy | Anarchy | 60% | Very high (distance) | 3/city (or size) | 1 | 3 x1 | - | - | yes | none | No taxes or science; no upkeep; lasts to next Oedo year |
| Despotism | Autocracy | 60% | High (distance) | 3/city (or size) | 1 | 3 x1 | - | - | yes | penalty lifted | Starting government |
| Monarchy | Monarchy | 70% | Moderate (distance) | 3/city | 1 | 3 x1 | - | - | no | +1 trade on trade tiles |  |
| Communism | Collective | 80% | Low, flat (no distance) | 3/city | 2 | 3 x2 | - | - | no | +1 trade on trade tiles | Veteran spies; no empire-size unhappiness; Cathedrals -1 |
| Fundamentalism | Creed | 80% | Very low | 10/city | 2 | n/a | - | - | no | +1 trade on trade tiles | No unhappiness; tithes; science -50%; Fanatics |
| Republic | Senate | 80% | Low (distance) | 0 | 2 | - | 1 per unit beyond first | +1 on trade tiles | no | rapture growth | Senate ~50% |
| Democracy | Commonwealth | 100% | None/minimal | 0 | 2 | - | 2 per unit | +1 on trade tiles | no | rapture growth | Immune to bribery/incite; senate always; collapse after 2 disorder turns; Courthouse +1 happy |

### Terrain

Food/Shield/Trade base yields; (n) = settler-turns of work. Defence multipliers flagged (?) in TER-03.

| Terrain | F | S | T | Move | Defence | Irrigate | Mine | Transform | Specials (total F/S/T) | Notes | Epoch F/S/T/move/def |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Desert | 0 | 1 | 0 | 1 | x1 | +1 food (5) | +1 shield (5) | Plains | Oasis 3/1/0; Oil 0/4/0 | +1 trade with road | 0/1/0/1/1.0 |
| Forest | 1 | 2 | 0 | 2 | x1.5 | -> Plains (5) | -> Swamp (15) | Grassland | Pheasant 3/2/0; Silk 1/2/3 |  | 1/2/0/2/1.25 |
| Glacier | 0 | 0 | 0 | 2 | x1 | no | +1 shield (15) | Tundra | Ivory 1/1/4; Oil 0/4/0 |  | 0/0/0/2/1.0 |
| Grassland | 2 | 0 | 0 | 1 | x1 | +1 food (5) | -> Forest (15) | Hills | Shield 2/1/0 (special grassland) | +1 trade with road | 2/0/1/1/1.0 |
| Hills | 1 | 0 | 0 | 2 | x2 | +1 food (10) | +3 shields (10) | Plains | Coal 1/2/0; Wine 1/0/4 | city site +defence | 1/1/0/2/1.5 |
| Jungle | 1 | 0 | 0 | 2 | x1.5 | -> Grassland (15) | -> Forest (15) | Plains | Gems 1/0/4; Fruit 4/0/1 |  | 1/0/0/2/1.25 |
| Mountains | 0 | 1 | 0 | 3 | x3 | no | +2 shields (10) [wiki: +1] | Hills | Gold 0/1/6; Iron 0/4/0 |  | 0/1/0/3/2.0 |
| Ocean | 1 | 0 | 2 | 1 | x1 | no | no | no | Fish 3/0/2; Whales 2/2/3 | sea units only | 1/0/2/99/1.0 |
| Plains | 1 | 1 | 0 | 1 | x1 | +1 food (5) | -> Forest (15) | Grassland | Buffalo 1/3/0; Wheat 3/1/0 | +1 trade with road | 1/1/1/1/1.0 |
| Swamp | 1 | 0 | 0 | 2 | x1.5 | -> Grassland (15) | -> Forest (15) | Plains | Peat 1/4/0; Spice 3/0/4 |  | 1/0/0/2/1.25 |
| Tundra | 1 | 0 | 0 | 1 | x1 | +1 food (10) | no | Desert | Game 3/1/0; Furs 2/0/3 |  | 1/0/0/1/1.0 |
| River (feature) | +0 | +0 | +1 | 1/3 along | +50% | water source | - | - | - | Bridge Building for roads | river overlay |

### Specials

| Special | Terrain | Food | Shields | Trade | Epoch II | Epoch bonus |
|---|---|---|---|---|---|---|
| Oasis | Desert | 3 | 1 | 0 | Oasis | 3/0/0 (bonus added to base) |
| Oil | Desert/Glacier | 0 | 4 | 0 | Oil | 0/3/0 (bonus added to base) |
| Pheasant | Forest | 3 | 2 | 0 | Pheasant | 2/0/0 (bonus added to base) |
| Silk | Forest | 1 | 2 | 3 | Silk | 0/0/3 (bonus added to base) |
| Ivory | Glacier | 1 | 1 | 4 | Ivory | 1/1/4 (bonus added to base) |
| Shield (grassland) | Grassland | 2 | 1 | 0 | - |  |
| Coal | Hills | 1 | 2 | 0 | Coal | 0/2/0 (bonus added to base) |
| Wine | Hills | 1 | 0 | 4 | Wine | 0/0/4 (bonus added to base) |
| Gems | Jungle | 1 | 0 | 4 | Gems | 0/0/4 (bonus added to base) |
| Fruit | Jungle | 4 | 0 | 1 | Fruit | 3/0/0 (bonus added to base) |
| Gold | Mountains | 0 | 1 | 6 | Gold | 0/0/6 (bonus added to base) |
| Iron | Mountains | 0 | 4 | 0 | Iron | 0/3/0 (bonus added to base) |
| Fish | Ocean | 3 | 0 | 2 | Fish | 2/0/0 (bonus added to base) |
| Whales | Ocean | 2 | 2 | 3 | Whales | 1/1/1 (bonus added to base) |
| Buffalo | Plains | 1 | 3 | 0 | Bison | 0/2/0 (bonus added to base) |
| Wheat | Plains | 3 | 1 | 0 | Wheat | 2/0/0 (bonus added to base) |
| Peat | Swamp | 1 | 4 | 0 | Peat | 0/4/0 (bonus added to base) |
| Spice | Swamp | 3 | 0 | 4 | Spice | 2/0/4 (bonus added to base) |
| Game | Tundra | 3 | 1 | 0 | Game | 2/0/0 (bonus added to base) |
| Furs | Tundra | 2 | 0 | 3 | Furs | 1/0/3 (bonus added to base) |

Civ II values above are totals for the tile; Epoch II stores bonuses added to the base terrain.

### Difficulty

| Level | Content base | AI cost squeeze | Barbarian strength | Start gold | Turns | In Epoch II |
|---|---|---|---|---|---|---|
| Chieftain | 6 | 0% | x0.25 | 50 | 570 | yes |
| Warlord | 5 | 0% | x0.5 | 0 | 570-520 | yes |
| Prince | 4 | 0% | x0.75 | 0 | 570-470 | yes |
| King | 3 | 0% | x1 | 0 | 520-420 | yes |
| Emperor | 2 | 20% | x1.25 | 0 | 470-420 | no |
| Deity | 1 | 40% | x1.5 | 0 | 420 | no |

### Civilizations

| Colour group | Civ | Leaders (m / f) | In Epoch II |
|---|---|---|---|
| White | Romans | Caesar / Livia | yes (Caesar) |
| White | Russians | Lenin / Catherine the Great | yes (Catherine) |
| White | Celts | Cunobelin / Boadicea | yes (Brennus) |
| Green | Babylonians | Hammurabi / Ishtari | yes (Hammurabi) |
| Green | Zulus | Shaka / Shakala | yes (Shaka) |
| Green | Japanese | Tokugawa / Amaterasu | yes (Tokugawa) |
| Blue | Germans | Frederick / Maria Theresa | yes (Frederick) |
| Blue | French | Louis XIV / Joan of Arc | yes (Napoleon) |
| Blue | Vikings | Canute / Gunnhild | yes (Canute) |
| Yellow | Egyptians | Ramesses / Cleopatra | yes (Cleopatra) |
| Yellow | Aztecs | Montezuma / Nazca | yes (Montezuma) |
| Yellow | Spanish | Philip II / Isabella | yes (Philip II) |
| Cyan | Americans | Abe Lincoln / E. Roosevelt | yes (Lincoln) |
| Cyan | Chinese | Mao Tse Tung / Wu Zhao | yes (Mao) |
| Cyan | Persians | Xerxes / Scheherezade | yes (Xerxes) |
| Orange | Greeks | Alexander / Hippolyta | yes (Alexander) |
| Orange | English | Henry VIII / Elizabeth I | yes (Elizabeth) |
| Orange | Carthaginians | Hannibal / Dido | no |
| Purple | Indians | Mohandas Gandhi / Indira Gandhi | yes (Gandhi) |
| Purple | Mongols | Genghis Khan / Bortei | yes (Genghis Khan) |
| Purple | Sioux | Sitting Bull / Sacajawea | no |

## Feature items by system

### MAP: Map, world generation & calendar (26)

- **MAP-01** Isometric tile map [P0]: The world is a rectangular grid of tiles drawn in isometric (diamond) projection; every tile has one terrain type plus optional river, special, improvements, pollution, village, city and units. *Accept:* Map renders as diamonds; each tile reports terrain/river/special/improvements in tile info.
- **MAP-02** Cylindrical wrap (east-west) [P0]: By default the map wraps horizontally: moving off the east edge re-enters at the west edge. Poles do not wrap. *Accept:* A unit on the easternmost column can step east onto the westernmost column; no north/south wrap.
- **MAP-03** Flat world option [P2]: Custom-rules option 'Flat World' disables east-west wrapping (map edges are hard). *Accept:* With Flat World on, a unit on the east edge cannot move further east.
- **MAP-04** Map sizes [P1]: Preset sizes: Small 40x50 (2,000 tiles), Normal/Medium 50x80 (4,000), Large 75x120 (9,000); Custom allows 1,000-10,000 tiles with each side 20-250. *Accept:* New-game size picker offers Small/Normal/Large/Custom; custom rejects area outside 1,000-10,000.
- **MAP-05** Land mass setting (Epoch: Land Mass) [P1]: Customize World: Land Mass Small / Normal / Large (share of land vs ocean), or Random. *Accept:* Choosing Large yields measurably more land tiles than Small on the same seed.
- **MAP-06** Land form setting (Epoch: Land Form (+ Pangaea option)) [P1]: Customize World: Archipelago (many thin islands) / Varied / Continents (few big landmasses), or Random. *Accept:* Archipelago produces more separate landmasses than Continents.
- **MAP-07** Climate setting (Epoch: Climate) [P1]: Customize World: Arid / Normal / Wet. Wetter worlds have more forest, jungle, swamp and grassland; drier more desert and plains. *Accept:* Wet world has more forest+jungle+swamp than Arid on the same seed.
- **MAP-08** Temperature setting (Epoch: Temperature) [P1]: Customize World: Cool / Temperate / Warm, shifting the width of polar (tundra/glacier) and tropical (jungle/desert) bands. *Accept:* Cool world has more tundra+glacier than Warm.
- **MAP-09** Age setting (Epoch: Age) [P1]: Customize World: 3 / 4 / 5 billion years. Younger worlds cluster like terrain and have more hills and mountains; older worlds are more eroded and mixed. *Accept:* Age 3 map has more hills+mountains than Age 5.
- **MAP-10** Polar rows [P1]: The top and bottom rows of the map are glacier (arctic), with tundra bands near them. *Accept:* Row 0 and last row are glacier on a generated map.
- **MAP-11** River generation [P1]: Rivers are generated flowing from high ground to the ocean and occupy part of a tile (a feature on top of the base terrain), not a whole terrain tile. *Accept:* Generated map contains river tiles connected to the sea.
- **MAP-12** Special resource placement [P1] (?): Specials are seeded in a regular, pseudo-random pattern from a map seed so that they are evenly spread; the seed can be re-rolled in the editor/premade start. *Accept:* Specials appear on every generated map with no large empty regions.
- **MAP-13** Village (goody hut) placement (Epoch: Tribal village (hut)) [P1]: Minor-tribe villages are scattered on land at map creation (not adjacent to starting positions). *Accept:* A new map has villages on land and none on ocean.
- **MAP-14** Start positions [P0]: Each civilization starts at a separate location on land suitable for a city, spaced away from other civs. *Accept:* No two civs start within a few tiles of each other; every start is on non-polar land.
- **MAP-15** Starting units [P0] (?): Each civ normally starts with Settlers (1-2 depending on difficulty/options; more with Accelerated Startup) and possibly an Explorer. *Accept:* Turn 1 player has at least one Settlers unit.
- **MAP-16** Start on premade world [P2]: Main menu 'Start on Premade World' loads a .MP map file; optional randomised start positions and resource/village seed. *Accept:* Loading a saved map starts a game on that exact terrain.
- **MAP-17** Calendar [P0] (?): Game starts 4000 BC. Default (570-turn) calendar: 20 years/turn to 1000 AD, 10 to 1500 AD, 5 to 1750, 2 to 1850, then 1 year/turn to 2020 AD. Shorter games (higher difficulty/larger maps) use larger early steps. *Accept:* Turn 1 shows 4000 BC; year advances by 20 on early turns and by 1 near the end.
- **MAP-18** Game length by difficulty and map size [P1]: Total turns: 570 (Chieftain) down to 420 (Deity); Warlord-Emperor vary 570-420 with map area. *Accept:* A Deity game ends in 2020 AD after 420 turns.
- **MAP-19** Spaceship calendar switch [P3]: Once any spaceship launches, the calendar advances 1 year per turn for the rest of the game. *Accept:* After a launch the year increments by 1 each turn.
- **MAP-20** Oedo years [P2]: Every 4th turn is an 'Oedo year' used for periodic events: barbarian uprisings, end of anarchy periods. *Accept:* Anarchy ends and scheduled barbarian landings occur only on 4-turn boundaries.
- **MAP-21** Turn order [P1]: Civs move in fixed colour order (White, Green, Blue, Yellow, Cyan, Orange, Purple) and Barbarians (Red) last. *Accept:* AI civs act in a deterministic order each turn, barbarians after all others.
- **MAP-22** Turn phases [P0]: Each civ turn: update phase (city growth, production, research, upkeep, repair) then orders phase (move units, diplomacy). Global events (global warming, histories) resolve at start of the year. *Accept:* City production completes before the player gets control of units that turn.
- **MAP-23** Retirement year [P1]: If no victory by the final year (2020 AD) the leader retires and the score is recorded; play may continue without further scoring. *Accept:* At the final turn a retirement/score screen appears and a Hall of Fame entry is created.
- **MAP-24** Straits [P2] (?): Where two land tiles touch diagonally with water on both other corners (or vice versa) land and sea units can both pass through the corner. *Accept:* A ship can sail diagonally between two land tiles touching at a corner.
- **MAP-25** Visibility and exploration [P0]: Unexplored tiles are black. Explored terrain stays visible (last seen state); enemy units are only visible within friendly units' or cities' sight radius (1 tile, 2 for some units and cities). *Accept:* Terrain never re-hides once explored; enemy units disappear when out of sight.
- **MAP-26** Continents/bodies of water numbering [P3] (?): The engine assigns continent and ocean body ids used by continent-limited wonders and AI logic. *Accept:* Tile info can report which landmass a city is on (used for continent-based effects).

### GEN: New game, options, difficulty & civs (28)

- **GEN-01** Main menu [P0]: Main menu: Start a New Game, Start on Premade World, Customize World, Begin Scenario, Load a Game, View Hall of Fame, View Credits. *Accept:* All listed main-menu choices exist and work (scenario may be omitted per scope).
- **GEN-02** Difficulty levels (Epoch: Chieftain/Warlord/Prince/King (no Emperor, Deity)) [P0]: Six levels: Chieftain, Warlord, Prince, King, Emperor, Deity. *Accept:* New game offers exactly six named difficulty levels.
- **GEN-03** Difficulty: content base [P0]: Citizens born content before unhappiness starts: Chieftain 6, Warlord 5, Prince 4, King 3, Emperor 2, Deity 1. *Accept:* A new size-5 city on King has 2 unhappy citizens (before temples/lux).
- **GEN-04** Difficulty: AI production squeeze [P1]: AI production boxes cost 0% less up to King, 20% less on Emperor, 40% less on Deity. *Accept:* AI build costs are smaller only on Emperor/Deity.
- **GEN-05** Difficulty: barbarian strength [P1]: Barbarian attack strength multiplier: x0.25, x0.5, x0.75, x1, x1.25, x1.5 from Chieftain to Deity. *Accept:* Barbarian attack factor scales with difficulty as listed.
- **GEN-06** Difficulty: starting gold [P2]: Chieftain starts with 50 gold; other levels start with 0. *Accept:* Chieftain treasury on turn 1 = 50.
- **GEN-07** Difficulty: research cost [P1] (?): Beakers per advance grow with the number of advances known and are scaled by difficulty (cheaper for the human at low levels; AI gets relative discounts at high levels). *Accept:* Same tech count costs more beakers on Deity than Chieftain.
- **GEN-08** Difficulty: Chieftain handholding [P2] (?): At Chieftain, international incidents do not reduce reputation and advisers/help are most generous. *Accept:* Espionage incident on Chieftain leaves reputation unchanged.
- **GEN-09** Number of civilizations (Epoch: 1-8 civs (opponents up to 7)) [P0]: Choose 3 to 7 civilizations (including the player) in a game; max 7 active at once (one per colour group). *Accept:* Setup allows 3-7 civs; never more than 7 active.
- **GEN-10** Barbarian activity level (Epoch: Off/Sedentary/Restless/Raging) [P0]: Villages Only, Roving Bands, Restless Tribes, Raging Hordes (score -50/-25/0/+25). *Accept:* Setup offers four barbarian levels and each changes score adjustment as listed.
- **GEN-11** Standard vs customised rules [P2]: After barbarians the player picks 'Use Standard Rules' or 'Customize Rules' which opens the options below. *Accept:* Customize Rules exposes the game-rule checkboxes.
- **GEN-12** Option: Simplified Combat [P2]: Custom rule: removes hit points/firepower so combat resolves Civ I-style in one comparison. *Accept:* With Simplified Combat, combat uses no HP/FP rounds.
- **GEN-13** Option: Select Computer Opponents (Epoch: Opponent picker) [P2]: Custom rule: pick which civ appears in each colour slot instead of random. *Accept:* Player can choose specific AI civs.
- **GEN-14** Option: Accelerated Startup [P2] (?): Custom rule: start with extra settlers/cities and advances as if the game began later (choice of start epoch). *Accept:* Accelerated start gives each civ extra settlers and advances.
- **GEN-15** Option: Bloodlust [P2]: Custom rule: no spaceships; the only victory is conquest. *Accept:* With Bloodlust on, spaceship parts cannot be built.
- **GEN-16** Option: Don't Restart Eliminated Players [P2]: By default an eliminated civ may be replaced by a new civ of the same colour group appearing with settlers; this option disables that. *Accept:* With default rules a destroyed AI can reappear as a new civ; with the option on it cannot.
- **GEN-17** Choose gender [P2]: Player picks male or female leader, which changes titles (King/Queen, etc.) and portrait. *Accept:* Gender choice changes the displayed title.
- **GEN-18** Choose tribe (Epoch: 19 civs) [P0]: Pick one of 21 civilizations (three per colour) or create a custom tribe. *Accept:* All 21 civs are selectable.
- **GEN-19** Custom tribe name/leader/titles [P2]: Player may edit tribe name, adjective, leader name and government titles. *Accept:* Custom leader name appears in diplomacy and throne room.
- **GEN-20** City style choice [P2]: Choose city art style: Bronze Age, Classical, Far East, Medieval (later eras share Industrial and Modern styles). *Accept:* City sprites change with chosen style and with era.
- **GEN-21** Game Options dialog [P1] (?): Toggles: Sound effects, Music, Always wait at end of turn, Autosave each turn, Show enemy moves, No pause after enemy moves, Fast piece slide, Instant advice, Tutorial help, Enter key closes city screen, Move units with mouse (MGE), Show/hide cheat menu. *Accept:* Each listed option exists and persists across save/load.
- **GEN-22** Graphic Options dialog [P2]: Toggles: Throne Room, Diplomacy screen (portraits), Animated heralds, High Council, Civilopedia for advances (on discovery), Wonder movies. *Accept:* Turning off Wonder movies skips the wonder video.
- **GEN-23** City Report Options dialog [P1] (?): Toggles for notices: city growth halted, show improvements built, show non-combat units built, show invalid build instructions, announce disorder, announce order restored, announce We Love the King Day, food dangerously low, new pollution, zoom to city instead of popup. *Accept:* Disabling 'announce disorder' suppresses disorder popups.
- **GEN-24** Tutorial help [P2]: Optional contextual help popups explaining concepts the first time they occur. *Accept:* With Tutorial Help on, first city founding shows an explanatory popup.
- **GEN-25** Instant advice [P2]: Optional advice in production and research pickers from Domestic/Military advisers. *Accept:* Change-production list shows adviser recommendations when on.
- **GEN-26** Civilization roster (Epoch: 19 civs (no Carthaginians, Sioux; no colour groups)) [P0]: 21 civs in 7 colour groups: White Romans/Russians/Celts; Green Babylonians/Zulus/Japanese; Blue Germans/French/Vikings; Yellow Egyptians/Aztecs/Spanish; Cyan Americans/Chinese/Persians; Orange Greeks/English/Carthaginians; Purple Indians/Mongols/Sioux. Only one civ per colour per game. *Accept:* Roster contains all 21 and enforces one per colour group.
- **GEN-27** Leaders male and female (Epoch: single leader per civ) [P2]: Each civ has a male and female leader (e.g. Caesar/Livia, Lincoln/E. Roosevelt). *Accept:* Female leader appears when female gender chosen.
- **GEN-28** Government titles by civ [P3]: Titles vary by government, gender and sometimes civ (Pharaoh, Shogun, Czar, Chancellor...). *Accept:* Japanese Monarchy shows 'Shogun'.

### TER: Terrain, rivers & specials (15)

- **TER-01** Terrain types [P0]: Eleven base terrains: Desert, Forest, Glacier, Grassland, Hills, Jungle, Mountains, Ocean, Plains, Swamp, Tundra; plus River as a tile feature. *Accept:* All 11 terrains and rivers exist with the yields in the terrain table.
- **TER-02** Terrain yields [P0]: Base food/shield/trade and move cost per terrain as in the Terrain table. *Accept:* Tile info matches the table for every terrain.
- **TER-03** Terrain defence [P0] (?): Defence multipliers: Hills x2, Mountains x3, Forest/Jungle/Swamp x1.5, others x1; River adds +50%. *Accept:* Identical defenders lose more often on grassland than on hills.
- **TER-04** Movement cost [P0]: Move points to enter: 1 for flat terrain, 2 for forest/hills/jungle/swamp/glacier, 3 for mountains. *Accept:* A 1-move unit spends its whole turn entering a hill; it may always make at least one move if it has full MP.
- **TER-05** River feature (Epoch: river) [P0]: River adds +1 trade and +50% defence, allows irrigation from it, and moving along a river costs 1/3 like a road. Roads on river tiles require Bridge Building. *Accept:* Settlers cannot build a road on a river tile before Bridge Building.
- **TER-06** Grassland shield special [P1] (?): Some grassland (and river-grassland) tiles carry a 'shield' special giving +1 shield (grassland 2/1/0). *Accept:* About 1 in 2 grassland tiles in a checker pattern shows a shield and yields 1 shield.
- **TER-07** Two specials per land terrain [P0]: Each land terrain has two specials; ocean has Fish and Whales. Values in the Specials table. *Accept:* All 20 specials exist and give the listed total yields.
- **TER-08** Ocean [P0]: Ocean 1/0/2, sea units only; Harbour +1 food, Offshore Platform +1 shield. Ocean tiles adjacent to land are the coast. *Accept:* Harbour city ocean tile yields 2 food.
- **TER-09** Deep/shallow ocean [P3]: Civ II draws all ocean as one type (no deep ocean distinction); triremes risk loss when not adjacent to land. *Accept:* No deep-ocean terrain type exists.
- **TER-10** City tile bonus [P0]: The city centre tile is always worked for free, gets an automatic road (railroad after Railroad), automatic irrigation effect if terrain allows (no water source needed), and at least 1 shield. *Accept:* City on grassland produces 2+1(irrig)=3 food and 1 shield on its centre.
- **TER-11** Despotism tile penalty (Epoch: Autocracy tilePenalty) [P0]: Under Despotism and Anarchy any tile yield above 2 in a category is reduced by 1 (unless celebrating). *Accept:* Irrigated wheat plains (4 food) gives 3 under Despotism.
- **TER-12** Pollution on tile [P1] (?): A polluted tile loses 50% of its food, shields and trade until cleaned. *Accept:* Polluted irrigated grassland yields less than when clean.
- **TER-13** Special removed by terraform [P2] (?): Changing terrain type (mine/irrigate conversions or transform) replaces the special with the new terrain's matching special slot. *Accept:* Transforming a Wheat plains to grassland removes Wheat bonus.
- **TER-14** Glacier [P1]: Glacier 0/0/0, move 2, mine +1 (15 turns), transform to Tundra. Specials Ivory, Oil. *Accept:* Glacier tile yields nothing unless mined or special.
- **TER-15** Hills city site [P2] (?): Cities on hills get +50% defence vs land attack in addition to hill terrain bonus (Civ II hill city rule) and are flood-safe. *Accept:* Defender in hill city defends at hills multiplier.

### TIMP: Terrain improvements & settler work (17)

- **TIMP-01** Road [P0]: Settlers/Engineers build roads: movement along road costs 1/3; +1 trade on Desert, Grassland, Plains. Needs Bridge Building on rivers. *Accept:* Unit with 1 MP moves 3 tiles along a road; road on plains adds 1 trade.
- **TIMP-02** Railroad [P0]: Requires Railroad advance and an existing road. Movement along railroad is free (no MP cost); +50% shield yield on the tile (rounded down). *Accept:* Unit moves any distance along connected rail without spending MP; 2-shield tile becomes 3.
- **TIMP-03** Irrigation [P0]: Adds food per terrain table; requires an adjacent water source (ocean, river, or irrigated tile; cities count). Converts some terrains instead (Forest->Plains, Jungle/Swamp->Grassland). *Accept:* Irrigation order refused without adjacent water; irrigated grassland gives 3 food.
- **TIMP-04** Mine [P0]: Adds shields on hills/mountains/desert/glacier; on grassland/plains/jungle/swamp it plants forest; on forest it creates swamp. Mine and irrigation are mutually exclusive. *Accept:* Mined hills yield 3 extra shields; mining removes irrigation.
- **TIMP-05** Farmland (Epoch: farmland) [P1]: Requires Refrigeration; build on already-irrigated tile with a second irrigate order. Gives +50% food only in a city with a Supermarket. *Accept:* Farmland tile in Supermarket city yields 50% more food.
- **TIMP-06** Transform terrain (Epoch: transform) [P1]: Engineers only: change terrain to the transform result in the terrain table (e.g. Swamp->Plains, Hills->Plains, Tundra->Desert). *Accept:* Engineers can transform; Settlers cannot.
- **TIMP-07** Fortress (Epoch: fortress) [P1]: Requires Construction. Units inside get x2 defence (not cumulative with city walls), are not all destroyed when one loses, and count as 'at home' for Republic/Democracy unhappiness if within 3 tiles of a friendly city. Exerts no ZOC by itself. *Accept:* Stack in fortress loses only the defender when beaten.
- **TIMP-08** Airbase [P1]: Requires Radio. Air units can land and refuel; paratroopers can drop from it. *Accept:* Fighter ending its turn on an airbase does not crash.
- **TIMP-09** Clean up pollution (Epoch: clean) [P0]: Settlers/Engineers remove pollution/fallout from a tile. *Accept:* 'p' on polluted tile removes pollution after work completes.
- **TIMP-10** Pillage (Epoch: pillage) [P1]: A military unit destroys one improvement per order on its tile (priority: railroad/farmland/mine/irrigation/road/fortress...), no ownership needed. *Accept:* Pillaging a farmland+rail tile four times clears it.
- **TIMP-11** Work time table [P1] (?): Base settler-turns: road 2 on flat (4 forest/hills/jungle/swamp, 6 mountains, doubled on river), railroad same as road, irrigation and mining per terrain table (5-15), fortress 3, airbase 3, pollution 3; transform about 24 engineer-points. *Accept:* Road on grassland completes in 2 turns with one Settlers.
- **TIMP-12** Engineers double speed (Epoch: engineer) [P1]: Engineers contribute 2 work points per turn vs 1 for Settlers. *Accept:* Same job finishes in half the time with Engineers.
- **TIMP-13** Stacked workers [P1]: Several Settlers/Engineers on the same tile doing the same job pool their work. *Accept:* Two Settlers finish a road in half the time.
- **TIMP-14** Automate settlers (Epoch: auto) [P1]: Settlers/Engineers can be set to Automatic (k) to improve terrain around their home city on their own. *Accept:* Automated Settlers continue terraforming without input each turn.
- **TIMP-15** Join city [P1]: Settlers (and Engineers) can join a city, adding 1 population (only up to size 8 without aqueduct limits). *Accept:* 'j' in city of size 3 makes it size 4 and removes the unit.
- **TIMP-16** Improvements visible on map [P1]: Roads, rails, irrigation, farmland, mines, fortresses, airbases and pollution are drawn on the map tile. *Accept:* Each improvement has a distinct map graphic.
- **TIMP-17** Irrigation from city [P2] (?): A city tile counts as a water source for adjacent irrigation. *Accept:* Tile next to a city (no river) can be irrigated.

### CITY: Cities: founding, growth, production, capture (39)

- **CITY-01** Found city [P0] (?): Settlers found a city on their tile ('b'); not allowed adjacent to another city (min distance 1 empty tile) or on ocean. *Accept:* Build City refused on tile adjacent to an existing city.
- **CITY-02** City naming [P1]: Cities are named from per-civ lists, then an extra list; the player may rename at founding and via the city screen. *Accept:* Rename button changes the city name.
- **CITY-03** City radius [P0]: Workable area is 21 tiles: 5x5 square minus the four corners. *Accept:* City screen map shows 21 workable tiles.
- **CITY-04** Citizens work tiles [P0]: Each citizen works one tile or is a specialist; the city governor auto-places new citizens, the player can reassign by clicking tiles. *Accept:* Clicking a worked tile makes it an entertainer; clicking an unworked tile assigns a citizen.
- **CITY-05** Tile contention [P1]: A tile can be worked by only one city; tiles occupied by enemy units cannot be worked. *Accept:* Two adjacent cities never both work the same tile.
- **CITY-06** Food consumption [P0]: Each citizen eats 2 food; settlers eat 1 (Despotism/Monarchy/Anarchy) or 2 (other govs) from home city. *Accept:* Size-3 city needs 6 food to break even.
- **CITY-07** Food box [P0] (?): Food needed to grow is (size+1) x 10 food rows (smaller at low difficulty); surplus accumulates. *Accept:* Size 1 city grows after its food box (about 20) fills.
- **CITY-08** Growth [P0]: When the food box fills the city grows by 1 and the box empties (Granary keeps half). *Accept:* City grows when stored food reaches box size.
- **CITY-09** Starvation [P0]: If stored food would go below 0 the city shrinks by 1 (or a food-supported settler is disbanded first). *Accept:* City with -2 food and empty box loses one pop.
- **CITY-10** Aqueduct cap (Epoch: Aqueduct) [P0]: Cities cannot grow beyond size 8 without an Aqueduct. *Accept:* Size-8 city without Aqueduct stops growing and warns.
- **CITY-11** Sewer cap (Epoch: Sewer System (cap 12)) [P0] (?): Cities cannot grow beyond size 16 without a Sewer System (some wiki data says 12). *Accept:* City stops at 16 without Sewer.
- **CITY-12** Shield production [P0]: Worked-tile shields minus waste minus unit support go to the current build; shield box equals the item cost. *Accept:* Warriors (10) completes after 10 net shields.
- **CITY-13** Production categories and change penalty (Epoch: shieldCat switch penalty) [P0]: Switching between categories (unit <-> improvement <-> wonder) loses 50% of accumulated shields; switching within a category is free. *Accept:* Changing from Warriors (10 stored) to Temple leaves 5.
- **CITY-14** Buy production [P0] (?): Pay gold to complete current build next turn. Approximate cost 2r + r^2/20 gold for r remaining shields; units cost more per shield, wonders double; doubled again if the box is empty. One purchase per city per turn. *Accept:* Buy button shows cost; gold is deducted and item completes next turn.
- **CITY-15** Sell improvement [P1] (?): Sell one improvement per city per turn for gold equal to its shield cost; cannot sell wonders or Palace. *Accept:* Selling a Temple (40) gives 40 gold; second sale same turn refused.
- **CITY-16** Disband unit in city [P1]: Disbanding a unit inside a city adds 50% of its cost to current production. *Accept:* Disbanding a 40-shield unit adds 20 shields.
- **CITY-17** Settlers cost population (Epoch: popCost) [P0]: Completing Settlers/Engineers reduces city size by 1; size-1 cities cannot complete them (production waits). *Accept:* Size-1 city with finished Settlers waits until size 2.
- **CITY-18** Unit home city (Epoch: homeCityId) [P0]: Each unit is supported by its home city (shields, food for settlers, unhappiness under Republic/Democracy). Units can be rehomed ('h' in a city). *Accept:* City screen lists supported units; rehome changes support.
- **CITY-19** Unit shield upkeep [P0]: Beyond each government's free units per city, each unit costs 1 shield per turn; if a city cannot pay, units are disbanded. *Accept:* City with 0 shield surplus and unpaid upkeep disbands a unit.
- **CITY-20** Capitalization (Epoch: Coinage) [P1]: With The Corporation, a city can build Capitalization, converting shields to gold 1:1 each turn. *Accept:* City on Capitalization adds its shield surplus to treasury.
- **CITY-21** Civil disorder effects [P0]: When unhappy (+angry) exceed happy the city riots: no shields, trade (tax/science) or growth-related output except food; improvements still cost upkeep. *Accept:* City in disorder produces 0 shields and 0 tax/science that turn.
- **CITY-22** City capture [P0] (?): Moving a military land unit into an undefended enemy city captures it: plunder gold, possible tech steal, some improvements destroyed, size reduced by 1 (size-1 cities destroyed). *Accept:* Capturing a size-4 city leaves size 3, adds gold, may destroy buildings.
- **CITY-23** Capture: steal advance [P1] (?): Conquering a city grants one advance the victim knows that the conqueror lacks (if any). *Accept:* Capturer gains one missing tech on capture.
- **CITY-24** Capture: plunder [P1] (?): Conqueror takes gold proportional to victim treasury x city size / total civ size. *Accept:* Treasury increases on capture.
- **CITY-25** Capture: wonders transfer [P0]: Wonders in a captured city change owner (and their effect follows) unless obsolete for the new owner. *Accept:* Capturing a Great Library city gives its effect to the captor.
- **CITY-26** Capital capture effects [P1]: Capturing a capital destroys the Palace and may trigger civil war; a launched spaceship is lost. *Accept:* Captured capital has no Palace.
- **CITY-27** Civil war [P2]: If a large civ loses its capital (to a weaker civ/barbarians, and fewer than 7 civs are in play) it may split: distant cities form a new civ in the free colour slot. *Accept:* Civil war creates a new AI civ from half the empire.
- **CITY-28** Partisans on capture [P1] (?): When a city whose owner knows Guerrilla Warfare (and is Communist/Democratic, and the city had some size) is captured, Partisans spawn around it for the defender. *Accept:* Capturing such a city spawns Partisans for the former owner.
- **CITY-29** Razing by size [P2] (?): A size-1 city is destroyed when it loses population through attack or capture. *Accept:* Capturing a size-1 city removes it from the map.
- **CITY-30** City walls stop pop loss [P1] (?): When a defender in a city with more than one pop is killed, city loses 1 pop unless it has City Walls. *Accept:* Losing a defender in unwalled size-5 city makes it size 4.
- **CITY-31** Palace and capital (Epoch: palace) [P0]: First city receives a free Palace and is the capital; building a Palace elsewhere moves the capital. *Accept:* Building Palace in city B removes it from city A.
- **CITY-32** City size display [P0]: City size shown on the map in a civ-coloured box next to the city; name label under it. *Accept:* Map city label shows size number and name.
- **CITY-33** Coastal city (Epoch: isCoastal) [P1]: A city adjacent to ocean is coastal: can build ships, Harbour, Offshore Platform, Coastal Fortress, Port Facility. *Accept:* Inland city cannot build a Trireme.
- **CITY-34** Improvements limit [P1]: Each improvement can exist once per city; prerequisites (e.g. Bank needs Marketplace) enforced. *Accept:* Bank not offered without Marketplace.
- **CITY-35** Invalid build warnings [P2]: If a city cannot build its target (lost tech/coast) it warns and switches. *Accept:* Warning shown for invalid build (City Report option).
- **CITY-36** Production completion notice [P1]: When an item completes, a popup/city report shows it, with option to zoom to city. *Accept:* Completion message appears each time an item finishes.
- **CITY-37** Rename city [P2]: Rename button in city screen. *Accept:* City name editable.
- **CITY-38** Rapture growth (Epoch: raptureGrow) [P1]: Under Republic/Democracy a celebrating city of size>=3 with +1 food grows by 1 each turn (rapture). *Accept:* Celebrating Republic city grows every turn.
- **CITY-39** Size limit and max cities [P3] (?): Maximum 255 cities in the world; unit limit 2048 (engine limits). *Accept:* Engine handles hitting the city cap gracefully.

### HAP: Happiness, disorder & We Love the King Day (20)

- **HAP-01** Citizen moods [P0]: Citizens are Happy, Content, Unhappy (and Angry from empire size); specialists have no mood. *Accept:* City screen shows citizens coloured by mood left-to-right happy->unhappy.
- **HAP-02** Empire size unhappiness (Epoch: empireBase/empireStep) [P0]: As the number of cities grows past a threshold (riot factor 14 in rules, modified by difficulty, government and map size) one more citizen per city is born unhappy; further steps create angry citizens. *Accept:* Adding cities beyond the threshold increases unhappy count in existing cities.
- **HAP-03** Luxuries [P0]: Each 2 luxury points make one content citizen happy (or unhappy->content if none content). *Accept:* 10% more lux on a city with 4 lux produces 2 more happy.
- **HAP-04** Temple (Epoch: Temple) [P0] (?): Temple makes 1 unhappy content (2 with Mysticism); Oracle doubles. *Accept:* Temple in size-6 King city reduces unhappy by 1 (2 with Mysticism).
- **HAP-05** Colosseum (Epoch: Colosseum (calms 2)) [P0]: Makes 3 unhappy content (4 with Electronics). *Accept:* Colosseum removes 3 unhappy.
- **HAP-06** Cathedral (Epoch: Cathedral) [P0]: Makes 3 unhappy content; +1 with Theology; -1 with Communism advance. *Accept:* Cathedral removes 3 unhappy (4 after Theology).
- **HAP-07** Martial law (Epoch: martialLaw) [P0]: Anarchy, Despotism, Monarchy, Communism: up to 3 military units in a city each make 1 unhappy content (2 each under Communism). *Accept:* Two warriors in a Monarchy city remove 2 unhappy.
- **HAP-08** Military unhappiness (war weariness) (Epoch: unhappyPerAggressor) [P0]: Republic: each aggressive unit beyond the first outside the city / friendly fortress within 3 tiles makes 1 citizen unhappy; Democracy: each makes 2. Police Station reduces by 1 per unit. *Accept:* A Democracy city with one tank in the field gets 2 unhappy.
- **HAP-09** Fundamentalism no unhappiness (Epoch: Creed noUnhappy) [P0]: Under Fundamentalism no citizen is ever unhappy. *Accept:* No unhappy citizens under Fundamentalism.
- **HAP-10** Specialists (Epoch: entertainer/taxman/scientist) [P0] (?): Entertainers give 2 lux; Tax Collectors 3 gold; Scientists 3 beakers. Taxmen/scientists only in cities of size 5+. *Accept:* In a size-4 city only entertainers are selectable.
- **HAP-11** Happiness order of application [P1]: Order: base contentment, empire size, luxuries, buildings, martial law / military unhappiness, wonders. The Happy panel shows each step as a row. *Accept:* City Happy panel lists rows for each factor.
- **HAP-12** Civil disorder [P0]: Disorder when unhappy+angry > happy. Notice 'Civil disorder in X!'. *Accept:* City flips to disorder and shows the riot notice.
- **HAP-13** Order restored [P1]: When disorder ends, a notice announces order restored. *Accept:* Notice appears on recovery.
- **HAP-14** We Love the King Day (Epoch: We Love the Leader Day) [P0]: Celebration when size>=3, at least half citizens happy and none unhappy. Name uses ruler title ('We Love the President Day'). *Accept:* City meeting the condition shows the celebration notice and marker.
- **HAP-15** Celebration effects by government (Epoch: celebrationTrade / raptureGrow) [P0]: Despotism: tile penalty removed (acts like Monarchy); Monarchy/Communism/Fundamentalism: +1 trade on tiles with trade; Republic/Democracy: rapture growth +1 pop/turn; Anarchy: none. *Accept:* Monarchy celebrating city gains +1 trade per trade tile.
- **HAP-16** Democracy collapse (Epoch: collapsesOnDisorder) [P0]: Under Democracy, a city in disorder for 2 consecutive turns causes the government to fall into Anarchy. *Accept:* Two consecutive disorder turns in a Democracy trigger anarchy.
- **HAP-17** Disorder under other governments [P1] (?): Prolonged disorder elsewhere only halts the city (Republic may also collapse on extended disorder). *Accept:* Monarchy city in disorder 5 turns does not topple government.
- **HAP-18** Happiness wonders [P1]: Hanging Gardens, Oracle, Michelangelo, Shakespeare, J.S. Bach, Women's Suffrage, Cure for Cancer (see WON). *Accept:* Each wonder's happiness effect shows in the Happy panel.
- **HAP-19** Courthouse under Democracy [P2]: Under Democracy a Courthouse makes 1 content citizen happy. *Accept:* Democracy Courthouse adds 1 happy.
- **HAP-20** Anarchy/celebration interplay [P2]: Celebrations are cancelled silently during Anarchy. *Accept:* Entering anarchy ends WLtKD without message.

### ECON: Trade, taxes, corruption & upkeep (13)

- **ECON-01** Trade per tile [P0]: Tiles produce trade (arrows) from terrain, river, road, specials; Republic/Democracy +1 on tiles already producing trade; celebrating Monarchy/Communism likewise. *Accept:* Road grassland shows 1 trade (2 under Republic).
- **ECON-02** Corruption (Epoch: corruptionBase/PerTile) [P0]: Part of each city's trade is lost to corruption based on government and distance to capital (Communism: flat, distance-independent; Democracy: none/minimal). Palace city has none; Courthouse halves. *Accept:* Far city shows higher corruption than a near one under Monarchy.
- **ECON-03** Waste [P1] (?): Shield loss (waste) analogous to corruption under some governments; Courthouse halves. *Accept:* Distant Despotism city shows waste in the shield row.
- **ECON-04** Tax rate split (Epoch: scienceRate/luxRate) [P0]: Net trade is split into tax (gold), luxuries and science by player rates in 10% steps. *Accept:* Changing the slider moves gold/science totals accordingly.
- **ECON-05** Maximum rate by government [P0]: Max for any one slider: Anarchy/Despotism 60%, Monarchy 70%, Communism/Fundamentalism/Republic 80%, Democracy 100%. *Accept:* Despotism slider cannot exceed 60%.
- **ECON-06** Tax Rate dialog [P1]: Three sliders with Lock toggles; shows government, income, upkeep, science and turns to discovery. *Accept:* Locking tax keeps it fixed while moving science.
- **ECON-07** Building multipliers [P0]: Marketplace/Bank/Stock Exchange +50% each to tax and luxury; Library/University/Research Lab +50% each to science; Factory/Power/Mfg Plant +50% shields. *Accept:* City with Marketplace+Bank yields 200% tax base.
- **ECON-08** Building upkeep (Epoch: maintenance) [P0]: Each improvement costs gold per turn (table). If treasury cannot pay, an improvement is sold. *Accept:* Negative gold forces a building sale with a notice.
- **ECON-09** Treasury [P0]: Gold accumulates across turns; shown in status bar with rates (tax.lux.sci). *Accept:* Status bar shows gold and 'x.y.z' rates.
- **ECON-10** Tithes (Epoch: tithes) [P1]: Under Fundamentalism, temples, colosseums, cathedrals (and Michelangelo) produce gold instead of calming, with no upkeep. *Accept:* Fundamentalist temple adds gold income.
- **ECON-11** Fundamentalism science penalty [P1]: Science halved under Fundamentalism; effective max science 50%. *Accept:* Same city produces half the beakers under Fundamentalism.
- **ECON-12** Anarchy economy [P1]: Anarchy: no taxes, no science, no building upkeep collected. *Accept:* During anarchy gold and research do not change from trade.
- **ECON-13** Gold from events [P1]: Gold also from villages, plunder, caravans, ransom, tribute, selling. *Accept:* Each source increments treasury with a message.

### SCI: Science & research rules (15)

- **SCI-01** Research one advance at a time (Epoch: researching) [P0]: The civ researches a single chosen advance; beakers accumulate until its cost is met. *Accept:* Science advisor shows current target and progress bar.
- **SCI-02** Choose research [P0]: When an advance is learned the player picks the next from currently available ones (AI advisor recommends). *Accept:* Popup lists only advances whose prerequisites are known.
- **SCI-03** Research goal (Epoch: researchGoal) [P1]: Science Advisor 'Goal' sets a distant target; the game auto-picks prerequisites. *Accept:* Setting Goal = Railroad auto-researches its prerequisites.
- **SCI-04** Advance cost growth (Epoch: TECH cost table + era scale) [P0] (?): Cost of the next advance grows with the number already known, scaled by difficulty and a 'tech paradigm' constant. *Accept:* Each successive advance costs more beakers.
- **SCI-05** Tech paradigm: catch-up [P3] (?): Advances already known by other civs are not cheaper in base Civ II (no catch-up discount). *Accept:* Beaker cost independent of other civs' knowledge.
- **SCI-06** Changing research target [P1] (?): Switching the current research target after progress forfeits accumulated beakers (or part of them). *Accept:* Changing target mid-way resets progress.
- **SCI-07** Advance categories and eras (Epoch: era) [P2]: Each advance has a category (Military, Economic, Social, Academic, Applied) and epoch (Ancient, Renaissance, Industrial, Modern), shown by icon in Civilopedia and diplomacy. *Accept:* Science advisor shows category icons.
- **SCI-08** Philosophy bonus [P1]: First civ to discover Philosophy gets an extra free advance ('theory of everything'). *Accept:* First Philosophy discoverer immediately picks a second advance.
- **SCI-09** Future Technology (Epoch: Future Technology (+50 score each)) [P1]: After all advances, Future Tech 1,2,3... can be researched repeatedly; each adds 5 score points. *Accept:* After the tree is complete, 'Future Tech 1' becomes available.
- **SCI-10** Free advances [P1]: Advances can also come from villages, conquest, diplomacy trades, gifts, theft, Great Library, Darwin's Voyage, Philosophy. *Accept:* Each acquisition route adds the tech and triggers the discovery notice.
- **SCI-11** Discovery notice [P1]: On discovery, a popup names the advance (optionally opens its Civilopedia page) and lists newly available items. *Accept:* Learning Bronze Working shows its page/unlocks.
- **SCI-12** Obsolescence by advance (Epoch: obsoleteBy) [P0]: Knowing certain advances makes units unbuildable (obsolete) and ends wonder effects for the owner (see tables). *Accept:* Learning Feudalism removes Phalanx from build list.
- **SCI-13** Government advances prompt revolution (Epoch: revolution prompt) [P1]: Discovering Monarchy/Republic/Democracy/Communism/Fundamentalism asks if you want a revolution. *Accept:* Popup offers revolution on learning The Republic.
- **SCI-14** AI tech value [P3]: Each advance carries an AI priority and a 'civilized/militaristic' modifier used by AI research choices (tables). *Accept:* AI research varies by personality.
- **SCI-15** Plumbing (unused) [P3]: Rules include an unused 'Plumbing' advance and 10 spare slots; not researchable normally. *Accept:* Plumbing does not appear in normal play.

### TECH: Advances (tech tree entries) (90)

- **TECH-01** Tech tree completeness [P0]: All 89 researchable Civ II advances (plus unused Plumbing) exist with the prerequisites in the Advances table. *Accept:* Every advance in the table is present with identical prerequisites.

| ID | Civ II | Epoch II | Pri | Rule | Accept |
|---|---|---|---|---|---|
| TECH-02 | Advanced Flight | Advanced Flight | P1 | Requires Machine Tools + Radio. Era Modern, Applied. Enables: Bomber; Carrier. Obsoletes: -. | 'Advanced Flight' researchable only after Machine Tools + Radio; unlocks listed items. |
| TECH-03 | Alphabet | Alphabet | P1 | Requires -. Era Ancient, Academic. Enables: -. Obsoletes: -. | 'Alphabet' researchable only after -; unlocks listed items. |
| TECH-04 | Amphibious Warfare | Amphibious Warfare | P1 | Requires Navigation + Tactics. Era Modern, Military. Enables: Marines; Port Facility. Obsoletes: -. | 'Amphibious Warfare' researchable only after Navigation + Tactics; unlocks listed items. |
| TECH-05 | Astronomy | Astronomy | P1 | Requires Mathematics + Mysticism. Era Renaissance, Academic. Enables: Copernicus' Observatory. Obsoletes: -. | 'Astronomy' researchable only after Mathematics + Mysticism; unlocks listed items. |
| TECH-06 | Atomic Theory | Atomic Theory | P1 | Requires Physics + Theory of Gravity. Era Industrial Revolution, Academic. Enables: -. Obsoletes: -. | 'Atomic Theory' researchable only after Physics + Theory of Gravity; unlocks listed items. |
| TECH-07 | Automobile | Automobile | P1 | Requires Combustion + Steel. Era Modern, Applied. Enables: Battleship; Superhighways. Obsoletes: Leonardo's Workshop. | 'Automobile' researchable only after Combustion + Steel; unlocks listed items. |
| TECH-08 | Banking | Banking | P1 | Requires Republic + Trade. Era Renaissance, Economic. Enables: Bank. Obsoletes: -. | 'Banking' researchable only after Republic + Trade; unlocks listed items. |
| TECH-09 | Bridge Building | Bridge Building | P1 | Requires Construction + Iron Working. Era Ancient, Applied. Enables: Allows the construction of Roads on rivers.. Obsoletes: -. | 'Bridge Building' researchable only after Construction + Iron Working; unlocks listed items. |
| TECH-10 | Bronze Working | Bronze Working | P1 | Requires -. Era Ancient, Applied. Enables: Phalanx; Colossus. Obsoletes: -. | 'Bronze Working' researchable only after -; unlocks listed items. |
| TECH-11 | Ceremonial Burial | Ceremonial Burial | P1 | Requires -. Era Ancient, Social. Enables: Temple. Obsoletes: -. | 'Ceremonial Burial' researchable only after -; unlocks listed items. |
| TECH-12 | Chemistry | Chemistry | P1 | Requires Medicine + University. Era Renaissance, Academic. Enables: -. Obsoletes: -. | 'Chemistry' researchable only after Medicine + University; unlocks listed items. |
| TECH-13 | Chivalry | Chivalry | P1 | Requires Feudalism + Horseback Riding. Era Renaissance, Military. Enables: Knights. Obsoletes: -. | 'Chivalry' researchable only after Feudalism + Horseback Riding; unlocks listed items. |
| TECH-14 | Code of Laws | Code of Laws | P1 | Requires Alphabet. Era Ancient, Social. Enables: Courthouse. Obsoletes: -. | 'Code of Laws' researchable only after Alphabet; unlocks listed items. |
| TECH-15 | Combined Arms | Combined Arms | P1 | Requires Advanced Flight + Mobile Warfare. Era Modern, Military. Enables: Paratroopers; Helicopter. Obsoletes: -. | 'Combined Arms' researchable only after Advanced Flight + Mobile Warfare; unlocks listed items. |
| TECH-16 | Combustion | Combustion | P1 | Requires Explosives + Refining. Era Industrial Revolution, Applied. Enables: Submarine. Obsoletes: -. | 'Combustion' researchable only after Explosives + Refining; unlocks listed items. |
| TECH-17 | Communism | Communism | P1 | Requires Industrialization + Philosophy. Era Industrial Revolution, Social. Enables: Communism gov; Police Station; United Nations; Reduces the effect of Cathedral by -1.. Obsoletes: Marco Polo's Embassy. | 'Communism' researchable only after Industrialization + Philosophy; unlocks listed items. |
| TECH-18 | Computers | Computers | P1 | Requires Mass Production + Miniaturization. Era Modern, Applied. Enables: Research Lab; SETI Program. Obsoletes: -. | 'Computers' researchable only after Mass Production + Miniaturization; unlocks listed items. |
| TECH-19 | Conscription | Conscription | P1 | Requires Democracy + Metallurgy. Era Industrial Revolution, Military. Enables: Riflemen. Obsoletes: -. | 'Conscription' researchable only after Democracy + Metallurgy; unlocks listed items. |
| TECH-20 | Construction | Construction | P1 | Requires Currency + Masonry. Era Ancient, Applied. Enables: Aqueduct; Colosseum; Allows construction of Forts.. Obsoletes: -. | 'Construction' researchable only after Currency + Masonry; unlocks listed items. |
| TECH-21 | Corporation | The Corporation | P1 | Requires Economics + Industrialization. Era Industrial Revolution, Economic. Enables: Freight; Capitalization. Obsoletes: -. | 'Corporation' researchable only after Economics + Industrialization; unlocks listed items. |
| TECH-22 | Currency | Currency | P1 | Requires Bronze Working. Era Ancient, Economic. Enables: Marketplace. Obsoletes: -. | 'Currency' researchable only after Bronze Working; unlocks listed items. |
| TECH-23 | Democracy | Democracy | P1 | Requires Banking + Invention. Era Industrial Revolution, Social. Enables: Democracy gov; Statue of Liberty. Obsoletes: -. | 'Democracy' researchable only after Banking + Invention; unlocks listed items. |
| TECH-24 | Economics | Economics | P1 | Requires Banking + University. Era Industrial Revolution, Economic. Enables: Stock Exchange; Adam Smith's Trading Co.. Obsoletes: -. | 'Economics' researchable only after Banking + University; unlocks listed items. |
| TECH-25 | Electricity | Electricity | P1 | Requires Magnetism + Metallurgy. Era Industrial Revolution, Applied. Enables: Destroyer. Obsoletes: Great Library. | 'Electricity' researchable only after Magnetism + Metallurgy; unlocks listed items. |
| TECH-26 | Electronics | Electronics | P1 | Requires Corporation + Electricity. Era Modern, Applied. Enables: Hydro Plant; Hoover Dam; Improves effect of Colosseum.. Obsoletes: -. | 'Electronics' researchable only after Corporation + Electricity; unlocks listed items. |
| TECH-27 | Engineering | Engineering | P1 | Requires Construction + Wheel. Era Ancient, Applied. Enables: King Richard's Crusade. Obsoletes: -. | 'Engineering' researchable only after Construction + Wheel; unlocks listed items. |
| TECH-28 | Environmentalism | Environmentalism | P1 | Requires Recycling + Space Flight. Era Modern, Social. Enables: Solar Plant. Obsoletes: -. | 'Environmentalism' researchable only after Recycling + Space Flight; unlocks listed items. |
| TECH-29 | Espionage | Espionage | P1 | Requires Communism + Democracy. Era Modern, Military. Enables: Spy. Obsoletes: -. | 'Espionage' researchable only after Communism + Democracy; unlocks listed items. |
| TECH-30 | Explosives | Explosives | P1 | Requires Chemistry + Gunpowder. Era Industrial Revolution, Applied. Enables: Engineers. Obsoletes: -. | 'Explosives' researchable only after Chemistry + Gunpowder; unlocks listed items. |
| TECH-31 | Feudalism | Feudalism | P1 | Requires Monarchy + Warrior Code. Era Ancient, Military. Enables: Pikemen; Sun Tzu's War Academy. Obsoletes: -. | 'Feudalism' researchable only after Monarchy + Warrior Code; unlocks listed items. |
| TECH-32 | Flight | Flight | P1 | Requires Combustion + Theory of Gravity. Era Industrial Revolution, Applied. Enables: Fighter. Obsoletes: Colossus. | 'Flight' researchable only after Combustion + Theory of Gravity; unlocks listed items. |
| TECH-33 | Fundamentalism | Fundamentalism | P1 | Requires Conscription + Monotheism. Era Industrial Revolution, Social. Enables: Fundamentalism gov; Fanatics. Obsoletes: -. | 'Fundamentalism' researchable only after Conscription + Monotheism; unlocks listed items. |
| TECH-34 | Fusion Power | Fusion Power | P1 | Requires Nuclear Power + Superconductor. Era Modern, Academic. Enables: Eliminates Meltdown risk for Nuclear Plant.;  Space Ship thrust component gains +25% speed boost.. Obsoletes: -. | 'Fusion Power' researchable only after Nuclear Power + Superconductor; unlocks listed items. |
| TECH-35 | Future Technology | Future Technology | P1 | Requires Fusion Power + Recycling. Era Modern, Academic. Enables: This advance can be researched repeatedly for 5 Civilization points each time it is researched.. Obsoletes: -. | 'Future Technology' researchable only after Fusion Power + Recycling; unlocks listed items. |
| TECH-36 | Genetic Engineering | Genetic Engineering | P1 | Requires Corporation + Medicine. Era Modern, Academic. Enables: Cure for Cancer. Obsoletes: -. | 'Genetic Engineering' researchable only after Corporation + Medicine; unlocks listed items. |
| TECH-37 | Guerrilla Warfare | Guerrilla Warfare | P1 | Requires Communism + Tactics. Era Modern, Military. Enables: Partisans. Obsoletes: -. | 'Guerrilla Warfare' researchable only after Communism + Tactics; unlocks listed items. |
| TECH-38 | Gunpowder | Gunpowder | P1 | Requires Invention + Iron Working. Era Renaissance, Military. Enables: Musketeers. Obsoletes: -. | 'Gunpowder' researchable only after Invention + Iron Working; unlocks listed items. |
| TECH-39 | Horseback Riding | Horseback Riding | P1 | Requires -. Era Ancient, Military. Enables: Horsemen. Obsoletes: -. | 'Horseback Riding' researchable only after -; unlocks listed items. |
| TECH-40 | Industrialization | Industrialization | P1 | Requires Banking + Railroad. Era Industrial Revolution, Economic. Enables: Transport; Factory; Women's Suffrage. Obsoletes: King Richard's Crusade. | 'Industrialization' researchable only after Banking + Railroad; unlocks listed items. |
| TECH-41 | Invention | Invention | P1 | Requires Engineering + Literacy. Era Renaissance, Applied. Enables: Leonardo's Workshop. Obsoletes: -. | 'Invention' researchable only after Engineering + Literacy; unlocks listed items. |
| TECH-42 | Iron Working | Iron Working | P1 | Requires Bronze Working + Warrior Code. Era Ancient, Applied. Enables: Legion. Obsoletes: -. | 'Iron Working' researchable only after Bronze Working + Warrior Code; unlocks listed items. |
| TECH-43 | Labor Union | Labor Union | P1 | Requires Guerrilla Warfare + Mass Production. Era Modern, Social. Enables: Mech. Inf.. Obsoletes: -. | 'Labor Union' researchable only after Guerrilla Warfare + Mass Production; unlocks listed items. |
| TECH-44 | Laser | Laser | P1 | Requires Mass Production + Nuclear Power. Era Modern, Academic. Enables: SDI Defense. Obsoletes: -. | 'Laser' researchable only after Mass Production + Nuclear Power; unlocks listed items. |
| TECH-45 | Leadership | Leadership | P1 | Requires Chivalry + Gunpowder. Era Renaissance, Military. Enables: Dragoons. Obsoletes: -. | 'Leadership' researchable only after Chivalry + Gunpowder; unlocks listed items. |
| TECH-46 | Literacy | Literacy | P1 | Requires Code of Laws + Writing. Era Ancient, Academic. Enables: Great Library. Obsoletes: -. | 'Literacy' researchable only after Code of Laws + Writing; unlocks listed items. |
| TECH-47 | Machine Tools | Machine Tools | P1 | Requires Steel + Tactics. Era Industrial Revolution, Applied. Enables: Artillery. Obsoletes: -. | 'Machine Tools' researchable only after Steel + Tactics; unlocks listed items. |
| TECH-48 | Magnetism | Magnetism | P1 | Requires Iron Working + Physics. Era Renaissance, Academic. Enables: Galleon; Frigate. Obsoletes: Lighthouse. | 'Magnetism' researchable only after Iron Working + Physics; unlocks listed items. |
| TECH-49 | Map Making | Map Making | P1 | Requires Alphabet. Era Ancient, Economic. Enables: Trireme; Lighthouse. Obsoletes: -. | 'Map Making' researchable only after Alphabet; unlocks listed items. |
| TECH-50 | Masonry | Masonry | P1 | Requires -. Era Ancient, Applied. Enables: Palace; City Walls; Pyramids; Great Wall. Obsoletes: -. | 'Masonry' researchable only after -; unlocks listed items. |
| TECH-51 | Mass Production | Mass Production | P1 | Requires Automobile + Corporation. Era Modern, Applied. Enables: Mass Transit. Obsoletes: -. | 'Mass Production' researchable only after Automobile + Corporation; unlocks listed items. |
| TECH-52 | Mathematics | Mathematics | P1 | Requires Alphabet + Masonry. Era Ancient, Academic. Enables: Catapult. Obsoletes: -. | 'Mathematics' researchable only after Alphabet + Masonry; unlocks listed items. |
| TECH-53 | Medicine | Medicine | P1 | Requires Philosophy + Trade. Era Renaissance, Economic. Enables: Shakespeare's Theatre. Obsoletes: -. | 'Medicine' researchable only after Philosophy + Trade; unlocks listed items. |
| TECH-54 | Metallurgy | Metallurgy | P1 | Requires Gunpowder + University. Era Renaissance, Military. Enables: Cannon; Coastal Fortress. Obsoletes: Great Wall. | 'Metallurgy' researchable only after Gunpowder + University; unlocks listed items. |
| TECH-55 | Miniaturization | Miniaturization | P1 | Requires Electronics + Machine Tools. Era Modern, Applied. Enables: Offshore Platform. Obsoletes: -. | 'Miniaturization' researchable only after Electronics + Machine Tools; unlocks listed items. |
| TECH-56 | Mobile Warfare | Mobile Warfare | P1 | Requires Automobile + Tactics. Era Modern, Military. Enables: Armor. Obsoletes: Sun Tzu's War Academy. | 'Mobile Warfare' researchable only after Automobile + Tactics; unlocks listed items. |
| TECH-57 | Monarchy | Monarchy | P1 | Requires Ceremonial Burial + Code of Laws. Era Ancient, Social. Enables: Monarchy gov. Obsoletes: -. | 'Monarchy' researchable only after Ceremonial Burial + Code of Laws; unlocks listed items. |
| TECH-58 | Monotheism | Monotheism | P1 | Requires Philosophy + Polytheism. Era Renaissance, Social. Enables: Crusaders; Cathedral; Michelangelo's Chapel. Obsoletes: -. | 'Monotheism' researchable only after Philosophy + Polytheism; unlocks listed items. |
| TECH-59 | Mysticism | Mysticism | P1 | Requires Ceremonial Burial. Era Ancient, Social. Enables: Oracle; Improves the effect of Temples.. Obsoletes: -. | 'Mysticism' researchable only after Ceremonial Burial; unlocks listed items. |
| TECH-60 | Navigation | Navigation | P1 | Requires Astronomy + Seafaring. Era Renaissance, Economic. Enables: Caravel; Magellan's Expedition; The chance of a trireme being lost at sea is reduced.. Obsoletes: -. | 'Navigation' researchable only after Astronomy + Seafaring; unlocks listed items. |
| TECH-61 | Nuclear Fission | Nuclear Fission | P1 | Requires Atomic Theory + Mass Production. Era Modern, Academic. Enables: Manhattan Project. Obsoletes: -. | 'Nuclear Fission' researchable only after Atomic Theory + Mass Production; unlocks listed items. |
| TECH-62 | Nuclear Power | Nuclear Power | P1 | Requires Electronics + Nuclear Fission. Era Modern, Academic. Enables: Nuclear Plant; All naval units gain +1 movement.. Obsoletes: -. | 'Nuclear Power' researchable only after Electronics + Nuclear Fission; unlocks listed items. |
| TECH-63 | Philosophy | Philosophy | P1 | Requires Literacy + Mysticism. Era Renaissance, Social. Enables: First Civilization to discover this Advance, immediately recieves another free Advance.. Obsoletes: -. | 'Philosophy' researchable only after Literacy + Mysticism; unlocks listed items. |
| TECH-64 | Physics | Physics | P1 | Requires Literacy + Navigation. Era Renaissance, Academic. Enables: -. Obsoletes: -. | 'Physics' researchable only after Literacy + Navigation; unlocks listed items. |
| TECH-65 | Plastics | Plastics | P1 | Requires Refining + Space Flight. Era Modern, Applied. Enables: SS Component. Obsoletes: -. | 'Plastics' researchable only after Refining + Space Flight; unlocks listed items. |
| TECH-66 | Polytheism | Polytheism | P1 | Requires Ceremonial Burial + Horseback Riding. Era Ancient, Social. Enables: Elephant. Obsoletes: -. | 'Polytheism' researchable only after Ceremonial Burial + Horseback Riding; unlocks listed items. |
| TECH-67 | Pottery | Pottery | P1 | Requires -. Era Ancient, Economic. Enables: Granary; Hanging Gardens. Obsoletes: -. | 'Pottery' researchable only after -; unlocks listed items. |
| TECH-68 | Radio | Radio | P1 | Requires Electricity + Flight. Era Modern, Applied. Enables: Airport; Allows the construction of Airbases.. Obsoletes: -. | 'Radio' researchable only after Electricity + Flight; unlocks listed items. |
| TECH-69 | Railroad | Railroad | P1 | Requires Bridge Building + Steam Engine. Era Industrial Revolution, Economic. Enables: Darwin's Voyage; Allows construction of Railroads.. Obsoletes: Hanging Gardens. | 'Railroad' researchable only after Bridge Building + Steam Engine; unlocks listed items. |
| TECH-70 | Recycling | Recycling | P1 | Requires Democracy + Mass Production. Era Modern, Social. Enables: Recycling Center. Obsoletes: -. | 'Recycling' researchable only after Democracy + Mass Production; unlocks listed items. |
| TECH-71 | Refining | Refining | P1 | Requires Chemistry + Corporation. Era Industrial Revolution, Applied. Enables: Power Plant. Obsoletes: -. | 'Refining' researchable only after Chemistry + Corporation; unlocks listed items. |
| TECH-72 | Refrigeration | Refrigeration | P1 | Requires Electricity + Sanitation. Era Modern, Economic. Enables: Supermarket; Allows the construction of Farmland.. Obsoletes: -. | 'Refrigeration' researchable only after Electricity + Sanitation; unlocks listed items. |
| TECH-73 | Republic | The Republic | P1 | Requires Code of Laws + Literacy. Era Ancient, Social. Enables: Republic gov. Obsoletes: -. | 'Republic' researchable only after Code of Laws + Literacy; unlocks listed items. |
| TECH-74 | Robotics | Robotics | P1 | Requires Computers + Mobile Warfare. Era Modern, Military. Enables: Howitzer; Manufacturing Plant. Obsoletes: -. | 'Robotics' researchable only after Computers + Mobile Warfare; unlocks listed items. |
| TECH-75 | Rocketry | Rocketry | P1 | Requires Advanced Flight + Electronics. Era Modern, Military. Enables: AEGIS Cruiser; Cruise Msl.; Nuclear Msl.; SAM Missile Battery. Obsoletes: -. | 'Rocketry' researchable only after Advanced Flight + Electronics; unlocks listed items. |
| TECH-76 | Sanitation | Sanitation | P1 | Requires Engineering + Medicine. Era Industrial Revolution, Economic. Enables: Sewer System. Obsoletes: -. | 'Sanitation' researchable only after Engineering + Medicine; unlocks listed items. |
| TECH-77 | Seafaring | Seafaring | P1 | Requires Map Making + Pottery. Era Ancient, Economic. Enables: Explorer; Harbor; The chance of a trireme being lost at sea is reduced.. Obsoletes: -. | 'Seafaring' researchable only after Map Making + Pottery; unlocks listed items. |
| TECH-78 | Space Flight | Space Flight | P1 | Requires Computers + Rocketry. Era Modern, Academic. Enables: SS Structural; Apollo Program. Obsoletes: -. | 'Space Flight' researchable only after Computers + Rocketry; unlocks listed items. |
| TECH-79 | Stealth | Stealth | P1 | Requires Robotics + Superconductor. Era Modern, Military. Enables: Stlth Ftr.; Stlth Bmbr.. Obsoletes: -. | 'Stealth' researchable only after Robotics + Superconductor; unlocks listed items. |
| TECH-80 | Steam Engine | Steam Engine | P1 | Requires Invention + Physics. Era Industrial Revolution, Academic. Enables: Ironclad; Eiffel Tower. Obsoletes: -. | 'Steam Engine' researchable only after Invention + Physics; unlocks listed items. |
| TECH-81 | Steel | Steel | P1 | Requires Electricity + Industrialization. Era Industrial Revolution, Applied. Enables: Cruiser. Obsoletes: -. | 'Steel' researchable only after Electricity + Industrialization; unlocks listed items. |
| TECH-82 | Superconductor (?) | Superconductor | P1 | (?) wiki data says Laser + Plastics; the Civ II-derived Freeciv tree uses Nuclear Power + Laser. Requires Laser + Plastics. Era Modern, Academic. Enables: SS Module. Obsoletes: -. | 'Superconductor' researchable only after Laser + Plastics; unlocks listed items. |
| TECH-83 | Tactics | Tactics | P1 | Requires Conscription + Leadership. Era Industrial Revolution, Military. Enables: Alpine Troops; Cavalry. Obsoletes: -. | 'Tactics' researchable only after Conscription + Leadership; unlocks listed items. |
| TECH-84 | Theology | Theology | P1 | Requires Feudalism + Monotheism. Era Renaissance, Social. Enables: J. S. Bach's Cathedral; Improves the effect of Cathedral by +1.. Obsoletes: Oracle. | 'Theology' researchable only after Feudalism + Monotheism; unlocks listed items. |
| TECH-85 | Theory of Gravity | Theory of Gravity | P1 | Requires Astronomy + University. Era Renaissance, Academic. Enables: Isaac Newton's College. Obsoletes: -. | 'Theory of Gravity' researchable only after Astronomy + University; unlocks listed items. |
| TECH-86 | Trade (?) | Trade | P1 | (?) verify prerequisites against rules.txt. Requires Code of Laws + Currency. Era Ancient, Economic. Enables: Caravan; Marco Polo's Embassy. Obsoletes: -. | 'Trade' researchable only after Code of Laws + Currency; unlocks listed items. |
| TECH-87 | University | University | P1 | Requires Mathematics + Philosophy. Era Renaissance, Academic. Enables: University. Obsoletes: -. | 'University' researchable only after Mathematics + Philosophy; unlocks listed items. |
| TECH-88 | Warrior Code | Warrior Code | P1 | Requires -. Era Ancient, Military. Enables: Archers. Obsoletes: -. | 'Warrior Code' researchable only after -; unlocks listed items. |
| TECH-89 | Wheel | The Wheel | P1 | Requires Horseback Riding. Era Ancient, Applied. Enables: Chariot. Obsoletes: -. | 'Wheel' researchable only after Horseback Riding; unlocks listed items. |
| TECH-90 | Writing | Writing | P1 | Requires Alphabet. Era Ancient, Academic. Enables: Diplomat; Library. Obsoletes: -. | 'Writing' researchable only after Alphabet; unlocks listed items. |

### BLD: City improvements (43)

- **BLD-01** Improvement upkeep (Epoch: maintenance) [P0]: Gold upkeep per turn as tabled; unpaid upkeep sells buildings. *Accept:* Treasury decreases by total upkeep each turn.
- **BLD-02** Building prerequisites [P0]: Some improvements need another first (Bank<-Marketplace, University<-Library, Sewer<-Aqueduct, Stock Exchange<-Bank, Research Lab<-University, plants/Mfg Plant<-Factory). *Accept:* Change list hides improvements lacking their prerequisite building.
- **BLD-03** Coastal-only improvements (Epoch: requiresCoast) [P1]: Harbour, Offshore Platform, Coastal Fortress, Port Facility need a coastal city. *Accept:* Inland cities cannot build them.
- **BLD-04** One power plant counts [P1] (?): Power, Hydro, Nuclear and Solar plants do not stack; only one boosts the Factory (+25% each of Factory/Mfg Plant effect per rules). *Accept:* Two plants give no extra bonus.
- **BLD-05** Improvements destroyed on capture [P1] (?): Each improvement has a chance to be destroyed when a city is captured; Palace always removed. *Accept:* Captured city loses some buildings.

| ID | Civ II | Epoch II | Pri | Rule | Accept |
|---|---|---|---|---|---|
| BLD-06 | Airport | Airport | P1 | Cost 160, upkeep 3, requires Radio. Air units built here are veteran; air units staying a full turn are fully repaired; enables airlift (one unit per turn). | Airport buildable with Radio, costs 160 shields and 3 gold/turn; in play: Air units built here are veteran; air units staying a full turn are fully repaired; enables airlift (one unit per turn). |
| BLD-07 | Aqueduct | Aqueduct | P0 | Cost 80, upkeep 2, requires Construction. Lets the city grow past size 8. | Aqueduct buildable with Construction, costs 80 shields and 2 gold/turn; in play: Lets the city grow past size 8. |
| BLD-08 | Bank | Bank | P1 | Cost 120, upkeep 3, requires Banking and Marketplace. +50% tax and luxury (stacks with Marketplace). | Bank buildable with Banking, costs 120 shields and 3 gold/turn; in play: +50% tax and luxury (stacks with Marketplace). |
| BLD-09 | Barracks | Barracks | P0 | Cost 40, upkeep 1, requires nothing. Ground units built here are veteran; ground units resting a turn are fully repaired. | Barracks buildable from the start, costs 40 shields and 1 gold/turn; in play: Ground units built here are veteran; ground units resting a turn are fully repaired. |
| BLD-10 | Capitalization | Coinage | P1 | Cost N/a, upkeep N/a, requires Corporation. Converts all shield output to gold each turn. Not a building: shields become gold each turn. | Capitalization buildable with Corporation, costs N/a shields and N/a gold/turn; in play: Converts all shield output to gold each turn. |
| BLD-11 | Cathedral | Cathedral | P0 | Cost 120, upkeep 3, requires Monotheism. 3 unhappy become content (+1 after Theology, -1 after Communism). | Cathedral buildable with Monotheism, costs 120 shields and 3 gold/turn; in play: 3 unhappy become content (+1 after Theology, -1 after Communism). |
| BLD-12 | City Walls | Walls | P0 | Cost 80, upkeep 0, requires Masonry. Triples defence vs land attacks (not Howitzer); city loses no population when a defender dies. | City Walls buildable with Masonry, costs 80 shields and 0 gold/turn; in play: Triples defence vs land attacks (not Howitzer); city loses no population when a defender dies. |
| BLD-13 | Coastal Fortress | Coastal Battery | P1 | Cost 80, upkeep 1, requires Metallurgy. Doubles defence vs ship attacks; stops ship bombardment advantage. Coastal only. | Coastal Fortress buildable with Metallurgy, costs 80 shields and 1 gold/turn; in play: Doubles defence vs ship attacks; stops ship bombardment advantage. |
| BLD-14 | Colosseum | Colosseum | P0 | Cost 100, upkeep 4, requires Construction. 3 unhappy become content (4 after Electronics). | Colosseum buildable with Construction, costs 100 shields and 4 gold/turn; in play: 3 unhappy become content (4 after Electronics). |
| BLD-15 | Courthouse | Courthouse | P0 | Cost 80, upkeep 1, requires Code of Laws. Halves corruption/waste; makes the city costlier to incite; +1 happy under Democracy. | Courthouse buildable with Code of Laws, costs 80 shields and 1 gold/turn; in play: Halves corruption/waste; makes the city costlier to incite; +1 happy under Democracy. |
| BLD-16 | Factory | Factory | P0 | Cost 200, upkeep 4, requires Industrialization. +50% shields; adds pollution. | Factory buildable with Industrialization, costs 200 shields and 4 gold/turn; in play: +50% shields; adds pollution. |
| BLD-17 | Granary | Granary | P0 | Cost 60, upkeep 1, requires Pottery. City keeps half its food box after growing; buffers famine. | Granary buildable with Pottery, costs 60 shields and 1 gold/turn; in play: City keeps half its food box after growing; buffers famine. |
| BLD-18 | Harbor | Harbor | P0 | Cost 60, upkeep 1, requires Seafaring. +1 food on worked ocean tiles. Coastal only. | Harbor buildable with Seafaring, costs 60 shields and 1 gold/turn; in play: +1 food on worked ocean tiles. |
| BLD-19 | Hydro Plant | - | P1 | Cost 240, upkeep 4, requires Electronics and Factory. Adds 50% to Factory/Mfg Plant output; halves factory pollution; no meltdown risk. | Hydro Plant buildable with Electronics, costs 240 shields and 4 gold/turn; in play: Adds 50% to Factory/Mfg Plant output; halves factory pollution; no meltdown risk. |
| BLD-20 | Library | Library | P0 | Cost 80, upkeep 1, requires Writing. +50% science. | Library buildable with Writing, costs 80 shields and 1 gold/turn; in play: +50% science. |
| BLD-21 | Manufacturing Plant | Manufacturing Plant | P1 | Cost 320, upkeep 6, requires Robotics and Factory. Another +50% shields (on top of Factory); more pollution. | Manufacturing Plant buildable with Robotics, costs 320 shields and 6 gold/turn; in play: Another +50% shields (on top of Factory); more pollution. |
| BLD-22 | Marketplace | Marketplace | P0 | Cost 80, upkeep 1, requires Currency. +50% tax and luxury. | Marketplace buildable with Currency, costs 80 shields and 1 gold/turn; in play: +50% tax and luxury. |
| BLD-23 | Mass Transit | Mass Transit | P1 | Cost 160, upkeep 4, requires Mass Production. Removes pollution caused by population. | Mass Transit buildable with Mass Production, costs 160 shields and 4 gold/turn; in play: Removes pollution caused by population. |
| BLD-24 | Nuclear Plant | - | P1 | Cost 160, upkeep 2, requires Nuclear Power and Factory. As Hydro Plant but meltdown risk in disorder until Fusion Power. | Nuclear Plant buildable with Nuclear Power, costs 160 shields and 2 gold/turn; in play: As Hydro Plant but meltdown risk in disorder until Fusion Power. |
| BLD-25 | Offshore Platform | Offshore Platform | P1 | Cost 160, upkeep 3, requires Miniaturization. +1 shield on worked ocean tiles. Coastal only. | Offshore Platform buildable with Miniaturization, costs 160 shields and 3 gold/turn; in play: +1 shield on worked ocean tiles. |
| BLD-26 | Palace | Palace | P0 | Cost 100, upkeep 0, requires Masonry. Marks the capital; no corruption there; corruption elsewhere scales with distance to it. Free in first city; only one; building it elsewhere moves the capital. | Palace buildable with Masonry, costs 100 shields and 0 gold/turn; in play: Marks the capital; no corruption there; corruption elsewhere scales with distance to it. |
| BLD-27 | Police Station | Police Station | P1 | Cost 60, upkeep 2, requires Communism. Each unit abroad causes 1 less unhappy (Republic/Democracy). Also -1 unhappy per unit abroad (Republic/Democracy). | Police Station buildable with Communism, costs 60 shields and 2 gold/turn; in play: Each unit abroad causes 1 less unhappy (Republic/Democracy). |
| BLD-28 | Port Facility | Port Facility | P1 | Cost 80, upkeep 3, requires Amphibious Warfare. Ships built here are veteran; ships resting a turn fully repaired. Coastal only. | Port Facility buildable with Amphibious Warfare, costs 80 shields and 3 gold/turn; in play: Ships built here are veteran; ships resting a turn fully repaired. |
| BLD-29 | Power Plant | Power Plant | P1 | Cost 160, upkeep 4, requires Refining and Factory. Adds 50% to Factory/Mfg Plant output (pollutes). | Power Plant buildable with Refining, costs 160 shields and 4 gold/turn; in play: Adds 50% to Factory/Mfg Plant output (pollutes). |
| BLD-30 | Recycling Center | Recycling Center | P1 | Cost 200, upkeep 2, requires Recycling. Cuts production pollution to one third. | Recycling Center buildable with Recycling, costs 200 shields and 2 gold/turn; in play: Cuts production pollution to one third. |
| BLD-31 | Research Lab | Research Lab | P1 | Cost 160, upkeep 3, requires Computers and University. Another +50% science (with Library and University). | Research Lab buildable with Computers, costs 160 shields and 3 gold/turn; in play: Another +50% science (with Library and University). |
| BLD-32 | SAM Missile Battery | Flak Battery | P1 | Cost 100, upkeep 2, requires Rocketry. Doubles defence vs air and missiles (not nukes). | SAM Missile Battery buildable with Rocketry, costs 100 shields and 2 gold/turn; in play: Doubles defence vs air and missiles (not nukes). |
| BLD-33 | SDI Defense | - | P1 | Cost 200, upkeep 4, requires Laser. Blocks nuclear attacks within 3 tiles; doubles defence vs missiles. | SDI Defense buildable with Laser, costs 200 shields and 4 gold/turn; in play: Blocks nuclear attacks within 3 tiles; doubles defence vs missiles. |
| BLD-34 | SS Component | Drive Component | P1 | Cost 160, upkeep 0, requires Plastics. Spaceship propulsion part: thrust or fuel (built in pairs). Thrust or fuel; needs Apollo. Max 16. | SS Component buildable with Plastics, costs 160 shields and 0 gold/turn; in play: Spaceship propulsion part: thrust or fuel (built in pairs). |
| BLD-35 | SS Module | Habitat Module | P1 | Cost 320, upkeep 0, requires Superconductor. Spaceship habitation, life support or solar panel. Habitation / life support / solar; needs Apollo. Max 12. | SS Module buildable with Superconductor, costs 320 shields and 0 gold/turn; in play: Spaceship habitation, life support or solar panel. |
| BLD-36 | SS Structural | Space Truss | P1 | Cost 80, upkeep 0, requires Space Flight. Spaceship frame that connects other parts. Needs Apollo Program built by any civ. Max 39. | SS Structural buildable with Space Flight, costs 80 shields and 0 gold/turn; in play: Spaceship frame that connects other parts. |
| BLD-37 | Sewer System (?) | Sewer System | P0 | Cost 120, upkeep 2, requires Sanitation and Aqueduct. Lets the city grow past size 16 (see note). Growth cap: needed beyond size 16 in original rules (wiki page says 12). | Sewer System buildable with Sanitation, costs 120 shields and 2 gold/turn; in play: Lets the city grow past size 16 (see note). |
| BLD-38 | Solar Plant | - | P1 | Cost 320, upkeep 4, requires Environmentalism and Factory. Adds 50% to Factory/Mfg Plant output with no factory pollution; lowers global warming risk. | Solar Plant buildable with Environmentalism, costs 320 shields and 4 gold/turn; in play: Adds 50% to Factory/Mfg Plant output with no factory pollution; lowers global warming risk. |
| BLD-39 | Stock Exchange | Stock Exchange | P1 | Cost 160, upkeep 4, requires Economics and Bank. Another +50% tax and luxury (with Marketplace and Bank). | Stock Exchange buildable with Economics, costs 160 shields and 4 gold/turn; in play: Another +50% tax and luxury (with Marketplace and Bank). |
| BLD-40 | Superhighways | - | P1 | Cost 200, upkeep 5, requires Automobile. +50% trade on tiles with roads/railroads (not farmland) and better trade route income. +50% trade on road/rail tiles (not farmland); raises trade route revenue. | Superhighways buildable with Automobile, costs 200 shields and 5 gold/turn; in play: +50% trade on tiles with roads/railroads (not farmland) and better trade route income. |
| BLD-41 | Supermarket | - | P1 | Cost 80, upkeep 3, requires Refrigeration. Farmland tiles give +50% food. Farmland +50% food; city tile counts as farmland. | Supermarket buildable with Refrigeration, costs 80 shields and 3 gold/turn; in play: Farmland tiles give +50% food. |
| BLD-42 | Temple | Temple | P0 | Cost 40, upkeep 1, requires Ceremonial Burial. 1 unhappy becomes content (2 after Mysticism); Oracle doubles it. 1 content (+1 with Mysticism); doubled by Oracle. | Temple buildable with Ceremonial Burial, costs 40 shields and 1 gold/turn; in play: 1 unhappy becomes content (2 after Mysticism); Oracle doubles it. |
| BLD-43 | University | University | P0 | Cost 160, upkeep 3, requires University and Library. Another +50% science (with Library). | University buildable with University, costs 160 shields and 3 gold/turn; in play: Another +50% science (with Library). |

### WON: Wonders of the World (37)

- **WON-01** Wonders are unique [P0]: Each of the 28 wonders can exist once in the world; built with shields like improvements (cannot be sold, no upkeep). *Accept:* Second civ cannot start a wonder already completed; wonder has no upkeep.
- **WON-02** Wonder race (Epoch: freeBuildingSwitch) [P0]: When another civ completes a wonder you are building, you are told and must switch; shields keep their category (wonder->wonder free). *Accept:* Losing a race prompts a production change without penalty to another wonder.
- **WON-03** Wonder completion notice [P0]: Completion is announced to all civs; Wonders report updated. *Accept:* Global notice on completion.
- **WON-04** Wonder obsolescence (Epoch: obsoleteBy (owner)) [P0] (?): Wonders with an obsoleting advance stop working (effect ends; still count for score). Civ II ties expiry to the owner learning the advance (verify; some sources say any civ). *Accept:* Great Wall walls vanish after its obsoleting tech is learned.
- **WON-05** Wonder lost on city destruction [P1]: If the host city is destroyed the wonder is lost forever ('lost' in report); captured city transfers it. *Accept:* Destroyed city's wonder shows as lost and can't be rebuilt.
- **WON-06** Caravans help wonders [P0]: Caravan/Freight add their full shield cost to a wonder in progress in the city they enter. *Accept:* A Caravan entering a city building a wonder can add its 50 shields to it.
- **WON-07** Buying wonders [P1] (?): Wonders can be bought at double the improvement rate. *Accept:* Buy price for a wonder is ~2x a building with same remaining shields.
- **WON-08** Wonder scope [P1]: Effects are city-only, continent-only, civ-wide or world-wide as listed in the table. *Accept:* Colossus affects only its city; Michelangelo all cities.
- **WON-09** Wonder score [P0]: +20 score per wonder. *Accept:* Score increases by 20.

| ID | Civ II | Epoch II | Pri | Rule | Accept |
|---|---|---|---|---|---|
| WON-10 | Pyramids (?) | Terraces of Toil (Epoch uses +25% shields (original Civ II manual text); wiki data says Granary in every city) | P1 | Ancient; cost 200; requires Masonry; obsolete -; scope civ (granary reading) / city (+25% reading). (?) Wiki data: acts as a Granary in every city. Original manual text: +25% shields in its city. | Pyramids costs 200, needs Masonry, and in play: Wiki data: acts as a Granary in every city. Original manual text: +25% shields in its city. |
| WON-11 | Hanging Gardens (?) | Sky Gardens (Epoch: +1 content all cities; Civ II: +1 all, +3 in host city (wiki)) | P1 | Ancient; cost 200; requires Pottery; obsolete Railroad; scope civ. +1 content in every city (+3 in its own city, per wiki). | Hanging Gardens costs 200, needs Pottery, stops working after Railroad; and in play: +1 content in every city (+3 in its own city, per wiki). |
| WON-12 | Colossus | Colossus of Dawn | P1 | Ancient; cost 200; requires Bronze Working; obsolete Flight; scope city. +1 trade on every tile already producing trade in its city. | Colossus costs 200, needs Bronze Working, stops working after Flight; and in play: +1 trade on every tile already producing trade in its city. |
| WON-13 | Lighthouse | Beacon of the Straits | P1 | Ancient; cost 200; requires Map Making; obsolete Magnetism; scope civ. Triremes safe at sea; new ships veteran; +1 move for ships. | Lighthouse costs 200, needs Map Making, stops working after Magnetism; and in play: Triremes safe at sea; new ships veteran; +1 move for ships. |
| WON-14 | Great Library | Archive of Ages | P1 | Ancient; cost 300; requires Literacy; obsolete Electricity; scope civ. Gives any advance already known by two or more other civs. | Great Library costs 300, needs Literacy, stops working after Electricity; and in play: Gives any advance already known by two or more other civs. |
| WON-15 | Oracle | Oracle of Epochs (Epoch: +2 happy in all cities, no obsolescence; Civ II: doubles Temples, obsolete with Theology) | P1 | Ancient; cost 300; requires Mysticism; obsolete Theology; scope civ. Doubles the effect of Temples in all your cities. | Oracle costs 300, needs Mysticism, stops working after Theology; and in play: Doubles the effect of Temples in all your cities. |
| WON-16 | Great Wall | Rampart of Ages | P1 | Ancient; cost 300; requires Masonry; obsolete Metallurgy; scope civ. Acts as City Walls in all your cities; doubles defence vs barbarians; AI more inclined to peace. | Great Wall costs 300, needs Masonry, stops working after Metallurgy; and in play: Acts as City Walls in all your cities; doubles defence vs barbarians; AI more inclined to peace. |
| WON-17 | Sun Tzu's War Academy | Drillfield of the Strategist | P1 | Renaissance; cost 300; requires Feudalism; obsolete Mobile Warfare; scope civ. New ground units veteran; ground units that win combat become veteran. | Sun Tzu's War Academy costs 300, needs Feudalism, stops working after Mobile Warfare; and in play: New ground units veteran; ground units that win combat become veteran. |
| WON-18 | King Richard's Crusade | Ironworks (loose analogue only (Epoch Ironworks: Industrialization, +50% shields)) | P1 | Renaissance; cost 300; requires Engineering; obsolete Industrialization; scope city. +1 shield on every worked tile of its city. | King Richard's Crusade costs 300, needs Engineering, stops working after Industrialization; and in play: +1 shield on every worked tile of its city. |
| WON-19 | Marco Polo's Embassy | Caravanserai of Envoys | P1 | Renaissance; cost 200; requires Trade; obsolete Communism; scope civ. Embassy with every civ. | Marco Polo's Embassy costs 200, needs Trade, stops working after Communism; and in play: Embassy with every civ. |
| WON-20 | Michelangelo's Chapel | Choir of Vaults | P1 | Renaissance; cost 400; requires Monotheism; obsolete -; scope civ. Counts as a Cathedral in every city. | Michelangelo's Chapel costs 400, needs Monotheism, and in play: Counts as a Cathedral in every city. |
| WON-21 | Copernicus' Observatory | Star Vault | P1 | Renaissance; cost 300; requires Astronomy; obsolete -; scope city. +50% science in its city. | Copernicus' Observatory costs 300, needs Astronomy, and in play: +50% science in its city. |
| WON-22 | Magellan's Expedition | - | P1 | Renaissance; cost 400; requires Navigation; obsolete -; scope civ. +2 moves for all your ships. | Magellan's Expedition costs 400, needs Navigation, and in play: +2 moves for all your ships. |
| WON-23 | Shakespeare's Theatre | Grand Playhouse | P1 | Renaissance; cost 300; requires Medicine; obsolete -; scope city. No unhappy citizens in its city. | Shakespeare's Theatre costs 300, needs Medicine, and in play: No unhappy citizens in its city. |
| WON-24 | Leonardo's Workshop | Tinker's Workshop | P1 | Industrial; cost 400; requires Invention; obsolete Automobile; scope civ. Upgrades one obsolete unit per turn to its modern replacement. | Leonardo's Workshop costs 400, needs Invention, stops working after Automobile; and in play: Upgrades one obsolete unit per turn to its modern replacement. |
| WON-25 | J. S. Bach's Cathedral (?) | Sun Temple (loose analogue only (Epoch Sun Temple: Theology, temples calm 2)) | P1 | Industrial; cost 400; requires Theology; obsolete -; scope continent (manual) / civ (observed). 2 fewer unhappy in every city (manual says same continent; observed empire-wide). | J. S. Bach's Cathedral costs 400, needs Theology, and in play: 2 fewer unhappy in every city (manual says same continent; observed empire-wide). |
| WON-26 | Isaac Newton's College | Orrery of Laws | P1 | Industrial; cost 400; requires Theory of Gravity; obsolete -; scope city. +100% science in its city. | Isaac Newton's College costs 400, needs Theory of Gravity, and in play: +100% science in its city. |
| WON-27 | Adam Smith's Trading Company | Counting House of Plenty | P1 | Industrial; cost 400; requires Economics; obsolete -; scope civ. Pays upkeep of every building that costs 1 gold. | Adam Smith's Trading Company costs 400, needs Economics, and in play: Pays upkeep of every building that costs 1 gold. |
| WON-28 | Darwin's Voyage | Voyage of Origins | P1 | Industrial; cost 400; requires Railroad; obsolete -; scope once. Grants two immediate advances (research boost). | Darwin's Voyage costs 400, needs Railroad, and in play: Grants two immediate advances (research boost). |
| WON-29 | Statue of Liberty | Hall of Free Assembly (Epoch effect differs (no war weariness; 1-turn revolutions)) | P1 | Industrial; cost 400; requires Democracy; obsolete -; scope civ. Choose any government, even unresearched, and change without anarchy. | Statue of Liberty costs 400, needs Democracy, and in play: Choose any government, even unresearched, and change without anarchy. |
| WON-30 | Eiffel Tower (?) | - | P1 | Industrial; cost 300; requires Steam Engine; obsolete -; scope civ. (?) Improves how other civs see you: reputation reset and faster forgiveness (AI attitude boost). Civ II v1 manual: +25% to AI attitude improvement / reputation reset; wiki: forgives past mistakes (reputation). | Eiffel Tower costs 300, needs Steam Engine, and in play: Improves how other civs see you: reputation reset and faster forgiveness (AI attitude boost). |
| WON-31 | Women's Suffrage | Suffrage Monument | P1 | Modern; cost 600; requires Industrialization; obsolete -; scope civ. Counts as a Police Station in every city. | Women's Suffrage costs 600, needs Industrialization, and in play: Counts as a Police Station in every city. |
| WON-32 | Hoover Dam | Great Turbine Dam | P1 | Modern; cost 600; requires Electronics; obsolete -; scope civ (manual: continent). Counts as a Hydro Plant in every city (manual: same continent). | Hoover Dam costs 600, needs Electronics, and in play: Counts as a Hydro Plant in every city (manual: same continent). |
| WON-33 | Manhattan Project | - | P1 | Modern; cost 600; requires Nuclear Fission; obsolete -; scope world. Lets every civ with Rocketry build Nuclear Missiles. | Manhattan Project costs 600, needs Nuclear Fission, and in play: Lets every civ with Rocketry build Nuclear Missiles. |
| WON-34 | United Nations | - | P1 | Modern; cost 600; requires Communism; obsolete -; scope civ. Embassy with all civs; enemies pressured to accept peace; Democracy senate only 50% binding. | United Nations costs 600, needs Communism, and in play: Embassy with all civs; enemies pressured to accept peace; Democracy senate only 50% binding. |
| WON-35 | Apollo Program | Epoch Spire | P1 | Modern; cost 600; requires Space Flight; obsolete -; scope world. Reveals all cities/map to everyone; allows all civs with the techs to build spaceship parts. | Apollo Program costs 600, needs Space Flight, and in play: Reveals all cities/map to everyone; allows all civs with the techs to build spaceship parts. |
| WON-36 | SETI Program | Listening Array | P1 | Modern; cost 600; requires Computers; obsolete -; scope civ. Counts as a Research Lab in every city. | SETI Program costs 600, needs Computers, and in play: Counts as a Research Lab in every city. |
| WON-37 | Cure for Cancer | Panacea Institute | P1 | Modern; cost 600; requires Genetic Engineering; obsolete -; scope civ. +1 happy (content to happy) in every city of the owner. | Cure for Cancer costs 600, needs Genetic Engineering, and in play: +1 happy (content to happy) in every city of the owner. |

### UNIT: Unit rules (25)

- **UNIT-01** Unit statistics (Epoch: UnitType) [P0]: Every unit type has Attack, Defence, Moves, Hit Points (x10), Firepower, cost, prerequisite and obsolescence. *Accept:* Unit info/Civilopedia shows A/D/M/HP/FP for every type.
- **UNIT-02** Unit domains (Epoch: domain) [P0]: Ground, Sea and Air domains with domain-specific movement. *Accept:* Ships cannot enter land except cities; land units cannot enter ocean except aboard transports.
- **UNIT-03** Veteran status (Epoch: veteran (4 levels)) [P0]: Veterans get +50% attack and defence. Won combats give 50% chance of promotion; Barracks/Port Facility/Airport produce veterans of their domain; Sun Tzu for ground units; Lighthouse for ships. *Accept:* Barracks-built unit shows 'Veteran'.
- **UNIT-04** Single veteran level (Epoch: Recruit/Veteran/Hardened/Elite levels) [P1]: Civ II has only one veteran level (no Hardened/Elite). *Accept:* Unit either is or is not veteran.
- **UNIT-05** Obsolete units remain [P1]: Obsolete units stay in play and can be upgraded only via Leonardo's Workshop. *Accept:* Existing Phalanx remains after Feudalism.
- **UNIT-06** Unit upkeep types [P0] (?): Shield upkeep per government, food upkeep for Settlers/Engineers, and war-weariness unhappiness; Diplomats/Spies/Caravans/Freight/Explorer cause no unhappiness. *Accept:* A Caravan in the field causes no Republic unhappiness.
- **UNIT-07** Non-combat units [P0]: Units with 0 attack (Settlers, Engineers, Diplomat, Spy, Caravan, Freight, Explorer) cannot attack. *Accept:* Attack order unavailable to Settlers.
- **UNIT-08** Sight radius [P1]: Most units see 1 tile; ships like Destroyer/Cruiser/AEGIS/Battleship/Carrier/Submarine, air units, and Spies see 2. *Accept:* Destroyer reveals tiles 2 away.
- **UNIT-09** Unit healing [P0] (?): Damaged units recover HP each turn they do not move: ~10% in field, more in fortress, ~1/3 in city; full repair with Barracks (ground), Port Facility (sea), Airport (air). Air units heal only in city/airbase/carrier. *Accept:* Damaged unit in Barracks city is full HP next turn.
- **UNIT-10** Damage slows units [P0]: Movement allowance is reduced in proportion to lost HP (sea units never below 2; air units unaffected). *Accept:* Half-damaged 2-move unit has 1 move.
- **UNIT-11** Unit shields and health bar [P0]: Each unit sprite shows a civ-coloured shield with an order letter (F, S, G, K...) and a health bar (green/yellow/red). *Accept:* Map sprite shows shield letter and coloured bar.
- **UNIT-12** Stack display [P1]: Multiple units on a tile show a stacked shield; the best defender is drawn on top. *Accept:* Stack indicator visible for >1 unit.
- **UNIT-13** Unit capacity limits [P3] (?): Engine limits on total units per game (2048) and cities (255). *Accept:* No crash at unit limits.
- **UNIT-14** Barbarian Leader (Epoch: barbLeader) [P2] (?): Barbarian Leader unit accompanies barbarian stacks; if caught alone it is captured for ransom (50-150 gold by barbarian level; typical 100). *Accept:* Defeating a lone leader pays ransom gold.
- **UNIT-15** Leonardo upgrades (Epoch: Tinker's Workshop) [P1]: With Leonardo's Workshop one obsolete unit is upgraded each turn (to its upgrade path in the Units table). *Accept:* A Phalanx becomes Pikemen the turn after Feudalism with Leonardo.
- **UNIT-16** Mounted flag (Pikemen bonus) (Epoch: mounted/antiMounted) [P1]: Horse units (Horsemen, Chariot, Elephant, Crusaders, Knights, Dragoons, Cavalry) are 'mounted' for Pikemen's x2 defence. *Accept:* Pikemen defend at 4 vs Knights.
- **UNIT-17** Ignore ZOC flag (Epoch: ignoreZoc) [P1]: Explorer, Partisans, Diplomat, Spy, Caravan, Freight ignore zones of control. *Accept:* Caravan moves between two enemy units' ZOC tiles.
- **UNIT-18** Terrain-as-road flag (Epoch: allTerrainAsRoad) [P1]: Explorer, Partisans, Alpine Troops treat all land as road (1/3 MP per tile). *Accept:* Alpine Troops cross 3 mountains in one turn.
- **UNIT-19** Submarine flag [P1] (?): Submarines are invisible to units other than adjacent Destroyers/Cruisers/AEGIS/Helicopters and can carry missiles; they can only attack ships. *Accept:* Submarine not drawn for enemy unless an adjacent detector is present.
- **UNIT-20** Coastal/unsafe trireme (Epoch: coastalOnly) [P1]: Trireme must end turn next to land or risk being lost at sea (human player only); Lighthouse makes it safe; Seafaring/Navigation reduce risk. *Accept:* Trireme ending a turn in open sea may sink; not with Lighthouse.
- **UNIT-21** Carrier and missile basing (Epoch: carriesAir) [P1]: Carrier holds 8 air units; Submarine holds 8 missiles. *Accept:* Fighter can land on a Carrier and refuel.
- **UNIT-22** Paradrop (Epoch: paradropRange) [P1]: Paratroopers starting in a city or airbase may drop onto any land tile within 10 tiles that is not enemy-occupied, then cannot move further that turn. *Accept:* Paratrooper drop succeeds within 10 tiles.
- **UNIT-23** Amphibious assault (Epoch: amphibious) [P1]: Only Marines may attack from a ship directly onto land. *Accept:* Riflemen aboard a Transport cannot attack an adjacent city.
- **UNIT-24** Helicopter (Epoch: hpDrain) [P1]: Helicopters can stay in the air indefinitely but lose HP each turn not ending in a city/airbase; can be attacked by ground/sea units; cannot capture cities; forfeit villages. *Accept:* Helicopter outside city loses HP at turn start.
- **UNIT-25** Units cannot capture from air [P1]: Air units cannot capture cities or enter enemy cities (except to attack). *Accept:* Bomber cannot capture an empty city.

### UT: Unit types (52)

| ID | Civ II | Epoch II | Pri | Rule | Accept |
|---|---|---|---|---|---|
| UT-01 | AEGIS Cruiser | Shield Cruiser | P1 | Sea A8 D8 M5 HP30 FP2; cost 100; requires Rocketry; obsolete by - (upgrades to -). x5 defence vs air and missiles; sees 2. | AEGIS Cruiser exists with A/D/M 8/8/5, HP 30, FP 2, cost 100, prerequisite Rocketry. |
| UT-02 | Alpine Troops | Alpine Troops | P1 | Ground A5 D5 M1 HP20 FP1; cost 50; requires Tactics; obsolete by - (upgrades to -). All terrain as road. | Alpine Troops exists with A/D/M 5/5/1, HP 20, FP 1, cost 50, prerequisite Tactics. |
| UT-03 | Archers | Archer | P0 | Ground A3 D2 M1 HP10 FP1; cost 30; requires Warrior Code; obsolete by Gunpowder (upgrades to Musketeers). | Archers exists with A/D/M 3/2/1, HP 10, FP 1, cost 30, prerequisite Warrior Code. |
| UT-04 | Armor | Armor | P1 | Ground A10 D5 M3 HP30 FP1; cost 80; requires Mobile Warfare; obsolete by - (upgrades to -). | Armor exists with A/D/M 10/5/3, HP 30, FP 1, cost 80, prerequisite Mobile Warfare. |
| UT-05 | Artillery | Artillery | P1 | Ground A10 D1 M1 HP20 FP2; cost 50; requires Machine Tools; obsolete by Robotics (upgrades to Howitzer). | Artillery exists with A/D/M 10/1/1, HP 20, FP 2, cost 50, prerequisite Machine Tools. |
| UT-06 | Battleship | Battleship | P1 | Sea A12 D12 M4 HP40 FP2; cost 160; requires Automobile; obsolete by - (upgrades to -). Sees 2. | Battleship exists with A/D/M 12/12/4, HP 40, FP 2, cost 160, prerequisite Automobile. |
| UT-07 | Bomber | Bomber | P1 | Air A12 D1 M8 HP20 FP2; cost 120; requires Advanced Flight; obsolete by Stealth (upgrades to -). Range 2 turns; cannot be attacked except by fighters; sees 2. | Bomber exists with A/D/M 12/1/8, HP 20, FP 2, cost 120, prerequisite Advanced Flight. |
| UT-08 | Cannon | Cannon | P1 | Ground A8 D1 M1 HP20 FP1; cost 40; requires Metallurgy; obsolete by Machine Tools (upgrades to Artillery). | Cannon exists with A/D/M 8/1/1, HP 20, FP 1, cost 40, prerequisite Metallurgy. |
| UT-09 | Caravan | Caravan | P0 | Ground A0 D1 M1 HP10 FP1; cost 50; requires Trade; obsolete by Corporation (upgrades to Freight). Trade route / help wonder; ignores ZOC. | Caravan exists with A/D/M 0/1/1, HP 10, FP 1, cost 50, prerequisite Trade. |
| UT-10 | Caravel | Caravel | P1 | Sea A2 D1 M3 HP10 FP1; cost 40; requires Navigation; obsolete by Magnetism (upgrades to Galleon). Carries 3. | Caravel exists with A/D/M 2/1/3, HP 10, FP 1, cost 40, prerequisite Navigation. |
| UT-11 | Carrier | Carrier | P1 | Sea A1 D9 M5 HP40 FP2; cost 160; requires Advanced Flight; obsolete by - (upgrades to -). Carries 8 air units. | Carrier exists with A/D/M 1/9/5, HP 40, FP 2, cost 160, prerequisite Advanced Flight. |
| UT-12 | Catapult | Catapult | P0 | Ground A6 D1 M1 HP10 FP1; cost 40; requires Mathematics; obsolete by Metallurgy (upgrades to Cannon). | Catapult exists with A/D/M 6/1/1, HP 10, FP 1, cost 40, prerequisite Mathematics. |
| UT-13 | Cavalry | Cavalry | P1 | Ground A8 D3 M2 HP20 FP1; cost 60; requires Tactics; obsolete by Mobile Warfare (upgrades to -). Mounted. | Cavalry exists with A/D/M 8/3/2, HP 20, FP 1, cost 60, prerequisite Tactics. |
| UT-14 | Chariot | Chariot | P1 | Ground A3 D1 M2 HP10 FP1; cost 30; requires Wheel; obsolete by Polytheism (upgrades to Elephant). Mounted. | Chariot exists with A/D/M 3/1/2, HP 10, FP 1, cost 30, prerequisite Wheel. |
| UT-15 | Cruise Msl | Cruise Missile | P1 | Air A18 D0 M12 HP10 FP3; cost 60; requires Rocketry; obsolete by - (upgrades to -). One-shot; range 1 turn. | Cruise Msl exists with A/D/M 18/0/12, HP 10, FP 3, cost 60, prerequisite Rocketry. |
| UT-16 | Cruiser | Cruiser | P1 | Sea A6 D6 M5 HP30 FP2; cost 80; requires Steel; obsolete by Rocketry (upgrades to AEGIS Cruiser). Sees 2; detects subs. | Cruiser exists with A/D/M 6/6/5, HP 30, FP 2, cost 80, prerequisite Steel. |
| UT-17 | Crusaders | Crusader | P1 | Ground A5 D1 M2 HP10 FP1; cost 40; requires Monotheism; obsolete by Leadership (upgrades to Dragoons). Mounted. | Crusaders exists with A/D/M 5/1/2, HP 10, FP 1, cost 40, prerequisite Monotheism. |
| UT-18 | Destroyer | Destroyer | P1 | Sea A4 D4 M6 HP30 FP1; cost 60; requires Electricity; obsolete by - (upgrades to -). Sees 2; detects submarines. | Destroyer exists with A/D/M 4/4/6, HP 30, FP 1, cost 60, prerequisite Electricity. |
| UT-19 | Diplomat (?) | Envoy | P0 | Ground A0 D1 M2 HP10 FP1; cost 30; requires Writing; obsolete by Espionage (upgrades to Spy). Espionage missions (consumed); ignores ZOC. | Diplomat exists with A/D/M 0/1/2, HP 10, FP 1, cost 30, prerequisite Writing. |
| UT-20 | Dragoons | Dragoons | P1 | Ground A5 D2 M2 HP20 FP1; cost 50; requires Leadership; obsolete by Tactics (upgrades to Cavalry). Mounted. | Dragoons exists with A/D/M 5/2/2, HP 20, FP 1, cost 50, prerequisite Leadership. |
| UT-21 | Elephant | War Elephant | P1 | Ground A4 D1 M2 HP10 FP1; cost 40; requires Polytheism; obsolete by Monotheism (upgrades to Crusaders). Mounted. | Elephant exists with A/D/M 4/1/2, HP 10, FP 1, cost 40, prerequisite Polytheism. |
| UT-22 | Engineers | Engineers | P0 | Ground A0 D2 M2 HP20 FP1; cost 40; requires Explosives; obsolete by - (upgrades to -). Settler abilities at double speed; can Transform terrain. | Engineers exists with A/D/M 0/2/2, HP 20, FP 1, cost 40, prerequisite Explosives. |
| UT-23 | Explorer | Explorer | P2 | Ground A0 D1 M1 HP10 FP1; cost 30; requires Seafaring; obsolete by Guerrilla Warfare (upgrades to -). All terrain as road; ignores ZOC. | Explorer exists with A/D/M 0/1/1, HP 10, FP 1, cost 30, prerequisite Seafaring. |
| UT-24 | Fanatics | - | P2 | Ground A4 D4 M1 HP20 FP1; cost 20; requires Fundamentalism; obsolete by - (upgrades to -). Buildable only under Fundamentalism; no shield upkeep there. | Fanatics exists with A/D/M 4/4/1, HP 20, FP 1, cost 20, prerequisite Fundamentalism. |
| UT-25 | Fighter | Fighter | P1 | Air A4 D3 M10 HP20 FP2; cost 60; requires Flight; obsolete by Stealth (upgrades to -). Range 1 turn; can attack air units; sees 2. | Fighter exists with A/D/M 4/3/10, HP 20, FP 2, cost 60, prerequisite Flight. |
| UT-26 | Freight | Freight | P1 | Ground A0 D1 M2 HP10 FP1; cost 50; requires Corporation; obsolete by - (upgrades to -). As Caravan, 50% more trade revenue. | Freight exists with A/D/M 0/1/2, HP 10, FP 1, cost 50, prerequisite Corporation. |
| UT-27 | Frigate | Frigate | P1 | Sea A4 D2 M4 HP20 FP1; cost 50; requires Magnetism; obsolete by Electricity (upgrades to -). Carries 2. | Frigate exists with A/D/M 4/2/4, HP 20, FP 1, cost 50, prerequisite Magnetism. |
| UT-28 | Galleon | Galleon | P1 | Sea A0 D2 M4 HP20 FP1; cost 40; requires Magnetism; obsolete by Industrialization (upgrades to Transport). Carries 4. | Galleon exists with A/D/M 0/2/4, HP 20, FP 1, cost 40, prerequisite Magnetism. |
| UT-29 | Helicopter | Helicopter | P1 | Air A10 D3 M6 HP20 FP2; cost 100; requires Combined Arms; obsolete by - (upgrades to -). Can stay aloft but loses HP each turn outside a city; anyone can attack it; sees 2; detects subs. | Helicopter exists with A/D/M 10/3/6, HP 20, FP 2, cost 100, prerequisite Combined Arms. |
| UT-30 | Horsemen | Horseman | P0 | Ground A2 D1 M2 HP10 FP1; cost 20; requires Horseback Riding; obsolete by Chivalry (upgrades to Knights). Mounted. | Horsemen exists with A/D/M 2/1/2, HP 10, FP 1, cost 20, prerequisite Horseback Riding. |
| UT-31 | Howitzer | Howitzer | P1 | Ground A12 D2 M2 HP30 FP2; cost 70; requires Robotics; obsolete by - (upgrades to -). Ignores City Walls. | Howitzer exists with A/D/M 12/2/2, HP 30, FP 2, cost 70, prerequisite Robotics. |
| UT-32 | Ironclad | Ironclad | P1 | Sea A4 D4 M4 HP30 FP1; cost 60; requires Steam Engine; obsolete by Electricity (upgrades to Destroyer). | Ironclad exists with A/D/M 4/4/4, HP 30, FP 1, cost 60, prerequisite Steam Engine. |
| UT-33 | Knights | Knight | P1 | Ground A4 D2 M2 HP10 FP1; cost 40; requires Chivalry; obsolete by Leadership (upgrades to Dragoons). Mounted. | Knights exists with A/D/M 4/2/2, HP 10, FP 1, cost 40, prerequisite Chivalry. |
| UT-34 | Legion | Swordsman | P0 | Ground A4 D2 M1 HP10 FP1; cost 40; requires Iron Working; obsolete by Gunpowder (upgrades to Musketeers). | Legion exists with A/D/M 4/2/1, HP 10, FP 1, cost 40, prerequisite Iron Working. |
| UT-35 | Marines | Landing Corps | P1 | Ground A8 D5 M1 HP20 FP1; cost 60; requires Amphibious Warfare; obsolete by - (upgrades to -). May attack from a ship. | Marines exists with A/D/M 8/5/1, HP 20, FP 1, cost 60, prerequisite Amphibious Warfare. |
| UT-36 | Mech. Inf | Mech. Infantry | P1 | Ground A6 D6 M3 HP30 FP1; cost 50; requires Labor Union; obsolete by - (upgrades to -). | Mech. Inf exists with A/D/M 6/6/3, HP 30, FP 1, cost 50, prerequisite Labor Union. |
| UT-37 | Musketeers | Musketman | P0 | Ground A3 D3 M1 HP20 FP1; cost 30; requires Gunpowder; obsolete by Conscription (upgrades to Riflemen). | Musketeers exists with A/D/M 3/3/1, HP 20, FP 1, cost 30, prerequisite Gunpowder. |
| UT-38 | Nuclear Msl | - | P1 | Air A99 D0 M16 HP10 FP1; cost 160; requires Rocketry; obsolete by - (upgrades to -). One-shot nuke; requires Manhattan Project somewhere; range 1 turn. | Nuclear Msl exists with A/D/M 99/0/16, HP 10, FP 1, cost 160, prerequisite Rocketry. |
| UT-39 | Paratroopers | Paratroopers | P1 | Ground A6 D4 M1 HP20 FP1; cost 60; requires Combined Arms; obsolete by - (upgrades to -). Paradrop up to 10 tiles from a city/airbase. | Paratroopers exists with A/D/M 6/4/1, HP 20, FP 1, cost 60, prerequisite Combined Arms. |
| UT-40 | Partisans | Partisan | P1 | Ground A4 D4 M1 HP20 FP1; cost 50; requires Guerrilla Warfare; obsolete by - (upgrades to -). Ignores ZOC; all terrain as road; spawn when a qualifying city is captured. | Partisans exists with A/D/M 4/4/1, HP 20, FP 1, cost 50, prerequisite Guerrilla Warfare. |
| UT-41 | Phalanx | Spearman | P0 | Ground A1 D2 M1 HP10 FP1; cost 20; requires Bronze Working; obsolete by Feudalism (upgrades to Pikemen). | Phalanx exists with A/D/M 1/2/1, HP 10, FP 1, cost 20, prerequisite Bronze Working. |
| UT-42 | Pikemen | Pikeman | P1 | Ground A1 D2 M1 HP10 FP1; cost 20; requires Feudalism; obsolete by Gunpowder (upgrades to Musketeers). x2 defence vs mounted units. | Pikemen exists with A/D/M 1/2/1, HP 10, FP 1, cost 20, prerequisite Feudalism. |
| UT-43 | Riflemen | Rifleman | P1 | Ground A5 D4 M1 HP20 FP1; cost 40; requires Conscription; obsolete by - (upgrades to -). | Riflemen exists with A/D/M 5/4/1, HP 20, FP 1, cost 40, prerequisite Conscription. |
| UT-44 | Settlers (?) | Settler | P0 | Ground A0 D1 M1 HP20 FP1; cost 30; requires -; obsolete by Explosives (upgrades to Engineers). Founds cities, joins cities, terraforms, cleans pollution; costs 1 pop; eats 1-2 food. | Settlers exists with A/D/M 0/1/1, HP 20, FP 1, cost 30, prerequisite -. |
| UT-45 | Spy | Agent | P1 | Ground A0 D0 M3 HP10 FP1; cost 30; requires Espionage; obsolete by - (upgrades to -). Advanced missions, may survive; ignores ZOC; sees 2. | Spy exists with A/D/M 0/0/3, HP 10, FP 1, cost 30, prerequisite Espionage. |
| UT-46 | Stlth Bmbr | Stealth Bomber | P1 | Air A14 D5 M12 HP20 FP2; cost 160; requires Stealth; obsolete by - (upgrades to -). Range 2. | Stlth Bmbr exists with A/D/M 14/5/12, HP 20, FP 2, cost 160, prerequisite Stealth. |
| UT-47 | Stlth Ftr | Stealth Fighter | P1 | Air A8 D4 M14 HP20 FP2; cost 80; requires Stealth; obsolete by - (upgrades to -). Range 1; attacks air. | Stlth Ftr exists with A/D/M 8/4/14, HP 20, FP 2, cost 80, prerequisite Stealth. |
| UT-48 | Submarine | Submarine | P1 | Sea A10 D2 M3 HP30 FP2; cost 60; requires Combustion; obsolete by - (upgrades to -). Invisible to most; carries 8 missiles; attacks ships only. | Submarine exists with A/D/M 10/2/3, HP 30, FP 2, cost 60, prerequisite Combustion. |
| UT-49 | Transport | Transport | P1 | Sea A0 D3 M5 HP30 FP1; cost 50; requires Industrialization; obsolete by - (upgrades to -). Carries 8. | Transport exists with A/D/M 0/3/5, HP 30, FP 1, cost 50, prerequisite Industrialization. |
| UT-50 | Trireme | Trireme | P0 | Sea A1 D1 M3 HP10 FP1; cost 40; requires Map Making; obsolete by Navigation (upgrades to Caravel). Carries 2; must end turn next to land or may be lost (human only). | Trireme exists with A/D/M 1/1/3, HP 10, FP 1, cost 40, prerequisite Map Making. |
| UT-51 | Warriors | Warrior | P0 | Ground A1 D1 M1 HP10 FP1; cost 10; requires -; obsolete by Feudalism (upgrades to Pikemen). | Warriors exists with A/D/M 1/1/1, HP 10, FP 1, cost 10, prerequisite -. |
| UT-52 | Barbarian Leader (?) | barbarian leader flag | P2 | Ground A0 D0 M1 HP10 FP1; cost 0; requires -; obsolete by - (upgrades to -). Barbarian-only; captured alone for ransom. | Barbarian Leader exists with A/D/M 0/0/1, HP 10, FP 1, cost 0, prerequisite -. |

### MOVE: Movement, ZOC, transport, air & goto (15)

- **MOVE-01** Movement points [P0] (?): Units spend MP per terrain; a unit with full MP can always make at least one move; with partial MP less than the cost, entry succeeds probabilistically. *Accept:* 1-MP unit with 1/3 MP left may or may not enter a hill (chance).
- **MOVE-02** Zones of control [P0]: Land units exert ZOC on adjacent tiles; a ground unit cannot move from one tile adjacent to an enemy unit to another tile adjacent to an enemy unit, except into cities, onto own units, or onto/off transports. Allies do not block. *Accept:* Warrior adjacent to an enemy cannot slide to another tile adjacent to the same enemy.
- **MOVE-03** Sea movement [P0]: Ships move on ocean and into own/allied coastal cities. *Accept:* Ship cannot enter a land tile without a city.
- **MOVE-04** Transport loading (Epoch: transport) [P0]: Land units moving onto a ship in a city/coast board it; sentried units in port auto-board when ship leaves. Capacity per ship type. *Accept:* Four units fit a Galleon; the fifth refuses.
- **MOVE-05** Unload [P0]: 'u' unloads (activates) units aboard; they may move onto adjacent land. *Accept:* Unload makes cargo active and able to disembark.
- **MOVE-06** Air fuel (Epoch: fuel) [P0]: Air units have a range of 1 (Fighter, Stealth Fighter, missiles) or 2 (Bomber, Stealth Bomber) turns of MP and must end in a city, airbase or carrier by then or crash. *Accept:* Fighter that ends its turn away from a base is lost.
- **MOVE-07** Missiles one-way (Epoch: missile) [P1]: Cruise and Nuclear missiles are destroyed after attacking. *Accept:* Cruise missile removed after its attack.
- **MOVE-08** Fighter interception [P1]: Only Fighters/Stealth Fighters may attack air units in flight; other units can't attack air (except Helicopters, which anyone can attack). *Accept:* Infantry cannot attack a Bomber over land.
- **MOVE-09** Bombers stay aloft [P2]: Bombers remain on map for a turn after attacking (2-turn range). *Accept:* Bomber attack does not end its flight.
- **MOVE-10** Go To (Epoch: goto) [P0]: Goto moves a unit along a computed path over several turns; 'g' then click; also goto city by name. *Accept:* Unit reaches a distant tile automatically.
- **MOVE-11** Airlift [P1]: Units in a city with an Airport can be airlifted to another friendly Airport city ('l'), one per city per turn; arrive with no moves. *Accept:* Airlift moves a unit between two Airport cities instantly.
- **MOVE-12** Go home [P2]: 'h' outside a city sends the unit to its home city. *Accept:* Unit auto-paths home.
- **MOVE-13** Explore (Epoch: explore) [P1]: 'x' auto-explores unknown territory until nothing left. *Accept:* Explorer on auto uncovers the continent.
- **MOVE-14** Enemy territory [P2]: No borders in Civ II; peace treaty lets you ask trespassing units near your cities to leave. *Accept:* No culture borders drawn.
- **MOVE-15** Allied cities [P2]: Allied units can enter each other's cities and are healed there. *Accept:* Unit enters ally city without combat.

### CBT: Combat (24)

- **CBT-01** Combat rounds (Epoch: combat.ts rounds) [P0]: Combat repeats rounds; each round the attacker wins with probability A/(A+D) (modified strengths); the loser loses 10 x winner's firepower HP; ends when one side reaches 0. *Accept:* Statistical test: 4 vs 2 equal HP/FP wins well over 50%.
- **CBT-02** Hit points and firepower (Epoch: hp/firepower) [P0]: HP 10/20/30/40 and FP 1-3 per unit table. *Accept:* Battleship (40 HP, FP2) survives many rounds vs Phalanx.
- **CBT-03** Defender selection [P0]: The best defender on the tile (strength x health) defends. *Accept:* Stack of Phalanx and Settlers is defended by the Phalanx.
- **CBT-04** Stack kill [P0]: If the defender loses outside a city or fortress, every unit on the tile dies. *Accept:* Killing the defender of a 3-unit stack in open terrain removes all 3.
- **CBT-05** Fortified bonus (Epoch: fortify) [P0]: Fortified ground units defend x1.5; units in cities count as fortified. *Accept:* Fortified Phalanx defends at 3.
- **CBT-06** City Walls (Epoch: Walls) [P0] (?): x3 defence vs ground attacks (not vs Howitzer, air, or sea). *Accept:* Phalanx (D2) in a walled city defends vs Legion at 2 x3 walls (x1.5 if fortified).
- **CBT-07** Coastal Fortress (Epoch: Coastal Battery) [P1]: x2 defence vs ship attacks; also prevents bombardment penalty. *Accept:* Ironclad attacking coastal-fortress city faces doubled defence.
- **CBT-08** SAM Battery (Epoch: Flak Battery) [P1]: x2 defence vs air units (not nukes). *Accept:* Bomber vs SAM city faces doubled defence.
- **CBT-09** AEGIS vs air (Epoch: Shield Cruiser antiAir 5) [P1] (?): AEGIS Cruiser defends x5 vs air and missile attacks. *Accept:* Cruise Missile vs AEGIS faces 5x defence.
- **CBT-10** Pikemen vs mounted (Epoch: antiMounted) [P1]: Pikemen defend x2 vs mounted units. *Accept:* Pikemen vs Knights defends at 4.
- **CBT-11** Veteran modifier [P0]: +50% to attack/defence strength for veterans. *Accept:* Veteran Legion attacks at 6.
- **CBT-12** Partial move attack [P1] (?): A unit with less than one full MP attacks at proportionally reduced strength. *Accept:* Unit with 1/3 MP attacks at 1/3 strength.
- **CBT-13** Ship vs land (shore bombardment) [P1] (?): When a ship attacks a land unit (or land unit attacks ship in port), both firepowers are set to 1; a ship defending in a city attacked by land/air has its FP set to 1 and attacker FP doubled ('Pearl Harbor'). *Accept:* Battleship attacking a city fights at FP1.
- **CBT-14** Air vs helicopter / bomber interplay [P2] (?): Fighters attacking Helicopters get bonus (helicopter FP 1 and defends weaker); fighters defending against bombers receive a bonus. *Accept:* Fighter beats Helicopter most of the time.
- **CBT-15** Great Wall vs barbarians (Epoch: Rampart of Ages) [P1]: Great Wall doubles defence vs barbarians (and acts as walls pre-Metallurgy). *Accept:* Owner units defend x2 vs barbarians.
- **CBT-16** Barbarian strength by difficulty [P1]: See GEN difficulty barbarian multiplier. *Accept:* Barbarian attack strength scales with level.
- **CBT-17** Veteran promotion chance [P0]: Survivor of a combat (attacker or defender) has 50% chance to become veteran. *Accept:* Over many wins about half promote.
- **CBT-18** Combat animation [P1]: Combat shows the two units flashing/exploding with sound; loser explodes. *Accept:* Visible explosion animation on unit death.
- **CBT-19** Casualties log [P2]: Losses recorded for Defense Minister casualties page and MGE Casualty Timeline. *Accept:* Casualty list shows unit, date, location, enemy.
- **CBT-20** Units in city vs stack kill [P0]: In cities, only the losing defender dies. *Accept:* Capturing takes multiple attacks against a stacked city.
- **CBT-21** Howitzer ignores walls (Epoch: ignoreWalls) [P1]: Howitzer ignores City Walls. *Accept:* Howitzer vs walled city not tripled.
- **CBT-22** Diplomatic cost of attacking [P1]: Attacking a civ you have a treaty with breaks it (sneak attack) and costs reputation; senate may block. *Accept:* Sneak attack lowers reputation.
- **CBT-23** Retreat [P3]: No retreat mechanic in base Civ II (units fight to the death). *Accept:* Combat always ends with one unit destroyed (except missile/nuke rules).
- **CBT-24** Simplified combat option [P2]: See GEN Simplified Combat. *Accept:* Option removes rounds.

### NUKE: Nuclear weapons, SDI & meltdown (9)

- **NUKE-01** Nuclear Missile unit [P1]: Nuclear Msl: attack 99, range 16 MP, cost 160; requires Rocketry and that any civ completed the Manhattan Project. *Accept:* Nuclear Msl buildable only after Manhattan Project exists.
- **NUKE-02** Nuclear detonation [P1]: Destroys all units within 1 tile of the target (3x3), halves the target city's population, and scatters fallout pollution on nearby land. *Accept:* Nuking a size-10 city leaves size 5 and no units in the 3x3.
- **NUKE-03** SDI Defense [P1]: SDI Defense (Laser) intercepts enemy nukes targeting anything within 3 tiles of the city and doubles defence vs missiles. *Accept:* Nuke aimed within 3 tiles of an SDI city is destroyed.
- **NUKE-04** Global condemnation [P1] (?): Using a nuke causes all civs to condemn you (attitude drop; senate outrage). *Accept:* After a nuke, AI attitudes fall.
- **NUKE-05** Nuclear club diplomacy [P2]: AI leaders mention whether they have nukes and react to player's nuclear status. *Accept:* Diplomacy greeting mentions nuclear weapons.
- **NUKE-06** Suitcase nuke [P2]: Spies can plant a nuclear device (requires Nuclear Fission/Rocketry-level tech and Manhattan); bypasses SDI; if caught everyone declares war. *Accept:* Spy 'Plant Nuclear Device' option appears in eligible cases.
- **NUKE-07** Fallout [P1] (?): Nuclear fallout is a pollution type that must be cleaned and contributes to global climate change (nuclear winter). *Accept:* Fallout graphic distinct from pollution; cleaning removes it.
- **NUKE-08** Nuclear plant meltdown [P1]: A city with a Nuclear Plant in civil disorder may meltdown (fallout, half population) unless Fusion Power is known. *Accept:* Disorder in nuclear plant city can trigger meltdown notice.
- **NUKE-09** Manhattan Project enabling [P1]: Manhattan Project makes nukes available to every civ with Rocketry, not only the builder. *Accept:* Rival can build Nuclear Msl after player builds Manhattan.

### ORD: Unit orders & hotkeys (30)

- **ORD-01** No orders / Skip (Space) [P0]: Space ends the active unit's moves for this turn. *Accept:* Space moves focus to the next unit.
- **ORD-02** Wait (w) [P0]: Postpone this unit; cycle to the next and come back later. *Accept:* 'w' defers unit to the end of the queue.
- **ORD-03** Sentry (s) (Epoch: sentry) [P0]: Unit sleeps until an enemy comes into view; drawn greyed. *Accept:* Sentried unit wakes when enemy appears adjacent.
- **ORD-04** Fortify (f) (Epoch: fortify) [P0]: Ground unit fortifies for +50% defence (takes a turn to become fortified). *Accept:* Fortified unit shows 'F' and defends better.
- **ORD-05** Build City (b) [P0]: Settlers found a city on the current tile. *Accept:* 'b' founds a city with naming prompt.
- **ORD-06** Build Road (r) [P0]: Road, or railroad if road exists and Railroad known. *Accept:* 'r' twice on same tile yields railroad eventually.
- **ORD-07** Build Irrigation (i) [P0]: Irrigate or convert terrain; second time on irrigated with Refrigeration builds Farmland. *Accept:* 'i' on irrigated tile with Refrigeration starts farmland.
- **ORD-08** Build Mine (m) [P0]: Mine or convert terrain per table. *Accept:* 'm' on hills starts mine.
- **ORD-09** Transform (o) [P1]: Engineers transform terrain. *Accept:* 'o' available only to Engineers.
- **ORD-10** Build Fortress (f for settlers) [P1] (?): Settlers/Engineers build a fortress (context 'f'). *Accept:* Settlers 'f' builds fortress.
- **ORD-11** Build Airbase (e) [P2] (?): Settlers/Engineers build an airbase after Radio. *Accept:* 'e' builds airbase.
- **ORD-12** Clean Pollution (p) [P0]: Settlers/Engineers clean up. *Accept:* 'p' removes pollution.
- **ORD-13** Pillage (Shift+P) [P1]: Destroy one improvement on current tile. *Accept:* Shift+P removes the top improvement.
- **ORD-14** Automate (k) [P1]: Settlers auto-improve terrain. *Accept:* Automated settlers act each turn.
- **ORD-15** Join City (j) [P1]: Settlers add 1 pop to city. *Accept:* 'j' increases city size.
- **ORD-16** Go To (g) [P0]: Choose destination; unit paths there. *Accept:* Goto path followed across turns.
- **ORD-17** Go Home (h) [P2]: Return to home city. *Accept:* 'h' outside a city paths the unit to its home city.
- **ORD-18** Set Home City (h in city) [P1]: Rehome unit to current city. *Accept:* Home city changes.
- **ORD-19** Unload (u) [P0]: Activate cargo. *Accept:* 'u' on a loaded ship activates its cargo.
- **ORD-20** Paradrop (p for paratroopers) [P1]: Paratrooper drop. *Accept:* 'p' with Paratroopers in a city/airbase asks for a drop target within 10 tiles.
- **ORD-21** Airlift (l) [P1]: Airlift between Airport cities. *Accept:* 'l' in an Airport city lists other Airport cities as destinations.
- **ORD-22** Explore (x) [P1]: Auto-explore. *Accept:* 'x' puts the unit on auto-explore.
- **ORD-23** Disband (Shift+D) [P0]: Delete unit (50% shields to production if in city). *Accept:* Shift+D removes unit after confirmation.
- **ORD-24** Activate unit (a) [P1] (?): Activate a unit on the current tile (select from stack). *Accept:* Clicking a stack offers a unit list.
- **ORD-25** End Player Turn (Ctrl+N) [P0]: End turn even if units still have moves. *Accept:* Ctrl+N ends turn.
- **ORD-26** Fortress/fortify order letter [P2]: Map shield letter shows current order (F fortified, S sentry, G goto, K auto, X explore, etc.). *Accept:* Shield letter matches order.
- **ORD-27** Keypad movement [P0]: Numeric keypad / arrow keys move the active unit in 8 directions. *Accept:* Keypad 7 moves NW (isometric north).
- **ORD-28** Mouse movement [P1] (?): Click adjacent tile to move (MGE option 'move units with mouse'); click unit to select. *Accept:* Mouse click moves active unit.
- **ORD-29** Establish trade route / help wonder (Epoch: arrivalAction) [P0] (?): Caravan entering a foreign or distant own city gets a popup: Establish Trade Route, Enter Marketplace (sell), Help build Wonder, Keep moving. *Accept:* Caravan entry shows these options.
- **ORD-30** Diplomat actions popup [P0]: Diplomat/Spy entering a foreign city or unit shows the mission list (see ESP). *Accept:* Popup lists applicable missions.

### GOV: Governments, revolution & senate (15)

- **GOV-01** Anarchy (Epoch: Anarchy) [P0] (?): Transitional government: max rate 60%, no taxes or science, no upkeep; martial law 3x1; tile penalty; high corruption; settlers eat 1 food; free units = 3 per city. *Accept:* During revolution, gold and science stop and tile penalty applies.
- **GOV-02** Despotism (Epoch: Autocracy) [P0] (?): Start government: max rate 60%; tile penalty (-1 on yields >2); high distance corruption; 3 free units per city (some sources: city size); settlers 1 food; martial law 3x1. *Accept:* New game starts in Despotism with 60% max rate.
- **GOV-03** Monarchy (Epoch: Monarchy) [P0]: Max 70%; moderate corruption; 3 free units per city; settlers 1 food; martial law 3x1; celebration gives +1 trade on trade tiles. *Accept:* Monarchy slider max = 70%.
- **GOV-04** Communism (Epoch: Collective) [P0]: Max 80%; flat low corruption independent of distance; 3 free units per city; settlers 2 food; martial law 3x2; spies built veteran; ignores empire-size unhappiness; Cathedrals -1 effect. *Accept:* Communism corruption is equal in near and far cities.
- **GOV-05** Fundamentalism (Epoch: Creed) [P0]: Max 80%; no unhappy citizens; tithes from happiness buildings; science halved; 10 free units per city; Fanatics buildable and free; settlers 2 food; reduced penalty for terrorism incidents. *Accept:* Fundamentalism shows zero unhappy and halved science.
- **GOV-06** Republic (Epoch: Senate) [P0]: Max 80%; +1 trade on trade tiles; low corruption; every unit costs 1 shield; settlers 2 food; 1 unhappy per aggressive unit abroad beyond the first; senate forces cease-fire/peace ~50% of time; rapture growth. *Accept:* Republic city tile with 1 trade shows 2.
- **GOV-07** Democracy (Epoch: Commonwealth) [P0]: Max 100%; +1 trade on trade tiles; no corruption; every unit costs 1 shield; settlers 2 food; 2 unhappy per aggressive unit abroad; immune to bribery/incite; senate always forces peace (50% with UN); collapse after 2 turns of disorder; rapture growth; Courthouse +1 happy. *Accept:* Enemy spy cannot incite a Democracy city.
- **GOV-08** Revolution command (Epoch: pendingGovernment/anarchyTurns) [P0]: Kingdom > Revolution starts anarchy; after it ends (on an Oedo year, max ~5 turns) the player picks any government whose advance they know. *Accept:* Revolution causes anarchy then a government-choice dialog.
- **GOV-09** Anarchy length [P1] (?): Anarchy lasts until the next qualifying Oedo year (1-5 turns); switching immediately after learning a government advance in an Oedo year can skip anarchy. *Accept:* Anarchy never exceeds 5 turns.
- **GOV-10** Statue of Liberty effect (Epoch: Hall of Free Assembly (partial)) [P1]: Owner may pick any government (even unknown) and switches without anarchy. *Accept:* Statue owner changes government with 0-1 turn of anarchy.
- **GOV-11** Government collapse [P1] (?): Republic/Democracy can collapse from sustained disorder or breaking a treaty against the senate's wishes (scandal). *Accept:* Declaring war illegally under Democracy can trigger anarchy.
- **GOV-12** Ruler titles [P2]: Each government sets the ruler title used in dialogs (Emperor, King, Consul, President, Premier/Comrade, High Priest; Mr./Ms. under Anarchy). *Accept:* Diplomacy shows correct title for government.
- **GOV-13** Unit support table (Epoch: unitSupportPerCity) [P0] (?): Free units per city before 1 shield each: Anarchy/Despotism 3 (or city size), Monarchy 3, Communism 3, Fundamentalism 10, Republic 0, Democracy 0. *Accept:* Republic pays 1 shield for every unit.
- **GOV-14** Government-specific units [P1]: Fanatics only under Fundamentalism. *Accept:* Fanatics absent from build list under other governments.
- **GOV-15** Senate [P1]: Under Republic/Democracy the senate may force you to accept cease-fire/peace offers and forbids sneak attacks while a treaty is in force (you must dissolve it via revolution). *Accept:* Attacking a peace partner under Democracy is blocked by a senate message.

### DIP: Diplomacy & reputation (29)

- **DIP-01** Contact (Epoch: met) [P0]: Civs meet when their units come adjacent or a unit nears a rival city; AI usually requests an audience on first contact. *Accept:* First adjacency triggers a meeting request / contact notice.
- **DIP-02** Diplomatic states (Epoch: war/ceasefire/peace/alliance) [P0]: War, No contact/none (neutral), Cease-fire, Peace, Alliance. Cease-fire lasts 16 turns then lapses to none unless peace is signed. *Accept:* Cease-fire expires after 16 turns with a notice.
- **DIP-03** Default relation after contact [P1] (?): After contact without a treaty the relation is neutral ('no contact'/none): either side may attack without reputation loss. *Accept:* Attacking a neutral civ does not add a black mark.
- **DIP-04** Contact via Foreign Minister (Epoch: diplomacy screen) [P0]: Player can open talks with any known civ at any time from the Foreign Minister (subject to AI patience). *Accept:* Foreign Minister has a Send Emissary/Contact button per civ.
- **DIP-05** AI patience [P1]: Repeated contact exhausts AI patience ('Our patience is exhausted') and it refuses further talks for a while. *Accept:* Spamming contacts leads to refusal.
- **DIP-06** Exchange technology [P0]: Trade advances quid pro quo; the AI selects what it wants; you may offer a different advance. *Accept:* Successful exchange adds one tech to each side.
- **DIP-07** Give gift [P1]: Offer gold or an advance as a gift to improve attitude. *Accept:* Gift raises attitude and transfers the item.
- **DIP-08** Demand tribute (Epoch: tribute) [P0]: AI (or player) demands gold/tech; refusal often means war. *Accept:* AI tribute demand dialog with pay/refuse.
- **DIP-09** Propose peace / cease-fire [P0]: At war: propose cease-fire; with cease-fire: propose permanent peace. AI may ask for sweeteners or reparations. *Accept:* Accepted proposal changes relation.
- **DIP-10** Propose alliance (Epoch: alliance) [P1] (?): Allies may enter each other's cities, ignore each other's ZOC; AI allies join your wars; accepting an AI alliance while it is at war declares war on its enemy. *Accept:* Alliance lets units stack with ally units.
- **DIP-11** Ask to join war / declare war on enemy [P1]: AI can request you declare war on a third civ ('help us against X'); allies may drag you in. *Accept:* AI request to join war appears.
- **DIP-12** Exchange embassies (Epoch: embassies) [P1]: AI with good attitude may agree to exchange ambassadors, giving the player an embassy. *Accept:* Embassy obtained through diplomacy appears in Foreign Minister.
- **DIP-13** Share maps [P3] (?): Map sharing is not a Civ II base diplomacy option (added later in the series). *Accept:* No map-trade option needed for parity.
- **DIP-14** Withdraw troops demand [P1] (?): Under peace, units near your cities can be asked to leave; AI demands you withdraw units from its territory, otherwise treaty breaks. *Accept:* Demand to withdraw teleports/asks units to leave.
- **DIP-15** Surrender [P2]: A losing AI may offer cease-fire plus its treasury and advances. *Accept:* Beaten AI offers surrender terms.
- **DIP-16** Declare war / cancel treaty [P0]: Player can cancel a treaty (peace -> neutral -> war) via diplomacy; breaking treaties costs reputation. *Accept:* Cancel treaty option exists and changes state.
- **DIP-17** Sneak attack [P0]: Attacking a civ you have peace/cease-fire with without cancelling is a sneak attack: treaty broken, black marks, AI anger. *Accept:* Attack under peace adds reputation penalty.
- **DIP-18** Senate interference [P1]: Republic (about 50%) and Democracy (always; 50% with United Nations) senates force acceptance of AI cease-fire/peace offers and block war declarations; the only escape is revolution. *Accept:* Democracy player cannot refuse a peace offer without the senate overruling.
- **DIP-19** Reputation (Epoch: reputation) [P1]: Black marks from broken treaties (2 each; 1 if a treaty partner incited it) and exposed espionage incidents. Scale: Spotless (0), Excellent, Honourable, Questionable, Dishonourable, Poor, Despicable, Atrocious (7+). *Accept:* Breaking a treaty moves reputation down one or two steps.
- **DIP-20** Reputation recovery [P2]: One black mark decays every 24 x difficulty level turns; never back to Spotless except via Eiffel Tower. *Accept:* Reputation improves slowly over time.
- **DIP-21** Reputation effects [P1]: Alliances need Excellent+; permanent peace needs Questionable+; Atrocious means AI ignores treaties with you. *Accept:* AI refuses alliance to a Poor-reputation player.
- **DIP-22** Vendetta [P2] (?): Hidden flag making an AI permanently hostile (e.g. after you incite its cities or betray it). *Accept:* Inciting an AI city makes it hostile long-term.
- **DIP-23** Diplomacy screen presentation (Epoch: diplomacyUi) [P1]: Meetings show the leader portrait with government icon, power estimate and up to six advance icons; optional animated herald in civ colours gesturing at outcomes. *Accept:* Diplomacy dialog shows portrait and advance icons.
- **DIP-24** Nuclear rhetoric [P2]: Leaders open by mentioning nuclear capability when relevant. *Accept:* A nuclear-armed AI mentions its weapons when meeting.
- **DIP-25** AI greeting and reputation feedback [P2]: AI opens with a flowery introduction and comments on your reputation or betrayals. *Accept:* Greeting text references reputation.
- **DIP-26** Great Wall / UN force peace [P1] (?): Great Wall and United Nations make AI enemies offer peace/cease-fire 'within reason'. *Accept:* Owner receives more peace offers.
- **DIP-27** Embassy benefits [P1]: An embassy reveals a civ's treasury, government, attitude detail, advances, research, city list and relations in the Foreign Minister. *Accept:* Foreign Minister 'Intelligence' shows data only with embassy.
- **DIP-28** Alliance healing in ally cities [P3] (?): Ground units entering allied cities end their move and repair like in own cities. *Accept:* Unit in ally city heals.
- **DIP-29** Tech trading limits by difficulty [P3] (?): Advances are named in the diplomacy screen only with an embassy on higher difficulties. *Accept:* Without embassy, advances show as category icons.

### AI: AI behaviour, personalities & attitudes (12)

- **AI-01** Personality traits [P1]: Each civ has three traits: Aggression (Aggressive/Rational), Expansion (Expansionist/Perfectionist), Militarism (Militaristic/Civilized) with a neutral middle. *Accept:* Different civs show different expansion/aggression behaviour.
- **AI-02** Attitude levels (Epoch: attitudes (-100..100)) [P1] (?): Each AI has an attitude toward each civ shown in the Foreign Minister: from Worshipful/Enthusiastic/Cordial/Receptive through Uncooperative/Icy/Belligerent. *Accept:* Foreign Minister shows an attitude word per civ that changes with events.
- **AI-03** Attitude modifiers [P1]: Gifts, treaties, shared enemies raise attitude; demands refused, sneak attacks, espionage, nukes, being too powerful lower it. *Accept:* Giving a gift improves the attitude word.
- **AI-04** AI fear of leader [P2] (?): AI becomes hostile toward the leading/most powerful civ and when you approach spaceship victory. *Accept:* AI declares war on player nearing space victory.
- **AI-05** AI production and research [P1]: AI builds units, improvements and wonders under the same rules (with difficulty squeeze) and researches per personality weighting. *Accept:* AI completes wonders through production, not random events.
- **AI-06** AI settles and expands [P0]: AI founds cities, improves terrain with settlers, and grows. *Accept:* AI civ has multiple cities by turn 50 on default settings.
- **AI-07** AI naval invasions (Epoch: aiNaval) [P1]: AI builds transports and lands invasion forces on other continents. *Accept:* AI lands units on the player's island mid-game.
- **AI-08** AI diplomacy initiative (Epoch: aiDiplo) [P1]: AI proposes treaties, demands tribute, asks for help, offers tech trades. *Accept:* AI initiates talks across a game.
- **AI-09** AI cheats per difficulty [P1] (?): AI benefits from production squeeze and content levels; the extent of other hidden advantages (e.g. map knowledge) is undocumented. *Accept:* AI build costs decrease on Emperor/Deity.
- **AI-10** AI spaceship [P1]: AI builds and launches spaceships once Apollo is built. *Accept:* AI launches a ship in a long game.
- **AI-11** AI uses espionage [P1]: AI diplomats establish embassies, steal tech, incite cities. *Accept:* AI diplomat steals a tech from the player.
- **AI-12** AI 'Leader' personality per civ [P3]: Traits are fixed per civ (not per leader) in rules. *Accept:* Same civ behaves consistently across games.

### ESP: Espionage (Diplomat & Spy) (20)

- **ESP-01** Espionage units (Epoch: Envoy / Agent) [P0]: Diplomat (Writing) and Spy (Espionage) conduct missions by moving into a foreign city or unit. *Accept:* Moving a Diplomat into a foreign city opens the mission list.
- **ESP-02** Establish Embassy [P0]: Creates a permanent embassy with the city's owner (Spy: does not consume the unit). *Accept:* Embassy appears in Foreign Minister; Diplomat consumed.
- **ESP-03** Investigate City [P1]: View the target city's screen (Diplomat consumed; Spy keeps moving). *Accept:* Investigate opens a read-only city screen.
- **ESP-04** Steal Technology [P0]: Take a random advance the victim has (Spy may choose, with risk). Each city can be robbed only once by diplomats; incident if exposed. *Accept:* Stealing adds one tech; second diplomat theft from same city fails.
- **ESP-05** Industrial Sabotage [P1]: Destroy the current production or a random improvement (Spy may pick target with higher risk; Walls lowest priority). Palace/SDI immune. *Accept:* Sabotage removes an improvement or production.
- **ESP-06** Poison Water Supply [P1]: Spy only: reduce city size by 1 (not size-1 cities). *Accept:* Target city shrinks by 1.
- **ESP-07** Incite Revolt (Epoch: incite) [P0]: Pay gold to take over a city with its supported units nearby; cost rises with size, treasury, closeness to capital; halves if in disorder/undefended; capitals and Democracies immune. Temples/Courthouses/Cathedrals destroyed. *Accept:* Paying the quoted cost transfers the city.
- **ESP-08** Subvert City (treaty partners) [P2] (?): Against civs with a treaty, a city can be subverted at double price preserving improvements and without an incident. *Accept:* Double-priced subversion keeps buildings.
- **ESP-09** Bribe Unit [P0]: Pay gold to make a lone foreign unit defect; cost depends on unit cost, owner treasury and distance to its capital; settlers cost double. *Accept:* Bribed unit changes owner.
- **ESP-10** Sabotage Unit [P2]: Spy halves a target unit's HP. *Accept:* Target loses half HP.
- **ESP-11** Plant Nuclear Device [P2]: Spy with nuke prerequisites and Manhattan built detonates a nuke in a city; exposure makes all civs declare war. *Accept:* Spy mission list includes Plant Nuclear Device only when its prerequisites are met.
- **ESP-12** Spy survival and veterancy [P1]: Spies may escape back to nearest city after missions and become veteran; Diplomats are consumed. *Accept:* Spy returns home after successful theft.
- **ESP-13** Defensive espionage [P1]: Diplomats/Spies in a city defend against enemy espionage (20%/40%/60% per unit for Diplomat/Spy/Vet Spy, stacking up to 3). *Accept:* Spy in city sometimes thwarts enemy theft.
- **ESP-14** Expel unit [P2] (?): With a cease-fire or better, you may expel a foreign diplomat near your cities back to its capital. *Accept:* Expel option returns unit home.
- **ESP-15** International incidents [P1]: Exposed hostile missions give the victim casus belli and (above Chieftain) cost a reputation step. *Accept:* Incident notice after exposed sabotage.
- **ESP-16** Barbarian embassy [P3]: Diplomat can enter a barbarian city once to learn their leader is Attila. *Accept:* One-off barbarian embassy message.
- **ESP-17** Courthouse vs bribery [P2]: A Courthouse makes a city more expensive to incite. *Accept:* Incite cost higher with Courthouse.
- **ESP-18** Communist veteran spies [P2]: Communism builds veteran Diplomats/Spies. *Accept:* Spy built under Communism is veteran.
- **ESP-19** Barbarian leader bribed becomes Diplomat [P3]: Bribing a Barbarian Leader yields a Diplomat. *Accept:* Leader converts to Diplomat.
- **ESP-20** Mission popup UI (Epoch: spy action dialog) [P0]: Mission choice appears as a list dialog with cost quotes; spies get submenus for target selection. *Accept:* Dialog lists missions with gold quotes.

### TRD: Trade routes, caravans & commodities (10)

- **TRD-01** Trade routes (Epoch: tradeRoutes) [P0] (?): A Caravan/Freight entering a city at least ~10 tiles from its home city (or foreign) may establish a permanent route adding trade to both cities; max 3 routes per city. *Accept:* Established route adds trade to both cities each turn.
- **TRD-02** One-time delivery bonus [P0]: Establishing a route pays a one-off gold and science bonus based on distance, both cities' trade, foreign vs domestic and different continent. *Accept:* Arrival shows 'Revenue: X gold, X beakers'.
- **TRD-03** Route value factors [P1] (?): Route trade depends on combined trade of the two cities, distance, foreign-city and different-continent bonuses; Superhighways raise it; Freight earns 50% more than Caravan. *Accept:* Foreign cross-continent route worth more than domestic.
- **TRD-04** Commodities (supply and demand) [P1]: Each city supplies 3 and demands 3 of 16 commodities (Hides, Wool, Beads, Cloth, Salt, Coal, Copper, Dye, Wine, Silk, Silver, Spice, Gems, Gold, Oil, Uranium) with multipliers 2.0-4.0; delivering a demanded good multiplies the bonus. *Accept:* City screen shows supplies/demands; demanded delivery pays more.
- **TRD-05** Caravan carries a commodity [P1]: A trade unit carries the home city's supplied commodity (Hides if none). *Accept:* Caravan info shows its cargo.
- **TRD-06** Enter marketplace [P1] (?): Sell the cargo for one-time revenue without creating a route (e.g. when routes are full). *Accept:* Option available when route not possible.
- **TRD-07** Help build wonder (Epoch: arrivalAction wonder) [P0]: Caravan/Freight adds its full shield cost to a wonder under construction in the city. *Accept:* Caravan into a Pyramids city adds 50 shields.
- **TRD-08** Route replacement [P2] (?): A new route replaces the weakest existing one if more valuable. *Accept:* Fourth route replaces the lowest.
- **TRD-09** Trade Advisor supply/demand [P2]: Trade Advisor 'Supply and Demand' lists which cities supply/demand each commodity. *Accept:* Supply/demand screen exists.
- **TRD-10** Routes survive capture [P3] (?): Routes are cancelled when a partner city is captured/destroyed. *Accept:* Captured city's routes vanish.

### BAR: Barbarians & villages (14)

- **BAR-01** Barbarian civ (Epoch: Barbarians civId 19) [P0]: Barbarians are a hostile non-playable red civ, always at war, moving last each turn. *Accept:* Barbarian units attack all civs.
- **BAR-02** Uprisings (Epoch: barbarians.ts) [P1] (?): On periodic turns (every 16th turn / Oedo cycle) barbarians appear on empty land or land from the sea near cities, with a warning 'barbarians spotted'. *Accept:* Barbarian landing message and units near a coastal city.
- **BAR-03** Village-spawned barbarians (Epoch: huts) [P1]: Entering a village may release barbarians in adjacent tiles. *Accept:* Hut outcome spawns hostile units around it.
- **BAR-04** Barbarian tech tier [P1]: Barbarian unit types track world tech: early Archers/Horsemen/Legion in triremes, later Knights/Musketeers, Frigates, Cavalry, Partisans... *Accept:* Barbarian units modernise over time.
- **BAR-05** Barbarian ransom of cities [P2] (?): Barbarians threatening an undefended city may offer to spare it for gold based on your treasury. *Accept:* Ransom offer dialog appears.
- **BAR-06** Barbarian cities [P1]: Captured cities fly barbarian colours, grow slowly and build only the unit type that took them. *Accept:* Barbarian city produces its capturing unit type.
- **BAR-07** Barbarian activity levels [P0]: See GEN; Villages Only means no uprisings. *Accept:* No uprisings on Villages Only.
- **BAR-08** Village outcomes (Epoch: huts.ts) [P0] (?): Entering a village yields one of: gold (25/50/100), an advance (not once any civ knows Invention, per wiki), mercenary unit, free city (new city, possibly with improvements), free Settlers (nomads), barbarians, or nothing. *Accept:* Over many huts, each outcome type occurs.
- **BAR-09** Air units destroy villages [P2]: Air units (and helicopters) scatter villages without reward; working a village tile also removes it. *Accept:* Plane over hut removes it with no reward.
- **BAR-10** Barbarian units bribe cheaply [P3]: Barbarian units are cheap to bribe (no treasury/capital). *Accept:* Bribe cost low for barbarians.
- **BAR-11** Barbarian naming [P3]: Barbarian tribes named (Huns, Visigoths, Vandals...) in messages. *Accept:* Messages name a barbarian tribe.
- **BAR-12** Barbarian Wrath (hidden) [P3]: Hidden fifth level in scenario files: max army size and 200 gold leader ransom. *Accept:* Not required for base parity.
- **BAR-13** Barbarians unaffected by diplomacy [P1]: Barbarians cannot be contacted by Foreign Minister. *Accept:* No diplomacy option with barbarians.
- **BAR-14** Barbarian defeat when cities lost [P3]: Barbarians never are 'destroyed' as a civ. *Accept:* Barbarians persist all game.

### POL: Pollution & global warming (11)

- **POL-01** Industrial pollution (Epoch: pollution.ts) [P0]: Each turn a city may pollute a tile in its radius with probability based on shield production above ~20 (x modifiers) plus population pollution (size x tech modifiers). *Accept:* High-production city eventually gets polluted tiles.
- **POL-02** Pollution modifiers [P1]: Population pollution rises with Industrialization, Automobile, Mass Production, Plastics; reduced by Environmentalism; Mass Transit removes population part; Hydro/Nuclear halve and Recycling Center cuts production part to 1/3; Solar Plant removes it. *Accept:* Mass Transit city shows lower pollution %.
- **POL-03** Pollution indicator (Epoch: pollutionLocal) [P1]: City screen shows pollution chance (smokestack icon/percent). *Accept:* City pollution % visible.
- **POL-04** Global warming (Epoch: global warming) [P0]: When too many polluted tiles persist, global warming triggers: coastal tiles turn to swamp, grassland to plains/desert etc.; can repeat. *Accept:* Excess pollution eventually changes world terrain with a global warming notice.
- **POL-05** Warming indicator [P1]: A sun icon in the status bar changes colour (none -> yellow -> orange -> red) as warming risk rises. *Accept:* Status bar shows warming icon when pollution exists.
- **POL-06** Solar Plant slows warming [P2] (?): Solar Plants reduce global warming risk. *Accept:* Solar plants lower warming chance.
- **POL-07** Pollution score penalty [P1]: -10 points per polluted tile at scoring. *Accept:* Score shows pollution deduction.
- **POL-08** Pollution notice [P2]: City report 'Pollution in X' when a tile becomes polluted (option). *Accept:* Notice appears.
- **POL-09** Nuclear winter [P2] (?): Fallout contributes to climate change (cooling in some versions); indicator shows. *Accept:* Fallout counts in climate check.
- **POL-10** Recycling reduces pollution [P1]: See Recycling Center/Mass Transit/plant tables. *Accept:* Buildings change pollution chance.
- **POL-11** AI cleans pollution [P2]: AI settlers clean pollution near their cities. *Accept:* AI pollution gets cleaned.

### SPC: Spaceship (15)

- **SPC-01** Apollo Program prerequisite (Epoch: Epoch Spire) [P0]: Spaceship parts can be built by anyone with the techs only after some civ builds Apollo Program. *Accept:* SS Structural unavailable before Apollo exists.
- **SPC-02** SS Structural (Epoch: Space Truss) [P0]: 80 shields, Space Flight; frame parts connecting components/modules; max 39. *Accept:* Structurals add to ship grid.
- **SPC-03** SS Component (Epoch: Drive Component) [P0]: 160 shields, Plastics; alternately thrust or fuel; max 16 (8 pairs); more pairs cut flight time. *Accept:* Adding a component pair reduces flight time.
- **SPC-04** SS Module (Epoch: Habitat Module) [P0]: 320 shields, Superconductor; habitation (10,000 colonists), life support, solar panel; max 12 (4 each); need balance. *Accept:* Module choice alters success chance.
- **SPC-05** Spaceship screen [P1]: Shows the ship layout; unconnected parts outlined red; stats: population, support %, energy %, mass, fuel %, flight time, probability of success; Launch button. *Accept:* Spaceship window displays all stats and launch button.
- **SPC-06** Launch (Epoch: launchedTurn) [P0]: Launch from capital when minimum configuration met; cannot recall; one ship per civ at a time. *Accept:* Launch sets arrival year.
- **SPC-07** Arrival and victory (Epoch: space victory) [P0]: If the ship arrives at Alpha Centauri first (success roll) the civ wins; score +100 per 10,000 colonists x success. *Accept:* Arrival triggers space victory screen.
- **SPC-08** Capital capture destroys ship (Epoch: lost) [P0]: Capturing the owner's capital destroys an unlaunched or launched ship. *Accept:* Capturing capital cancels the ship.
- **SPC-09** Spaceships report [P1] (?): World > Spaceships (F12) shows every civ's ship status and arrival. *Accept:* Report lists rival ships.
- **SPC-10** Fusion Power boost (Epoch: fusion_power) [P2]: Fusion Power improves thrust (+25%). *Accept:* Flight time shorter after Fusion.
- **SPC-11** Apollo reveals map [P1]: Apollo Program reveals the entire map (all cities) to all players. *Accept:* After Apollo, all cities visible.
- **SPC-12** Space race AI hostility [P2] (?): AI reacts to launched ships by attacking capital. *Accept:* AI targets capital after launch.
- **SPC-13** Parts go to capital (Epoch: spacePart) [P3]: Completed parts are added automatically to the civ's ship (no transport). *Accept:* Completing part updates ship.
- **SPC-14** Space flight years [P2]: Flight time in years (~10-16 typical); calendar becomes 1 yr/turn. *Accept:* Arrival computed in years.
- **SPC-15** Bloodlust disables space [P2]: See GEN Bloodlust. *Accept:* No parts with Bloodlust.

### VIC: Victory, score & Hall of Fame (20)

- **VIC-01** Conquest victory (Epoch: conquest) [P0]: Eliminate all rival civs (capture/destroy all their cities and units that matter). *Accept:* Victory screen when last rival is destroyed.
- **VIC-02** Space victory (Epoch: science) [P0]: First spaceship to reach Alpha Centauri. *Accept:* Arrival of the first spaceship ends the game with a space victory screen.
- **VIC-03** Retirement / time limit (Epoch: score) [P0]: At 2020 AD (or on Retire) score is tallied. *Accept:* Retire menu item ends game with score.
- **VIC-04** Civ elimination (Epoch: alive) [P0] (?): A civ with no cities left is destroyed with a notice (a civ keeping only Settlers may survive briefly; verify). *Accept:* Destroyed civ message appears.
- **VIC-05** Score: citizens [P0]: 2 per happy citizen, 1 per content citizen or specialist, 0 unhappy. *Accept:* Score screen shows citizens line.
- **VIC-06** Score: wonders [P0]: +20 per wonder owned. *Accept:* Building a wonder adds 20 score.
- **VIC-07** Score: peace turns [P1]: +3 per turn with no casualties anywhere (max 100). *Accept:* Peace score accumulates in peaceful turns.
- **VIC-08** Score: future techs (Epoch: +50 per Future Tech) [P1]: +5 per Future Tech. *Accept:* Future Tech adds 5.
- **VIC-09** Score: spaceship [P1]: +100 per 10,000 arrived colonists x success. *Accept:* Arrival adds space score.
- **VIC-10** Score: pollution [P1]: -10 per polluted tile. *Accept:* Pollution lowers score.
- **VIC-11** Score: barbarian setting [P2]: +25/0/-25/-50 by barbarian level. *Accept:* Score reflects barbarian level.
- **VIC-12** Conquest bonus score [P1]: World domination bonus: 1000 + 175 per rival - 2.5 per turn after turn 250 (if higher than normal score). *Accept:* Early conquest score uses bonus formula.
- **VIC-13** Civilization Rating [P1]: Final score converted to a percentage rating scaled by difficulty. *Accept:* Score screen shows rating %.
- **VIC-14** Ruler titles by rating [P2] (?): Epithet based on rating (e.g. '...the Lion-Hearted', 'the Great', up to 'the Magnificent'). *Accept:* End screen shows a title.
- **VIC-15** Victory/defeat screens (Epoch: victory/defeat screens) [P1]: Conquest/space arrival/defeat show dedicated screens with animation/text; option to continue playing (no scoring after). *Accept:* After victory player may continue.
- **VIC-16** Hall of Fame [P1]: Top 5 games stored across sessions (name, civ, difficulty, rating, score, date); current game shown if not top 5; viewable from main menu. *Accept:* Completing a game adds a Hall of Fame entry visible from main menu.
- **VIC-17** Hall of Fame file [P3]: Hall of Fame persisted in a file separate from saves. *Accept:* Hall survives new games.
- **VIC-18** Defeat (Epoch: defeat) [P0]: Player loses when all cities destroyed (and no settlers), or another civ wins. *Accept:* Defeat screen on elimination.
- **VIC-19** Losing capital / spaceship loss message [P2]: Messages for ship destroyed. *Accept:* Message shown.
- **VIC-20** Retire command [P1]: Game > Retire ends and scores the game early. *Accept:* Retire available in menu.

### UI: Menus & hotkeys (51)

- **UI-01** Game menu [P0]: Top menu bar with Game, Kingdom, View, Orders, Advisors, World, (Cheat), Civilopedia/Help. *Accept:* Menu bar shows these menus in this order.
- **UI-02** Game > Game Options (Ctrl+O) [P1]: Opens the Game Options dialog (see GEN). *Accept:* Ctrl+O opens game options.
- **UI-03** Game > Graphic Options (Ctrl+P) [P2]: Opens Graphic Options (see GEN). *Accept:* Ctrl+P opens graphic options.
- **UI-04** Game > City Report Options (Ctrl+E) [P2]: Opens City Report Options (see GEN). *Accept:* Ctrl+E opens city report options.
- **UI-05** Game > Pick Music [P2] (?): Choose the current music track from the track list or random. *Accept:* Pick Music dialog lists tracks.
- **UI-06** Game > Sound/Music toggles [P2]: Sound effects and music on/off are available from Game Options. *Accept:* Muting stops all sound.
- **UI-07** Game > Save Game (Ctrl+S) (Epoch: save.ts) [P0]: Save to a named slot/file. *Accept:* Ctrl+S saves; file loads back identical.
- **UI-08** Game > Load Game (Ctrl+L) [P0]: Load a saved game. *Accept:* Ctrl+L opens load dialog.
- **UI-09** Game > Retire (Ctrl+R) [P1]: End the game now and see final score/Hall of Fame. *Accept:* Ctrl+R triggers retirement.
- **UI-10** Game > Quit (Ctrl+Q) [P1]: Quit to desktop / main menu with confirmation. *Accept:* Ctrl+Q prompts to quit.
- **UI-11** Kingdom > Tax Rate (Shift+T) [P0]: Open tax/lux/science rate dialog. *Accept:* Shift+T opens rates.
- **UI-12** Kingdom > View Throne Room (Shift+H) [P2]: Show the player's throne room. *Accept:* Shift+H opens throne room.
- **UI-13** Kingdom > Find City (Shift+F) [P1]: Pick a city from a list and centre the map on it. *Accept:* Shift+F lists cities and centres.
- **UI-14** Kingdom > REVOLUTION (Shift+R) [P0]: Start a revolution after confirmation. *Accept:* Shift+R asks to confirm revolution.
- **UI-15** View > Move Pieces / View Pieces (v) [P1]: Toggle between moving units and a free-look cursor mode that inspects tiles. *Accept:* 'v' switches to view mode with a cursor.
- **UI-16** View > Zoom In (z) / Zoom Out (x) (Epoch: zoom) [P1]: Step through zoom levels. *Accept:* z/x change zoom one level.
- **UI-17** View > Max Zoom In (Ctrl+Z) [P2]: Jump to the largest zoom. *Accept:* Ctrl+Z maximises zoom.
- **UI-18** View > Standard Zoom (Shift+Z) [P1]: Return to default 1:1 zoom. *Accept:* Shift+Z resets zoom.
- **UI-19** View > Medium Zoom Out (Shift+X) [P2]: Jump to a mid zoom-out. *Accept:* Shift+X zooms to half size.
- **UI-20** View > Max Zoom Out (Ctrl+X) [P2]: Jump to smallest zoom. *Accept:* Ctrl+X shows most of the map.
- **UI-21** View > Show Map Grid (Ctrl+G) [P2]: Toggle tile grid overlay. *Accept:* Ctrl+G toggles grid.
- **UI-22** View > Show Hidden Terrain (t) [P2] (?): Temporarily hide units/cities to see terrain underneath. *Accept:* 't' reveals terrain under cities.
- **UI-23** View > Center View (c) [P1]: Centre map on active unit. *Accept:* 'c' centres on active unit.
- **UI-24** View > Arrange Windows [P3]: Reset map/status/minimap window layout (Small/Large screen arrangements). *Accept:* Arrange resets window positions.
- **UI-25** View > City Window zoom [P3] (?): City screen size (normal/large). *Accept:* City window can be enlarged.
- **UI-26** Orders menu [P0]: Context-sensitive list of orders for the active unit with hotkeys (see ORD); unavailable orders greyed. *Accept:* Orders menu lists only valid orders for the active unit.
- **UI-27** Advisors > City Status (F1) (Epoch: Advisors: Cities) [P1]: List of cities: size, food/shield/trade surplus, production and progress. *Accept:* F1 opens city status list; clicking a city opens it.
- **UI-28** Advisors > Defense Minister (F2) (Epoch: Advisors: Military) [P1]: Units by type with counts in field/in production, stats; Casualties page. *Accept:* F2 shows unit counts and casualties toggle.
- **UI-29** Advisors > Foreign Minister (F3) (Epoch: diplomacy) [P1]: Known civs with attitude, treaty status, (with embassy) gold/units; Intelligence and Send Emissary buttons. *Accept:* F3 lists civs with attitude and contact button.
- **UI-30** Advisors > Attitude Advisor (F4) [P1]: Each city's happy/content/unhappy citizens and celebration/disorder flags. *Accept:* F4 lists city moods.
- **UI-31** Advisors > Trade Advisor (F5) [P1]: Per-city tax/science, upkeep list, totals, science rate/time; Supply and Demand page. *Accept:* F5 shows income vs upkeep.
- **UI-32** Advisors > Science Advisor (F6) (Epoch: science advisor) [P0]: Current research with progress bar and turns, known advances list, Goal button. *Accept:* F6 shows progress and goal.
- **UI-33** Advisors > Casualty Timeline (Ctrl+D) [P3]: MGE: list of unit losses by date and place. *Accept:* Ctrl+D lists casualties.
- **UI-34** Advisors > Consult High Council [P2]: Open the High Council (see PRES). *Accept:* Menu item opens the council.
- **UI-35** World > Wonders of the World (F7) [P1]: All 28 wonders with builder city/civ, 'not yet built', or 'lost'/obsolete markers, with wonder pictures. *Accept:* F7 lists every wonder and its owner.
- **UI-36** World > Top 5 Cities (F8) [P2]: Five greatest cities (size/wonders) with owner, size and wonder icons. *Accept:* F8 shows 5 cities ranked.
- **UI-37** World > Civilization Score (F9) [P1]: Score breakdown (citizens, wonders, peace, future techs, pollution, spaceship, barbarian adj) and Civilization Rating %. *Accept:* F9 shows score lines and rating.
- **UI-38** World > Demographics (F11) [P2] (?): Ranks the civ among known civs: population, approval rating, life expectancy, family size, military service, annual income, productivity, literacy, disease, pollution, land area, GNP. *Accept:* F11 lists demographic stats with ranks.
- **UI-39** World > Spaceships (F12) [P1] (?): Status of all space programs. *Accept:* F12 lists ships.
- **UI-40** Civilopedia menu (Epoch: pedia) [P1]: Submenus: Civilization Advances, City Improvements, Wonders of the World, Military Units, Governments, Terrain Types, Game Concepts; About. *Accept:* Each submenu opens the matching Civilopedia index.
- **UI-41** Help > About [P3]: Version and credits. *Accept:* About dialog shows version.
- **UI-42** Enter = end turn when waiting [P0]: When 'Always wait at end of turn' is on, the status box flashes 'End of Turn (Press ENTER)'. *Accept:* Enter ends turn at end-of-turn state.
- **UI-43** Shift+C centre on capital [P3] (?): Hotkey list includes quick centre on capital. *Accept:* Hotkey centres on capital.
- **UI-44** Esc closes dialogs [P1]: Escape cancels/closes dialogs. *Accept:* Esc closes any open popup.
- **UI-45** Right-click tile info / centre [P1] (?): Right click centres the map on a tile (Civ II behaviour); clicking a city opens it. *Accept:* Right-click recentres.
- **UI-46** Mouse over status/help [P2] (?): Clicking units in the status panel activates them. *Accept:* Status panel unit list is clickable.
- **UI-47** Keyboard-only play [P1]: All major actions are reachable by keyboard. *Accept:* Game playable without mouse.
- **UI-48** Menu shortcuts shown [P2]: Menus display hotkey text next to each command. *Accept:* Hotkey labels visible in menus.
- **UI-49** Unit cycle [P0]: After a unit finishes, focus automatically moves to the next unit with moves; blinking active unit. *Accept:* Focus advances to next idle unit.
- **UI-50** Popups/messages [P0]: Event popups (city built, tech learned, disorder...) with Zoom-to-city / Continue buttons. *Accept:* Popups offer zoom to city.
- **UI-51** Message history (Epoch: turn log) [P3]: No message log in base Civ II (MGE casualty timeline only). *Accept:* No requirement; Epoch II turn log is an addition.

### ADV: Advisors & world reports (14)

- **ADV-01** City Status report content [P1]: Columns: city name, size, food/shield/trade surplus, current build and progress. *Accept:* Every city row shows these values.
- **ADV-02** Defense Minister casualties [P2]: Casualties page lists totals of units lost by each known civ. *Accept:* Casualty counts per civ.
- **ADV-03** Foreign Minister intelligence [P1]: With embassy: government, treasury, units, cities (names/sizes), advances, research target, treaties with others, personality. *Accept:* Intelligence report shows these after embassy.
- **ADV-04** Foreign Minister relative power [P2]: Shows the player's power relative to known civs and reputation. *Accept:* Reputation word visible.
- **ADV-05** Attitude advisor totals [P2]: Totals of happy/content/unhappy across empire. *Accept:* Totals row present.
- **ADV-06** Trade advisor upkeep [P1]: Lists each improvement type, count and total upkeep. *Accept:* Upkeep table present.
- **ADV-07** Science advisor known list [P2]: Lists known advances; clicking opens Civilopedia. *Accept:* Advance list clickable.
- **ADV-08** Advisor portraits by era [P2] (?): Advisor windows show era-appropriate advisor portrait. *Accept:* Portrait changes with era.
- **ADV-09** Advice popups [P2] (?): Advisers occasionally volunteer advice (e.g. 'we need more money'). *Accept:* Adviser popups appear.
- **ADV-10** Instant advice in pickers [P2]: See GEN Instant Advice. *Accept:* Recommendations shown.
- **ADV-11** Historians' reports [P2] (?): Periodically a named historian (Herodotus, Thucydides, Gibbon, Toynbee, Plutarch...) ranks the top civs in a category (largest, wealthiest, most advanced, most powerful military, happiest...). *Accept:* Historian popup appears every ~50 turns ranking civs.
- **ADV-12** Defense Minister unit stats [P2]: Shows each unit type's A/D/M and count active/building. *Accept:* Stats visible.
- **ADV-13** Report navigation [P2]: Reports have buttons to switch page (e.g. Casualties, Intelligence, Supply/Demand, Goal). *Accept:* Page toggles work.
- **ADV-14** Advisor sounds [P3] (?): Advisor windows play a sound cue. *Accept:* Sound on open.

### CSC: City screen (24)

- **CSC-01** City screen window (Epoch: city screen) [P0]: Double-clicking a city opens a window with: citizens row, resource map, resource panel, food box, production box, improvements list, units present, supported units, info panels and buttons. *Accept:* City window shows all listed panels.
- **CSC-02** Citizens row [P0]: Citizen icons (happy/content/unhappy/angry, specialists) in era-appropriate clothing; click specialist to cycle type. *Accept:* Clicking an entertainer changes it to taxman (size>=5).
- **CSC-03** City resource map (Epoch: citygrid) [P0]: Mini map of the 21-tile radius with yields on worked tiles; click to (un)assign citizens. *Accept:* Clicking tiles reassigns workers.
- **CSC-04** Resource panel [P0]: Food/shield/trade rows with consumption, surplus, corruption, waste, support, and tax/lux/sci split. *Accept:* Panel shows surplus and split.
- **CSC-05** Food storage box [P0]: Grid of food with granary line and turns to grow. *Accept:* Box fills as food accumulates.
- **CSC-06** Production box [P0]: Current item picture, shields stored/needed, turns to complete; Change and Buy buttons. *Accept:* Box shows progress and buttons.
- **CSC-07** Change production list [P0]: List of buildable units/improvements/wonders with cost and turns; wonders built elsewhere marked; advisor recommendation highlighted. *Accept:* Change list shows cost and turns per item.
- **CSC-08** Buy dialog [P0]: Shows price and asks for confirmation. *Accept:* Buy dialog displays cost.
- **CSC-09** Improvements list with sell [P1]: Built improvements listed; clicking offers to sell. *Accept:* Click improvement -> sell prompt.
- **CSC-10** Units present [P1]: Units in the city shown; click to activate/sentry/fortify/disband etc. *Accept:* Clicking a present unit gives a menu.
- **CSC-11** Supported units [P1]: Units the city supports shown with upkeep icons. *Accept:* Supported unit panel lists home units.
- **CSC-12** Info toggle: Happy [P1]: Happiness breakdown panel by factor rows. *Accept:* Happy button shows rows.
- **CSC-13** Info toggle: Trade routes/commodities [P2] (?): Shows routes, their values, supplied and demanded commodities. *Accept:* Trade info visible.
- **CSC-14** Info toggle: Map/Info [P2] (?): Alternate panels (units supported / pollution / etc.). *Accept:* Toggle switches panels.
- **CSC-15** Rename button [P2]: Rename city. *Accept:* Works.
- **CSC-16** View button (City View) [P2]: Opens the scenic City View picture of the city showing its terrain, buildings, wonders by era. *Accept:* City View displays built wonders as landmarks.
- **CSC-17** Exit / Enter closes [P1]: Exit button; optionally Enter closes city screen. *Accept:* Exit closes window.
- **CSC-18** City screen navigation [P2] (?): Arrow buttons/keys cycle to next/previous city. *Accept:* Next-city arrow works.
- **CSC-19** Pollution and corruption icons [P2]: Icons showing pollution chance and corruption. *Accept:* Icons visible.
- **CSC-20** Celebration / disorder banner [P1]: City screen indicates 'Civil Disorder' or 'We Love the King Day'. *Accept:* Banner visible in those states.
- **CSC-21** Governor-less (Epoch: queue (extra)) [P3]: No automated city governor in Civ II beyond auto tile arrangement (no build queue). *Accept:* Epoch queue is an addition.
- **CSC-22** Auto-arrange citizens [P2] (?): Clicking the city centre tile re-optimises tile assignment. *Accept:* Click centre rearranges workers.
- **CSC-23** City size cap warnings [P2]: Message when growth halted by missing Aqueduct/Sewer. *Accept:* Warning appears at cap.
- **CSC-24** Investigated city view [P2]: Read-only city screen from Investigate City. *Accept:* Buttons disabled when investigating.

### MV: Map view & status window (15)

- **MV-01** Main map window (Epoch: renderer) [P0]: Scrollable isometric map occupies most of the screen. *Accept:* Map scrolls in all directions.
- **MV-02** Minimap (Epoch: minimap) [P0]: Overview map (land/ocean, city dots by civ colour) with view rectangle; click to recentre. *Accept:* Clicking minimap recentres the main map.
- **MV-03** Status window [P0]: Shows population, year, gold, rates, and active unit (type, moves, home city, veteran, terrain, improvements). *Accept:* Status panel updates on unit selection.
- **MV-04** Zoom levels (Epoch: zoom) [P1]: 16 zoom levels (graphics optimised at default). *Accept:* At least several zoom steps available.
- **MV-05** Terrain blending/coastlines [P1]: Terrain edges blend; coastlines drawn; rivers as overlays. *Accept:* Coasts rendered between land and sea.
- **MV-06** City sprites by era/style [P1]: Cities drawn by culture style for Ancient/Renaissance, Industrial and Modern shared; size affects sprite; walls drawn. *Accept:* City sprite changes after walls and era.
- **MV-07** City labels [P0]: Name and size box in owner colour. *Accept:* Labels visible.
- **MV-08** Unit animation (slide) [P1]: Units slide between tiles (fast piece slide option). *Accept:* Unit movement animates.
- **MV-09** Active unit blink [P1]: The active unit blinks. *Accept:* Blink visible.
- **MV-10** Enemy moves shown [P2]: Option to watch AI units move. *Accept:* Enemy moves visible when option on.
- **MV-11** Resource icons on map [P1]: Special resources drawn on tiles. *Accept:* Specials visible.
- **MV-12** Hut graphic [P1]: Villages drawn as huts. *Accept:* Visible.
- **MV-13** Pollution graphic [P1]: Pollution/fallout skull-like overlay. *Accept:* Visible.
- **MV-14** End of turn indicator [P0]: Status shows 'End of Turn' blinking. *Accept:* Visible.
- **MV-15** Resizable windows [P3] (?): Map, status and minimap are separate movable windows. *Accept:* Windows movable.

### PED: Civilopedia (8)

- **PED-01** Civilopedia (Epoch: pedia) [P1]: In-game encyclopedia of advances, improvements, wonders, units, governments, terrain, game concepts. *Accept:* Each item has a page.
- **PED-02** Civilopedia unit pages [P1]: Unit page shows picture, A/D/M/HP/FP, cost, prerequisite, obsolete, notes and historical text. *Accept:* Unit page has stats.
- **PED-03** Civilopedia advance pages [P1]: Advance page shows prerequisites, what it allows, and flavour text. *Accept:* Advance page shows prereqs.
- **PED-04** Civilopedia improvement/wonder pages [P1]: Cost, upkeep, prerequisite, obsolescence, effect. *Accept:* Improvement page shows upkeep.
- **PED-05** Game concepts [P2]: Articles on rules (combat, happiness, trade, pollution...). *Accept:* Game Concepts list exists.
- **PED-06** Hyperlinks [P2]: Clicking a prerequisite opens its page. *Accept:* Links navigate.
- **PED-07** Pedia on discovery [P2]: Graphic option to show the advance's page on discovery. *Accept:* Option works.
- **PED-08** Right-click help in lists [P2] (?): Help buttons in build list open Civilopedia entries. *Accept:* Help from production list opens pedia.

### PRES: Presentation: intro, throne room, council, movies, sound (25)

- **PRES-01** Intro movie [P2]: Animated opening sequence (world creation/civilization history) before main menu; skippable. *Accept:* Intro plays and can be skipped.
- **PRES-02** Title/main menu art (Epoch: title) [P2]: Illustrated title background. *Accept:* Title screen has art.
- **PRES-03** Throne Room [P2] (?): The palace/throne room is improved piece by piece as a reward (e.g. after celebrations, growth or wonders); player chooses which part (walls, floor, throne, decorations...) to upgrade through several styles. *Accept:* Reward prompt lets player upgrade a throne room section and Shift+H shows it.
- **PRES-04** Throne room upgrade prompt [P2] (?): 'The citizens of X wish to express their appreciation...' prompt leading to the throne room. *Accept:* Prompt appears on qualifying event.
- **PRES-05** High Council [P2]: Five live-action advisers (Defense, Science, Trade, Foreign, Attitude) give video advice; costumes change by era; they argue; during anarchy they bicker and screens show 'A'. *Accept:* Council dialog shows five advisers with era-dependent look.
- **PRES-06** Wonder movies [P2]: Completing a wonder plays a short video with music (option to disable). *Accept:* Wonder completion shows a movie/animation.
- **PRES-07** Wonder completion announcement [P1]: All civs are notified when a wonder is completed ('X completes the Pyramids'). *Accept:* Notice on any wonder completion.
- **PRES-08** Wonder started reports [P2] (?): Notices when a rival begins a wonder. *Accept:* Notice on rival wonder start.
- **PRES-09** City View animation [P2] (?): City View shows a scenic illustration with buildings; celebrating cities show festivities. *Accept:* City view reflects improvements.
- **PRES-10** We Love the King Day visuals [P2] (?): Celebration notice (and parade image in city view/attitude). *Accept:* Visual cue during WLtKD.
- **PRES-11** Civil disorder visuals [P2] (?): Disorder notice with rioting picture. *Accept:* Visual cue.
- **PRES-12** Diplomacy heralds [P2]: Animated herald in civ livery who reacts to deals. *Accept:* Herald animation present.
- **PRES-13** Leader portraits [P1]: Portrait per leader (male/female) in diplomacy. *Accept:* Portrait shown.
- **PRES-14** Advance discovered picture [P2]: Discovery dialog with scientist picture/icon. *Accept:* Picture shown.
- **PRES-15** City founded / grown sounds (Epoch: sound.ts) [P2]: Distinct sounds for founding city, growth, completion. *Accept:* Sound plays.
- **PRES-16** Combat sounds (Epoch: sound.ts) [P1]: Sounds by unit type (sword, gun, cannon, missile, nuke explosion). *Accept:* Different sound per weapon type.
- **PRES-17** Movement sounds [P2] (?): Unit movement sounds by type (march, horse, ship, plane). *Accept:* Move sound plays.
- **PRES-18** Music (Epoch: music) [P1]: CD-audio soundtrack of ~9 original tracks (Funeral March, Ode to Joy, Tenochtitlan Revealed, Harvest of the Nile, Aristotle's Pupil, Augustus Rises, Gautama Ponders, Hammurabi's Code, The Shining Path); MGE/FW add others. *Accept:* Background music plays with track changes.
- **PRES-19** Event jingles [P2] (?): Short fanfares for wonders, revolution, victory, defeat. *Accept:* Jingle plays on event.
- **PRES-20** Victory/defeat animation [P2] (?): Space arrival animation; conquest scroll; retirement screen. *Accept:* End screens animated.
- **PRES-21** Newspaper/revolution notices [P3] (?): Notices styled as announcements (e.g. revolution, government change). *Accept:* Text notices appear.
- **PRES-22** Credits screen [P3]: Credits viewable from main menu. *Accept:* Credits exist.
- **PRES-23** Era-based art [P2]: Citizens, advisers and cities change look with era. *Accept:* Art changes with era.
- **PRES-24** Spaceship launch animation [P2] (?): Launch shows rocket animation. *Accept:* Animation on launch.
- **PRES-25** Tile info popup [P1]: Clicking a tile in view mode shows terrain, yields, special, improvements, units. *Accept:* Tile info appears.

### SAVE: Save / load / autosave (6)

- **SAVE-01** Save game (Epoch: save.ts) [P0]: Full game state saved to file. *Accept:* Round-trip save/load preserves state.
- **SAVE-02** Load game [P0]: Load from file (main menu and in-game). *Accept:* Loaded game resumes on same turn.
- **SAVE-03** Autosave (Epoch: autosave) [P1]: Optional autosave each turn (and periodic autosaves). *Accept:* Autosave file updated each turn when on.
- **SAVE-04** Save map (.MP) [P3]: Map editor/cheat can save the map for premade starts. *Accept:* Map file reloadable.
- **SAVE-05** Save on retire/quit prompt [P2] (?): Quitting prompts to save. *Accept:* Prompt appears.
- **SAVE-06** Multiple save slots [P1]: Named files; any number. *Accept:* Multiple saves coexist.

### CHT: Cheat menu & editors (18)

- **CHT-01** Toggle Cheat Mode (Ctrl+K) [P3]: Enables the Cheat menu; score of the game is flagged/penalised. *Accept:* Ctrl+K shows Cheat menu.
- **CHT-02** Create Unit (Shift+F1) [P3]: Place any unit type (veteran/obsolete options) at cursor. *Accept:* Unit created at cursor.
- **CHT-03** Reveal Map (Shift+F2) [P3]: Show whole map or from a civ's perspective. *Accept:* Whole map visible.
- **CHT-04** Set Human Player (Shift+F3) [P3]: Switch which civ the human controls. *Accept:* Player controls another civ.
- **CHT-05** Set Game Year (Shift+F4) [P3]: Change the current year/turn. *Accept:* Year changes.
- **CHT-06** Kill Civilization (Shift+F5) [P3]: Destroy a civ. *Accept:* Civ removed.
- **CHT-07** Technology Advance (Shift+F6) [P3]: Give an advance. *Accept:* Tech granted.
- **CHT-08** Edit Technologies (Ctrl+Shift+F6) [P3]: Add/remove advances for a civ. *Accept:* Tech list editable.
- **CHT-09** Force Government (Shift+F7) [P3]: Set a civ's government. *Accept:* Government changes instantly.
- **CHT-10** Change Terrain at Cursor (Shift+F8) [P3]: Edit terrain and improvements on a tile. *Accept:* Terrain changes.
- **CHT-11** Destroy All Units at Cursor (Ctrl+Shift+D) [P3]: Delete units on tile. *Accept:* Units removed.
- **CHT-12** Change Money (Shift+F9) [P3]: Set a civ's treasury. *Accept:* Gold changes.
- **CHT-13** Edit Unit (Ctrl+Shift+U) [P3]: Edit unit veteran/HP/moves/home. *Accept:* Unit fields editable.
- **CHT-14** Edit City (Ctrl+Shift+C) [P3]: Edit city size, buildings, production, name. *Accept:* City editable.
- **CHT-15** Edit King (Ctrl+Shift+K) [P3]: Edit civ leader, reputation, attitudes, vendetta. *Accept:* Civ record editable.
- **CHT-16** Scenario Parameters (Ctrl+Shift+P) [P3]: Turn limits, calendar, victory flags, goody-box wipe/restore. *Accept:* Parameters dialog exists.
- **CHT-17** Map Editor [P3]: Separate tool (integrated in FW/MGE) to paint terrain, rivers, resources seed, start positions; save .MP. *Accept:* Editor can paint terrain and save.
- **CHT-18** Rules/unit editors (MGE/FW) [P3] (?): Editors for units, improvements, advances, civs/tribes, terrain (Fantastic Worlds/MGE tools). *Accept:* Unit stats editable in-game.

## Notes on sources and disagreements

- Settlers cost: wiki data table says 40; the original rules file is remembered as 30. Treat 30 as primary, verify.
- Sewer System threshold: original rules use size 16 (Aqueduct 8); a wiki list page says 12. Epoch II uses 12.
- Pyramids: the original manual text describes +25% shield production in the city; the wiki data table says it acts as a Granary everywhere. Epoch II follows +25% shields.
- Terrain defence: wiki infoboxes list Hills 200%, Mountains 300%, Forest/Jungle/Swamp 150%; Epoch II uses 1.5/2/1.25.
- Mountain mine: wiki says +1 shield; commonly cited as +2. Verify.
- Free unit support under Despotism/Anarchy: some sources say equal to city size, others 3 per city.
- Wonder obsolescence: whether expiry needs the owner or any civ to learn the tech is disputed.
- Diplomat defence: wiki data 0; the original rules file is remembered as 1.
- Superconductor prerequisites: wiki data says Laser + Plastics; the Civ II-derived Freeciv tree uses Nuclear Power + Laser (Epoch II matches the latter).
- Epoch II grassland and plains yield 1 base trade; Civ II gives 0 (roads add +1).
- Menu hotkeys: taken from the Civ II/MGE menus as remembered; function-key assignments for World reports (F11 Demographics, F12 Spaceships) are uncertain.
