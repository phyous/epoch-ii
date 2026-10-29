/**
 * Civ II advisor and world reports that were missing (A4 audit):
 *   Advisors: Overview (KPI rework), Attitude (F4), Trade (F5), Intelligence (ADV-03),
 *             Military ▸ Casualties (ADV-02, Ctrl+D).
 *   World:    Wonders of the World (F7), Top 5 Cities (F8), Demographics (F11).
 * Everything renders into the shared overlay and reads live game state.
 */
import { tileAt } from '../game/geo';
import type { App } from './app';
import type { Game } from '../game/game';
import { govPromptName } from '../game/game';
import type { City } from '../game/types';
import { CIVS, BUILDINGS, TECHS, UNIT_TYPES, BARBARIAN_CIV_ID } from '../game/types';
import { calcCityYield, isInDisorder, cityBuildingMaintenance } from '../game/economy';
import { getGovernment, governmentLabel } from '../game/government';
import { attitudeLabel, relationText, traitLabels, reputationLabel, reputationOf } from '../game/diplomacy';
import { buildAdvisorReports, type AdvisorLine, type AdvisorLink, type AdvisorReport } from '../game/advisors';
import { countCivPollution } from '../game/pollution';
import { glyph } from './glyphs';
import { bindTabOverflow } from './tabScroll';
import { emptyState, emptyRow } from './emptyState';
import { citizenSrc } from './eraArt';
import { esc, fmtYear } from './screens';
import { openPediaEntry, openTaxRates } from './commands';
import { sfxUiClick, sfxUiOpenModal } from '../game/sound';
import { plural, nounFor } from '../game/plural';
import { tradeAdvice } from '../game/council';
import { routesOf, uniqueRoutesTouching, MAX_ROUTES } from '../game/trade';
import { signed, minus } from '../game/numfmt';

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

const civName = (id: number) => CIVS[id]?.name ?? (id === BARBARIAN_CIV_ID ? 'Barbarians' : 'Unknown');
const swatch = (id: number) => `<span class="civ-swatch rpt-swatch" style="background:${CIVS[id]?.color ?? '#888'}"></span>`;
const icon = (k: string) => `<img class="pix-icon" src="./assets/city-ui/${k}.png" alt="" width="16" height="16" />`;
/** A citizen face in the player's era (PRES-23). */
const faceIcon = (g: Game, k: 'happy' | 'content' | 'unhappy') => `<img class="pix-icon" src="${citizenSrc(k, g)}" alt="" width="16" height="16" />`;
const face = (g: Game, k: 'happy' | 'content' | 'unhappy', n: number) =>
  `<span class="mood-face mood-${k}" title="${n} ${k}">${faceIcon(g, k)}${n}</span>`;

function cityYield(g: Game, c: City) {
  return calcCityYield(c, g.map, g.civs[c.civId]!, g.capitalDistance(c), g.cities);
}

/** Living, seated, non-barbarian civs. */
function majorCivs(g: Game) {
  return g.civs.filter((c) => c.alive && !c.isBarbarian && c.inGame !== false);
}

/** Civs the player knows about (met, plus themselves). */
function knownCivs(g: Game) {
  const p = g.playerCiv;
  return majorCivs(g).filter((c) => c.id === p.id || p.met.includes(c.id));
}

function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] ?? s[v] ?? s[0]!);
}

function tileKnown(g: Game, x: number, y: number): boolean {
  return !!tileAt(g.map, x, y)?.explored[g.config.playerCivId];
}

// ---------------------------------------------------------------------------
// Advisors ▸ Overview (KPI tiles instead of a wall of underlined lines)
// ---------------------------------------------------------------------------

function kpi(label: string, value: string, tone = '', testId = ''): string {
  return `<div class="card kpi${tone ? ` kpi-${tone}` : ''}"${testId ? ` data-testid="${testId}"` : ''}><span class="kpi-v">${value}</span><span class="kpi-l">${label}</span></div>`;
}

/** IDLE-CITY-REMINDER (b214): cities with nothing in production, so one put off with Later is not forgotten. */
function idleCitiesList(g: App['game'] & object): string {
  const idle = g.cities.filter((c) => c.civId === g.config.playerCivId && !c.production);
  if (!idle.length) return '';
  return `<p class="advisor-idle" data-testid="advisor-idle-cities">Idle cities (nothing in production): ${idle.map((c) => esc(c.name)).join(', ')}.</p>`;
}

function overviewKpis(app: App, id: AdvisorReport['id']): string {
  const g = app.game!;
  const civ = g.playerCiv;
  const pid = civ.id;
  const cities = g.cities.filter((c) => c.civId === pid);
  const units = g.units.filter((u) => u.civId === pid);
  if (id === 'domestic') {
    const pop = cities.reduce((a, c) => a + c.size, 0);
    const riot = cities.filter((c) => isInDisorder(c)).length;
    return kpi('cities', String(cities.length)) + kpi('citizens', String(pop)) + kpi('in disorder', String(riot), riot ? 'bad' : 'good');
  }
  if (id === 'science') {
    const t = civ.researching ? TECHS.find((x) => x.id === civ.researching) : null;
    let eta = '—';
    try {
      // SCIENCE-ADVISOR-ETA-MISMATCH: scaled cost + engine beakers, like the HUD.
      const n = t ? (g.researchTurns(civ, t.id, app.playerEmpireBeakers()) ?? Infinity) : Infinity;
      // SCIENCE-CHIP-AMBIGUOUS (b182-6): "157 beakers · 6 turns" read as beakers made and was
      // clipped; say what is left ("94 left · 6 turns", full count in its tooltip) in a smaller face that fits.
      if (t) {
        const cost = g.researchCost(civ, t.id);
        const left = Math.max(0, cost - (civ.researchProgress ?? 0));
        eta = `<span title="${left} of ${cost} beakers still to research">${left} left · ${Number.isFinite(n) ? `${n} turn${n === 1 ? '' : 's'}` : '∞ turns'}</span>`;
      } else eta = '—';
    } catch {
      eta = '—';
    }
    return kpi('advances', String(civ.techs.length)) + kpi(t ? t.name : 'no research', eta, t ? 'wrap' : 'bad', 'kpi-research') + kpi('science rate', `${civ.scienceRate * 10}%`);
  }
  if (id === 'military') {
    const mil = units.filter((u) => (UNIT_TYPES.find((t) => t.id === u.typeId)?.attack ?? 0) > 0).length;
    const wars = civ.atWar.filter((w) => g.civs[w]?.alive && !g.civs[w]?.isBarbarian).length;
    // PLURAL-1-WARS: label is "war" / "wars" to match the count (CSS uppercases it).
    return kpi('units', String(units.length)) + kpi('military', String(mil)) + kpi(nounFor(wars, 'war'), String(wars), wars ? 'bad' : 'good', 'kpi-wars');
  }
  const ng = app.netGold();
  // TRADE-ROUTES-COUNT-MISMATCH: count unique routes that touch our cities (not only ones we opened).
  const routes = uniqueRoutesTouching(cities, g.cities).length;
  return kpi('gold / turn', signed(ng.net), ng.net < 0 ? 'bad' : 'good') + kpi('treasury', String(civ.gold)) + kpi('trade routes', String(routes));
}

