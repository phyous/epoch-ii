/**
 * AI diplomacy beyond war plans: peace talks, AI↔AI deals (tech swaps,
 * alliances, joining allies' wars) and leaders contacting the human player.
 * All randomness via `game.rng`.
 */
import type { CivState } from './types';
import { CIVS, BARBARIAN_CIV_ID } from './types';
import type { Game } from './game';
import {
  areAtWar,
  cancelAlliance,
  canContactPlayer,
  civPower,
  declareWar,
  effectiveAttitude,
  ensureDiplo,
  evaluateProposal,
  executeProposal,
  hasSenate,
  pairKey,
  personalityOf,
  queueDiploEvent,
  recordWarDeclaration,
  reputationOf,
  senateActs,
  senateBlocksWar,
  troopsInTerritory,
  techAskPrice,
  techName,
  techSeenNameA,
  techValue,
  tradeableTechs,
  treatyState,
  tributeAmount,
  turnsAtWar,
  warPressure,
  type Proposal,
  surrenderTerms,
  surrenderTo,
  hasVendetta,
} from './diplomacy';

const civName = (id: number) => CIVS[id]!.name;
/** SENATE-CEASEFIRE-LOG-PLURAL: "the Indian cease-fire", not "the Indians cease-fire". */
const civAdj = (id: number) => CIVS[id]?.adjective ?? CIVS[id]?.name ?? 'foreign';

/**
 * Log an AI↔AI diplomacy line. Game.log's visibility rule shows it only when the
 * human is a party or knows both sides (LOG-LEAKS-UNMET-CIV-EVENTS).
 */
function logIfKnown(game: Game, text: string, a: number, b: number): void {
  game.log(text, 'diplomacy', null, [a, b]);
}

function dealReady(game: Game, key: string, cooldown: number): boolean {
  const d = ensureDiplo(game);
  const last = d.lastDeal[key];
  return last === undefined || game.turn - last >= cooldown;
}

function markDeal(game: Game, key: string): void {
  ensureDiplo(game).lastDeal[key] = game.turn;
}

