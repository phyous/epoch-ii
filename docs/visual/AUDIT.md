# Visual / readability audit — Epoch II

Branch `great/visual`. Before = `8896aba` (pre-pass). After = the pass merged with
`great/overhaul` (new icons art).

- Screenshots: `docs/visual/before/*.jpg` and `docs/visual/after/*.jpg`, named
  `<screen>-<viewport>.jpg` at 390×844 (DPR 2), 844×390 (DPR 2) and 1280×800 (DPR 1),
  saved as JPEG q75. 32 screens/states × 3 viewports.
- Raw measurements: `docs/visual/{before,after}/contrast.json`.
- Reproduce: `node e2e/tools/visual-states.mjs` builds the early (T12), mid (T111) and late
  (T230) saves, then run `node e2e/tools/visual-audit.mjs http://127.0.0.1:4216 docs/visual/after`
  against `vite preview --port 4216`.

## Method

The audit checks every visible DOM text node (not covered by another element, clipped to
its scroll containers) on every screen. It records the computed colour × alpha × ancestor
opacity. Then it hides all text (`color: transparent`) and takes a second screenshot. The
background is the median pixel of the text's box in that text-free frame, so parchment
textures, gradients, button plates and the map canvas are measured as actually painted.
Thresholds (WCAG 2.x AA): body text 4.5:1. Large text (≥24px, or ≥18.66px bold) and
disabled controls 3:1.

Canvas text (city plates, stack chips, odds chip, floaters) isn't DOM text, so it was
checked by eye on every terrain, including glacier and desert. It is always drawn on a
solid ink plate (≥ 12:1).

## Result

| | text nodes | failing | body text < 4.5:1 | large/disabled < 3:1 |
|---|---:|---:|---:|---:|
| Before | 2853 | **706** | 597 | 109 |
| After | 2867 | **1** | 1 | 0 |

### Failures per screen (390×844 / 844×390 / 1280×800)

| screen | before | after |
|---|---|---|
| title | 5 / 4 / 5 | 0 / 0 / 0 |
| newgame | 2 / 0 / 1 | 0 / 0 / 0 |
| map-early | 1 / 1 / 3 | 0 / 0 / 0 |
| map-mid | 1 / 1 / 2 | 0 / 0 / 0 |
| map-mid-zoomout | 1 / 1 / 2 | 0 / 0 / 0 |
| map-late | 1 / 1 / 2 | 0 / 0 / 0 |
| map-terrain | 1 / 1 / 2 | 0 / 0 / 0 |
| city | 13 / 6 / 22 | 0 / 0 / 0 |
| city-scrolled | 25 / 14 / 0 | 0 / 0 / 0 |
| city-prodlist | 23 / 18 / 25 | 0 / 0 / 0 |
| production-picker | 3 / 3 / 4 | 0 / 0 / 0 |
| science-picker | 1 / 1 / 2 | 0 / 0 / 0 |
| tech-tree | 30 / 20 / 44 | 0 / 0 / 0 |
| diplomacy | 10 / 7 / 13 | 0 / 0 / 0 |
| audience | 4 / 0 / 9 | 1 / 0 / 0 |
| government | 25 / 13 / 95 | 0 / 0 / 0 |
| advisors-overview | 6 / 6 / 8 | 0 / 0 / 0 |
| advisors-cities | 19 / 4 / 4 | 0 / 0 / 0 |
| advisors-military | 9 / 9 / 9 | 0 / 0 / 0 |
| advisors-log | 15 / 15 / 15 | 0 / 0 / 0 |
| pedia | 5 / 1 / 7 | 0 / 0 / 0 |
| spaceship | 10 / 6 / 10 | 0 / 0 / 0 |
| saves | 9 / 6 / 9 | 0 / 0 / 0 |
| options | 0 / 0 / 0 | 0 / 0 / 0 |
| turn-report | 2 / 2 / 3 | 0 / 0 / 0 |
| odds | 2 / 2 / 3 | 0 / 0 / 0 |
| units-here | 7 / 6 / 8 | 0 / 0 / 0 |
| action-build | 5 / 3 / 5 | 0 / 0 / 0 |
| action-more | 2 / 2 / 0 | 0 / 0 / 0 |
| action-settler | 1 / 1 / 2 | 0 / 0 / 0 |
| victory | 0 / 0 / 0 | 0 / 0 / 0 |
| defeat | 0 / 0 / 0 | 0 / 0 / 0 |