function renderLine(l: AdvisorLine): string {
  const tone = l.tone ? ` advisor-tone-${l.tone}` : '';
  if (l.link) {
    const cityAttr = l.link.panel === 'city' && l.link.cityId != null ? ` data-city-id="${l.link.cityId}"` : '';
    return `<button type="button" class="advisor-tip${tone}" data-advisor-link data-panel="${l.link.panel}"${cityAttr} data-testid="advisor-tip"><span>${esc(l.text)}</span><span class="advisor-tip-go" aria-hidden="true">${glyph('chevright')}</span></button>`;
  }
  return `<p class="advisor-line${tone}">${esc(l.text)}</p>`;
}

function renderLinkBtn(link: AdvisorLink, idx: number): string {
  const cityAttr = link.panel === 'city' && link.cityId != null ? ` data-city-id="${link.cityId}"` : '';
  return `<button type="button" class="advisor-deep-link" data-advisor-link data-panel="${link.panel}"${cityAttr} data-testid="advisor-link-${link.panel}-${idx}">${esc(link.label)}</button>`;
}

/** Science Advisor: known advances, each opening its Civilopedia page (ADV-07). */
function knownAdvances(g: Game): string {
  const known = TECHS.filter((t) => g.playerCiv.techs.includes(t.id));
  if (!known.length) return '';
  return `<details class="known-adv" data-testid="known-advances"><summary>Known advances (${known.length})</summary><div class="chips">${known
    .map((t) => `<button type="button" class="pedia-link" data-pedia-open="${t.id}" data-testid="known-adv-${t.id}">${esc(t.name)}</button>`)
    .join('')}</div></details>`;
}

/** Overview cards: header, KPI tiles, the advisor's lines (per-city lines folded into a compact list), links. */
export function renderOverview(app: App): string {
  const g = app.game!;
  const reports = buildAdvisorReports(g);
  const urgencyLabel = (u: string) => (u === 'war' ? 'Urgent' : u === 'warn' ? 'Attention' : 'Stable');
  const cityIds = new Set(g.cities.map((c) => c.id));
  return `<div class="advisor-grid advisor-grid-kpi">${reports
    .map((r) => {
      // Lines deep-linking to a single city are the repetitive per-city rows: list them compactly.
      const perCity = r.lines.filter((l) => {
        if (l.link?.panel !== 'city' || l.link.cityId == null || !cityIds.has(l.link.cityId)) return false;
        const c = g.cities.find((x) => x.id === l.link!.cityId);
        return !!c && l.text.startsWith(`${c.name}: `);
      });
      const rest = r.lines.filter((l) => !perCity.includes(l));
      const cityList = perCity.length
        ? `<ul class="advisor-city-list">${perCity
            .map((l) => {
              const [name, ...tail] = l.text.split(': ');
              return `<li><button type="button" class="advisor-city" data-advisor-link data-panel="city" data-city-id="${l.link!.cityId}"><strong>${esc(name!)}</strong><span class="muted">${esc(tail.join(': '))}</span></button></li>`;
            })
            .join('')}</ul>`
        : '';
      return `<div class="advisor-card advisor-urgency-${r.urgency}" data-urgency="${r.urgency}" data-testid="advisor-${r.id}">
        <h3><span class="advisor-urgency-pip" data-testid="advisor-urgency-${r.id}" title="${urgencyLabel(r.urgency)}" aria-label="${urgencyLabel(r.urgency)}"></span>${esc(r.title)}<span class="advisor-urgency-word">${urgencyLabel(r.urgency)}</span></h3>
        <div class="kpi-row">${overviewKpis(app, r.id)}</div>
        <div class="advisor-lines">${rest.map(renderLine).join('')}</div>
        ${cityList ? `<details class="advisor-more" data-testid="advisor-more-${r.id}"><summary>Cities (${perCity.length})</summary>${cityList}</details>` : ''}
        ${r.id === 'domestic' ? idleCitiesList(g) : ''}
        ${r.id === 'science' ? knownAdvances(g) : ''}
        <div class="advisor-links" data-testid="advisor-links-${r.id}">${r.links.map((link, i) => renderLinkBtn(link, i)).join('')}</div>
      </div>`;
    })
    .join('')}</div>`;
}

// ---------------------------------------------------------------------------
// Advisors ▸ Attitude (F4): city moods + what rival leaders think of us
// ---------------------------------------------------------------------------

