/**
 * Cheat-mode editor windows (A4 CHT-15, CHT-16, CHT-18):
 *   Edit King (Ctrl+Shift+K): a civ's leader, treasury, reputation, attitudes, vendettas.
 *   Scenario Parameters (Ctrl+Shift+P): end year, turn limit, calendar, tech paradigm,
 *     victory flags, goody-hut wipe / restore.
 *   Rules Editor: unit and improvement stats for this game only (saved with it).
 * Engine logic lives in src/game/editors.ts; this module is only the windows.
 */
import type { App } from './app';
import { CIVS, UNIT_TYPES, BUILDINGS, BARBARIAN_CIV_ID } from '../game/types';
import { reputationOf, reputationLabel, attitudeLabel, hasVendetta } from '../game/diplomacy';
import {
  editKing,
  setScenarioParams,
  scenarioOf,
  endYearOf,
  maxTurnsOf,
  timeLimitOn,
  yearStepOf,
  researchMultOf,
  wipeHuts,
  restoreHuts,
  hutCount,
  setUnitStat,
  setBuildingStat,
  clearRuleOverrides,
  overrideCount,
  pristineUnitStat,
  pristineBuildingStat,
  UNIT_STAT_KEYS,
  UNIT_STAT_RANGE,
  BUILDING_STAT_KEYS,
  BUILDING_STAT_RANGE,
  type UnitStatKey,
  type BuildingStatKey,
} from '../game/editors';
import { cheatActive } from './cheat';
import { confirmDialog } from './confirm';
import { esc, fmtYear } from './screens';
import { sfxUiClick, sfxUiOpenModal } from '../game/sound';
import './editors.css';

function openWindow(app: App, screen: string, html: string): HTMLElement | null {
  const g = app.game;
  if (!g) return null;
  if ((app.screen as string) !== screen) sfxUiOpenModal();
  (app as unknown as { screen: string }).screen = screen;
  const overlay = app.root.querySelector('[data-testid="overlay"]') as HTMLElement;
  overlay.classList.remove('hidden');
  overlay.innerHTML = html;
  app.bindModalClose(overlay);
  return overlay;
}

function needCheats(app: App): boolean {
  if (cheatActive(app)) return true;
  app.showToast('Turn on cheat mode (Ctrl+K) to use the editors.');
  return false;
}

const num = (root: HTMLElement, id: string): number => Number((root.querySelector(`[data-testid="${id}"]`) as HTMLInputElement | null)?.value);
const checked = (root: HTMLElement, id: string): boolean => !!(root.querySelector(`[data-testid="${id}"]`) as HTMLInputElement | null)?.checked;
const text = (root: HTMLElement, id: string): string => (root.querySelector(`[data-testid="${id}"]`) as HTMLInputElement | null)?.value ?? '';

// ---------------------------------------------------------------------------
// Edit King (CHT-15)
// ---------------------------------------------------------------------------

let kingCiv: number | null = null;

