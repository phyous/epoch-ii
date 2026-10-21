/**
 * World ▸ Wonders Ledger (task 14): every wonder slot as a card — the sprite, who built
 * it, where and when, or who is racing for it — and World ▸ Historians' Report (ADV-11)
 * for any of the six rankings on demand.
 */
import type { App } from './app';
import { escHtml as esc, wonderLedger, civColor, yearLabel } from './moments';
import { wonderSpriteHtml, historiansHtml } from './momentCards';
import { BUILDINGS, CIVS, TECHS } from '../game/types';
import { historiansReport, HISTORY_TOPICS, type HistoryMetric } from '../game/presentation';
import { sfxUiClick, sfxUiOpenModal } from '../game/sound';
import { emptyState } from './emptyState';

export function showWondersLedger(app: App): void {
  const g = app.game;
  if (!g) return;
  const pid = g.config.playerCivId;
  const me = g.playerCiv;
  const rows = wonderLedger(g);
  const built = rows.filter((r) => r.civId !== null);
  const mine = built.filter((r) => r.civId === pid).length;
  const yearOf = (name: string): number | null => {
    const m = (g.milestones ?? []).find((x) => x.kind === 'wonder' && x.text.includes(` completed ${name} `));
    return m ? m.year : null;
  };
  const cards = rows
    .map((r) => {
      const b = BUILDINGS.find((x) => x.id === r.id)!;
      const tech = TECHS.find((t) => t.id === b.requires);
      let status: string;
      let cls: string;
      if (r.civId !== null) {
        const known = r.civId === pid || me.met.includes(r.civId);
        const y = yearOf(b.name);
        cls = r.civId === pid ? 'is-mine' : 'is-rival';
        status = `${known ? esc(CIVS[r.civId]?.name ?? '') : 'An unknown people'}${known && r.city ? ` · ${esc(r.city.name)}` : ''}${y !== null ? ` · ${yearLabel(y)}` : ''}`;
      } else {
        const racers = g.cities.filter((c) => c.production === r.id && (c.civId === pid || (me.embassies ?? []).includes(c.civId)));
        cls = 'is-unbuilt';
        status = racers.length
          ? `In progress: ${racers.map((c) => `${esc(c.name)}${c.civId === pid ? '' : ` (${esc(CIVS[c.civId]?.adjective ?? '')})`}`).join(', ')}`
          : `Not yet built${tech ? ` · needs ${esc(tech.name)}` : ''}`;
      }
      return `<li class="ldg-card ${cls}" style="--civ:${civColor(r.civId)}" data-testid="ledger-${r.id}">
          <span class="ldg-art">${wonderSpriteHtml(r.id, 2)}</span>
          <span class="ldg-text"><b>${esc(b.name)}</b><span class="ldg-status">${status}</span></span>
        </li>`;
    })
    .join('');
  const overlay = app.root.querySelector('[data-testid="overlay"]') as HTMLElement;
  overlay.classList.remove('hidden');
  sfxUiOpenModal();
  (app as unknown as { screen: string }).screen = 'ledger';
  overlay.innerHTML = `
    <div class="modal ldg-modal" data-testid="wonders-ledger" role="dialog" aria-modal="true" aria-label="Wonders Ledger">
      ${app.modalTitlebar('Wonders Ledger', `${built.length} / ${rows.length} built · ${mine} yours`)}
      <div class="modal-body ldg-body">
        ${
          built.length
            ? ''
            : emptyState({
                compact: true,
                icon: 'star',
                line: 'No wonder of the world has been raised yet.',
                sub: 'The first civilization to finish one will be remembered for ages.',
                testId: 'ledger-empty',
              })
        }
        <ul class="ldg-grid">${cards}</ul>
      </div>
    </div>`;
  app.bindModalClose(overlay);
}

const METRICS: HistoryMetric[] = ['wealth', 'advanced', 'largest', 'mightiest', 'builders', 'happiest'];

export function showHistorians(app: App, metric?: HistoryMetric): void {
  const g = app.game;
  if (!g) return;
  const rep = historiansReport(g, metric);
  const overlay = app.root.querySelector('[data-testid="overlay"]') as HTMLElement;
  overlay.classList.remove('hidden');
  if ((app as unknown as { screen: string }).screen !== 'historians') sfxUiOpenModal();
  (app as unknown as { screen: string }).screen = 'historians';
  const tabs = METRICS.map(
    (m) => `<button type="button" role="tab" class="tab" aria-selected="${m === rep.metric}" data-hist="${m}" data-testid="hist-tab-${m}">${esc(HISTORY_TOPICS[m].title.replace(/^The /, ''))}</button>`
  ).join('');
  overlay.innerHTML = `
    <div class="modal hist-modal" data-testid="historians-report" role="dialog" aria-modal="true" aria-label="Historians' Report">
      ${app.modalTitlebar("Historians' Report", yearLabel(g.year))}
      <div class="modal-body hist-body">
        <div class="tabs" role="tablist">${tabs}</div>
        <div class="mo-hist-card s-parch">${historiansHtml(g, rep)}</div>
      </div>
    </div>`;
  app.bindModalClose(overlay);
  // HISTORIANS-MODAL-BLOCKS-MENU: the report sits on the dimmed backdrop; a click on the
  // backdrop (where the Menu button shows through) closes it, like its X.
  if (!overlay.dataset.histBackdrop) {
    overlay.dataset.histBackdrop = '1';
    const onBackdrop = (e: MouseEvent) => {
      if ((app as unknown as { screen: string }).screen !== 'historians' || !overlay.querySelector('[data-testid="historians-report"]')) {
        overlay.removeEventListener('click', onBackdrop);
        delete overlay.dataset.histBackdrop;
        return;
      }
      if (e.target !== overlay) return;
      (overlay.querySelector('[data-testid="historians-report"] [data-testid="btn-modal-close"]') as HTMLElement | null)?.click();
      // HISTORIANS-TOPBAR-UNDIMMED: the top bar shows through the backdrop; a click on one of
      // its controls (Menu, Science, Advisors…) closes the report and does what it says.
      const under = document.elementFromPoint(e.clientX, e.clientY);
      const ctl = under?.closest('.hud-top button, .hud-top [role="button"]') as HTMLElement | null;
      if (ctl && !overlay.contains(ctl)) ctl.click();
    };
    overlay.addEventListener('click', onBackdrop);
  }
  overlay.querySelectorAll<HTMLElement>('[data-hist]').forEach((b) =>
    b.addEventListener('click', () => {
      sfxUiClick();
      showHistorians(app, b.dataset.hist as HistoryMetric);
    })
  );
}