export function renderAttitudeTab(app: App): string {
  const g = app.game!;
  const pid = g.config.playerCivId;
  const cities = g.cities.filter((c) => c.civId === pid).sort((a, b) => b.size - a.size || a.id - b.id);
  for (const c of cities) g.refreshCityMood(c);
  const tot = cities.reduce(
    (a, c) => ({ happy: a.happy + c.happy, content: a.content + c.content, unhappy: a.unhappy + c.unhappy }),
    { happy: 0, content: 0, unhappy: 0 }
  );
  const spec = (c: City) => (c.specialists ? c.specialists.entertainer + c.specialists.taxman + c.specialists.scientist : 0);
  const rows = cities
    .map((c) => {
      const riot = isInDisorder(c);
      const state = riot
        ? '<span class="riot-tag" data-testid="att-disorder">Civil disorder</span>'
        : c.celebrating
          ? '<span class="celeb-tag">Celebrating</span>'
          : c.unhappy > c.happy - 1 && c.unhappy > 0
            ? '<span class="city-flag flag-stagnant">Restless</span>'
            : '<span class="muted">Content</span>';
      return `<tr class="city-row${riot ? ' is-disorder' : ''}" data-city-open="${c.id}" data-testid="att-row" tabindex="0">
        <td data-label="City"><strong>${esc(c.name)}</strong></td>
        <td data-label="Size" class="num">${c.size}</td>
        <td data-label="Citizens" class="c-moodfaces">${face(g, 'happy', c.happy)}${face(g, 'content', c.content)}${face(g, 'unhappy', c.unhappy)}${spec(c) ? `<span class="muted"> +${spec(c)} spec.</span>` : ''}</td>
        <td data-label="Mood">${state}</td>
      </tr>`;
    })
    .join('');
  const pc = g.playerCiv;
  const rivals = majorCivs(g).filter((c) => c.id !== pid && pc.met.includes(c.id));
  const bd = (id: number) => {
    try {
      return g.attitudeBreakdown(id, pid);
    } catch {
      return { total: 0, label: attitudeLabel(0), parts: [] as { key: string; label: string; value: number }[] };
    }
  };
  const foreign = rivals
    .map((c) => {
      const b = bd(c.id);
      const parts = b.parts
        .filter((p) => p.value)
        .map((p) => `<li class="${p.value > 0 ? 'pos' : 'neg'}"><span>${esc(p.label)}</span><b>${p.value > 0 ? '+' : ''}${p.value}</b></li>`)
        .join('');
      return `<div class="card att-civ" data-testid="att-civ-${c.id}">
        <div class="card att-civ-head">${swatch(c.id)}<strong>${esc(g.leaderOf(c.id))} of the ${esc(civName(c.id))}</strong>
          <span class="chip ${b.total >= 20 ? 'chip--go' : b.total < -40 ? 'chip--war' : b.total < -10 ? 'chip--ochre' : ''}" data-testid="att-word">${esc(b.label)}</span><span class="chip" data-testid="att-rel">${esc(relationText(pc, c.id))}</span></div>
        ${parts ? `<ul class="att-parts">${parts}</ul>` : '<p class="muted">No strong feelings either way.</p>'}
      </div>`;
    })
    .join('');
  return `<div class="rpt" data-testid="attitude-view">
    <p class="rpt-lead">The Attitude Advisor reports how your people feel, city by city, and how rival leaders regard you.</p>
    <div class="rpt-totals" data-testid="attitude-totals">
      <span class="tot-k">Empire</span>
      <span>${faceIcon(g, 'happy')} ${tot.happy} happy</span>
      <span>${faceIcon(g, 'content')} ${tot.content} content</span>
      <span>${faceIcon(g, 'unhappy')} ${tot.unhappy} unhappy</span>
      ${(() => { const n = cities.reduce((a, c) => a + spec(c), 0); return n ? `<span data-testid="attitude-specialists">${n} ${n === 1 ? 'specialist' : 'specialists'}</span>` : ''; })()}
      <span class="muted">· luxuries ${pc.luxRate * 10}%</span>
    </div>
    <table class="city-table att-table">
      <thead><tr><th>City</th><th class="num">Size</th><th>Citizens</th><th>Mood</th></tr></thead>
      <tbody>${rows || emptyRow(4, { icon: 'found', line: 'No cities yet.', sub: 'Found a city and its people will speak their mind here.' })}</tbody>
    </table>
    <div class="section-title">Foreign attitudes</div>
    <div class="card att-civs">${foreign || emptyState({ icon: 'diplo', line: 'You have not met any other civilization yet.', sub: 'Explorers and ships find neighbours; their leaders\' feelings appear here.', testId: 'att-empty' })}</div>
  </div>`;
}

// ---------------------------------------------------------------------------
// Advisors ▸ Trade (F5): income vs upkeep, per-city split, improvement upkeep
// ---------------------------------------------------------------------------