export function showEditKing(app: App, civId?: number): void {
  const g = app.game;
  if (!g || !needCheats(app)) return;
  const seated = g.civs.filter((c) => !c.isBarbarian && c.id !== BARBARIAN_CIV_ID && c.inGame !== false && (c.alive || c.id === g.config.playerCivId));
  const id = civId ?? (kingCiv !== null && seated.some((c) => c.id === kingCiv) ? kingCiv : g.config.playerCivId);
  kingCiv = id;
  const civ = g.civs[id]!;
  const others = seated.filter((c) => c.id !== id);
  const rep = reputationOf(g, id);
  const female = civ.leaderFemale ?? (id === g.config.playerCivId ? g.config.leaderFemale : undefined) ?? CIVS[id]?.leader === CIVS[id]?.leaderFemale;
  const rows = others
    .map((o) => {
      const att = civ.attitudes[o.id] ?? 0;
      return `<tr>
        <th scope="row">${esc(CIVS[o.id]?.name ?? `Civ ${o.id}`)}</th>
        <td><input name="king-att-${o.id}" type="number" min="-100" max="100" step="5" data-testid="king-att-${o.id}" value="${att}" aria-label="Attitude toward ${esc(CIVS[o.id]?.name ?? '')}" /></td>
        <td class="ed-muted">${esc(attitudeLabel(att))}</td>
        <td><label class="ed-chk"><input name="king-vend-${o.id}" type="checkbox" data-testid="king-vend-${o.id}"${hasVendetta(g, id, o.id) ? ' checked' : ''} />Vendetta</label></td>
      </tr>`;
    })
    .join('');
  const root = openWindow(
    app,
    'editking',
    `<div class="modal ed-modal" data-testid="edit-king" role="dialog" aria-modal="true" aria-label="Edit King">
      ${app.modalTitlebar('Edit King', esc(CIVS[id]?.name ?? ''))}
      <div class="modal-body ed-body">
        <div class="ed-grid">
          <label class="ed-field ed-field--wide">Civilization
            <select name="king-civ" data-testid="king-civ">${seated.map((c) => `<option value="${c.id}"${c.id === id ? ' selected' : ''}>${esc(CIVS[c.id]?.name ?? '')}${c.id === g.config.playerCivId ? ' (you)' : ''}${c.alive ? '' : ' (fallen)'}</option>`).join('')}</select>
          </label>
          <label class="ed-field ed-field--wide">Leader
            <input name="king-leader" type="text" maxlength="32" data-testid="king-leader" value="${esc(g.leaderOf(id))}" />
          </label>
          <label class="ed-chk ed-field--wide"><input name="king-female" type="checkbox" data-testid="king-female"${female ? ' checked' : ''} />Female leader (titles)</label>
          <label class="ed-field">Treasury
            <input name="king-gold" type="number" min="0" max="99999" step="50" data-testid="king-gold" value="${civ.gold}" />
          </label>
          <label class="ed-field">Reputation <span class="ed-muted" data-testid="king-rep-label">${esc(reputationLabel(rep))}</span>
            <input name="king-rep" type="number" min="0" max="100" step="5" data-testid="king-rep" value="${rep}" />
          </label>
        </div>
        <h4 class="ed-h">Attitude toward other civilizations <span class="ed-muted">−100 hostile … +100 worshipful</span></h4>
        ${others.length ? `<div class="ed-scroll"><table class="ed-table ed-table--king"><tbody>${rows}</tbody></table></div>` : '<p class="ed-muted">No other civilizations.</p>'}
        <div class="win__foot"><span class="ed-muted">Changes mark the game as cheated.</span><span class="spacer"></span><button type="button" class="btn btn--secondary" data-testid="king-done">Close</button><button type="button" class="btn btn--primary" data-testid="king-apply">Apply</button></div>
      </div>
    </div>`
  );
  if (!root) return;
  root.querySelector('[data-testid="king-civ"]')?.addEventListener('change', (e) => showEditKing(app, Number((e.target as HTMLSelectElement).value)));
  root.querySelector('[data-testid="king-done"]')?.addEventListener('click', () => app.closeOverlayToMap());
  root.querySelector('[data-testid="king-apply"]')?.addEventListener('click', () => {
    sfxUiClick();
    const attitudes: Record<number, number> = {};
    const vendetta: Record<number, boolean> = {};
    for (const o of others) {
      const a = num(root, `king-att-${o.id}`);
      if (Number.isFinite(a) && a !== (civ.attitudes[o.id] ?? 0)) attitudes[o.id] = a;
      const v = checked(root, `king-vend-${o.id}`);
      if (v !== hasVendetta(g, id, o.id)) vendetta[o.id] = v;
    }
    const leader = text(root, 'king-leader').trim();
    editKing(g, id, {
      leaderName: leader === g.leaderOf(id) ? undefined : leader,
      leaderFemale: checked(root, 'king-female') === female ? undefined : checked(root, 'king-female'),
      gold: num(root, 'king-gold'),
      reputation: num(root, 'king-rep'),
      attitudes,
      vendetta,
    });
    app.updateHUD();
    app.showToast(`${CIVS[id]?.name ?? 'Civilization'} updated`);
    showEditKing(app, id);
  });
}