### Before: every failing element (grouped by selector)

| n | worst ratio | need | element | fg on bg | sample | screens |
|---:|---:|---:|---|---|---|---|
| 37 | 1.26 | 4.5 | `div.gov-eff > dt` | #7b6e57 on #636055 | "Rush buy" | government |
| 28 | 2.97 | 4.5 | `button.tech-node.tech-discovered > span.tech-node-meta` | #61717d on #1b2927 | "214" | tech-tree |
| 26 | 3.43 | 4.5 | `button.tech-node.tech-discovered > span.tech-node-name` | #698267 on #1d2d29 | "Code of Laws" | tech-tree |
| 22 | 4.37 | 4.5 | `button[btn-endturn-bar].action-primary.end-turn > span.action-primary-label` | #e4d09e on #775632 | "Next Unit" | map-early, map-mid, map-mid-zoomout, map-late |
| 22 | 3.98 | 4.5 | `span.prod-meta > span.prod-name` | #e4d09e on #7b5d3b | "Settler" | city-scrolled, city-prodlist |
| 22 | 1.76 | 4.5 | `button.tech-node.tech-locked > span.tech-node-name` | #676972 on #5b3f25 | "Engineering" | tech-tree |
| 21 | 2.15 | 3 | `span.act-text > span.act-label` | #726758 on #423528 | "Too Close" | action-build, action-more, map-early, map-mid |
| 15 | 4.23 | 4.5 | `td > span.muted` | #8a7658 on #0a1424 | "1/1/1" | advisors-military |
| 13 | 1.1 | 3 | `div.gov-stat.gov-stat-good > span.gov-stat-lab` | #82735b on #746d60 | "Order" | government |
| 12 | 2.93 | 4.5 | `div.diplo-row-main > div.diplo-row-traits.muted` | #8a7658 on #30323b | "Aggressive · Balanced · Militaristic" | diplomacy |
| 12 | 1.1 | 3 | `div.gov-stat.gov-stat-mid > span.gov-stat-lab` | #82735b on #746d60 | "Growth" | government |
| 11 | 1.1 | 3 | `div.gov-stat.gov-stat-bad > span.gov-stat-lab` | #82735b on #746d60 | "Order" | government |
| 11 | 4.2 | 4.5 | `button[stack-pick-unit].stack-pick.uh-pick > span.stack-meta` | #d3bc8c on #704a24 | "20/20 HP · MV 1" | units-here |
| 10 | 1.26 | 4.5 | `div.gov-eff.gov-eff-bad > dt` | #7b6e57 on #636055 | "Units abroad" | government |
| 10 | 2.19 | 4.5 | `div.save-meta > span.muted` | #796a52 on #363a3c | "Empty" | saves |
| 10 | 3.22 | 4.5 | `nav[hud-drawer].hud-actions > button[btn-endturn].end-turn.end-turn-needs-orders` | #e4d09e on #856d4e | "Unit Needs Orders" | map-early, map-mid, map-mid-zoomout, map-late |
| 9 | 2.85 | 4.5 | `button[advisor-tab-cities].advisor-tab > span` | #d1ba8a on #87643c | "Cities" | advisors-overview, advisors-military, advisors-log |
| 9 | 2.85 | 4.5 | `button[advisor-tab-military].advisor-tab > span` | #d1ba8a on #87643c | "Military" | advisors-overview, advisors-cities, advisors-log |
| 9 | 2.85 | 4.5 | `button[advisor-tab-log].advisor-tab > span` | #d1ba8a on #87643c | "Log" | advisors-overview, advisors-cities, advisors-military |
| 9 | 2.85 | 4.5 | `button[advisor-tab-overview].advisor-tab > span` | #d1ba8a on #87643c | "Overview" | advisors-cities, advisors-military, advisors-log |
| 9 | 2.22 | 3 | `div.gov-stat.gov-stat-good > span.gov-stat-val` | #94b47e on #746d60 | "High" | government |
| 8 | 4.23 | 4.5 | `div[city-queue].queue-box > div.muted.queue-empty` | #8a7658 on #0a1424 | "beside an item to queue it after Librar | city-scrolled, city, city-prodlist |
| 8 | 3.74 | 4.5 | `div[prod-tabs].prod-tabs > button` | #bcb39d on #704a24 | "Wonders" | city-scrolled, city-prodlist |
| 8 | 4.23 | 4.5 | `div.ss-part-head > span.muted` | #8a7658 on #0a1424 | "320 shields · needs superconductor" | spaceship |
| 8 | 4.23 | 4.5 | `div.save-meta > span.muted.save-date` | #8a7658 on #0a1424 | "Sep 24, 12:34 PM" | saves |
| 7 | 2.93 | 4.5 | `label.dm-field > span` | #8a7658 on #30323b | "Sell" | audience |
| 6 | 1.64 | 4.5 | `div.ledger-net > span.muted` | #704a24 on #30323b | "· 15/50 · 12t" | city |
| 6 | 3.74 | 4.5 | `div[production-picker-tabs].prod-tabs > button` | #bcb39d on #704a24 | "Wonders" | production-picker |
| 6 | 1.33 | 4.5 | `div.gov-eff.gov-eff-good > dt` | #796c56 on #5c5b52 | "Celebration" | government |
| 6 | 1.01 | 4.5 | `tr[city-list-row].city-row > td.num` | #e4d09e on #e3cf9d | "3t" | advisors-cities |
| 6 | 2.24 | 3 | `div.gov-stat.gov-stat-mid > span.gov-stat-val` | #b9aa86 on #746d60 | "Med" | government |
| 5 | 4.36 | 4.5 | `button[prod-row-settler].prod-row > span.prod-cost.cost` | #d8c8a0 on #73502b | "(30)" | city-scrolled, city-prodlist |
| 5 | 3.92 | 4.5 | `button[prod-row-settler].prod-row > span[prod-eta-settler].prod-eta` | #dcbc60 on #73502b | "5t" | city-scrolled, city-prodlist |
| 5 | 2.37 | 4.5 | `span.support-name > span.muted.support-where` | #704a24 on #0a1424 | "in city" | city-scrolled, city-prodlist |
| 5 | 2.85 | 4.5 | `div.city-sort-bar > button.log-chip` | #d1ba8a on #87643c | "Name" | advisors-cities |
| 5 | 2.24 | 3 | `div.gov-title-row > strong.gov-name` | #b9aa86 on #746d60 | "Creed" | government |
| 5 | 1.79 | 3 | `div.gov-stat.gov-stat-bad > span.gov-stat-val` | #c18d7e on #746d60 | "Low" | government |
| 5 | 3.16 | 4.5 | `div.gov-eff > dd` | #b5b8ba on #636055 | "3 gold / shield" | government |
| 4 | 1.64 | 4.5 | `div.ledger-body > div[yield-corruption].ledger-sub.muted` | #704a24 on #30323b | "Trade lost to corruption −2" | city, city-prodlist |
| 4 | 4.23 | 4.5 | `div.citizen-strip > span[citizen-counts].citizen-counts` | #8a7658 on #0a1424 | "0 happy · 6 content · 0 unhappy" | city, city-prodlist |
| 4 | 4.23 | 4.5 | `div.queue-head > span.muted` | #8a7658 on #0a1424 | "0/5" | city-scrolled, city, city-prodlist |
| 4 | 4.29 | 4.5 | `button[prod-row-archer].prod-row > span.prod-cost.cost` | #d8c8a0 on #74512c | "(20)" | city-scrolled, city-prodlist |
| 4 | 3.86 | 4.5 | `button[prod-row-archer].prod-row > span[prod-eta-archer].prod-eta` | #dcbc60 on #74512c | "2t" | city-scrolled, city-prodlist |
| 4 | 4.36 | 4.5 | `button[prod-row-spearman].prod-row > span.prod-cost.cost` | #d8c8a0 on #73502b | "(20)" | city-scrolled, city-prodlist |
| 4 | 3.92 | 4.5 | `button[prod-row-spearman].prod-row > span[prod-eta-spearman].prod-eta` | #dcbc60 on #73502b | "2t" | city-scrolled, city-prodlist |
| 4 | 1.1 | 3 | `div.gov-title-row > span.gov-lock-label` | #82735b on #746d60 | "Fundamentalism" | government |
| 4 | 2.06 | 4.5 | `div.gov-eff.gov-eff-bad > dd` | #ba887a on #636055 | "1 unhappy each" | government |
| 3 | 2.37 | 4.5 | `div.title-frame-body > p.subtitle` | #8a7658 on #d1bd8f | "An original homage to classic turn-base | title |
| 3 | 3.7 | 4.5 | `div.title-menu > button[btn-new].menu-btn.menu-btn-primary` | #e4d09e on #45723f | "New Game" | title |
| 3 | 1.34 | 3 | `div.title-menu > button[btn-continue].menu-btn` | #bfab81 on #a6926d | "Continue" | title |
| 3 | 1.36 | 3 | `div.title-menu > button[btn-title-load].menu-btn.secondary` | #bea97e on #a58f68 | "Load Game" | title |
| 3 | 1.64 | 4.5 | `div.ledger-bar-row > span[yield-food-eaten].ledger-num.muted` | #704a24 on #30323b | "13 eaten (size=6 +1 settlers)" | city |
| 3 | 4.23 | 4.5 | `div.citizen-block > div[city-celebration-hint].celeb-hint.muted` | #8a7658 on #0a1424 | "Celebration: 4 more happy needed (+1 fo | city, city-prodlist |
| 3 | 2.37 | 4.5 | `div[specialist-row].specialist-row > span.muted` | #704a24 on #0a1424 | "No specialists" | city, city-prodlist |
| 3 | 2.76 | 3 | `span.specialist-actions > button[btn-add-entertainer]` | #7a6c55 on #332924 | "Ent" | city, city-prodlist |
| 3 | 2.76 | 3 | `span.specialist-actions > button[btn-add-taxman]` | #7a6c55 on #332924 | "Tax" | city, city-prodlist |
| 3 | 2.76 | 3 | `span.specialist-actions > button[btn-add-scientist]` | #7a6c55 on #332924 | "Sci" | city, city-prodlist |
| 3 | 2.37 | 4.5 | `div[specialist-row].specialist-row > span[specialist-idle].muted.specialist-label` | #704a24 on #0a1424 | "0 idle · 0 specialists" | city, city-prodlist |
| 3 | 4.23 | 4.5 | `summary > span.muted` | #8a7658 on #0a1424 | "Content limit 4 − 1 (empire of 8 cities | city, city-prodlist |
| 3 | 4.4 | 4.5 | `button[prod-row-horseman].prod-row > span.prod-cost.cost` | #d8c8a0 on #734f2a | "(20)" | city-scrolled, city-prodlist |
| 3 | 3.96 | 4.5 | `button[prod-row-horseman].prod-row > span[prod-eta-horseman].prod-eta` | #dcbc60 on #734f2a | "2t" | city-scrolled, city-prodlist |
| 3 | 4.4 | 4.5 | `button[prod-row-chariot].prod-row > span.prod-cost.cost` | #d8c8a0 on #734f2a | "(30)" | city-scrolled, city-prodlist |
| 3 | 3.96 | 4.5 | `button[prod-row-chariot].prod-row > span[prod-eta-chariot].prod-eta` | #dcbc60 on #734f2a | "5t" | city-scrolled, city-prodlist |
| 3 | 4.4 | 4.5 | `button[prod-row-envoy].prod-row > span.prod-cost.cost` | #d8c8a0 on #734f2a | "(30)" | city-scrolled, city-prodlist |
| 3 | 3.96 | 4.5 | `button[prod-row-envoy].prod-row > span[prod-eta-envoy].prod-eta` | #dcbc60 on #734f2a | "5t" | city-scrolled, city-prodlist |
| 3 | 1.97 | 3 | `div.btn-row.science-picker-actions > button[production-begin].menu-btn-primary` | #958b5d on #605d32 | "Begin Production" | production-picker |
| 3 | 1.97 | 3 | `div.btn-row.science-picker-actions > button[science-begin].menu-btn-primary` | #958b5e on #605d33 | "Begin Research" | science-picker |
| 3 | 3.75 | 4.5 | `div.tech-detail-head > span.tech-detail-era` | #8a7658 on #151f38 | "classical" | tech-tree |
| 3 | 2.18 | 3 | `div.tech-sheet-cta > button[tech-research-btn].tech-research-btn` | #473d20 on #7f703e | "Researching" | tech-tree |
| 3 | 2.46 | 3 | `div.btn-row > button[diplo-peace-2]` | #87775d on #493b31 | "Peace" | diplomacy |
| 3 | 2.46 | 3 | `div.btn-row > button[diplo-cease-2]` | #87775d on #493b31 | "Cease-fire" | diplomacy |
| 3 | 2.46 | 3 | `div.btn-row > button[diplo-peace-4]` | #87775d on #493b31 | "Peace" | diplomacy |
| 3 | 2.46 | 3 | `div.btn-row > button[diplo-cease-4]` | #87775d on #493b31 | "Cease-fire" | diplomacy |
| 3 | 3.28 | 4.5 | `button[advisor-tab-overview].advisor-tab.active > span` | #e4d09e on #8b6a38 | "Overview" | advisors-overview |
| 3 | 3.29 | 4.5 | `button[advisor-tab-cities].advisor-tab.active > span` | #e4d09e on #8a6a38 | "Cities" | advisors-cities |
| 3 | 3.29 | 4.5 | `button[advisor-tab-military].advisor-tab.active > span` | #e4d09e on #8a6a38 | "Military" | advisors-military |
| 3 | 3.28 | 4.5 | `button[advisor-tab-log].advisor-tab.active > span` | #e4d09e on #8b6a38 | "Log" | advisors-log |
| 3 | 4.23 | 4.5 | `button[log-filter-all].log-chip.active > span.log-chip-n` | #dcbc60 on #704a24 | "41" | advisors-log |
| 3 | 2.82 | 4.5 | `div.log-chips > button[log-filter-city].log-chip` | #d1bb8a on #87653c | "Cities" | advisors-log |
| 3 | 2.4 | 4.5 | `button[log-filter-city].log-chip > span.log-chip-n` | #cbab59 on #87653c | "25" | advisors-log |
| 3 | 2.82 | 4.5 | `div.log-chips > button[log-filter-combat].log-chip` | #d1bb8a on #87653c | "Combat" | advisors-log |
| 3 | 2.4 | 4.5 | `button[log-filter-combat].log-chip > span.log-chip-n` | #cbab59 on #87653c | "3" | advisors-log |
| 3 | 2.82 | 4.5 | `div.log-chips > button[log-filter-diplomacy].log-chip` | #d1bb8a on #87653c | "Diplomacy" | advisors-log |
| 3 | 2.4 | 4.5 | `button[log-filter-diplomacy].log-chip > span.log-chip-n` | #cbab59 on #87653c | "1" | advisors-log |
| 3 | 2.82 | 4.5 | `div.log-chips > button[log-filter-tech].log-chip` | #d1bb8a on #87653c | "Science" | advisors-log |
| 3 | 2.4 | 4.5 | `button[log-filter-tech].log-chip > span.log-chip-n` | #cbab59 on #87653c | "4" | advisors-log |
| 3 | 2.82 | 4.5 | `div.log-chips > button[log-filter-other].log-chip` | #d1bb8a on #87653c | "Other" | advisors-log |
| 3 | 2.4 | 4.5 | `button[log-filter-other].log-chip > span.log-chip-n` | #cbab59 on #87653c | "8" | advisors-log |
| 3 | 4.23 | 4.5 | `button[pedia-item-engineers].pedia-item > span.muted` | #8a7658 on #0a1424 | "land · A0/D2 · Mv 2 · HP 2 · FP 1 · 40  | pedia |
| 3 | 4.38 | 4.5 | `p[ss-status].ss-status > span.ss-good` | #1f6a2c on #e4d09e | "Ready for launch." | spaceship |
| 3 | 4.23 | 4.5 | `div[ss-part-structure].ss-part > div.muted.ss-blurb` | #8a7658 on #0a1424 | "2 per drive, 3 per habitat. Too few tru | spaceship |
| 3 | 4.23 | 4.5 | `div[ss-part-component].ss-part > div.muted.ss-blurb` | #8a7658 on #0a1424 | "Each drive shortens the voyage (min 10  | spaceship |
| 3 | 3.69 | 4.5 | `div.btn-row > button[btn-launch].menu-btn-primary.ss-launch` | #e4d09e on #46723f | "Launch" | spaceship |
| 3 | 2.82 | 4.5 | `div.save-actions > button[save-to-epoch-ii-slot-1]` | #d1bb8a on #87653c | "Save" | saves |
| 3 | 2.82 | 4.5 | `div.save-actions > button[save-to-epoch-ii-slot-3]` | #d1bb8a on #87653c | "Save" | saves |
| 3 | 3.99 | 4.5 | `div.turn-report-head > span.turn-report-year.muted` | #ccb585 on #6e4923 | "201 AD" | turn-report |
| 3 | 4.43 | 4.5 | `div.odds-btns > button[btn-attack-confirm].goto-go.attack-go` | #e4d09e on #ac2a2a | "Attack" | odds |
| 3 | 4.27 | 4.5 | `span.uh-title > span.muted` | #704a24 on #d2be90 | "· 4 units here" | units-here |
| 3 | 3.1 | 4.5 | `div[units-here].units-sheet > div[uh-longpress-hint].uh-hint` | #704a24 on #b5a17a | "Tip: long-press any tile for its terrai | units-here |
| 3 | 4.23 | 4.5 | `div[city-tile-detail].city-tile-detail > span.muted` | #8a7658 on #0a1424 | "Tap a tile to work or free it. Gold out | city, city-prodlist |
| 2 | 2.52 | 4.5 | `div.title-frame-body > p.ip-note` | #8a7658 on #d7c394 | "Original pixel art & design. Not affili | title |
| 2 | 3.7 | 4.5 | `div.title-menu.horizontal-menu > button[btn-start].menu-btn.menu-btn-primary` | #e4d09e on #45723e | "Start Game" | newgame |
| 2 | 2.37 | 4.5 | `ul[trade-routes].trade-list > li.muted` | #704a24 on #0a1424 | "No routes" | city-prodlist |
| 2 | 2.46 | 3 | `div.btn-row > button[diplo-peace-14]` | #87775d on #493b31 | "Peace" | diplomacy |
| 2 | 2.46 | 3 | `div.btn-row > button[diplo-cease-14]` | #87775d on #493b31 | "Cease-fire" | diplomacy |
| 2 | 2.46 | 3 | `div.dm-row > button[dm-ceasefire].dm-btn` | #87775d on #493b31 | "Cease-fire" | audience |
| 2 | 4.23 | 4.5 | `div.gov-card.available > p.gov-desc` | #8a7658 on #0a1424 | "One ruler, one law. −1 on any tile yiel | government |
| 2 | 3.65 | 4.5 | `div[advisor-links-science].advisor-links > button[advisor-link-tech-0].advisor-deep-link` | #e4d09e on #84623a | "Open Tech" | advisors-overview |
| 2 | 1.9 | 4.5 | `div[advisor-military].advisor-card.advisor-urgency-war > button[advisor-tip].advisor-tip.advisor-tone-war` | #ac2a2a on #30323b | "At war with: Zulus" | advisors-overview |
| 2 | 4.23 | 4.5 | `button[pedia-item-explorer].pedia-item > span.muted` | #8a7658 on #0a1424 | "land · A0/D1 · Mv 1 · HP 1 · FP 1 · 30  | pedia |
| 2 | 4.23 | 4.5 | `button[pedia-item-warrior].pedia-item > span.muted` | #8a7658 on #0a1424 | "land · A1/D1 · Mv 1 · HP 1 · FP 1 · 10  | pedia |
| 2 | 4.23 | 4.5 | `button[pedia-item-spearman].pedia-item > span.muted` | #8a7658 on #0a1424 | "land · A1/D2 · Mv 1 · HP 1 · FP 1 · 20  | pedia |
| 2 | 4.23 | 4.5 | `button[pedia-item-pikeman].pedia-item > span.muted` | #8a7658 on #0a1424 | "land · A1/D2 · Mv 1 · HP 1 · FP 1 · 20  | pedia |
| 2 | 4.23 | 4.5 | `div[ss-part-module].ss-part > div.muted.ss-blurb` | #8a7658 on #0a1424 | "1 = 50% · 2 = 80% · 3+ = full life supp | spaceship |
| 2 | 4.23 | 4.5 | `ul[ss-builders].ss-builders > li.muted` | #8a7658 on #0a1424 | "No city can build the next part yet." | spaceship |
| 2 | 4.23 | 4.5 | `ul[ss-rivals].ss-rivals > li.muted` | #8a7658 on #0a1424 | "No rival ship parts reported." | spaceship |
| 2 | 4.16 | 4.5 | `button.tech-node.tech-locked > span.tech-node-meta` | #858f9f on #3c2a1b | "214" | tech-tree |
| 2 | 3.3 | 4.5 | `div[advisor-links-domestic].advisor-links > button[advisor-link-gov-0].advisor-deep-link` | #e4d09e on #8b6940 | "Open Gov" | advisors-overview |
| 2 | 3.3 | 4.5 | `div[advisor-links-domestic].advisor-links > button[advisor-link-city-1].advisor-deep-link` | #e4d09e on #8b6940 | "Open Rome" | advisors-overview |
| 2 | 1 | 4.5 | `li[mood-step-base].mood-step.mood-step-base > span.mood-label` | #e4d09e on #e4d09e | "Base: 4 of 6 working citizens content" | city, city-prodlist |
| 2 | 1 | 4.5 | `span.mood-faces > span.mood-face.mood-content` | #e4d09e on #e4d09e | "4" | city, city-prodlist |
| 2 | 1.36 | 4.5 | `span.mood-faces > span.mood-face.mood-unhappy` | #f0a090 on #e4d09e | "2" | city, city-prodlist |
| 2 | 2.37 | 4.5 | `div.box-nums > span.muted` | #704a24 on #0a1424 | "· 12 turns" | city, city-prodlist |
| 2 | 2.93 | 3 | `div.storage-box.prod-box > button[btn-hurry].hurry-btn` | #6c716e on #202c24 | "Buy (131g) — Need 131 gold (have 18)." | city, city-prodlist |
| 2 | 4.23 | 4.5 | `div.tech-toolbar > label.tech-filter` | #8a7658 on #0a1424 | "Focus edges" | tech-tree |
| 2 | 2.46 | 3 | `div.dm-row > button[dm-buy].dm-btn` | #87775d on #493b31 | "gold" | audience |
| 2 | 2.73 | 4.5 | `div.gov-eff.gov-eff-good > dd` | #8bad78 on #5c5b52 | "city grows +1 / turn" | government |
| 1 | 2.29 | 4.5 | `div.advanced-options-body > p.advanced-hint` | #8a7658 on #ceba8d | "Same seed + settings reproduce the map  | newgame |
| 1 | 2.74 | 4.5 | `div[city-tile-detail].city-tile-detail > div.tip-delta.tip-delta-neg` | #ac2a2a on #0a1424 | "City net: Food -1 · Shields 0 · Trade - | city |
| 1 | 4.45 | 4.5 | `div.tech-sheet-body > p.tech-detail-blurb` | #747f90 on #0e1624 | "Unit: Swordsman" | tech-tree |
| 1 | 4.15 | 4.5 | `div.tech-detail-section > span.lbl` | #85774a on #0c1423 | "Prerequisites" | tech-tree |
| 1 | 1.01 | 4.5 | `td.c-name > strong` | #e4d09e on #e3cf9d | "Rome" | advisors-cities |
| 1 | 1.01 | 4.5 | `tr[city-list-row].city-row > td.c-prod` | #e4d09e on #e3cf9d | "Chariot" | advisors-cities |
| 1 | 1.19 | 4.5 | `span.c-mood > span.mood-face.mood-happy` | #ffe08a on #e3cf9d | "1" | advisors-cities |
| 1 | 1.01 | 4.5 | `span.c-mood > span.mood-face.mood-content` | #e4d09e on #e3cf9d | "4" | advisors-cities |
| 1 | 4.38 | 4.5 | `div[action-sheet-build].act-sheet > div.act-sheet-title` | #dcbc60 on #6d4823 | "Terrain work" | action-build |
| 1 | 2.37 | 4.5 | `div.city-view-meta > div.muted` | #704a24 on #0a1424 | "Romans" | city |
| 1 | 4.03 | 4.5 | `div.btn-row.science-picker-actions > button[production-open-city].advisor-deep-link` | #e4d09e on #7e5b32 | "Open City…" | production-picker |
| 1 | 3.86 | 4.5 | `div.btn-row.science-picker-actions > button[science-open-tree].advisor-deep-link` | #e4d09e on #786140 | "Open full tree…" | science-picker |
| 1 | 4.23 | 4.5 | `div.tech-toolbar > span[rate-cap].tech-rate.muted` | #8a7658 on #0a1424 | "Max 70%" | tech-tree |
| 1 | 4.23 | 4.5 | `div.tech-toolbar > span.tech-hint.muted` | #8a7658 on #0a1424 | "Drag / pinch / arrows · tap an advance  | tech-tree |
| 1 | 2.87 | 4.5 | `div.tech-legend > span.leg.discovered` | #8a7658 on #e4d09e | "Discovered" | tech-tree |
| 1 | 2.87 | 4.5 | `div.tech-legend > span.leg.researching` | #8a7658 on #e4d09e | "Researching" | tech-tree |
| 1 | 2.87 | 4.5 | `div.tech-legend > span.leg.available` | #8a7658 on #e4d09e | "Available" | tech-tree |
| 1 | 2.87 | 4.5 | `div.tech-legend > span.leg.locked` | #8a7658 on #e4d09e | "Locked" | tech-tree |
| 1 | 2.46 | 3 | `div.btn-row > button[diplo-peace-17]` | #87775d on #493b31 | "Peace" | diplomacy |
| 1 | 2.46 | 3 | `div.btn-row > button[diplo-cease-17]` | #87775d on #493b31 | "Cease-fire" | diplomacy |
| 1 | 2.46 | 3 | `button[dm-buy].dm-btn > b[dm-buy-price]` | #87775d on #493b31 | "190" | audience |
| 1 | 2.93 | 4.5 | `label.dm-field.dm-inline > span` | #8a7658 on #30323b | "Gift" | audience |
| 1 | 4.23 | 4.5 | `div.gov-card.current > p.gov-desc` | #8a7658 on #0a1424 | "Stable crown. No tile penalty; moderate | government |
| 1 | 1.33 | 4.5 | `div.gov-card.locked > p.gov-desc` | #796c56 on #5c5b52 | "Civic debate. +1 trade on every tile th | government |
| 1 | 4.23 | 4.5 | `button[pedia-item-archer].pedia-item > span.muted` | #8a7658 on #0a1424 | "land · A3/D2 · Mv 1 · HP 1 · FP 1 · 20  | pedia |
| 1 | 4.23 | 4.5 | `button[pedia-item-horseman].pedia-item > span.muted` | #8a7658 on #0a1424 | "land · A2/D1 · Mv 2 · HP 1 · FP 1 · 20  | pedia |

### After: remaining

- audience 390x844: `section.dm-card > label.dm-field > span` "Buy" #574531 on #a18a59 = 2.74:1

The one remaining item is a measurement artifact. On the 390×844 audience screen, the
"Buy" label is half-covered by the sticky "All leaders / Take leave" footer, so its box
samples the footer plate. Once the label is scrolled into view, it sits on the card like
"We give" (≥ 6:1).

## Colour-blind check (not colour alone)

| Distinction | Cue besides hue |
|---|---|
| Own vs foreign territory | Own border solid, foreign dashed. Every border has a dark casing |
| Own vs foreign unit | Owner shield: brass rim for ours, dark rim for others. Own city plate has a brass rim plus a status row |
| Move vs attack target | Move = dot at tile centre. Attack = cased outline plus an × mark |
| Positive vs negative values | Signed numbers (+5 / −2) and words (High/Low) |
| HP | Bar length (the fill colour is a bonus) |
| Tech state | Discovered ✓, locked dashed border, researching gold border + glow |
| Locked government | Dashed card + lock label (no fade) |
| Visible / fog / unexplored | Brightness steps: full colour, ~50% dim, black void |