export function renderTradeTab(app: App): string {
  const g = app.game!;
  const civ = g.playerCiv;
  const pid = civ.id;
  const cities = g.cities.filter((c) => c.civId === pid).sort((a, b) => b.size - a.size || a.id - b.id);
  const ys = cities.map((c) => ({ c, y: cityYield(g, c), riot: isInDisorder(c) }));
  const taxes = ys.reduce((a, r) => a + (r.riot ? 0 : Math.max(0, r.y.gold - (r.y.tithes ?? 0))), 0);
  const tithes = ys.reduce((a, r) => a + (r.riot ? 0 : r.y.tithes ?? 0), 0);
  const sci = ys.reduce((a, r) => a + (r.riot ? 0 : r.y.science), 0);
  const lux = ys.reduce((a, r) => a + r.y.luxuries, 0);
  // TRADE-OMITS-COINAGE: App.netGold matches End Turn (taxes + tithes + Coinage − upkeep with civ).
  const ng = app.netGold();
  const coinage = ng.coinage;
  const upkeep = ng.upkeep;
  const net = ng.net;
  const totalIncome = ng.income;
  // Per-improvement upkeep table (ADV-06).
  const byBld = new Map<string, number>();
  for (const c of cities) for (const b of new Set(c.buildings)) byBld.set(b, (byBld.get(b) ?? 0) + 1);
  const bldRows = [...byBld.entries()]
    .map(([id, n]) => ({ b: BUILDINGS.find((x) => x.id === id), n }))
    .filter((r) => r.b && !r.b.wonder)
    .sort((a, b) => b.n * b.b!.maintenance - a.n * a.b!.maintenance || a.b!.name.localeCompare(b.b!.name))
    .map(
      ({ b, n }) => `<tr data-testid="upkeep-row-${b!.id}"><td><span class="bld-icon rpt-bld" style="${app.buildingIconStyle(b!.id, 20)}"></span>${esc(b!.name)}</td><td class="num">${n}</td><td class="num">${b!.maintenance}</td><td class="num"><strong>${n * b!.maintenance}</strong></td></tr>`
    )
    .join('');
  // Upkeep is computed per city (some wonders/governments waive it); show the true total.
  const listed = [...byBld.entries()].reduce((a, [id, n]) => a + n * (BUILDINGS.find((x) => x.id === id && !x.wonder)?.maintenance ?? 0), 0);
  const waived = Math.max(0, listed - upkeep);
  // TRADE-UPKEEP-SIGN: per-city upkeep is an unsigned cost, like the upkeep table ("1", not "−1" beside "0").
  const cityRows = ys
    .map(({ c, y, riot }) => {
      const nRoutes = routesOf(c, g.cities).length;
      const atCap = nRoutes >= MAX_ROUTES;
      return `<tr class="city-row${riot ? ' is-disorder' : ''}" data-city-open="${c.id}" tabindex="0" data-testid="trade-city-${c.id}">
        <td data-label="City"><strong>${esc(c.name)}</strong>${riot ? ' <span class="riot-tag">Riot</span>' : ''}</td>
        <td data-label="Trade" class="num">${icon('trade')}${y.trade}</td>
        <td data-label="Tax" class="num">${icon('gold')}${riot ? 0 : y.gold}</td>
        <td data-label="Lux" class="num">${icon('luxury')}${y.luxuries}</td>
        <td data-label="Sci" class="num">${icon('science')}${riot ? 0 : y.science}</td>
        <td data-label="Upkeep" class="num" data-testid="trade-city-upkeep-${c.id}">${cityBuildingMaintenance(c, false, civ)}</td>
        <td data-label="Routes" class="num" data-testid="trade-routes-count-${c.id}" title="${atCap ? `At the ${MAX_ROUTES}-route cap` : `${nRoutes} of ${MAX_ROUTES} routes`}">${nRoutes}${atCap ? ' <span class="muted">cap</span>' : ''}</td>
      </tr>`;
    })
    .join('');
  const t = civ.researching ? TECHS.find((x) => x.id === civ.researching) : null;
  let eta = '';
  try {
    const n = t ? (g.researchTurns(civ, t.id, app.playerEmpireBeakers()) ?? Infinity) : Infinity;
    eta = t && Number.isFinite(n) ? ` · ${esc(t.name)} in ${n} turn${n === 1 ? '' : 's'}` : '';
  } catch {
    eta = '';
  }
  const caravans = g.units.filter((u) => u.civId === pid && UNIT_TYPES.find((x) => x.id === u.typeId)?.caravan).length;
  // TRADE-ROUTES-COUNT-MISMATCH: list unique routes that touch our cities (incoming + outgoing).
  const routes = uniqueRoutesTouching(cities, g.cities);
  const routeCount = routes.length;
  const routeRows = routes
    .map(({ route: r, partnerId, owner, city }) => {
      const partner = g.cities.find((x) => x.id === partnerId);
      const from = owner;
      const to = partner;
      // Show "A to B" from the route owner's perspective; mark foreign ends.
      const other = from.civId === pid ? to : from;
      const ours = from.civId === pid ? from : to;
      const adj = other && other.civId !== pid ? ` <span class="muted">(${esc(CIVS[other.civId]?.adjective ?? '')})</span>` : '';
      const label =
        from.civId === pid
          ? `<strong>${esc(from.name)}</strong> to <strong>${esc(to?.name ?? 'a distant city')}</strong>${adj}`
          : `<strong>${esc(from.name)}</strong>${adj} to <strong>${esc(ours?.name ?? city.name)}</strong>`;
      return `<li class="list__row trade-route" data-testid="trade-route-row"><span class="trade-route-ico" aria-hidden="true">${glyph('trade')}</span><span>${label}</span><span class="muted trade-route-when">since turn ${r.establishedTurn}</span></li>`;
    })
    .join('');
  const routeHome = [...cities].sort((a, b) => Number(b.buildings.includes('palace')) - Number(a.buildings.includes('palace')) || b.size - a.size)[0];
  // TRADE-NO-ADVICE (b230): the Trade advisor says what to do, not only the upkeep table
  // (the same line as the council: with tax capped, Marketplace / routes / fewer units / Coinage).
  let advice = '';
  try {
    const l = tradeAdvice(g);
    if (net < 0 || l.topic === 'bankrupt' || l.topic === 'deficit') advice = `<div class="card trade-advice" data-testid="trade-advice">${esc(l.text)}</div>`;
  } catch {
    advice = '';
  }
  return `<div class="rpt" data-testid="trade-view">
    ${advice}
    <div class="ledger-grid" data-testid="trade-ledger">
      <div class="card ledger-card">
        <div class="section-title">Income</div>
        <div class="ledger-line"><span>Taxes</span><b class="pos">+${taxes}</b></div>
        ${tithes ? `<div class="ledger-line"><span>Tithes</span><b class="pos">+${tithes}</b></div>` : ''}
        ${coinage ? `<div class="ledger-line" data-testid="trade-coinage"><span>Coinage</span><b class="pos">+${coinage}</b></div>` : ''}
        <div class="ledger-line total"><span>Total income</span><b class="pos" data-testid="trade-income">+${totalIncome}</b></div>
      </div>
      <div class="card ledger-card">
        <div class="section-title">Expenses</div>
        <div class="ledger-line"><span>Improvement upkeep</span><b class="neg" data-testid="trade-upkeep">${minus(upkeep)}</b></div>
        ${waived ? `<div class="ledger-line muted"><span>Waived by wonders / government</span><span>${waived}</span></div>` : ''}
        <div class="ledger-line total"><span>Net per turn</span><b class="${net < 0 ? 'neg' : 'pos'}" data-testid="trade-net">${signed(net)}</b></div>
      </div>
      <div class="card ledger-card">
        <div class="section-title">Treasury &amp; rates</div>
        <div class="ledger-line"><span>Treasury</span><b>${civ.gold} gold</b></div>
        <div class="ledger-line"><span>Tax · Lux · Sci</span><b>${(10 - civ.scienceRate - civ.luxRate) * 10}% · ${civ.luxRate * 10}% · ${civ.scienceRate * 10}%</b></div>
        <div class="ledger-line"><span>Science</span><b>${sci} / turn</b></div>
        <div class="ledger-line muted"><span>Luxuries ${lux}${eta}</span></div>
        <button type="button" class="btn btn--sm btn--secondary" data-rates-open data-testid="trade-open-rates">Set tax rates…</button>
      </div>
    </div>
    <div class="section-title">Upkeep by improvement</div>
    <table class="city-table rpt-table" data-testid="upkeep-table">
      <thead><tr><th>Improvement</th><th class="num">Count</th><th class="num">Each</th><th class="num">Total</th></tr></thead>
      <tbody>${bldRows || emptyRow(4, { icon: 'build', line: 'No improvements yet, so no upkeep to pay.' })}</tbody>
      ${bldRows ? `<tfoot><tr><td>Total</td><td></td><td></td><td class="num"><strong>${upkeep}</strong></td></tr></tfoot>` : ''}
    </table>
    <div class="section-title">Cities <span class="muted">(${caravans} caravan${caravans === 1 ? '' : 's'} in the field)</span></div>
    <table class="city-table rpt-table">
      <thead><tr><th>City</th><th class="num">Trade</th><th class="num">Tax</th><th class="num">Lux</th><th class="num">Sci</th><th class="num">Upkeep</th><th class="num">Routes</th></tr></thead>
      <tbody>${cityRows || emptyRow(7, { icon: 'found', line: 'No cities yet.' })}</tbody>
    </table>
    <div class="section-title">Trade routes${routeCount ? ` <span class="muted">(${routeCount})</span>` : ''}</div>
    ${
      routeCount
        ? `<ul class="list trade-routes" data-testid="trade-routes">${routeRows}</ul>`
        : emptyState({
            icon: `<span class="es-sprite" style="${app.unitSpriteStyle('caravan', 32, pid)}"></span>`,
            line: caravans ? `${caravans === 1 ? 'A caravan is' : `${caravans} caravans are`} on the road; no route is open yet.` : 'No caravans on the road yet.',
            sub: 'A caravan that reaches a distant city opens a lasting trade route and pays a bonus on arrival.',
            action: routeHome ? { label: `Open ${esc(routeHome.name)}`, attrs: `data-city-open="${routeHome.id}"`, testId: 'trade-routes-open-city', glyph: 'cities' } : undefined,
            testId: 'trade-routes-empty',
          })
    }
  </div>`;
}

