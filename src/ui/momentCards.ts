/**
 * The moments themselves (DIRECTION.md §7): tech discovered, wonder completed (full and
 * rival brief), a rival starting our wonder, era change, palace reward, historians'
 * report and the new-game intro. Each builder returns a MomentSpec that the shell in
 * moments.ts plays; animation lives in moments.css (staggered with `--d`).
 */
import type { Moments } from './moments';
import { yearLabel, escHtml as esc, wonderLedger, civColor, reduceMotion } from './moments';
import type { Game } from '../game/game';
import type { City, TechDef } from '../game/types';
import { BUILDINGS, CIVS, TECHS, UNIT_TYPES } from '../game/types';
import { GOVERNMENTS } from '../game/government';
import { researchableTechs, estimateResearchTurns, FUTURE_TECH_ID, adviseResearch, nextGoalStep } from '../game/tech';
import { techFlavor, wonderFlavor, ERA_TITLE, type EraId } from '../game/techFlavor';
import { historiansReport, markHistoriansShown, HISTORY_TOPICS, ensurePresentation } from '../game/presentation';
import { sfxTech, stingerWonder, sfxUiConfirm, sfxUiClick, playEraBed } from '../game/sound';
import { wonderSpriteX } from '../game/wonders';
import { palaceChooserHtml, bindPalaceChooser, palaceHallHtml } from './palaceUi';
import { portraitHtml } from './councilUi';
import { playerArtEra } from './eraArt';

export interface MomentApi {
  advance: () => void;
  toFinal: () => boolean;
}

export interface MomentSpec {
  kind: string;
  label: string;
  html: string;
  /** Needs an explicit button: tapping the backdrop only jumps to the final state. */
  blocking?: boolean;
  /** Auto-advance after this many ms in Full mode (0 = wait for the player). */
  autoMs?: number;
  /** Auto-advance in Brief mode (default 1600, 0 = wait). */
  briefMs?: number;
  /** Always the brief presentation (rival notices). */
  forceBrief?: boolean;
  /** Open in the final state (no staggered rise): a card the player must act on at once. */
  startFinal?: boolean;
  /** A small sheet instead of a full-screen ceremony. */
  sheet?: boolean;
  /** Survives "Skip all" (moments that carry a decision). */
  keepOnSkipAll?: boolean;
  bind?: (layer: HTMLElement, api: MomentApi) => void;
  onShow?: () => void;
  onClose?: () => void;
}

/* ------------------------------------------------------------------ */
/* Art helpers                                                         */
/* ------------------------------------------------------------------ */

const EMBLEMS = ['military', 'economic', 'social', 'academic', 'applied', 'government', 'future'];

export function wonderSpriteHtml(id: string, k: number, cls = 'mo-wsprite'): string {
  const frames = 29;
  const kk = k > 0 ? `--k:${k};` : '';
  return `<i class="${cls}" style="background-image:url(./assets/wonders.png);${kk}--sx:${wonderSpriteX(id) / 32};--n:${frames}" aria-hidden="true"></i>`;
}

function emblemHtml(id: string, k: number): string {
  const i = Math.max(0, EMBLEMS.indexOf(id));
  return `<i class="mo-emblem" style="background-image:url(./assets/emblems.png);--k:${k};--sx:${i};--n:${EMBLEMS.length}" aria-hidden="true"></i>`;
}

type Unlock = { kind: 'wonder' | 'unit' | 'building' | 'gov'; id: string; name: string };

export function techUnlocks(techId: string): Unlock[] {
  const out: Unlock[] = [];
  for (const b of BUILDINGS) if (b.requires === techId && b.wonder) out.push({ kind: 'wonder', id: b.id, name: b.name });
  for (const u of UNIT_TYPES) if (u.requires === techId && !u.unbuildable) out.push({ kind: 'unit', id: u.id, name: u.name });
  for (const b of BUILDINGS) if (b.requires === techId && !b.wonder && !b.spacePart) out.push({ kind: 'building', id: b.id, name: b.name });
  for (const b of BUILDINGS) if (b.requires === techId && b.spacePart) out.push({ kind: 'building', id: b.id, name: b.name });
  for (const gv of GOVERNMENTS) if ((gv as { requires?: string | null }).requires === techId) out.push({ kind: 'gov', id: gv.id, name: `${gv.name} government` });
  return out;
}

