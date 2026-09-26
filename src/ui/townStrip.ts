/**
 * The town (DIRECTION §10 City, §12 task 21): a Civ II–style illustrated strip that puts
 * each built improvement's sprite on a horizon band. The sky follows the civ's era, coastal
 * cities get a sea on the right (harbours and ports stand in it), and the city's own houses
 * fill the gaps. Hover or tap a building for its effect and upkeep.
 */
import { BUILDINGS } from '../game/types';
import { CIVS } from '../game/types';
import type { City } from '../game/types';
import { civEra } from '../game/presentation';
import { cityFrame, tintedSheetURL, type AssetPack } from './assets';
import { cityBuildingMaintenance } from '../game/economy';

interface TownHost {
  assets: AssetPack;
  buildingIconStyle(id: string, size?: number): string;
  game: { civs: { [k: number]: import('../game/types').CivState } } | null;
}

const SEA_SIDE = new Set(['harbor', 'port', 'offshore_platform', 'lighthouse', 'colossus', 'magellan', 'coastal_defense']);
const esc = (s: string) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

/** Houses between buildings: the city's own sprite tier, tinted to its civ. */
function houseStyle(host: TownHost, city: City, walled = false): string {
  const cm = host.assets.cityMeta;
  const cf = cityFrame(cm, city.size, walled);
  const url = tintedSheetURL(host.assets.cities, cm.teamKeys, CIVS[city.civId]?.color ?? '#888888', './assets/cities.png');
  const k = 2;
  return `width:${cm.frameW * k}px;height:${cm.frameH * k}px;background-image:url(${url});background-repeat:no-repeat;background-position:-${cf.sx * k}px -${cf.sy * k}px;background-size:${cm.variants.length * cm.frameW * k}px ${cm.tiers * cm.frameH * k}px;image-rendering:pixelated;`;
}

export function townStripHtml(host: TownHost, city: City, coastal: boolean, civ: import('../game/types').CivState): string {
  const era = civEra(civ);
  const ids = [...new Set(Array.isArray(city.buildings) ? city.buildings : [])];
  const land: string[] = [];
  const sea: string[] = [];
  for (const id of ids) {
    if (coastal && SEA_SIDE.has(id)) sea.push(id);
    else land.push(id);
  }
  const item = (id: string, i: number): string => {
    const b = BUILDINGS.find((x) => x.id === id);
    const name = b?.name ?? id;
    const effect = (b?.effect ?? '').replace(/^Wonder:\s*/, '');
    const maint = b?.maintenance ?? 0;
    const tip = `${name}${effect ? ` · ${effect}` : ''}${b?.wonder ? ' · wonder' : maint > 0 ? ` · upkeep ${maint}` : ' · no upkeep'}`;
    return `<button type="button" class="town-bld${b?.wonder ? ' is-wonder' : ''}" data-town-bld="${esc(id)}" data-testid="town-bld" style="--i:${i}" aria-label="${esc(tip)}" data-tip="${esc(tip)}"><span class="town-bld-art" style="${host.buildingIconStyle(id, 96)}"></span></button>`;
  };
  // Interleave houses so the street reads as a town, not a catalogue.
  const street: string[] = [];
  const houses = Math.max(1, Math.min(6, Math.ceil(city.size / 3)));
  let hi = 0;
  const every = land.length ? Math.max(1, Math.round(land.length / houses)) : 1;
  street.push(`<span class="town-house" aria-hidden="true" style="${houseStyle(host, city)}"></span>`);
  hi++;
  land.forEach((id, i) => {
    street.push(item(id, i));
    if ((i + 1) % every === 0 && hi < houses) {
      street.push(`<span class="town-house" aria-hidden="true" style="${houseStyle(host, city, hi % 2 === 1 && city.buildings.includes('walls'))}"></span>`);
      hi++;
    }
  });
  while (hi < Math.min(houses, 2)) {
    street.push(`<span class="town-house" aria-hidden="true" style="${houseStyle(host, city)}"></span>`);
    hi++;
  }
  const harbour = sea.map((id, i) => item(id, land.length + i)).join('');
  const upkeep = cityBuildingMaintenance(city, false, civ);
  const empty = !ids.length;
  return `<section class="town" data-testid="city-town" data-era="${era}" aria-label="${esc(city.name)}, the town">
    <div class="town-head"><span class="town-eyebrow">${esc(city.name)} · the town</span><span class="town-upkeep">${ids.length ? `${ids.length} built · upkeep ${upkeep} gold` : 'Nothing built yet'}</span></div>
    <div class="town-scene${coastal ? ' is-coastal' : ''}">
      <span class="town-sun" aria-hidden="true"></span>
      <span class="town-hills" aria-hidden="true"></span>
      ${coastal ? '<span class="town-sea" aria-hidden="true"></span>' : ''}
      <div class="town-row">${street.join('')}${coastal ? `<span class="town-quay">${harbour}</span>` : harbour}</div>
      ${empty ? '<p class="town-empty">Only houses so far. Every improvement you build will rise here.</p>' : ''}
      <div class="town-tip" data-testid="town-tip" role="status" hidden></div>
    </div>
  </section>`;
}

/** Hover / tap a building: a small oak tooltip with its effect and upkeep. */
export function bindTownStrip(root: HTMLElement): void {
  const scene = root.querySelector('.town-scene') as HTMLElement | null;
  const tip = root.querySelector('[data-testid="town-tip"]') as HTMLElement | null;
  if (!scene || !tip) return;
  let pinned: HTMLElement | null = null;
  const show = (b: HTMLElement) => {
    tip.textContent = b.dataset.tip ?? '';
    tip.hidden = false;
    const sr = scene.getBoundingClientRect();
    const br = b.getBoundingClientRect();
    const x = br.left - sr.left + br.width / 2;
    tip.style.left = `${Math.max(8, Math.min(sr.width - 8, x))}px`;
    tip.style.top = `${Math.max(4, br.top - sr.top - 6)}px`;
  };
  const hide = () => {
    if (!pinned) tip.hidden = true;
  };
  scene.querySelectorAll<HTMLElement>('.town-bld').forEach((b) => {
    b.addEventListener('pointerenter', () => show(b));
    b.addEventListener('pointerleave', hide);
    b.addEventListener('focus', () => show(b));
    b.addEventListener('blur', hide);
    b.addEventListener('click', () => {
      pinned = pinned === b ? null : b;
      if (pinned) show(b);
      else tip.hidden = true;
    });
  });
}