// ---------------------------------------------------------------------------
// Advisors ▸ Intelligence (ADV-03): what our embassies report
// ---------------------------------------------------------------------------

export function renderIntelTab(app: App): string {
  const g = app.game!;
  const pc = g.playerCiv;
  const rivals = majorCivs(g).filter((c) => c.id !== pc.id && pc.met.includes(c.id));
  const cards = rivals
    .map((c) => {
      const head = `<div class="intel-head">${swatch(c.id)}<strong>${esc(civName(c.id))}</strong><span class="muted">${esc(g.leaderOf(c.id))}</span><span class="chip intel-rel">${esc(relationText(pc, c.id))}</span></div>`;
      if (!pc.embassies.includes(c.id)) {
        return `<div class="card intel-card no-embassy" data-testid="intel-civ-${c.id}">${head}<p class="muted">No embassy. Send a Diplomat into one of their cities, or build Marco Polo's Embassy, to see their government, cities and advances.</p></div>`;
      }
      const cities = g.cities.filter((x) => x.civId === c.id).sort((a, b) => b.size - a.size);
      const units = g.units.filter((u) => u.civId === c.id).length;
      const theyHave = c.techs.filter((t) => !pc.techs.includes(t)).map((t) => TECHS.find((x) => x.id === t)?.name ?? t);
      const weHave = pc.techs.filter((t) => !c.techs.includes(t)).length;
      const research = c.researching ? TECHS.find((t) => t.id === c.researching)?.name ?? c.researching : 'nothing';
      const treaties = majorCivs(g)
        .filter((o) => o.id !== c.id && c.met.includes(o.id))
        .map((o) => `${civName(o.id)}: ${relationText(c, o.id)}`);
      return `<div class="card intel-card" data-testid="intel-civ-${c.id}">${head}
        <dl class="intel-facts">
          <dt>Government</dt><dd data-testid="intel-gov">${esc(c.anarchyTurns > 0 ? governmentLabel(c) : govPromptName(c.government))}</dd>
          <dt>Treasury</dt><dd data-testid="intel-gold">${c.gold} gold</dd>
          <dt>Researching</dt><dd>${esc(research)}</dd>
          <dt>Advances</dt><dd data-testid="intel-techs">${c.techs.length} known · ${theyHave.length} we lack · ${weHave} they lack</dd>
          <dt>Military</dt><dd>${plural(units, 'unit')}</dd>
          <dt>Personality</dt><dd>${esc(traitLabels(c.id).join(', '))} · reputation ${esc(reputationLabel(reputationOf(g, c.id)))}</dd>
        </dl>
        <div class="intel-sub">Cities (${cities.length})</div>
        <div class="intel-cities" data-testid="intel-cities">${cities.map((x) => `<span class="chip intel-city">${esc(x.name)} <b>${x.size}</b>${x.buildings.includes('palace') ? ' <span class="muted">capital</span>' : ''}</span>`).join('') || '<span class="muted">none</span>'}</div>
        ${theyHave.length ? `<div class="intel-sub">Advances we lack</div><p class="intel-techs">${esc(theyHave.join(', '))}</p>` : ''}
        ${treaties.length ? `<div class="intel-sub">Relations</div><p class="muted">${esc(treaties.join(' · '))}</p>` : ''}
      </div>`;
    })
    .join('');
  return `<div class="rpt" data-testid="intel-view">
    <p class="rpt-lead">Foreign Minister's intelligence. Embassies reveal a civilization's government, treasury, cities and advances.</p>
    <div class="intel-grid">${cards || emptyState({ icon: 'spy', line: 'You have not met any other civilization yet.', sub: 'Once you have, an embassy reveals their government, treasury and advances.', testId: 'intel-empty' })}</div>
  </div>`;
}

// ---------------------------------------------------------------------------
// Advisors ▸ Military ▸ Casualties (ADV-02, UI-33 casualty timeline)
// ---------------------------------------------------------------------------

