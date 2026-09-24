# Epoch II — Icon Research Notes (units, buildings, wonders, specials)

> Design research for the `great/icons` redraw. Text-only notes on the *design language* of Civilization II so our **original** art hits the same readability goals. Pair with `STYLE_GUIDE.md` (palette, 32×32 units, 16×16 icons, 1px `#14100C` outline, upper-left light, SE facing).

---

## 1. Sources crawled (2026-09-24)

WebFetch gets HTTP 402 from Fandom, so I read the pages as **wikitext through the MediaWiki API** (`api.php?action=parse&prop=wikitext`). That returns text only. No images were requested.

| Page | Used for |
|------|----------|
| https://civilization.fandom.com/wiki/List_of_units_in_Civ2 | Roster, A/D/HP/FP/move, prereq/obsolete, specials (52 units) |
| `https://civilization.fandom.com/wiki/<Unit>_(Civ2)` for all 52 units (AEGIS Cruiser … Warriors) | Civilopedia text giving the historical concept behind each unit |
| https://civilization.fandom.com/wiki/Unit_(Civ2) | Ownership shield, health-bar colours, sleep greying, stacks, veterancy |
| https://civilization.fandom.com/wiki/Barbarians_(Civ2) | Barbarian Leader behaviour; barbarian cities fly a red flag |
| https://civilization.fandom.com/wiki/List_of_city_improvements_in_Civ2 | Improvements with cost, upkeep, prereq and effect (39 entries) |
| https://civilization.fandom.com/wiki/List_of_wonders_in_Civ2 | 28 wonders in 4 epochs of 7, with effects and obsolescence |
| https://civilization.fandom.com/wiki/Terrain_(Civ2), https://civilization.fandom.com/wiki/Resources_(Civ2) | 12 terrains, 20 resources |
| Repo: `src/game/types.ts` (UNIT_TYPES, IMPROVEMENTS, SPECIALS) | Our ids and names |

## 2. IP note

- **I did not download, save, trace, or colour-sample any image.** These notes come from text and general design principles only.
- The "Civ2 unit" column is a *mapping aid* only. Every depiction concept below describes the **historical object** (a pike, a lateen sail, a rotor), not how Civ II drew it. Do not recreate Civ II poses, colour schemes, or sheet layouts.
- Our names are original: *Star Vault*, *Landing Corps*, *Flak Battery* and so on. Draw the concept behind our name. Never draw the Civ II wonder's real-world landmark 1:1 when our name points somewhere else.
- Ownership marker: Civ II uses a small shield. Ours should be a distinct shape (see §4) so we stay clearly separate from the original.

---

## 3. Unit roster

Era: A = ancient, M = medieval, R = renaissance / gunpowder, I = industrial, W = world-war / modern, X = information-age.
"Readability cue" = the one thing that must survive at 32×32 (and ideally at 16×16).

### Land: civilians and specialists

| our id | Civ2 unit | era | silhouette / pose | key prop | readability cue |
|---|---|---|---|---|---|
| settler | Settlers | A | stooped figure walking, bundle on back | shovel or hoe over the shoulder + bedroll pack | wide pack hump above the shoulder; farm tool angled up |
| engineers | Engineers | I | upright worker, sturdier stance | pickaxe or wrench + hard hat (flat brim) | flat helmet brim reads "modern worker" vs the settler's bare head or hat |
| explorer | Explorer | R | striding figure, one arm forward | brimmed hat + walking staff or spyglass | forward lean + staff; no weapon |
| envoy | Diplomat | A–R | upright, formal, arms at sides | long robe/coat + scroll or briefcase | long coat hem to the feet; held document |
| agent | Spy | I–W | slim, hunched, sideways stance | trench coat + low hat, collar up | dark monochrome body, hat brim hides the face |
| caravan | Caravan | A–M | pack animal side-on with a load | camel/mule + stacked crates or bales | animal hump + boxy load on top |
| freight | Freight | W | boxy vehicle | truck cab + container box (or rail car) | long flat rectangle with wheels; no gun |
| barbarian_leader | Barbarian Leader | any | lone figure, arms raised or pointing | horned or plumed helm + cape; **no weapon** | tall headgear + flowing cape; the "banner-bearer" look (Civ2 leader has no attack) |