// ---------------------------------------------------------------------------
// Scenario Parameters (CHT-16)
// ---------------------------------------------------------------------------

export function showScenarioParams(app: App): void {
  const g = app.game;
  if (!g || !needCheats(app)) return;
  const sp = scenarioOf(g.config);
  const huts = hutCount(g.map);
  const root = openWindow(
    app,
    'scenario',
    `<div class="modal ed-modal" data-testid="scenario-params" role="dialog" aria-modal="true" aria-label="Scenario Parameters">
      ${app.modalTitlebar('Scenario Parameters', `Turn ${g.turn} · ${fmtYear(g.year)}`)}
      <div class="modal-body ed-body">
        <div class="ed-grid">
          <label class="ed-field ed-field--wide">Scenario name
            <input name="scn-name" type="text" maxlength="60" data-testid="scn-name" value="${esc(sp.name ?? '')}" placeholder="${esc(g.config.premadeName ?? 'Untitled scenario')}" />
          </label>
          <label class="ed-field">End year <span class="ed-muted" data-testid="scn-endyear-label">${fmtYear(endYearOf(g.config))}</span>
            <input name="scn-endyear" type="number" min="-4000" max="9999" step="10" data-testid="scn-endyear" value="${endYearOf(g.config)}" />
          </label>
          <label class="ed-field">Turn limit
            <input name="scn-maxturns" type="number" min="1" max="9999" data-testid="scn-maxturns" value="${maxTurnsOf(g.config)}" />
          </label>
          <label class="ed-field">Years per turn <span class="ed-muted">0 = standard calendar</span>
            <input name="scn-yearstep" type="number" min="0" max="500" data-testid="scn-yearstep" value="${yearStepOf(g.config)}" />
          </label>
          <label class="ed-field">Tech paradigm <span class="ed-muted">research cost %</span>
            <input name="scn-research" type="number" min="10" max="1000" step="10" data-testid="scn-research" value="${Math.round(researchMultOf(g.config) * 100)}" />
          </label>
        </div>
        <h4 class="ed-h">Victory conditions</h4>
        <div class="ed-checks">
          <label class="ed-chk"><input type="checkbox" name="scn-conquest" checked disabled />Conquest (always on)</label>
          <label class="ed-chk"><input name="scn-space" type="checkbox" data-testid="scn-space"${g.config.rules?.bloodlust ? '' : ' checked'} />Space race</label>
          <label class="ed-chk"><input name="scn-timelimit" type="checkbox" data-testid="scn-timelimit"${timeLimitOn(g.config) ? ' checked' : ''} />Score at the time limit</label>
        </div>
        <h4 class="ed-h">Villages (goody huts)</h4>
        <div class="ed-row"><span data-testid="scn-huts">${huts} on the map</span><span class="spacer"></span><button type="button" class="btn btn--sm btn--danger" data-testid="scn-huts-wipe"${huts ? '' : ' disabled'}>Wipe all</button><button type="button" class="btn btn--sm btn--secondary" data-testid="scn-huts-restore">Scatter anew</button></div>
        <div class="win__foot"><span class="ed-muted">Saved with the game.</span><span class="spacer"></span><button type="button" class="btn btn--secondary" data-testid="scn-done">Close</button><button type="button" class="btn btn--primary" data-testid="scn-apply">Apply</button></div>
      </div>
    </div>`
  );
  if (!root) return;
  root.querySelector('[data-testid="scn-endyear"]')?.addEventListener('input', () => {
    const l = root.querySelector('[data-testid="scn-endyear-label"]');
    const v = num(root, 'scn-endyear');
    if (l && Number.isFinite(v)) l.textContent = fmtYear(Math.round(v));
  });
  root.querySelector('[data-testid="scn-done"]')?.addEventListener('click', () => app.closeOverlayToMap());
  root.querySelector('[data-testid="scn-huts-wipe"]')?.addEventListener('click', () => {
    sfxUiClick();
    const n = wipeHuts(g);
    g.config.cheated = true;
    app.renderer?.clearTerrainCache();
    app.requestRender();
    app.showToast(`${n} villages removed`);
    showScenarioParams(app);
  });
  root.querySelector('[data-testid="scn-huts-restore"]')?.addEventListener('click', () => {
    sfxUiClick();
    const n = restoreHuts(g);
    g.config.cheated = true;
    app.renderer?.clearTerrainCache();
    app.requestRender();
    app.showToast(`${n} villages scattered`);
    showScenarioParams(app);
  });
  root.querySelector('[data-testid="scn-apply"]')?.addEventListener('click', () => {
    sfxUiClick();
    setScenarioParams(g, {
      name: text(root, 'scn-name'),
      endYear: num(root, 'scn-endyear'),
      maxTurns: num(root, 'scn-maxturns'),
      yearStep: num(root, 'scn-yearstep'),
      researchPct: num(root, 'scn-research'),
      timeLimit: checked(root, 'scn-timelimit'),
      spaceRace: checked(root, 'scn-space'),
    });
    app.updateHUD();
    app.showToast('Scenario parameters saved');
    showScenarioParams(app);
  });
}