export function renderCasualties(app: App): string {
  const g = app.game!;
  const pid = g.config.playerCivId;
  const pc = g.playerCiv;
  const list = Array.isArray(g.casualties) ? g.casualties : [];
  const known = (id: number) => id === pid || id === BARBARIAN_CIV_ID || pc.met.includes(id);
  const lost = new Map<number, number>();
  const killed = new Map<number, number>();
  // Old saves kept player-only records (no civ ids): count them as our losses.
  const civOf = (k: (typeof list)[number]) => k.civId ?? pid;
  const byOf = (k: (typeof list)[number]) => k.byCivId ?? -1;
  for (const k of list) {
    lost.set(civOf(k), (lost.get(civOf(k)) ?? 0) + (k.n ?? 1));
    if (byOf(k) >= 0) killed.set(byOf(k), (killed.get(byOf(k)) ?? 0) + (k.n ?? 1));
  }
  const civIds = [...new Set([...lost.keys(), ...killed.keys()])].filter(known).sort((a, b) => (a === pid ? -1 : b === pid ? 1 : a - b));
  const totals = civIds
    .map(
      (id) => `<tr data-testid="cas-civ-${id}"><td>${swatch(id)}${esc(civName(id))}${id === pid ? ' <span class="muted">(you)</span>' : ''}</td><td class="num">${lost.get(id) ?? 0}</td><td class="num">${killed.get(id) ?? 0}</td></tr>`
    )
    .join('');
  const ours = list.filter((k) => civOf(k) === pid || byOf(k) === pid).slice(-40).reverse();
  const timeline = ours
    .map((k) => {
      const ut = UNIT_TYPES.find((t) => t.id === k.typeId)?.name ?? k.unit ?? 'unit';
      // PLACE-LABEL-SINGLE-SOURCE (b188): 'in Rome' / 'near Caesarea' (a razed city drops out), never raw coordinates.
      const place = k.x >= 0 ? g.combatPlaceLabel(k.x, k.y) : '';
      const mine = civOf(k) === pid;
      const more = (k.n ?? 1) > 1 ? ` and ${(k.n ?? 1) - 1} more` : '';
      const text = mine
        ? `Our ${ut}${more} lost to ${byOf(k) >= 0 ? `the ${civName(byOf(k))}` : k.enemy || 'the enemy'}`
        : `${CIVS[civOf(k)]?.adjective ?? civName(civOf(k))} ${ut}${more} destroyed`;
      return `<li class="list__row ${mine ? 'neg' : 'pos'}"><span class="cas-when">${fmtYear(k.year)}</span><span>${esc(text)}</span>${k.x >= 0 ? `<button type="button" class="btn btn--sm btn--secondary cas-where" data-jump-x="${k.x}" data-jump-y="${k.y}">${esc(place)}</button>` : ''}</li>`;
    })
    .join('');
  return `<div class="rpt" data-testid="casualties-view">
    <div class="section-title">Casualties by civilization</div>
    <table class="city-table rpt-table" data-testid="casualty-table">
      <thead><tr><th>Civilization</th><th class="num">Units lost</th><th class="num">Enemy units destroyed</th></tr></thead>
      <tbody>${totals || emptyRow(3, { icon: 'sword', line: 'No battles recorded yet.', sub: 'Long may the peace last.' })}</tbody>
    </table>
    <div class="section-title">Casualty timeline <span class="muted">(Ctrl+D)</span></div>
    <ol class="list cas-timeline" data-testid="casualty-timeline">${timeline || emptyState({ tag: 'li', compact: true, icon: 'scroll', line: 'No casualties yet.' })}</ol>
  </div>`;
}

// ---------------------------------------------------------------------------
// World reports (F7 Wonders, F8 Top 5, F11 Demographics)
// ---------------------------------------------------------------------------

export type WorldTab = 'wonders' | 'top5' | 'demographics';
const WORLD_TABS: { id: WorldTab; label: string; key: string }[] = [
  { id: 'wonders', label: 'Wonders', key: 'F7' },
  { id: 'top5', label: 'Top 5 Cities', key: 'F8' },
  { id: 'demographics', label: 'Demographics', key: 'F11' },
];

function renderWonders(app: App): string {
  const g = app.game!;
  const pid = g.config.playerCivId;
  const pc = g.playerCiv;
  const rows = BUILDINGS.filter((b) => b.wonder)
    .map((b) => {
      const holder = g.cities.find((c) => c.buildings.includes(b.id));
      let status: string;
      let cls = 'wonder-open';
      if (holder) {
        const own = holder.civId === pid;
        const seen = own || tileKnown(g, holder.x, holder.y) || pc.embassies.includes(holder.civId);
        const obsolete = b.obsoleteBy && g.civs[holder.civId]?.techs.includes(b.obsoleteBy);
        status = seen
          ? `${swatch(holder.civId)}<strong>${esc(holder.name)}</strong> <span class="muted">${esc(CIVS[holder.civId]?.name ?? '')}</span>`
          : `<span class="muted">Built somewhere in the world</span>`;
        if (obsolete) status += ` <span class="chip chip--war" data-testid="wonder-obsolete">Obsolete</span>`;
        cls = own ? 'wonder-ours' : 'wonder-theirs';
      } else if (g.lostWonders?.includes(b.id)) {
        // Civ II: the wonder's city was destroyed; it is gone for good (WON-05).
        status = `<span class="chip chip--war" data-testid="wonder-lost">Lost</span> <span class="muted">destroyed with its city</span>`;
        cls = 'wonder-lost';
      } else {
        const ownBuilders = g.cities.filter((c) => c.civId === pid && c.production === b.id);
        const rivals = g.cities.filter((c) => c.civId !== pid && c.production === b.id && pc.embassies.includes(c.civId));
        const bits = [
          ...ownBuilders.map((c) => `building in ${esc(c.name)} (${Math.min(99, Math.floor((c.shields / Math.max(1, g.prodCost(b.id))) * 100))}%)`),
          ...rivals.map((c) => `${esc(CIVS[c.civId]?.adjective ?? '')} ${esc(c.name)} racing`),
        ];
        status = `<span class="muted">Not yet built</span>${bits.length ? ` <span class="wonder-race">${bits.join(' · ')}</span>` : ''}`;
      }
      return `<li class="list__row wonder-row ${cls}" data-testid="wonder-row-${b.id}">
        <span class="bld-icon wonder-art" style="${app.buildingIconStyle(b.id, 32)}"></span>
        <span class="wonder-name"><button type="button" class="linkish" data-pedia-open="${b.id}">${esc(b.name)}</button><span class="muted wonder-eff">${esc((b.effect || '').replace(/^Wonder:\s*/, ''))}</span></span>
        <span class="wonder-status">${status}</span>
      </li>`;
    })
    .join('');
  const built = BUILDINGS.filter((b) => b.wonder && g.cities.some((c) => c.buildings.includes(b.id))).length;
  const total = BUILDINGS.filter((b) => b.wonder).length;
  return `<div class="rpt" data-testid="wonders-report"><p class="rpt-lead">${built} of ${total} wonders stand in the world.</p><ul class="list wonder-list">${rows}</ul></div>`;
}