function unlockIcon(m: Moments, u: Unlock, size: number): string {
  if (u.kind === 'unit') return `<span class="mo-chip-spr" style="${m.app.unitSpriteStyle(u.id, size)}"></span>`;
  if (u.kind === 'gov') return `<span class="mo-chip-spr">${emblemHtml('government', size / 32)}</span>`;
  return `<span class="mo-chip-spr" style="${m.app.buildingIconStyle(u.id, size)}"></span>`;
}

/**
 * AUTOMOBILE-DISCOVERY-ART: techs whose plate is not their last unlocked unit. Automobile
 * unlocks Battleship (and the unbuildable Tank), so it showed a battleship; there is no car
 * sprite, so it shows the Superhighways icon (an overpass with cars on it).
 */
const TECH_PLATE: Record<string, { kind: 'unit' | 'building'; id: string }> = {
  automobile: { kind: 'building', id: 'superhighways' },
};

/**
 * Which art a tech's plate shows (pure; exported for tests): a wonder it unlocks; else its
 * last buildable unit that has its own sprite (never an unbuildable unit like the Republic's
 * Legion, nor a placeholder alias like Fanatics drawn as a Partisan); else a building; else
 * the government / category emblem.
 */
export function techPlatePick(techId: string, hasUnitArt: (id: string) => boolean): { kind: 'wonder' | 'unit' | 'building' | 'emblem'; id: string } {
  const fixed = TECH_PLATE[techId];
  if (fixed) return fixed;
  const u = techUnlocks(techId);
  const w = u.find((x) => x.kind === 'wonder');
  if (w) return { kind: 'wonder', id: w.id };
  const unit = u.filter((x) => x.kind === 'unit' && !UNIT_TYPES.find((t) => t.id === x.id)?.unbuildable && hasUnitArt(x.id)).pop();
  if (unit) return { kind: 'unit', id: unit.id };
  const b = u.find((x) => x.kind === 'building');
  if (b) return { kind: 'building', id: b.id };
  if (techId === FUTURE_TECH_ID) return { kind: 'emblem', id: 'future' };
  if (u.some((x) => x.kind === 'gov')) return { kind: 'emblem', id: 'government' };
  return { kind: 'emblem', id: TECHS.find((t) => t.id === techId)?.category ?? 'academic' };
}

/** The art on a tech's plate (see techPlatePick). */
function techPlateArt(m: Moments, tech: TechDef, compact: boolean): string {
  const k = compact ? 4 : 5;
  const types = m.app.assets.unitMeta?.types ?? [];
  const p = techPlatePick(tech.id, (id) => types.includes(id));
  const tag = `data-plate-art="${p.kind}:${p.id}" data-testid="moment-tech-plate-art"`;
  if (p.kind === 'wonder') return wonderSpriteHtml(p.id, k).replace('<i ', `<i ${tag} `);
  if (p.kind === 'unit') return `<i class="mo-uplate" aria-hidden="true" ${tag}><i style="${m.app.unitSpriteStyle(p.id, compact ? 120 : 160)}"></i></i>`;
  if (p.kind === 'building') return `<i class="mo-bplate" aria-hidden="true" ${tag}><i style="${m.app.buildingIconStyle(p.id, 32 * k)}"></i></i>`;
  return emblemHtml(p.id, k).replace('<i ', `<i ${tag} `);
}

/** Stagger helper: an element that rises in at `d` ms. */
const at = (d: number) => `style="--d:${d}ms"`;

/* ------------------------------------------------------------------ */
/* Tech discovered (task 11)                                           */
/* ------------------------------------------------------------------ */

/** Recommended picks shown up front in the discovery card. */
export const NEXT_RECOMMENDED = 3;

