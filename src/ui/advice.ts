/**
 * Instant advice (A3 GEN-25, Civ II Game Options ▸ Instant advice): the Domestic and
 * Military advisers mark what they would build in the change-production lists (city
 * screen and the production picker). Decorates the rendered rows after the fact, so the
 * list layout itself is untouched.
 */
import type { App } from './app';
import type { City } from '../game/types';
import { UNIT_TYPES, BUILDINGS } from '../game/types';
import { gamePref } from './reportPrefs';
import './advice.css';

export interface Advice {
  id: string;
  adviser: 'domestic' | 'military';
  why: string;
}

const ADVISER_NAME: Record<Advice['adviser'], string> = { domestic: 'Domestic adviser', military: 'Military adviser' };

/** What the advisers recommend for this city (at most one each). */
export function productionAdvice(app: App, city: City): Advice[] {
  const g = app.game;
  if (!g) return [];
  const out: Advice[] = [];
  // ADVICE-NEVER-FINISHES (b227 #9/#10): no adviser recommends a build that never completes.
  const fin = (id: string) => {
    try {
      return g.buildWouldFinish(city, id);
    } catch {
      return true;
    }
  };
  const sug = app.suggestProduction(city, true);
  const pick = sug && fin(sug) ? sug : null;
  const unit = pick ? UNIT_TYPES.find((u) => u.id === pick) : undefined;
  const pid = g.config.playerCivId;
  const defenders = g.units.filter((u) => {
    if (u.civId !== pid || u.x !== city.x || u.y !== city.y) return false;
    const t = g.getUnitType(u.typeId);
    return t.domain === 'land' && t.role === 'military';
  }).length;
  if (pick && unit && unit.role === 'military') {
    out.push({ id: pick, adviser: 'military', why: defenders ? 'Strengthen the garrison' : 'The city is undefended' });
  } else if (pick) {
    const b = BUILDINGS.find((x) => x.id === pick);
    out.push({ id: pick, adviser: 'domestic', why: unit?.settler ? 'Room to expand' : b ? b.effect.replace(/^Wonder:\s*/, '') : 'Recommended' });
  }
  // At war: the Military adviser always names the best defender it can build.
  const atWar = (g.playerCiv.atWar ?? []).some((id) => !g.civs[id]?.isBarbarian);
  if (!out.some((a) => a.adviser === 'military') && (atWar || defenders === 0)) {
    const best = UNIT_TYPES.filter((t) => t.domain === 'land' && t.role === 'military')
      .filter((t) => {
        try {
          return g.cityCanProduce(city, t.id) && !g.worldProductionBlock(city, t.id) && fin(t.id);
        } catch {
          return false;
        }
      })
      .sort((a, b) => b.defense - a.defense || a.cost - b.cost)[0];
    if (best) out.push({ id: best.id, adviser: 'military', why: atWar ? 'We are at war' : 'The city is undefended' });
  }
  return out;
}

/** Mark the advised rows (`[data-prod="<id>"]`) and the tabs that hold them. */
export function decorateAdvice(app: App, root: HTMLElement, city: City | undefined | null): void {
  if (!city || !gamePref('instantAdvice')) return;
  let advice: Advice[];
  try {
    advice = productionAdvice(app, city);
  } catch {
    return;
  }
  for (const a of advice) {
    const tab = UNIT_TYPES.some((u) => u.id === a.id) ? 'units' : BUILDINGS.find((b) => b.id === a.id)?.wonder ? 'wonders' : 'buildings';
    root.querySelectorAll<HTMLElement>(`[data-prod-tab="${tab}"], [data-prod-pick-tab="${tab}"]`).forEach((t) => {
      if (!t.querySelector('.advice-dot')) t.insertAdjacentHTML('beforeend', '<span class="advice-dot" aria-hidden="true"></span>');
      t.dataset.advised = 'true';
    });
    root.querySelectorAll<HTMLElement>(`[data-prod="${a.id}"]`).forEach((row) => {
      if (row.querySelector('.advice-chip')) return;
      row.classList.add('is-advised');
      const label = `${ADVISER_NAME[a.adviser]}: ${a.why}`;
      row.title = row.title ? `${row.title} — ${label}` : label;
      const host = row.querySelector('.prod-meta, .prod-name') ?? row;
      host.insertAdjacentHTML(
        'beforeend',
        `<span class="advice-chip advice-chip--${a.adviser}" data-testid="prod-advice-${a.id}" title="${label.replace(/"/g, '&quot;')}">${a.adviser === 'military' ? 'Military advice' : 'Advised'}</span>`
      );
    });
  }
}