### Land: ancient and medieval military

| our id | Civ2 unit | era | silhouette / pose | key prop | readability cue |
|---|---|---|---|---|---|
| warrior | Warriors | A | crouched, bare-chested | club or stone axe raised | bare skin tone + short club; hide loincloth |
| archer | Archers | A | side stance, bow arm extended | recurved bow, drawn string | bow curve (a ")" shape) is the silhouette; quiver on back |
| spearman | Phalanx | A | braced behind a shield | large round shield in front + spear angled forward | big round shield covers half the body; bronze tones |
| pikeman | Pikemen | M | upright, planted | very long pike held vertical, **over-topping the figure** by ~1/3 | a tall thin line poking out the top of the frame; steel helmet |
| swordsman | (none; Civ3+ style) | A | lunging forward | short sword + rectangular shield | sword thrust diagonal; shorter shield than the legion's |
| legion | Legion | A | disciplined, forward step | tall curved rectangular shield + short sword/javelin; crested helmet | helmet crest across the top + tall rectangular shield |
| horseman | Horsemen | A | rider on a bareback horse, light | short spear or bow; no armour | small rider on a horse; no saddle cloth; horse reads first |
| chariot | Chariot | A | two-wheeled cart pulled by 1–2 horses, driver standing | spoked wheel | big round wheel below the rider (the wheel is the icon) |
| elephant | Elephant | A | massive grey mass, trunk forward | howdah (tower) on the back with a rider | grey bulk filling ~70% of the frame + tusks |
| catapult | Catapult | A–M | wooden frame | throwing arm cocked back + stone in the cup | diagonal throwing arm over a wheeled A-frame |
| knight | Knights | M | armoured rider, lance couched | lance + barded horse (horse cloth) + closed helm | long horizontal lance + horse blanket |
| crusader | Crusaders | M | rider, sword raised | tabard with a bold (non-religious) emblem, great helm | raised sword; plain tabard with our own glyph (**avoid a literal cross**) |

### Land: gunpowder and industrial