function nextOptions(game: Game, beakers: number): { tech: TechDef; turns: number; caption: string }[] {
  const civ = game.playerCiv;
  const avail = researchableTechs(civ);
  const scored = avail.map((tech) => {
    const turns = beakers > 0 ? estimateResearchTurns(civ, tech, beakers, game.researchCost(civ, tech.id)) : Infinity;
    const u = techUnlocks(tech.id);
    const leads = TECHS.find((t) => t.requires.includes(tech.id) && t.requires.every((r) => r === tech.id || civ.techs.includes(r)));
    const caption = (tech.id === 'philosophy' && game.philosophyFirstNote?.(civ.id)) || (u[0]?.name ?? (leads ? `Leads to ${leads.name}` : tech.unlocks));
    const value = (tech.aiValue ?? 3) + (u.some((x) => x.kind === 'wonder') ? 2 : 0) + (u.length ? 1 : 0);
    return { tech, turns, caption, value };
  });
  scored.sort((a, b) => b.value - a.value || a.turns - b.turns || a.tech.name.localeCompare(b.tech.name));
  // TECH-PICKER-HIDES-SUGGESTED: the next step of the player's research goal and the science
  // advisor's pick (Civ II pre-selects the advised advance) lead the list, so they are never
  // hidden under "More…"; the goal step is pre-selected first.
  const name = (id: string) => TECHS.find((t) => t.id === id)?.name ?? id;
  const pinned: { id: string; caption: string }[] = [];
  const goal = civ.researchGoal ?? null;
  const goalStep = nextGoalStep(civ, goal);
  if (goal && goalStep) pinned.push({ id: goalStep, caption: goalStep === goal ? 'Your research goal' : `Toward your goal, ${name(goal)}` });
  const advice = adviseResearch(civ);
  if (advice && !pinned.some((p) => p.id === advice.step)) pinned.push({ id: advice.step, caption: advice.step !== advice.toward ? `Advised: leads to ${name(advice.toward)}` : advice.toward === 'monarchy' ? 'Advised: a better government than Despotism' : 'Advised next' });
  const front = pinned.flatMap((p) => {
    const o = scored.find((x) => x.tech.id === p.id);
    return o ? [{ ...o, caption: p.caption }] : [];
  });
  // Every researchable advance; the first NEXT_RECOMMENDED are shown, the rest sit under "More…".
  return [...front, ...scored.filter((o) => !front.some((f) => f.tech.id === o.tech.id))];
}

function optHtml(o: { tech: TechDef; turns: number; caption: string }, sel: boolean): string {
  return `<button type="button" role="radio" class="mo-opt${sel ? ' is-sel' : ''}" aria-checked="${sel}" data-tech="${o.tech.id}" data-testid="moment-next-${o.tech.id}">
                    <span class="mo-radio" aria-hidden="true"></span><b>${esc(o.tech.name)}</b>
                    <span class="mo-opt-cap"><span>${esc(o.caption)}</span><span class="mo-opt-turns">${Number.isFinite(o.turns) ? `${o.turns} turn${o.turns === 1 ? '' : 's'}` : 'stalled'}</span></span>
                  </button>`;
}

