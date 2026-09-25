(globalThis as any).localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
(globalThis as any).Audio = class { play() { return Promise.resolve(); } pause() {} addEventListener() {} cloneNode() { return this; } };
import { Game } from '../src/game/game';
import { runAI } from '../src/game/ai';
import { aiAnswerEvent, pendingEvents, resolveDiploEvent } from '../src/game/diplomacy';
import { wonderCity } from '../src/game/wonders';
import { calcCityYield, civBuildingMaintenance } from '../src/game/economy';
const g = new Game({ mapSize: 'small', difficulty: 'prince', playerCivId: 0, seed: 6, opponents: 3 });
while (!g.victory && g.turn < 600) {
  runAI(g, 0, { forceSeat: true });
  for (const ev of [...pendingEvents(g)]) resolveDiploEvent(g, ev, aiAnswerEvent(g, ev));
  g.endTurn();
  if (g.turn % 20 === 0 && g.year > 1860) {
    const ap = wonderCity(g.cities, 'apollo');
    console.log(g.year, 'apollo', ap ? `${ap.name}/${ap.civId}` : '-', g.civs.filter(c=>c.inGame&&c.alive).map(c=>{const cs=g.cities.filter(x=>x.civId===c.id); const sh=cs.reduce((a,x)=>a+calcCityYield(x,g.map,c,g.capitalDistance(x),g.cities).shields,0); return `${c.id}:r${c.scienceRate}/${c.luxRate} g${c.gold} up${civBuildingMaintenance(g.cities,c.id,c)} t${c.techs.length}${c.techs.includes('space_flight')?'SF':''}${c.techs.includes('plastics')?'P':''}${c.techs.includes('superconductor')?'S':''} c${cs.length} sh${sh} ss${c.space?`${c.space.structure}/${c.space.component}/${c.space.module}`:'-'} [${cs.map(x=>x.production).filter(p=>p&&(p.startsWith('ss_')||p==='apollo')).join(',')}]`}).join(' | '));
  }
}
console.log(g.victory?.type, g.year);
import { BUILDINGS as BB } from '../src/game/types';
for (const civ of g.civs.filter((c) => c.inGame && c.alive)) {
  const cnt: Record<string, number> = {};
  for (const c of g.cities.filter((x) => x.civId === civ.id)) for (const b of c.buildings) { const d = BB.find((x) => x.id === b); if (d && d.maintenance) cnt[b] = (cnt[b] ?? 0) + d.maintenance; }
  const trade = g.cities.filter((x) => x.civId === civ.id).reduce((a, x) => a + calcCityYield(x, g.map, civ, g.capitalDistance(x), g.cities).trade, 0);
  console.log(civ.id, civ.government, 'trade', trade, Object.entries(cnt).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}:${v}`).join(' '));
}