function renderTop5(app: App): string {
  const g = app.game!;
  const pid = g.config.playerCivId;
  const wonderIds = new Set(BUILDINGS.filter((b) => b.wonder).map((b) => b.id));
  const score = (c: City) => c.size * 3 + c.buildings.filter((b) => wonderIds.has(b)).length * 5 + (c.buildings.includes('palace') ? 1 : 0);
  const top = [...g.cities].filter((c) => c.civId !== BARBARIAN_CIV_ID).sort((a, b) => score(b) - score(a) || b.size - a.size || a.id - b.id).slice(0, 5);
  const rows = top
    .map((c, i) => {
      const known = c.civId === pid || tileKnown(g, c.x, c.y);
      const w = c.buildings.filter((b) => wonderIds.has(b));
      return `<li class="list__row top5-row" data-testid="top5-row">
        <span class="top5-rank">${i + 1}</span>
        <span class="top5-city">${swatch(c.civId)}<strong>${known ? esc(c.name) : 'An unknown city'}</strong><span class="muted">${esc(CIVS[c.civId]?.name ?? '')}</span></span>
        <span class="top5-size">size <b>${c.size}</b></span>
        <span class="top5-wonders">${w.map((id) => `<span class="bld-icon wonder-art" title="${esc(BUILDINGS.find((b) => b.id === id)?.name ?? id)}" style="${app.buildingIconStyle(id, 24)}"></span>`).join('')}</span>
        ${known ? `<button type="button" class="btn btn--sm btn--secondary" data-jump-x="${c.x}" data-jump-y="${c.y}">Show on map</button>` : ''}
      </li>`;
    })
    .join('');
  return `<div class="rpt" data-testid="top5-report"><p class="rpt-lead">The five greatest cities in the world, by size and wonders.</p><ol class="list top5-list">${rows || emptyState({ tag: 'li', compact: true, icon: 'cities', line: 'No cities are known yet.' })}</ol></div>`;
}

type Demo = { id: string; label: string; unit: (v: number) => string; value: (civId: number) => number; lowIsGood?: boolean };

function demographics(g: Game): Demo[] {
  const citiesOf = (id: number) => g.cities.filter((c) => c.civId === id);
  const pop = (id: number) => citiesOf(id).reduce((a, c) => a + (c.size * (c.size + 1)) / 2, 0) * 10000;
  const share = (id: number, b: string) => {
    const cs = citiesOf(id);
    return cs.length ? cs.filter((c) => c.buildings.includes(b)).length / cs.length : 0;
  };
  const yields = new Map<number, { food: number; shields: number; gold: number; sci: number }>();
  const y = (id: number) => {
    let v = yields.get(id);
    if (!v) {
      v = { food: 0, shields: 0, gold: 0, sci: 0 };
      for (const c of citiesOf(id)) {
        try {
          const cy = cityYield(g, c);
          v.food += cy.food;
          v.shields += cy.shields;
          v.gold += cy.gold;
          v.sci += cy.science;
        } catch {
          /* skip */
        }
      }
      yields.set(id, v);
    }
    return v;
  };
  const approval = (id: number) => {
    const cs = citiesOf(id);
    const all = cs.reduce((a, c) => a + c.happy + c.content + c.unhappy, 0);
    return all ? Math.round((cs.reduce((a, c) => a + c.happy + c.content, 0) / all) * 100) : 0;
  };
  const land = (id: number) => {
    let n = 0;
    for (let yy = 0; yy < g.map.height; yy++) for (let xx = 0; xx < g.map.width; xx++) if (g.tileOwner(xx, yy) === id) n++;
    return n;
  };
  const landCache = new Map<number, number>();
  const units = (id: number) => g.units.filter((u) => u.civId === id && (UNIT_TYPES.find((t) => t.id === u.typeId)?.attack ?? 0) > 0).length;
  const citizens = (id: number) => citiesOf(id).reduce((a, c) => a + c.size, 0);
  return [
    { id: 'population', label: 'Population', unit: (v) => v.toLocaleString(), value: pop },
    { id: 'approval', label: 'Approval rating', unit: (v) => `${v}%`, value: approval },
    { id: 'life', label: 'Life expectancy', unit: (v) => plural(v, 'year'), value: (id) => 25 + Math.round(g.civs[id]!.techs.length * 0.6 + share(id, 'aqueduct') * 10) },
    { id: 'family', label: 'Family size', unit: (v) => `${(v / 10).toFixed(1)} children`, value: (id) => Math.max(10, 18 + Math.round((y(id).food / Math.max(1, citiesOf(id).length)) * 4)) },
    { id: 'military', label: 'Military service', unit: (v) => `${v} months`, value: (id) => Math.round((units(id) / Math.max(1, citizens(id))) * 24), lowIsGood: true },
    { id: 'income', label: 'Annual income', unit: (v) => `${v} gold`, value: (id) => y(id).gold },
    { id: 'productivity', label: 'Productivity', unit: (v) => plural(v, 'shield'), value: (id) => y(id).shields },
    { id: 'literacy', label: 'Literacy', unit: (v) => `${v}%`, value: (id) => Math.min(100, Math.round(share(id, 'library') * 60 + share(id, 'university') * 30 + Math.min(10, g.civs[id]!.techs.length / 4))) },
    { id: 'disease', label: 'Disease', unit: (v) => `${v}%`, value: (id) => Math.max(0, 30 - Math.round(share(id, 'aqueduct') * 20) - Math.round(g.civs[id]!.techs.length / 5)), lowIsGood: true },
    { id: 'pollution', label: 'Pollution', unit: (v) => plural(v, 'tile'), value: (id) => countCivPollution(g.map, g.cities, id), lowIsGood: true },
    {
      id: 'land',
      label: 'Land area',
      unit: (v) => `${(v * 10000).toLocaleString()} sq. miles`,
      value: (id) => {
        if (!landCache.has(id)) landCache.set(id, land(id));
        return landCache.get(id)!;
      },
    },
    { id: 'science', label: 'Scientific output', unit: (v) => plural(v, 'bulb'), value: (id) => y(id).sci },
  ];
}