export function techMoment(m: Moments, learned: string[], eyebrowText?: string): MomentSpec {
  const g = m.game!;
  const civ = g.playerCiv;
  const compact = m.app.isCompact();
  const techs = learned.map((id) => TECHS.find((t) => t.id === id)!).filter(Boolean);
  // Headline: the discovery with a wonder, else a unit, else the last learned.
  const rank = (t: TechDef) => {
    const u = techUnlocks(t.id);
    return u.some((x) => x.kind === 'wonder') ? 3 : u.some((x) => x.kind === 'unit') ? 2 : u.length ? 1 : 0;
  };
  const main = techs.reduce((a, b) => (rank(b) >= rank(a) ? b : a), techs[techs.length - 1]!);
  const others = techs.filter((t) => t !== main);
  const name = main.id === FUTURE_TECH_ID ? `Future Tech ${civ.futureTechs ?? 1}` : main.name;
  const unlocks = techUnlocks(main.id).slice(0, compact ? 2 : 3);
  const needsChoice = !civ.researching;
  const beakers = m.app.playerEmpireBeakers();
  const opts = needsChoice ? nextOptions(g, beakers) : [];
  let pick: string | null = opts[0]?.tech.id ?? null;
  const eraName = main.era[0]!.toUpperCase() + main.era.slice(1);
  const current = civ.researching ? TECHS.find((t) => t.id === civ.researching) : null;
  const curTurns = current && beakers > 0 ? estimateResearchTurns(civ, current, beakers, g.researchCost(civ, current.id)) : Infinity;
  const eyebrow = eyebrowText ?? (techs.length > 1 ? `${techs.length} advances discovered` : 'Your scholars have discovered');
  const html = `
    <div class="mo-rays" aria-hidden="true"></div>
    <div class="mo-glow" aria-hidden="true"></div>
    <header class="mo-tech-head">
      <div class="mo-eyebrow mo-in" ${at(450)}>${esc(eyebrow)}</div>
      <div class="mo-era mo-in" ${at(500)}>${esc(eraName)} era · ${yearLabel(g.year)}</div>
    </header>
    <div class="mo-plate-wrap mo-pop" ${at(250)}>
      <div class="mo-plate">${techPlateArt(m, main, compact)}</div>
      <span class="mo-scholar" title="The Scholar">${portraitHtml('science', 'pleased', 1, '', playerArtEra(g))}</span>
    </div>
    <section class="mo-card mo-tech-card s-parch" data-mo-interactive>
      <h1 class="mo-title mo-in" ${at(550)} data-testid="moment-tech-name">${esc(name)}</h1>
      <p class="mo-quote mo-in" ${at(700)}>“${esc(techFlavor(main.id))}”</p>
      ${unlocks.length ? `<div class="mo-chips">${unlocks.map((u, i) => `<span class="mo-chip mo-in" ${at(850 + i * 60)}>${unlockIcon(m, u, 28)}<span>${esc(u.name)}</span></span>`).join('')}</div>` : `<p class="mo-effect mo-in" ${at(850)}>${esc((main.id === 'philosophy' && g.philosophyFirstNote?.()) || main.unlocks)}</p>`}
      ${others.length ? `<div class="mo-also mo-in" ${at(900)}><span class="mo-label">Also discovered</span>${others.map((t) => `<span class="mo-also-t">${esc(t.name)}</span>`).join('')}</div>` : ''}
      ${
        needsChoice && opts.length
          ? `<div class="mo-next mo-in" ${at(1000)} role="radiogroup" aria-label="What shall we study next?">
              <span class="mo-label">What shall we study next?</span>
              ${opts.slice(0, NEXT_RECOMMENDED).map((o, i) => optHtml(o, i === 0)).join('')}
              ${
                opts.length > NEXT_RECOMMENDED
                  ? `<details class="mo-more" data-testid="moment-next-more"><summary>More… (${opts.length - NEXT_RECOMMENDED})</summary>${opts
                      .slice(NEXT_RECOMMENDED)
                      .map((o) => optHtml(o, false))
                      .join('')}</details>`
                  : ''
              }
            </div>
            <div class="mo-actions mo-in" ${at(1060)}>
              <button type="button" class="btn btn--secondary btn--lg mo-tree" data-testid="moment-tech-tree">Tech tree</button>
              <button type="button" class="btn btn--primary btn--lg mo-cta" data-mo-primary data-testid="moment-research">Research ${esc(opts[0]!.tech.name)}</button>
            </div>`
          : `<div class="mo-actions mo-in" ${at(1000)}>
              ${current ? `<span class="mo-continues">Research continues: <b>${esc(current.name)}</b>${Number.isFinite(curTurns) ? ` · ${curTurns} turn${curTurns === 1 ? '' : 's'}` : ''}</span>` : ''}
              <button type="button" class="btn btn--secondary btn--lg mo-tree" data-testid="moment-tech-tree">Tech tree</button>
              <button type="button" class="btn btn--primary btn--lg mo-cta" data-mo-primary data-testid="moment-continue">Continue</button>
            </div>`
      }
    </section>`;
  return {
    kind: 'tech',
    label: `${eyebrow}: ${name}`,
    html,
    // TECH-DISCOVERY-NO-NOTICE: a discovery that needs a research choice survives Skip all.
    keepOnSkipAll: needsChoice,
    // CAPTURE-DIALOG-BLANK-FLASH (b200): an advance taken from a rival (seized, stolen, given)
    // shows its content at once (it rose in over ~1.1 s and read as blank parchment); a
    // discovery keeps its stagger.
    startFinal: /^(seized|stolen|surrendered|bought|traded|a gift)\b/i.test(eyebrowText ?? ''),
    briefMs: needsChoice ? 0 : 2200,
    onShow: () => {
      if (m.takeStinger('tech')) sfxTech();
    },
    bind: (layer, api) => {
      const primary = layer.querySelector('[data-testid="moment-research"]') as HTMLButtonElement | null;
      layer.querySelectorAll<HTMLButtonElement>('.mo-opt').forEach((b) =>
        b.addEventListener('click', () => {
          sfxUiClick();
          pick = b.dataset.tech ?? null;
          layer.querySelectorAll('.mo-opt').forEach((o) => {
            o.classList.toggle('is-sel', o === b);
            o.setAttribute('aria-checked', String(o === b));
          });
          const t = TECHS.find((x) => x.id === pick);
          if (primary && t) primary.textContent = `Research ${t.name}`;
          api.toFinal();
        })
      );
      primary?.addEventListener('click', () => {
        if (!pick) return;
        if (!researchableTechs(civ).some((t) => t.id === pick)) return;
        const chosen = pick;
        // RESEARCH-SWITCH-NO-WARNING: only asks if another advance already has beakers.
        m.app.confirmResearchSwitch(chosen, () => {
          sfxUiConfirm();
          civ.researching = chosen;
          civ.researchProgress = 0;
          g.playerJustDiscovered = null;
          m.app.updateHUD();
          api.advance();
        });
      });
      // TECH-PICKER-SELECT-NO-REPAINT: opening "More…" is choosing too: the card settles.
      layer.querySelector('[data-testid="moment-next-more"]')?.addEventListener('toggle', () => api.toFinal());
      layer.querySelector('[data-testid="moment-continue"]')?.addEventListener('click', () => api.advance());
      // The full tree, to plan further ahead (research is picked there if not yet chosen).
      layer.querySelector('[data-testid="moment-tech-tree"]')?.addEventListener('click', () => {
        sfxUiClick();
        m.app.techTreeAfterMoments = true;
        api.advance();
      });
    },
  };
}