| our id | Civ2 unit | era | silhouette / pose | key prop | readability cue |
|---|---|---|---|---|---|
| musketman | Musketeers | R | upright at attention or aiming | long musket + tricorne or broad hat + crossbelts | long gun barrel + hat; bright coat |
| dragoons | Dragoons | R | rider with a short carbine | plumed or crested helmet, carbine across the saddle | horse + gun (vs the knight's lance) |
| cannon | Cannon | R | side view of a gun on a carriage | long bronze tube on two big spoked wheels | fat tapered barrel + wheel |
| rifleman | Riflemen | I | kneeling or standing aim | rifle with bayonet, kepi or peaked cap, drab coat | kneel pose separates it from the musketman; muted colour |
| cavalry | Cavalry | I | galloping rider, sabre up | peaked cap, sabre, lighter horse | galloping legs + raised sabre |
| alpine | Alpine Troops | I–W | figure on skis, poles out | white/snow smock + skis | long ski lines along the ground; white body |
| partisan | Partisans | W | crouched, irregular | beret or cap, bandolier, carbine; civilian clothes | mismatched clothing; slung rifle; low crouch |
| artillery | Artillery | W | long-barrelled field gun | long barrel raised ~30°, split-trail carriage, gun shield | long thin barrel at an angle + small wheels |
| howitzer | Howitzer | X | self-propelled gun | tracked chassis + short thick barrel angled high | tracks + steep barrel (not flat like a tank) |
| paratroopers | Paratroopers | W | figure hanging under a canopy, or landed with the chute behind | parachute dome | dome over the figure (top third) |
| marines | Marines | W | figure wading or charging | helmet + rifle; landing-craft ramp or wave line at the feet | water splash at the feet; bold helmet |
| tank | (none; see note) | W | early boxy tank | riveted hull, short gun, small turret | stepped boxy hull, short barrel |
| armor | Armor | W–X | modern MBT | low sloped hull, big turret, **long gun** | long barrel reaching past the hull front; tracks |
| mech_inf | Mech. Inf. | W–X | APC/IFV | boxy wheeled or tracked vehicle, small turret or MG, hatch | tall box with a tiny gun; reads "carrier", not "tank" |

*Tank note:* Civ II has no plain tank; Armor is its only tank. Map our `tank` to an **inter-war/WWII tank** (riveted, short gun, taller hull) and `armor` to a **modern MBT** (low, sloped, long gun). Barrel length separates the two.

### Naval (top-down-ish iso, per STYLE_GUIDE)

| our id | Civ2 unit | era | silhouette | key prop | readability cue |
|---|---|---|---|---|---|
| trireme | Trireme | A | long, narrow, low galley | oar banks (rows of ticks on the sides) + ram beak + one square sail | row of oar ticks along the hull |
| caravel | Caravel | R | small, broad-bowed, high stern | 2–3 masts with **triangular lateen sails** | triangle sails |
| galleon | Galleon | R | tall, bulky, high fore- and aft-castles | 3–4 masts, square sails | bulky raised stern + boxy sails; cargo hull |
| frigate | Frigate | R | sleek three-master | square sails + **gunport stripe** along the hull | hull stripe with dots = guns |
| ironclad | Ironclad | I | low dark hull, no sails | casemate or turret + one smokestack | dark metal body + smoke puff |
| destroyer | Destroyer | W | thin, fast, sharp bow | 1–2 small turrets, one stack, wake | narrowest steel hull; white bow wake |
| cruiser | Cruiser | W | medium hull | 2 turrets + superstructure tower | medium length; two turrets |
| shield_cruiser | AEGIS Cruiser | X | medium hull, blocky superstructure | flat radar panels (hexagon/octagon faces) + missile cells | flat radar "faces" on the superstructure |
| battleship | Battleship | W | longest, widest gun ship | 3–4 big turrets fore and aft, tall pagoda mast | turret count + length fills the frame diagonal |
| carrier | Carrier | W–X | long flat deck | island tower at the side, deck stripe | flat grey rectangle + small offset tower |
| transport_ship | Transport | I–W | tall cargo hull | cranes, deck cargo, one funnel | derrick booms / cargo boxes; no guns |
| submarine | Submarine | W | cigar hull mostly below the waterline | conning tower (sail) only | small tower + waterline ripple; dark |

### Air

| our id | Civ2 unit | era | silhouette | key prop | readability cue |
|---|---|---|---|---|---|
| fighter | Fighter | W | compact single-seat prop plane | nose propeller disc, straight wings | propeller + short wingspan |
| bomber | Bomber | W | wide wingspan, 2–4 engines | engine pods on the wings | wingspan fills the frame width |
| helicopter | Helicopter | X | teardrop body + tail boom | **rotor line/disc across the top** + tail rotor | the horizontal rotor bar is the icon |
| cruise_missile | Cruise Msl. | X | thin tube with small wings | flame/exhaust at the tail | pencil shape on a diagonal + exhaust |
| stealth_fighter | Stlth Ftr. | X | faceted arrowhead | angular planes, twin angled tails | sharp faceted wedge, dark matte |
| stealth_bomber | Stlth Bmbr. | X | flying wing | sawtooth trailing edge, no tail | "boomerang" wing with zigzag rear |

## 4. How Civ II shows ownership and health (per Unit (Civ2) wiki)

- **Ownership**: each unit sprite carries a small **civ-coloured shield** next to it (in Test of Time, sometimes a tinted sprite too). The sprite itself is not civ-tinted, so art stays reusable.
- **Health**: a thin bar **above the shield**, coloured by damage: **green** 0–32%, **yellow** 33–65%, **red** 66–100%.
- **Orders state**: a sleeping/sentried unit has its **icon greyed out**. The shield also carries an order letter (F = fortified, S = sentry, G = go-to). This is general game knowledge, not on the wiki page.
- **Stacks**: several units on one tile show as a stacked or offset shield edge, so you can see "more than one" without opening the stack.
- **Barbarians**: barbarian-held cities fly a **red flag**.
- **Veterancy** is not shown on the map in Civ II; it appears in unit info only.

**Our adaptation (recommended, original):** use a **pennant/banner tab** (not a heater shield) in the civ colour: Aurora `#2A489E`, Solara `#A82A24`, Verdant `#247034`, Obsidian `#622A8A`. Put it at the unit's upper-left with a 1px outline. Hang a 2px HP bar under or beside the tab, stepping green → yellow → red at the same thresholds. Show stacks as a second tab offset 1–2px behind. Add a small chevron for veterans (an improvement on Civ II). Show sentry/fortify as a desaturated sprite or a single glyph in the tab.

## 5. General readability lessons at small size

1. **One prop, exaggerated.** At 32px the prop outranks the body. A pike 1.3× the figure's height, a wheel 1/3 of the frame, a rotor across the full width.
2. **Use pose to separate same-kit units.** Kneeling rifleman vs standing musketman, galloping cavalry vs trotting dragoon.
3. **Signal era with headgear first.** Bare head, then crest, great helm, tricorne, kepi, steel helmet, beret. The head is 3–5px and the most-read part of a figure.
4. **Give mounted units the horse's mass;** the rider's weapon separates them (lance / carbine / sabre / bow).
5. **Keep a colour-value budget.** Neutral base (metal, wood, cloth) plus one bright accent. The civ colour lives in the ownership tab, so a unit doesn't clash with a same-colour roof.
6. **Naval = hull length + mast/turret count.** Sails for R-era (triangle vs square), stacks and turrets for I/W, flat deck for the carrier, just a tower for the sub.
7. **Air = planform.** Straight wing plus prop (fighter), wide multi-engine (bomber), faceted wedge (stealth), rotor bar (heli), thin line (missile). A tiny ground-shadow blob sells "airborne".
8. **Keep the diagonal.** Weapons and barrels on a NW–SE or SW–NE diagonal read better than horizontal ones on the iso grid and use the frame's longest span.
9. **Leave 2–3px transparent margin** for the outline and the ownership tab. Don't fill the corners.
10. **Test at 16px.** If the unit can't be named from its 16px downscale, enlarge the key prop.

---

## 6. Buildings

| our id | our name | Civ2 analogue | icon concept (16×16, original) |
|---|---|---|---|
| palace | Palace | Palace | domed hall with flag on top, gold trim |
| granary | Granary | Granary | round silo/storehouse with conical roof + grain sack |
| barracks | Barracks | Barracks | long low hall + crossed spears or a banner over the door |
| library | Library | Library | open book or scroll shelf under a pediment |
| marketplace | Marketplace | Marketplace | striped awning over a stall with fruit/coins |
| temple | Temple | Temple | small stepped shrine + flame on the altar |
| walls | Walls | City Walls | crenellated wall segment + gate arch |
| aqueduct | Aqueduct | Aqueduct | 2–3 stacked arches with a water line on top |
| sewer | Sewer System | Sewer System | round manhole grate / brick culvert mouth with water |
| courthouse | Courthouse | Courthouse | columned facade + balance scales |
| colosseum | Colosseum | Colosseum | oval arena ring of arches seen at 3/4 |
| cathedral | Cathedral | Cathedral | tall nave + spire + rose window (use a round window, not a cross) |
| university | University | University | mortarboard cap on a book / quad tower with clock |
| bank | Bank | Bank | vault door (round dial) or coin stack under a pediment |
| harbor | Harbor | Harbor | pier with a moored boat + fish |
| port | Port Facility | Port Facility | dry-dock gantry crane over a hull |
| coastal_defense | Coastal Battery | Coastal Fortress | bastion wall on the shoreline + gun barrel pointing out to the waves |
| factory | Factory | Factory | saw-tooth roof + 2 smokestacks |
| power_plant | Power Plant | Power Plant (coal) | boiler house + chimney + lightning bolt |
| mfg_plant | Manufacturing Plant | Manufacturing Plant | robot arm over a conveyor |
| recycling | Recycling Center | Recycling Center | three chasing arrows around a bin (own glyph, not the standard logo) |
| mass_transit | Mass Transit | Mass Transit | tram/train front on rails |
| offshore_platform | Offshore Platform | Offshore Platform | rig on stilts over waves with a derrick |
| stock_exchange | Stock Exchange | Stock Exchange | rising line chart over a columned facade |
| research_lab | Research Lab | Research Lab | flask/beaker with bubbles + microscope |
| airport | Airport | Airport | control tower + plane silhouette |
| police | Police Station | Police Station | star badge / beacon lamp on a small station |
| sam_battery | Flak Battery | SAM Missile Battery | twin-barrel AA gun pointing up + flak puffs (matches our "flak" name) |
| clinic | Gene Clinic | none (closest: Supermarket for food, Cure for Cancer for happiness) | double-helix ribbon + green plus sign |
| atomics_lab | Atomics Lab | none (theme of the Manhattan Project / Nuclear Plant) | atom (3 orbital ellipses) over a lab bench |
| coinage | Coinage | Capitalization | coin with a hammer (shields → gold) |
| ss_structure | Space Truss | SS Structural | lattice truss cube |
| ss_component | Drive Component | SS Component | rocket nozzle bell + flame |
| ss_module | Habitat Module | SS Module | cylindrical pod with solar-panel wings |

## 7. Wonders (Civ2 has 28 in four epochs of 7; we have 26)

| our id | our name | Civ2 analogue | Civ2 effect (for flavour) | icon concept (original 32×32) |
|---|---|---|---|---|
| oracle | Oracle of Epochs | Oracle | doubles temple effect | cleft rock with rising vapour + tripod brazier; one seated seer |
| sun_temple | Sun Temple | effect ≈ Oracle (temples ×2); no direct name | — | stepped pyramid-temple with a sun disc and rays above the top |
| colossus | Colossus of Dawn | Colossus | +trade in city | giant bronze figure straddling a harbour mouth, torch/lamp raised, rising sun behind |
| great_library | Archive of Ages | Great Library | techs known by 2 civs | colonnaded hall + cascading scroll racks; "ages" = hourglass on the pediment |
| hanging_gardens | Sky Gardens | Hanging Gardens | +content | tiered terraces with green overflowing each level + a waterfall |
| pyramids | Terraces of Toil | Pyramids (Civ2 effect is a granary; ours is +25% shields) | — | stepped earthen terraces with a tiny worker and a ramp; toil = shields |
| great_wall | Rampart of Ages | Great Wall | walls everywhere | wall snaking over a hill ridge with a watchtower |
| lighthouse | Beacon of the Straits | Lighthouse | trireme safety, +1 sea move | tower on rocks between two cliffs, big fire/beam at the top |
| marco_polo | Caravanserai of Envoys | Marco Polo's Embassy | embassy with all | walled courtyard inn with a gate + camel + several small pennants |
| crossroads | Crossroads Bazaar | none (trade-route doubler; closest in spirit: Marco Polo / Superhighways) | — | four roads meeting at a domed market, awnings on each arm |
| copernicus | Star Vault | Copernicus' Observatory | +50% science | observatory dome with a telescope slit + stars |
| sun_tzu | Drillfield of the Strategist | Sun Tzu's War Academy | veteran land units | parade ground with ranks of tiny figures + a commander's pavilion / scroll of tactics |
| ironworks | Ironworks | King Richard's Crusade (shields in host city) | +1 shield per tile | blast furnace + anvil with sparks; glowing ingot |
| michelangelo | Choir of Vaults | Michelangelo's Chapel | cathedral in every city | ribbed vaulted ceiling / nave with arches repeating into depth; organ pipes |
| leonardo | Tinker's Workshop | Leonardo's Workshop | upgrades units | workbench with gears, a wing-frame and a screw rotor sketch |
| shakespeare | Grand Playhouse | Shakespeare's Theatre | no unhappy in city | round timber theatre with a flag + open stage curtain / two masks (own design) |
| newton | Orrery of Laws | Isaac Newton's College | ×2 science | brass orrery (sun + ringed orbits on arms) on a pedestal |
| adam_smith | Counting House of Plenty | Adam Smith's Trading Co. | pays 1-gold upkeep | ledger + scales + coin chest spilling |
| darwin | Voyage of Origins | Darwin's Voyage | 2 free techs | small survey ship + a branching tree of life sprouting over it |
| liberty | Hall of Free Assembly | Statue of Liberty | any government, no anarchy | open-columned assembly hall with a raised speaker's dais + many-flag row (**not** a torch-bearing statue) |
| suffrage | Suffrage Monument | Women's Suffrage | police in every city | ballot box with a hand dropping a slip + sash-wearing figure |
| hoover | Great Turbine Dam | Hoover Dam | hydro plant everywhere | curved concrete dam wall in a gorge + spillway + power lines |
| cure | Panacea Institute | Cure for Cancer | +1 happy everywhere | glowing vial + leaf / double helix over a white clinic |
| seti | Listening Array | SETI Program | research lab everywhere | row of dish antennas pointing up + wave rings |
| apollo | Epoch Spire | Apollo Program | enables spaceships, reveals map | slender launch tower + rocket, crescent moon behind |
| verdant | Verdant Accord | none (effect ≈ Solar Plant / Recycling; spot Eiffel held in the list) | — | globe cradled by two leaves / treaty scroll wrapped in a vine; green-dominant |

**Decision on `verdant`:** do **not** map it to Eiffel or the UN. It is an environmental wonder with no Civ II equivalent. Eiffel (reputation) and UN (embassies + forced peace) stay on the "missing" list below.

## 8. Specials (resources)

Civ II resource pairs per terrain: Desert = Oasis/Oil · Plains = Buffalo/Wheat · Grassland = "Resources" shield (single) · Forest = Pheasant/Silk · Hills = Coal/Wine · Mountains = Gold/Iron · Tundra = Game/Furs · Glacier = Ivory/Oil · Swamp = Peat/Spice · Jungle = Gems/Fruit · Ocean = Fish/Whales.
Ours replace grassland's shield with **cattle/flax** and rename Buffalo to **bison**.

Shape rule: each special must be recognisable **in silhouette alone** (greyscale test). It sits centred on the 64×32 diamond at ~14–18px, with a 1px outline so it stays readable over any biome.

| id | terrain (ours = Civ2) | shape concept (distinct silhouette) |
|---|---|---|
| cattle | grassland (ours; Civ2 has a generic shield) | side-on cow: boxy body + two short horns, 4 stubby legs, patch markings |
| flax | grassland (ours) | three slender stalks with small round blue flower heads (tall "comb") |
| wheat | plains | single sheaf tied at the waist, fan of heads at the top (hourglass shape) |
| bison | plains (Civ2 Buffalo) | hump-shouldered beast, head low, front-heavy wedge |
| pheasant | forest | long-tailed bird side-on, tail sweeping back as a long diagonal |
| silk | forest | spool/skein with a loose trailing ribbon (cocoon oval + ribbon S-curve) |
| coal | hills | pile of angular black lumps (faceted pyramid mound) |
| wine | hills | grape cluster (inverted triangle of dots) + one leaf |
| gold | mountains | stacked bar/nugget with a sparkle star |
| iron | mountains | rust-red ore chunk + crossed pick |
| oasis | desert | single palm (curved trunk + frond star) over a blue pool ellipse |
| oil | desert, glacier | oil derrick (tall thin A-frame) with a black drop |
| peat | swamp | stacked brick-like sods (3 rectangles, stepped) |
| spice | swamp | small sack with a tied neck, spilling red/orange grains |
| game | tundra | deer/caribou head with branching antlers (antlers = the silhouette) |
| furs | tundra | stretched pelt on an X frame (splayed hide shape) |
| ivory | glacier | pair of curved tusks crossing (two crescents) |
| gems | jungle | faceted diamond cut (kite outline) with a sparkle |
| fruit | jungle | hanging banana bunch or round fruit trio (clustered circles) |
| fish | ocean | single fish arc leaping out of a ripple |
| whales | ocean | large whale back + spout fountain (hump + vertical spray) |

Pairs on the same terrain must differ in *shape class*: cattle (animal) vs flax (plant); wheat (sheaf) vs bison (animal); pheasant (bird) vs silk (object); coal (heap) vs wine (cluster); gold (bar) vs iron (chunk + tool); oasis (tree) vs oil (tower); peat (blocks) vs spice (sack); game (antlers) vs furs (splayed hide); gems (angular) vs fruit (round); fish (small arc) vs whales (big hump + spout).

---

## 9. Gaps: Civ II content we lack (art to add later)

### Units

| Civ2 unit | what it is | depiction concept |
|---|---|---|
| Nuclear Msl. | strategic nuke (A99, move 16) | fat missile body standing upright + warning-band stripe + radiating ring |
| Fanatics | cheap Fundamentalism infantry | robed figure with a headband and a raised rifle; flag on a pole |
| (Civ2 base game has **no** AWACS; it's a Civ3 unit) | — | skip, or later a plane with a dome on its back |
| (Warrior variants such as Swordsman are ours only) | — | — |

Otherwise all 52 Civ II units have a counterpart in our roster: Phalanx→spearman, Musketeers→musketman, Diplomat→envoy, Spy→agent, AEGIS→shield_cruiser, Transport→transport_ship. Our extras with no Civ II counterpart: **swordsman**, **tank**.

### Improvements

| Civ2 improvement | effect | depiction concept |
|---|---|---|
| Hydro Plant | +50% factory, −50% pollution | small dam + turbine house + bolt |
| Nuclear Plant | +50% factory, meltdown risk | cooling tower (hyperboloid) + steam |
| Solar Plant | +50% factory, no factory pollution | tilted panel grid under a sun |
| SDI Defense | nuke shield city + radius | dome force-field over a city block |
| Supermarket | farmland food bonus | shopping cart / produce crate + barn |
| Superhighways | +50% trade on roads | cloverleaf interchange |
| (Civ2 has no "Clinic", "Atomics Lab") | ours only | see §6 |

### Wonders

| Civ2 wonder | effect | depiction concept (original) |
|---|---|---|
| Magellan's Expedition | +2 sea moves | ship under full sail circling a small globe with a dotted route |
| J.S. Bach's Cathedral | −2 unhappy per city (continent) | organ pipe bank + musical notes |
| Eiffel Tower | reputation / AI goodwill | tall lattice iron tower (draw as a generic open-lattice spire, not the Paris shape) |
| United Nations | embassies + forced peace | ring of flags around a round assembly table / laurel ring |
| Manhattan Project | enables nukes for all | mushroom cloud over a desert tower |
| King Richard's Crusade | +1 shield per tile | partly covered by our `ironworks`; if we add it, castle keep + builder's crane |
| Great Lighthouse | = our `lighthouse` (Civ2 calls it "Lighthouse") | — |
| Temple of Artemis | not in Civ II base (Civ III/IV); our `sun_temple`/`oracle` cover the theme | — |

Priority suggestion: 1) Nuclear Msl. (strategic weight), 2) Hydro/Nuclear/Solar plants (power-plant variety), 3) Magellan's, J.S. Bach's, Eiffel, UN, Manhattan, 4) Fanatics, SDI, Supermarket, Superhighways.