/** Best one-for-one swap `from` could offer `to`: they get X, we take Y. */
function pickSwap(game: Game, from: CivState, to: CivState): { give: string; take: string } | null {
  const wants = tradeableTechs(to, from); // techs `to` has that `from` wants
  const offers = tradeableTechs(from, to); // techs `from` can give
  if (!wants.length || !offers.length) return null;
  for (const take of wants.slice(0, 3)) {
    const v = techValue(take);
    // Cheapest offer that still looks fair to them.
    const sorted = [...offers].sort((a, b) => techValue(a) - techValue(b) || a.localeCompare(b));
    for (const give of sorted) {
      if (techValue(give) < v * 0.85) continue;
      if (evaluateProposal(game, from.id, to.id, { kind: 'tech-swap', give, take }).accept) return { give, take };
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// War → cease-fire → peace
// ---------------------------------------------------------------------------

/**
 * AI at war with `other` considers ending it. Returns true if the war ended.
 * With the human this only queues an offer (the human decides), except that a
 * Senate/Assembly forces the human to accept a cease-fire.
 */
export function aiConsiderPeace(game: Game, civ: CivState, other: CivState, campaign: boolean): boolean {
  const pid = game.config.playerCivId;
  const since = turnsAtWar(game, civ.id, other.id);
  const pressure = warPressure(game, civ.id, other.id);
  // DIP-26: the Rampart of Ages (Great Wall) and the Council of Nations (United Nations)
  // press the owner's enemies toward peace "within reason".
  const peacemaker = game.hasWonder(other.id, 'great_wall') || game.hasWonder(other.id, 'united_nations');
  if (other.id === pid) {
    if (since < (peacemaker ? 8 : 15) || !canContactPlayer(game, civ.id)) return false;
    // DIP-15: beaten badly, the AI offers surrender terms rather than a bare cease-fire.
    if (beaten(game, civ.id, pid, pressure) && dealReady(game, `sr${civ.id}`, 16) && game.rng.chance(0.5)) {
      markDeal(game, `sr${civ.id}`);
      const terms = surrenderTerms(game, civ, other);
      queueDiploEvent(game, {
        from: civ.id,
        kind: 'offer-surrender',
        gold: terms.gold,
        techs: terms.techs,
        text: `We cannot win this war, ${game.leaderOf(pid)}. Take our gold${terms.techs.length ? ' and our learning' : ''}, and let the killing end.`,
      });
      return false;
    }
    // Once turned down, do not beg every few turns.
    if (!dealReady(game, `cf${civ.id}`, peacemaker ? 10 : 16)) return false;
    if (pressure < (peacemaker ? -15 : 0) && !(since > 40 && game.rng.chance(0.15))) return false;
    if (!game.rng.chance(peacemaker ? 0.6 : 0.35)) return false;
    markDeal(game, `cf${civ.id}`);
    if (senateActs(game, other, 1000 + civ.id)) {
      executeProposal(game, civ.id, pid, { kind: 'ceasefire' });
      ensureDiplo(game).stats.senateForced++;
      const gov = other.government === 'commonwealth' ? 'Assembly' : 'Senate';
      queueDiploEvent(game, {
        from: civ.id,
        kind: 'senate-ceasefire',
        text: `${game.leaderOf(civ.id)} offers a cease-fire. Your ${gov} has accepted it on your behalf; the fighting stops.`,
      });
      game.log(`Your ${gov} accepts the ${civAdj(civ.id)} cease-fire.`, 'diplomacy', undefined, [game.config.playerCivId, civ.id]);
      game.notifyDiplomacyAudio('peace');
      return true;
    }
    queueDiploEvent(game, {
      from: civ.id,
      kind: 'offer-ceasefire',
      text:
        pressure > 20
          ? `Enough blood has been spilled, ${game.leaderOf(pid)}. Let us lay down our arms.`
          : `This war profits neither of us, ${game.leaderOf(pid)}. Will you agree to a cease-fire?`,
    });
    return false;
  }
  if (since < (peacemaker ? 8 : 12)) return false;
  // DIP-15: a badly beaten AI surrenders gold and advances for a cease-fire.
  if (beaten(game, civ.id, other.id, pressure) && dealReady(game, `sr${pairKey(civ.id, other.id)}`, 10) && game.rng.chance(0.35)) {
    markDeal(game, `sr${pairKey(civ.id, other.id)}`);
    const terms = surrenderTerms(game, civ, other);
    // The winner takes the terms unless its armies are still taking cities.
    const gain = ensureDiplo(game).lastGain?.[`${other.id}>${civ.id}`];
    const rolling = gain !== undefined && game.turn - gain <= 20;
    if (!rolling && warPressure(game, other.id, civ.id) + 25 >= 0) {
      logIfKnown(game, surrenderTo(game, civ, other, terms.gold, terms.techs), civ.id, other.id);
      return true;
    }
  }
  if (campaign && pressure < (peacemaker ? 0 : 10)) return false;
  const p = (pressure > 0 ? 0.12 + Math.min(0.2, pressure / 200) : 0.015) * (peacemaker ? 2 : 1);
  if (!game.rng.chance(p)) return false;
  const v = evaluateProposal(game, civ.id, other.id, { kind: 'ceasefire' });
  if (!v.accept) return false;
  const msg = executeProposal(game, civ.id, other.id, { kind: 'ceasefire' });
  logIfKnown(game, msg, civ.id, other.id);
  return true;
}

/** Losing badly: far weaker than the enemy and eager for peace (DIP-15). */
function beaten(game: Game, civId: number, otherId: number, pressure: number): boolean {
  const mine = game.cities.filter((c) => c.civId === civId).length;
  return pressure >= 35 && civPower(game, otherId) >= civPower(game, civId) * 2 && mine >= 1;
}

/** During a cease-fire (or with no treaty), propose lasting peace. */
export function aiConsiderTreaty(game: Game, civ: CivState, other: CivState): void {
  const pid = game.config.playerCivId;
  const st = treatyState(game, civ, other.id);
  if (st !== 'ceasefire' && st !== 'none') return;
  const att = effectiveAttitude(game, civ.id, other.id);
  if (other.id === pid) {
    if (!canContactPlayer(game, civ.id)) return;
    const want = st === 'ceasefire' ? att >= -5 : att >= 25;
    if (!want || !game.rng.chance(st === 'ceasefire' ? 0.3 : 0.05)) return;
    queueDiploEvent(game, {
      from: civ.id,
      kind: 'offer-peace',
      text:
        st === 'ceasefire'
          ? `Our cease-fire holds, ${game.leaderOf(pid)}. Shall we make it a lasting peace?`
          : `Our peoples have much in common, ${game.leaderOf(pid)}. Let us sign a treaty of peace.`,
    });
    return;
  }
  if (!dealReady(game, `p${pairKey(civ.id, other.id)}`, 6)) return;
  const p = st === 'ceasefire' ? 0.25 : att >= 20 ? 0.04 : 0;
  if (!p || !game.rng.chance(p)) return;
  markDeal(game, `p${pairKey(civ.id, other.id)}`);
  if (!evaluateProposal(game, civ.id, other.id, { kind: 'peace' }).accept) return;
  logIfKnown(game, executeProposal(game, civ.id, other.id, { kind: 'peace' }), civ.id, other.id);
}

// ---------------------------------------------------------------------------
// AI ↔ AI
// ---------------------------------------------------------------------------

/**
 * One round of AI↔AI dealings for `civ`: break sour alliances, trade techs,
 * form alliances against common foes / the runaway leader, join allies' wars.
 * Returns a civ id if `civ` joined a war this turn.
 */
export function aiDealWithAIs(game: Game, civ: CivState, canStartWar: boolean): number | null {
  const pid = game.config.playerCivId;
  const d = ensureDiplo(game);
  const pers = personalityOf(civ.id);
  const others = game.civs.filter(
    (o) => o.id !== civ.id && o.alive && !o.isBarbarian && o.inGame !== false && civ.met.includes(o.id)
  );
  // Sour alliances end.
  for (const o of others) {
    if (!civ.alliances.includes(o.id)) continue;
    if (effectiveAttitude(game, civ.id, o.id) < -20) {
      logIfKnown(game, cancelAlliance(civ, o), civ.id, o.id);
      if (o.id === pid) ensureDiplo(game).treaties[pairKey(civ.id, o.id)] = 'peace';
    }
  }
  let dealt = false;
  for (const o of others) {
    if (dealt || o.id === pid) continue;
    const key = pairKey(civ.id, o.id);
    if (areAtWar(civ, o)) continue;
    const att = effectiveAttitude(game, civ.id, o.id);
    // Tech swap (occasional).
    // tune: Civ II AIs swap advances freely with friends (0.06 per 12 turns -> 0.15 per 8).
    if (att >= -5 && dealReady(game, `t${key}`, 8) && game.rng.chance(0.15)) {
      markDeal(game, `t${key}`);
      const swap = pickSwap(game, civ, o);
      if (swap) {
        const msg = executeProposal(game, civ.id, o.id, { kind: 'tech-swap', ...swap });
        logIfKnown(game, msg, civ.id, o.id);
        dealt = true;
        continue;
      }
      // No fair swap: a rich civ may buy knowledge outright.
      const want = tradeableTechs(o, civ)[0];
      if (want) {
        const ask = techAskPrice(game, o.id, civ.id, want);
        if (civ.gold >= ask + 60 + game.turn / 3) {
          const buy: Proposal = { kind: 'buy-tech', take: want, gold: ask };
          if (evaluateProposal(game, civ.id, o.id, buy).accept) {
            logIfKnown(game, executeProposal(game, civ.id, o.id, buy), civ.id, o.id);
            dealt = true;
            continue;
          }
        }
      }
    }
    // Alliance against a common enemy or the runaway leader.
    if (!civ.alliances.includes(o.id) && civ.alliances.length < 2 && dealReady(game, `a${key}`, 10)) {
      const common = civ.atWar.some((e) => e !== BARBARIAN_CIV_ID && o.atWar.includes(e));
      const run = d.runaway;
      const vsLeader = run !== null && run !== civ.id && run !== o.id;
      if ((common || vsLeader) && att >= 10 && game.rng.chance(common ? 0.08 : 0.03)) {
        markDeal(game, `a${key}`);
        if (evaluateProposal(game, civ.id, o.id, { kind: 'alliance' }).accept) {
          logIfKnown(game, executeProposal(game, civ.id, o.id, { kind: 'alliance' }), civ.id, o.id);
          dealt = true;
          continue;
        }
      }
    }
  }
  // Join an ally's war.
  if (!canStartWar) return null;
  for (const allyId of civ.alliances) {
    const ally = game.civs[allyId];
    if (!ally || !ally.alive) continue;
    for (const foeId of ally.atWar) {
      if (foeId === BARBARIAN_CIV_ID || foeId === civ.id) continue;
      const foe = game.civs[foeId];
      if (!foe || !foe.alive || areAtWar(civ, foe) || !civ.met.includes(foeId)) continue;
      if (senateBlocksWar(game, civ, foeId) || civ.alliances.includes(foeId)) continue;
      const st = treatyState(game, civ, foeId);
      if (st === 'peace' && pers.aggression <= 0) continue;
      const att = effectiveAttitude(game, civ.id, foeId);
      if (att > 15) continue;
      const pw = civPower(game, civ.id) + civPower(game, allyId);
      if (pw < civPower(game, foeId) * 1.1) continue;
      if (!game.rng.chance(0.04 * (1 + pers.aggression * 0.5))) continue;
      recordWarDeclaration(game, civ.id, foeId, false);
      declareWar(civ, foe);
      logIfKnown(game, `The ${civName(civ.id)} join their ${civAdj(allyId)} allies against the ${civName(foeId)}!`, civ.id, foeId);
      if (foeId === pid) {
        queueDiploEvent(game, {
          from: civ.id,
          kind: 'declare-war',
          text: `Our alliance with the ${civName(allyId)} binds us, ${game.leaderOf(pid)}. From this day we are at war.`,
        });
        game.notifyDiplomacyAudio('war');
      }
      return foeId;
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// AI → human contact
// ---------------------------------------------------------------------------

/**
 * Maybe contact the human (tribute demand, tech swap, alliance offer).
 * At most one contact per civ every CONTACT_COOLDOWN turns.
 */
export function aiContactHuman(game: Game, civ: CivState, firstWarTurn: number): void {
  const pid = game.config.playerCivId;
  const me = game.civs[pid];
  if (!me || !me.alive || civ.id === pid || !civ.met.includes(pid)) return;
  if (!canContactPlayer(game, civ.id)) return;
  const st = treatyState(game, civ, pid);
  if (st === 'war') return; // peace offers are handled by aiConsiderPeace
  const att = effectiveAttitude(game, civ.id, pid);
  const pers = personalityOf(civ.id);
  const myPw = civPower(game, civ.id);
  const theirPw = civPower(game, pid);
  const rep = reputationOf(game, pid);

  // DIP-14: under a treaty, the AI tells the player to pull troops out of its lands.
  if ((st === 'peace' || st === 'ceasefire') && dealReady(game, `wd${civ.id}`, 20)) {
    const troops = troopsInTerritory(game, pid, civ.id).length;
    if (troops >= 2 && game.rng.chance(0.5)) {
      markDeal(game, `wd${civ.id}`);
      queueDiploEvent(game, {
        from: civ.id,
        kind: 'demand-withdraw',
        text: `${game.leaderOf(pid)}, ${troops} of your soldiers stand in our lands. Withdraw them at once, or our treaty is ended.`,
      });
      return;
    }
  }
  // DIP-11: a friend at war asks the player to join in against its enemy.
  if ((st === 'peace' || st === 'alliance' || att >= 20) && dealReady(game, `rw${civ.id}`, 30)) {
    const foes = civ.atWar.filter((e) => {
      const f = game.civs[e];
      return !!f && f.alive && !f.isBarbarian && e !== pid && me.met.includes(e) && !areAtWar(me, f) && !me.alliances.includes(e);
    });
    if (foes.length && game.rng.chance(st === 'alliance' ? 0.5 : 0.25)) {
      markDeal(game, `rw${civ.id}`);
      const foe = foes[0]!;
      queueDiploEvent(game, {
        from: civ.id,
        kind: 'request-war',
        enemyId: foe,
        text: `The ${civName(foe)} threaten us both, ${game.leaderOf(pid)}. Declare war on them and you will have our friendship.`,
      });
      return;
    }
  }
  // Tribute: a much stronger, unfriendly neighbour leans on the player.
  if (
    st !== 'alliance' &&
    game.turn >= Math.max(40, firstWarTurn - 20) &&
    myPw >= theirPw * 1.8 &&
    (pers.aggression >= 0 || att < -20) &&
    att < 25 &&
    dealReady(game, `trib${civ.id}`, 30) &&
    game.rng.chance(0.12 + pers.aggression * 0.08)
  ) {
    const gold = tributeAmount(game, civ.id, pid);
    if (gold >= 20) {
      markDeal(game, `trib${civ.id}`);
      queueDiploEvent(game, {
        from: civ.id,
        kind: 'demand-tribute',
        gold,
        text:
          pers.aggression > 0
            ? `Our armies are mighty, ${game.leaderOf(pid)}, and yours are few. Pay us ${gold} gold, or face the consequences.`
            : `A gift of ${gold} gold would ease the tension between our peoples, ${game.leaderOf(pid)}.`,
      });
      return;
    }
  }
  // Alliance against a common enemy.
  if (st !== 'alliance' && st !== 'ceasefire' && civ.alliances.length < 2 && rep >= 50 && att >= 10) {
    const foe = civ.atWar.find(
      (e) => e !== BARBARIAN_CIV_ID && me.atWar.includes(e) && game.civs[e]?.alive
    );
    if (foe !== undefined && game.rng.chance(0.25)) {
      queueDiploEvent(game, {
        from: civ.id,
        kind: 'propose-alliance',
        enemyId: foe,
        text: `The ${civName(foe)} threaten us both, ${game.leaderOf(pid)}. Let us stand together as allies.`,
      });
      return;
    }
  }
  // Tech swap.
  if (att >= 0 && dealReady(game, `ht${civ.id}`, 12) && game.rng.chance(0.2)) {
    markDeal(game, `ht${civ.id}`);
    // The AI gives `give` and wants `take`; it must itself find the deal fair.
    const wants = tradeableTechs(me, civ);
    const offers = tradeableTechs(civ, me);
    for (const take of wants.slice(0, 3)) {
      const sorted = [...offers].sort((a, b) => techValue(a) - techValue(b) || a.localeCompare(b));
      const give = sorted.find(
        (g) =>
          techValue(g) >= techValue(take) * 0.8 &&
          evaluateProposal(game, pid, civ.id, { kind: 'tech-swap', give: take, take: g } as Proposal).accept
      );
      if (give) {
        queueDiploEvent(game, {
          from: civ.id,
          kind: 'propose-tech-swap',
          giveTech: give,
          takeTech: take,
          text: `Our scholars would share the secrets of ${techSeenNameA(game, [civ.id], give)}, ${game.leaderOf(pid)}, in exchange for your ${techName(take)}.`,
        });
        return;
      }
    }
  }
}

/** Speech when an AI declares war on the human. */
export function warSpeech(game: Game, civ: CivState, brokeTreaty: boolean): string {
  const pid = game.config.playerCivId;
  const pers = personalityOf(civ.id);
  const run = ensureDiplo(game).runaway;
  if (run === pid) return `Your empire has grown too mighty, ${game.leaderOf(pid)}. The world will not bow to you. Prepare for war!`;
  if (brokeTreaty) return `Treaties are for the weak, ${game.leaderOf(pid)}. Our armies march!`;
  if (pers.aggression > 0) return `Your lands will make a fine addition to our empire, ${game.leaderOf(pid)}. We declare war!`;
  return `You leave us no choice, ${game.leaderOf(pid)}. We declare war.`;
}

// ---------------------------------------------------------------------------
// Meeting greetings (tune: moved from diplomacyUi so checks can read them)
// ---------------------------------------------------------------------------

/**
 * Civ II "nuclear club" talk: a leader with Nuclear Missiles reminds us of it; one
 * without them, facing our arsenal, answers it. Empty when nobody has the bomb.
 */
export function nuclearClause(game: Game, civId: number): string {
  const pid = game.config.playerCivId;
  const has = (id: number) => game.units.some((u) => u.civId === id && u.typeId === 'nuclear_msl');
  if (has(civId)) return ' Do not forget that we, too, hold nuclear weapons.';
  if (has(pid)) return ' Your nuclear arsenal does not frighten us.';
  return '';
}

export function meetingGreeting(game: Game, civId: number): string {
  return baseGreeting(game, civId) + reputationClause(game, civId) + nuclearClause(game, civId);
}

/**
 * DIP-25: leaders comment on the player's word: a vendetta or a broken treaty is
 * remembered, a spotless name is praised.
 */
export function reputationClause(game: Game, civId: number): string {
  const pid = game.config.playerCivId;
  if (hasVendetta(game, civId, pid)) return ' We have not forgotten your treachery, and we never will.';
  const rep = reputationOf(game, pid);
  if (rep < 30) return ' Your word is worthless; the whole world knows it.';
  if (rep < 45) return ' We hear your promises are not always kept.';
  if (rep >= 90) return ' Your honour is spoken of in every court.';
  return '';
}

function baseGreeting(game: Game, civId: number): string {
  const pid = game.config.playerCivId;
  const me = game.leaderOf(pid);
  const st = treatyState(game, game.civs[civId]!, pid);
  const att = effectiveAttitude(game, civId, pid);
  if (st === 'war') return att < -40 ? `What do you want, ${me}? Speak quickly.` : `We are at war, ${me}. Have you come to talk terms?`;
  if (att >= 50) return `Welcome, friend ${me}! Our house is yours.`;
  if (att >= 20) return `Greetings, ${me}. What brings your envoy to our court?`;
  if (att >= -10) return `${me}. We are listening.`;
  if (att >= -40) return `Your envoy is tolerated, ${me}. Be brief.`;
  return `You try our patience, ${me}.`;
}