/* ------------------------------------------------------------------ */
/* Wonder completed (task 14) and the rival brief                      */
/* ------------------------------------------------------------------ */

function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`;
}

export function ledgerStripHtml(game: Game, highlight?: string): string {
  const pid = game.config.playerCivId;
  const rows = wonderLedger(game);
  const built = rows.filter((r) => r.civId !== null).length;
  return `<div class="mo-ledger" data-testid="moment-ledger">
      <span class="mo-ledger-count">Wonders ${built} / ${rows.length}</span>
      <span class="mo-ledger-row">${rows
        .map((r) => {
          const cls = r.civId === null ? 'is-unbuilt' : r.civId === pid ? 'is-mine' : 'is-rival';
          const tip = r.civId === null ? `${r.name}: not yet built` : `${r.name}: ${CIVS[r.civId]?.name ?? ''}, ${r.city?.name ?? ''}`;
          return `<span class="mo-ledger-cell ${cls}${r.id === highlight ? ' is-new' : ''}" style="--civ:${civColor(r.civId)}" title="${esc(tip)}">${wonderSpriteHtml(r.id, 1, 'mo-wsprite mo-wsprite--sm')}</span>`;
        })
        .join('')}</span>
    </div>`;
}

export function wonderMoment(m: Moments, id: string, city: City): MomentSpec {
  const g = m.game!;
  const b = BUILDINGS.find((x) => x.id === id)!;
  const civ = CIVS[city.civId];
  const count = g.cities.filter((c) => c.civId === city.civId).reduce((a, c) => a + c.buildings.filter((x) => BUILDINGS.find((y) => y.id === x)?.wonder).length, 0);
  const effect = String(b.effect).replace(/^Wonder:\s*/i, '');
  const stars = Array.from({ length: 36 }, (_, i) => {
    const x = (i * 37.3) % 100;
    const y = (i * 61.7) % 70;
    return `<i style="left:${x.toFixed(1)}%;top:${y.toFixed(1)}%;--tw:${(i % 5) * 400}ms"></i>`;
  }).join('');
  const html = `
    <div class="mo-night" aria-hidden="true"><div class="mo-stars">${stars}</div></div>
    <div class="mo-rays mo-rays--wide" aria-hidden="true"></div>
    <div class="mo-eyebrow mo-wonder-eyebrow mo-in" ${at(300)}>A Wonder of the World</div>
    <div class="mo-arch-wrap mo-rise" ${at(400)}>
      <div class="mo-arch">${wonderSpriteHtml(id, 0, 'mo-wsprite mo-wsprite--hero')}</div>
    </div>
    <h1 class="mo-wonder-name mo-track" ${at(900)} data-testid="moment-wonder-name">${esc(b.name)}</h1>
    <p class="mo-wonder-meta mo-in" ${at(1300)}>completed in ${esc(city.name)} · ${yearLabel(g.year)} · the ${ordinal(count)} wonder of the ${esc(civ?.name ?? '')}</p>
    <p class="mo-quote mo-quote--night mo-in" ${at(1600)}>“${esc(wonderFlavor(id))}”</p>
    <p class="mo-effect-chip mo-in" ${at(1900)}>${esc(effect)}</p>
    <div class="mo-wonder-foot mo-in" ${at(2200)}>
      ${ledgerStripHtml(g, id)}
      <button type="button" class="btn btn--primary btn--lg mo-cta" data-mo-primary data-testid="moment-continue">Continue</button>
    </div>`;
  return {
    kind: 'wonder',
    label: `Wonder completed: ${b.name}`,
    html,
    briefMs: 2400,
    onShow: () => {
      if (m.takeStinger('wonder')) stingerWonder();
    },
    bind: (layer, api) => layer.querySelector('[data-testid="moment-continue"]')?.addEventListener('click', () => api.advance()),
  };
}

export function rivalWonderMoment(m: Moments, id: string, city: City): MomentSpec {
  const g = m.game!;
  const b = BUILDINGS.find((x) => x.id === id)!;
  const civ = CIVS[city.civId];
  const known = g.playerCiv.met.includes(city.civId);
  const who = known ? `The ${civ?.name ?? 'rivals'}` : 'A distant people';
  const where = known ? ` in ${city.name}` : '';
  return {
    kind: 'rival-wonder',
    label: `${who} completed ${b.name}`,
    forceBrief: true,
    sheet: true,
    briefMs: 2600,
    html: `
      <div class="mo-notice" style="--civ:${civColor(city.civId)}">
        <span class="mo-notice-art">${wonderSpriteHtml(id, 2)}</span>
        <span class="mo-notice-text">
          <span class="mo-label">A wonder of the world</span>
          <b data-testid="moment-rival-wonder-text">${esc(who)} completed ${esc(b.name)}${esc(where)}.</b>
          <span class="mo-notice-sub">${yearLabel(g.year)} · ${esc(String(b.effect).replace(/^Wonder:\s*/i, ''))}</span>
        </span>
      </div>`,
    onShow: () => {
      if (m.takeStinger('wonder')) stingerWonder();
    },
  };
}

/** PRES-08: a rival we have an embassy with begins a wonder we are building. */
export function rivalStartMoment(m: Moments, rival: City, mine: City): MomentSpec {
  const b = BUILDINGS.find((x) => x.id === rival.production)!;
  const civ = CIVS[rival.civId];
  return {
    kind: 'rival-start',
    label: `The ${civ?.name ?? 'rivals'} have begun ${b.name}`,
    forceBrief: true,
    sheet: true,
    briefMs: 3000,
    html: `
      <div class="mo-notice mo-notice--warn" style="--civ:${civColor(rival.civId)}">
        <span class="mo-notice-art">${wonderSpriteHtml(b.id, 2)}</span>
        <span class="mo-notice-text">
          <span class="mo-label">Word from our embassy</span>
          <b data-testid="moment-rival-start-text">The ${esc(civ?.name ?? 'rivals')} have begun ${esc(b.name)} in ${esc(rival.name)}.</b>
          <span class="mo-notice-sub">${esc(mine.name)} is building it too. Only one city in the world can finish it.</span>
        </span>
      </div>`,
  };
}

/* ------------------------------------------------------------------ */
/* Era change (task 35)                                                */
/* ------------------------------------------------------------------ */

export function eraMoment(m: Moments, era: EraId): MomentSpec {
  const g = m.game!;
  const t = ERA_TITLE[era];
  return {
    kind: 'era',
    label: t.title,
    autoMs: 4200,
    briefMs: 1800,
    html: `
      <div class="mo-era-bg mo-era-bg--${era}" style="background-image:url(./assets/title_splash.png)" aria-hidden="true"></div>
      <div class="mo-era-card">
        <div class="mo-eyebrow mo-in" ${at(200)}>${yearLabel(g.year)} · the ${esc(CIVS[g.config.playerCivId]?.name ?? '')} enter</div>
        <h1 class="mo-era-title mo-track" ${at(400)} data-testid="moment-era-title">${esc(t.title)}</h1>
        <div class="mo-era-rule mo-in" ${at(900)} aria-hidden="true"></div>
        <p class="mo-quote mo-in" ${at(1100)}>${esc(t.line)}</p>
      </div>`,
    onShow: () => {
      // PRES-18: swap to the new era's bed (antiquity samples, then synthesised medieval,
      // industrial and modern beds; see src/game/sound.ts). No-op if already playing.
      try {
        playEraBed(g.playerInWar(), era);
      } catch {
        /* audio is optional */
      }
    },
  };
}

/* ------------------------------------------------------------------ */
/* Palace reward (task 34, PRES-03/04)                                  */
/* ------------------------------------------------------------------ */

export function palaceMoment(m: Moments, reasons: string[]): MomentSpec {
  const g = m.game!;
  const p = ensurePresentation(g);
  const lead = reasons[reasons.length - 1] ?? 'Your people wish to honour you.';
  return {
    kind: 'palace',
    label: 'The people honour you: improve your palace',
    blocking: true,
    // TECH-DISCOVERY-NO-NOTICE (palace): its chooser rose in over ~1s, so the card read blank.
    startFinal: true,
    keepOnSkipAll: false,
    briefMs: 0,
    html: `
      <div class="mo-palace-bg" aria-hidden="true"></div>
      <section class="mo-card mo-palace-card s-parch" data-mo-interactive>
        <div class="mo-eyebrow mo-eyebrow--ink mo-in" ${at(150)}>The people honour you</div>
        <h1 class="mo-title mo-in" ${at(250)}>Improve your palace</h1>
        <p class="mo-lead mo-in" ${at(350)}>${esc(lead)} ${p.palace.points > 1 ? `You have ${p.palace.points} improvements to place.` : 'Choose where the builders begin.'}</p>
        <div class="mo-in" ${at(450)}>${palaceChooserHtml(g, { moment: true, app: m.app })}</div>
      </section>`,
    bind: (layer, api) =>
      bindPalaceChooser(m.app, layer, {
        // Show the finished work for a beat before moving on.
        onDone: () => {
          const hall = layer.querySelector('.pl-hall') as HTMLElement | null;
          const k = Number(hall?.style.getPropertyValue('--k')) || 2;
          const wrap = layer.querySelector('.pl-hall-wrap') as HTMLElement | null;
          if (wrap) wrap.innerHTML = palaceHallHtml(ensurePresentation(g).palace.tiers, k);
          wrap?.querySelector('.pl-hall')?.classList.add('is-built');
          layer.querySelectorAll<HTMLButtonElement>('.pl-area, [data-testid="palace-later"]').forEach((b) => (b.disabled = true));
          const build = layer.querySelector('[data-testid="palace-build"]') as HTMLButtonElement | null;
          if (build) {
            build.disabled = true;
            build.textContent = 'The builders are at work';
          }
          window.setTimeout(() => api.advance(), reduceMotion() ? 500 : 1200);
        },
        onLater: () => api.advance(),
      }),
  };
}

/* ------------------------------------------------------------------ */
/* Historians (ADV-11)                                                 */
/* ------------------------------------------------------------------ */

export function historiansHtml(game: Game, rep = historiansReport(game)): string {
  const topic = HISTORY_TOPICS[rep.metric];
  const max = Math.max(1, ...rep.rows.filter((r) => !r.hidden).map((r) => r.value));
  return `
    <div class="mo-eyebrow mo-eyebrow--ink">The historians' report · ${yearLabel(rep.year)}</div>
    <h1 class="mo-title">${esc(topic.title)}</h1>
    <p class="mo-lead">The learned men and women of the world have ranked its peoples, ${esc(topic.line)}.</p>
    <ol class="mo-hist" data-testid="historians-list">
      ${rep.rows
        .map(
          (r, i) => `<li class="mo-hist-row${r.isPlayer ? ' is-player' : ''}" style="--civ:${r.known ? CIVS[r.civId]?.color ?? '#888' : '#9a8a70'};--w:${r.hidden ? 0 : Math.max(4, Math.min(100, Math.round((r.value / max) * 100)))}%;--d:${300 + i * 90}ms">
            <span class="mo-hist-rank">${i + 1}</span>
            <span class="mo-hist-name">${r.known ? esc(r.name) : 'An unknown people'}${r.isPlayer ? ' <em>(you)</em>' : ''}</span>
            <span class="mo-hist-bar" aria-hidden="true"><i></i></span>
            ${r.hidden ? `<span class="mo-hist-val is-hidden" data-testid="hist-val-${r.civId}" title="Establish an embassy to see their figures">Unknown</span>` : `<span class="mo-hist-val" data-testid="hist-val-${r.civId}">${r.value.toLocaleString()} ${esc(topic.unit)}</span>`}
          </li>`
        )
        .join('')}
    </ol>`;
}

export function historiansMoment(m: Moments): MomentSpec {
  const g = m.game!;
  markHistoriansShown(g);
  return {
    kind: 'historians',
    label: "The historians' report",
    briefMs: 0,
    html: `
      <section class="mo-card mo-hist-card s-parch" data-mo-interactive>
        ${historiansHtml(g)}
        <div class="mo-actions"><button type="button" class="btn btn--primary btn--lg mo-cta" data-mo-primary data-testid="moment-continue">Continue</button></div>
      </section>`,
    bind: (layer, api) => layer.querySelector('[data-testid="moment-continue"]')?.addEventListener('click', () => api.advance()),
  };
}

/* ------------------------------------------------------------------ */
/* Intro (PRES-01)                                                     */
/* ------------------------------------------------------------------ */

export function introMoment(m: Moments, game: Game): MomentSpec {
  const pid = game.config.playerCivId;
  const civ = CIVS[pid];
  const leader = game.leaderOf(pid);
  const reduced = reduceMotion();
  return {
    kind: 'intro',
    label: `The ${civ?.name ?? ''} begin`,
    briefMs: 2600,
    html: `
      <div class="mo-intro-bg${reduced ? '' : ' is-drift'}" style="background-image:url(./assets/title_splash.png)" aria-hidden="true"></div>
      <div class="mo-intro-scrim" aria-hidden="true"></div>
      <div class="mo-intro">
        <div class="mo-eyebrow mo-in" ${at(300)}>${yearLabel(game.year)}</div>
        <p class="mo-intro-line mo-in" ${at(900)}>The world is young. Across its unmapped lands, small bands of people follow the rivers and the herds.</p>
        <p class="mo-intro-line mo-in" ${at(2200)}>One of them will build a civilization to stand the test of time.</p>
        <h1 class="mo-intro-civ mo-track" ${at(3400)} data-testid="moment-intro-civ">The ${esc(civ?.name ?? '')}</h1>
        <p class="mo-intro-leader mo-in" ${at(4100)}>led by ${esc(leader)}</p>
        <button type="button" class="btn btn--primary btn--lg mo-cta mo-in" ${at(4600)} data-mo-primary data-testid="moment-begin">Begin</button>
      </div>`,
    bind: (layer, api) => layer.querySelector('[data-testid="moment-begin"]')?.addEventListener('click', () => {
      sfxUiConfirm();
      api.advance();
    }),
  };
}