// ---------------------------------------------------------------------------
// Rules editor (CHT-18)
// ---------------------------------------------------------------------------

const UNIT_COL: Record<UnitStatKey, string> = { attack: 'Att', defense: 'Def', moves: 'Mv', hp: 'HP', firepower: 'FP', cost: 'Cost' };
const BLD_COL: Record<BuildingStatKey, string> = { cost: 'Cost', maintenance: 'Upkeep' };
let rulesTab: 'units' | 'buildings' = 'units';
let rulesFilter = '';

export function showRulesEditor(app: App, tab: 'units' | 'buildings' = rulesTab): void {
  const g = app.game;
  if (!g || !needCheats(app)) return;
  rulesTab = tab;
  const n = overrideCount(g.config.ruleOverrides);
  const cell = (tid: string, v: number, def: number, range: [number, number], label: string) =>
    `<td><input name="${tid}" type="number" min="${range[0]}" max="${range[1]}" data-testid="${tid}" value="${v}" class="${v !== def ? 'is-edited' : ''}" aria-label="${esc(label)}" title="Default ${def}" /></td>`;
  const body =
    tab === 'units'
      ? `<thead><tr><th scope="col">Unit</th>${UNIT_STAT_KEYS.map((k) => `<th scope="col">${UNIT_COL[k]}</th>`).join('')}</tr></thead><tbody>${UNIT_TYPES.map((u) => {
            const rec = u as unknown as Record<string, number | undefined>;
            return `<tr><th scope="row">${esc(u.name)}</th>${UNIT_STAT_KEYS.map((k) =>
              cell(`rules-u-${u.id}-${k}`, rec[k] ?? pristineUnitStat(u.id, k), pristineUnitStat(u.id, k), UNIT_STAT_RANGE[k], `${u.name} ${k}`)
            ).join('')}</tr>`;
          })
          .join('')}</tbody>`
      : `<thead><tr><th scope="col">Improvement</th>${BUILDING_STAT_KEYS.map((k) => `<th scope="col">${BLD_COL[k]}</th>`).join('')}</tr></thead><tbody>${BUILDINGS.map((b) => `<tr><th scope="row">${esc(b.name)}${b.wonder ? ' <span class="ed-muted">(wonder)</span>' : ''}</th>${BUILDING_STAT_KEYS.map((k) => cell(`rules-b-${b.id}-${k}`, b[k], pristineBuildingStat(b.id, k), BUILDING_STAT_RANGE[k], `${b.name} ${k}`)).join('')}</tr>`)
          .join('')}</tbody>`;
  const root = openWindow(
    app,
    'rules',
    `<div class="modal ed-modal ed-modal--rules" data-testid="rules-editor" role="dialog" aria-modal="true" aria-label="Rules Editor">
      ${app.modalTitlebar('Rules Editor', `<span data-testid="rules-count">${n} change${n === 1 ? '' : 's'}</span>`)}
      <div class="modal-body ed-body">
        <p class="ed-muted ed-lead">Changes apply to this game only and are saved with it. New units use the new stats; edited HP also rescales units in play.</p>
        <div class="ed-row">
          <div class="ed-tabs" role="tablist">
            <button type="button" role="tab" class="ed-tab${tab === 'units' ? ' is-on' : ''}" aria-selected="${tab === 'units'}" data-testid="rules-tab-units">Units</button>
            <button type="button" role="tab" class="ed-tab${tab === 'buildings' ? ' is-on' : ''}" aria-selected="${tab === 'buildings'}" data-testid="rules-tab-buildings">Improvements</button>
          </div>
          <input name="rules-filter" type="search" class="ed-filter" data-testid="rules-filter" placeholder="Filter" value="${esc(rulesFilter)}" aria-label="Filter" />
        </div>
        <div class="ed-scroll ed-scroll--rules"><table class="ed-table ed-table--rules">${body}</table></div>
        <div class="win__foot"><button type="button" class="btn btn--ghost" data-testid="rules-reset"${n ? '' : ' disabled'}>Restore defaults</button><span class="spacer"></span><button type="button" class="btn btn--primary" data-testid="rules-done">Done</button></div>
      </div>
    </div>`
  );
  if (!root) return;
  const toTab = (t: 'units' | 'buildings') => {
    if (t !== tab) rulesFilter = '';
    showRulesEditor(app, t);
  };
  root.querySelector('[data-testid="rules-tab-units"]')?.addEventListener('click', () => toTab('units'));
  root.querySelector('[data-testid="rules-tab-buildings"]')?.addEventListener('click', () => toTab('buildings'));
  root.querySelector('[data-testid="rules-done"]')?.addEventListener('click', () => app.closeOverlayToMap());
  const filter = root.querySelector<HTMLInputElement>('[data-testid="rules-filter"]');
  filter?.addEventListener('input', () => {
    rulesFilter = filter.value;
    const q = rulesFilter.trim().toLowerCase();
    root.querySelectorAll<HTMLTableRowElement>('.ed-table--rules tbody tr').forEach((tr) => {
      tr.hidden = !!q && !(tr.querySelector('th')?.textContent ?? '').toLowerCase().includes(q);
    });
  });
  root.querySelector('[data-testid="rules-reset"]')?.addEventListener('click', async () => {
    const ok = await confirmDialog(app, { title: 'Restore default rules?', body: 'Every unit and improvement goes back to its standard stats for this game.', confirmLabel: 'Restore', testId: 'rules-reset-confirm' });
    if (!ok) return;
    clearRuleOverrides(g);
    app.showToast('Rules restored');
    showRulesEditor(app, tab);
  });
  root.querySelectorAll<HTMLInputElement>('.ed-table--rules input[type="number"]').forEach((inp) =>
    inp.addEventListener('change', () => {
      const m = /^rules-([ub])-(.+)-([a-z]+)$/.exec(inp.dataset.testid ?? '');
      if (!m) return;
      const v = Number(inp.value);
      const out = m[1] === 'u' ? setUnitStat(g, m[2]!, m[3] as UnitStatKey, v) : setBuildingStat(g, m[2]!, m[3] as BuildingStatKey, v);
      inp.value = String(out);
      const def = m[1] === 'u' ? pristineUnitStat(m[2]!, m[3] as UnitStatKey) : pristineBuildingStat(m[2]!, m[3] as BuildingStatKey);
      inp.classList.toggle('is-edited', out !== def);
      const c = overrideCount(g.config.ruleOverrides);
      const cnt = root.querySelector('[data-testid="rules-count"]');
      if (cnt) cnt.textContent = `${c} change${c === 1 ? '' : 's'}`;
      const reset = root.querySelector<HTMLButtonElement>('[data-testid="rules-reset"]');
      if (reset) reset.disabled = c === 0;
      app.updateHUD();
    })
  );
  if (filter && rulesFilter) filter.dispatchEvent(new Event('input'));
}