function renderDemographics(app: App): string {
  const g = app.game!;
  const pid = g.config.playerCivId;
  const rivals = knownCivs(g);
  const rows = demographics(g)
    .map((d) => {
      const vals = rivals.map((c) => ({ id: c.id, v: d.value(c.id) }));
      const mine = d.value(pid);
      const sorted = [...vals].sort((a, b) => (d.lowIsGood ? a.v - b.v : b.v - a.v));
      const rank = sorted.findIndex((x) => x.id === pid) + 1;
      const best = sorted[0];
      return `<tr data-testid="demo-${d.id}">
        <td>${esc(d.label)}</td>
        <td class="num"><strong>${esc(d.unit(mine))}</strong></td>
        <td class="num"><span class="demo-rank rank-${rank === 1 ? 'top' : rank === sorted.length ? 'bottom' : 'mid'}">${ordinal(rank)}</span></td>
        <td class="muted">${best && best.id !== pid ? `${esc(CIVS[best.id]?.name ?? '')}: ${esc(d.unit(best.v))}` : 'You lead'}</td>
      </tr>`;
    })
    .join('');
  return `<div class="rpt" data-testid="demographics-report">
    <p class="rpt-lead">Your standing among the ${rivals.length} civilization${rivals.length === 1 ? '' : 's'} you know, ${fmtYear(g.year)}.</p>
    <table class="city-table rpt-table demo-table">
      <thead><tr><th>Measure</th><th class="num">Value</th><th class="num">Rank</th><th>Best known</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
  </div>`;
}

export function showWorldReport(app: App, tab: WorldTab = 'wonders'): void {
  const g = app.game;
  if (!g) return;
  if ((app.screen as string) !== 'world') sfxUiOpenModal();
  (app as unknown as { screen: string }).screen = 'world';
  (app as unknown as { worldTab: WorldTab }).worldTab = tab;
  const overlay = app.root.querySelector('[data-testid="overlay"]') as HTMLElement;
  overlay.classList.remove('hidden');
  const extra = typeof (app as unknown as { showScore?: () => void }).showScore === 'function';
  // Design §5.3: views of one thing are text tabs with a brass underline.
  const bar = `<div class="tabs" role="tablist" data-testid="world-tabs">${WORLD_TABS.map(
    (t) =>
      `<button type="button" role="tab" class="tab" aria-selected="${tab === t.id}" data-world-tab="${t.id}" data-testid="world-tab-${t.id}">${t.label}<kbd class="kbd tab-key">${t.key}</kbd></button>`
  ).join('')}${extra ? `<button type="button" role="tab" class="tab" aria-selected="false" data-world-score data-testid="world-tab-score">Score<kbd class="kbd tab-key">F9</kbd></button>` : ''}<button type="button" role="tab" class="tab" aria-selected="false" data-world-space data-testid="world-tab-space">Spaceships<kbd class="kbd tab-key">F12</kbd></button></div>`;
  const body = tab === 'wonders' ? renderWonders(app) : tab === 'top5' ? renderTop5(app) : renderDemographics(app);
  overlay.innerHTML = `<div class="modal advisors-modal advisors-wide world-modal" data-testid="world-modal">
    ${app.modalTitlebar(tab === 'wonders' ? 'Wonders of the World' : tab === 'top5' ? 'Top 5 Cities' : 'Demographics', fmtYear(g.year))}
    <div class="modal-body">${bar}${body}</div>
  </div>`;
  app.bindModalClose(overlay);
  // PEDIA-TABS-NO-SCROLL-HINT: on phones the report tabs run past the edge; fade + chevron.
  bindTabOverflow(overlay.querySelector('[data-testid="world-tabs"]'), 'world');
  overlay.querySelectorAll('[data-world-tab]').forEach((b) =>
    b.addEventListener('click', () => {
      sfxUiClick();
      showWorldReport(app, (b as HTMLElement).dataset.worldTab as WorldTab);
    })
  );
  overlay.querySelector('[data-world-score]')?.addEventListener('click', () => (app as unknown as { showScore: () => void }).showScore());
  overlay.querySelector('[data-world-space]')?.addEventListener('click', () => app.showSpaceship());
  bindReportCommon(app, overlay);
}

/** Jump-to buttons, city rows and Civilopedia links shared by every report. */
export function bindReportCommon(app: App, root: HTMLElement): void {
  root.querySelectorAll('[data-jump-x]').forEach((b) =>
    b.addEventListener('click', () => {
      const el = b as HTMLElement;
      const x = Number(el.dataset.jumpX);
      const y = Number(el.dataset.jumpY);
      const g = app.game!;
      const c = g.cityAt(x, y);
      // Reports centre the map; they never pop a city screen open uninvited.
      app.jumpTo(x, y, c && c.civId === g.config.playerCivId ? -1 : undefined);
    })
  );
  root.querySelectorAll('.rpt [data-city-open]').forEach((row) => {
    const open = () => app.openCityById(Number((row as HTMLElement).dataset.cityOpen));
    row.addEventListener('click', open);
    row.addEventListener('keydown', (ev) => {
      if ((ev as KeyboardEvent).key === 'Enter') open();
    });
  });
  root.querySelectorAll('[data-pedia-open]').forEach((b) =>
    b.addEventListener('click', (ev) => {
      ev.stopPropagation();
      openPediaEntry(app, (b as HTMLElement).dataset.pediaOpen!);
    })
  );
  root.querySelector('[data-rates-open]')?.addEventListener('click', () => openTaxRates(app));
}

/** Governments name for a civ (Anarchy while in revolution). */
export function govName(g: Game, civId: number): string {
  const c = g.civs[civId];
  if (!c) return '';
  return c.anarchyTurns > 0 ? 'Anarchy' : getGovernment(c.government).name;
}
