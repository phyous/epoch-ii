import { test, expect, type Page } from '@playwright/test';
import { Game } from '../src/game/game';
import { aiSpyAct } from '../src/game/aiSpy';
import { landingNotice } from '../src/game/aiNaval';
import { meet, declareWar, makePeace, formAlliance, giftGold, makeCeasefire } from '../src/game/diplomacy';
import { aOrAn } from '../src/game/plural';
import { cycleSpecialist } from '../src/game/economy';
import { resolveCombat } from '../src/game/combat';

/**
 * QA on 41f7a6f (combat text pass):
 *  - ARTICLE-A-AN-VOWEL-ADJ: "A English landing party…", "A Aztec Agent stole…", and the
 *    first-contact line without "the" ("Montezuma of Aztecs meets Shaka of Zulus.").
 *  - COMBAT-ATTACK-RESULT-AMBIGUOUS: "Your Archer attacked the English Spearman: defeated."
 *  - LOG-ORDER-POP-LOSS-BEFORE-KILL: "London lost population in the attack" was logged
 *    before the fight that caused it.
 *  - MISSILE-PROMOTED-ON-SUICIDE: a winning Cruise Missile rolled for promotion.
 */
type W = Window & { __epochGame: any; __epochApp: any };

/** Headless game on the tiny scenario (barbarians off), the given civ playing. */
function headless(playerCivId = 0): { g: Game; p: number; e: number } {
  const g = new Game({ mapSize: 'tiny', difficulty: 'prince', playerCivId, seed: 7, scenario: 'tiny', barbarians: 'off' } as any);
  const p = g.config.playerCivId;
  const e = g.cities.find((c) => c.civId !== p)!.civId;
  return { g, p, e };
}

/** Every round, roll and promotion check comes up `v` (0: attacker wins + promotion fires). */
function pinRng(g: Game, v: number | (() => number)): void {
  (g.rng as any).next = typeof v === 'number' ? () => v : v;
}

/** Clear grassland around (x, y) with no units on it. */
function clearAround(g: Game, x: number, y: number, r = 1): void {
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      const t = g.map.tiles[y + dy]?.[x + dx];
      if (!t) continue;
      t.terrain = 'grassland';
      t.river = false;
      t.improvement = null;
      t.hut = false;
    }
  }
  g.units = g.units.filter((u) => Math.abs(u.x - x) > r || Math.abs(u.y - y) > r);
}

async function tiny(page: Page): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
  });
  await page.goto('/?scenario=tiny');
  await expect(page.getByTestId('play-screen')).toBeVisible({ timeout: 30_000 });
}

test.describe('ARTICLE-A-AN-VOWEL-ADJ', () => {
  test('aOrAn: vowel adjectives and unit names take "an"', () => {
    for (const w of ['American', 'Aztec', 'Egyptian', 'English', 'Indian', 'Archer', 'Engineers', 'Armor', 'entertainer', 'Aqueduct'])
      expect(aOrAn(w)).toBe(`an ${w}`);
    for (const w of ['Zulu', 'Roman', 'Greek', 'Warrior', 'Spearman', 'unit', 'taxman', 'scientist', 'Barracks'])
      expect(aOrAn(w)).toBe(`a ${w}`);
    expect(aOrAn('English', true)).toBe('An English');
    expect(aOrAn('Zulu', true)).toBe('A Zulu');
  });

  test('the landing-party and AI spy lines use the right article', () => {
    // 7 English, 4 American, 5 Aztec, 1 Egyptian, 10 Indian; 16 Zulu stays "A".
    expect(landingNotice(7, 'Heliopolis', true)).toBe('An English landing party comes ashore near Heliopolis!');
    expect(landingNotice(10, 'Rome', true)).toBe('An Indian landing party comes ashore near Rome!');
    expect(landingNotice(16, 'Rome', true)).toBe('A Zulu landing party comes ashore near Rome!');
    expect(landingNotice(7, 'Rome', false)).toBe('English troops land near Rome.');

    // English Agents spying on the rival (the rng is pinned for each outcome).
    const { g, p, e } = headless(7);
    expect(p).toBe(7);
    const city = g.cities.find((c) => c.civId === e)!;
    // Something to steal: the rival knows an advance we do not.
    const theirs = g.civs[e]!.techs;
    const mine = g.civs[p]!;
    mine.techs = mine.techs.filter((t) => t !== theirs[theirs.length - 1]);
    const run = (action: 'steal_tech' | 'sabotage', rng: () => number) => {
      const u = g.spawnUnit(p, 'agent', city.x, city.y);
      pinRng(g, rng);
      const mark = g.logEntries.length;
      aiSpyAct(g, u, city, action as any);
      // A stolen advance may log its own follow-ups (rank, era): take the spy line.
      return String(g.logEntries.slice(mark).find((l) => /Agent/.test(l.text))?.text);
    };
    const pass = () => {
      let n = 0;
      return () => (n++ < 2 ? 0.999 : 0);
    };
    expect(run('steal_tech', pass())).toMatch(new RegExp(`^An English Agent stole .+ from ${city.name}!$`));
    expect(run('sabotage', pass())).toBe(`An English Agent sabotaged production in ${city.name}!`);
    expect(run('steal_tech', () => 0)).toBe(`An English Agent was caught in ${city.name}.`);
  });

  test('first contact and the other treaty lines name "the" Aztecs / Zulus', () => {
    const { g } = headless(0);
    const civ = (id: number) => ({ ...g.civs[0]!, id, met: [], atWar: [], alliances: [], ceasefires: [], attitude: {}, gold: 100 }) as any;
    const az = civ(5);
    const zu = civ(16);
    expect(meet(az, zu)).toBe('Montezuma of the Aztecs meets Shaka of the Zulus.');
    expect(makeCeasefire(az, zu)).toBe('The Aztecs and the Zulus are not at war.');
    declareWar(az, zu);
    expect(makeCeasefire(az, zu, 16)).toBe('Cease-fire between the Aztecs and the Zulus (16 turns).');
    declareWar(az, zu);
    expect(makePeace(az, zu)).toBe('The Aztecs and the Zulus make peace.');
    expect(makePeace(az, zu)).toBe('The Aztecs and the Zulus are already at peace.');
    expect(formAlliance(az, zu)).toBe('The Aztecs and the Zulus form an alliance!');
    expect(giftGold(az, zu, 50)).toBe('The Aztecs give 50 gold to the Zulus.');
  });

  test('specialist cycling and building prerequisites say "an entertainer" / "an Aqueduct"-style', () => {
    const { g, p } = headless(0);
    const city = g.cities.find((c) => c.civId === p)!;
    city.size = 6;
    city.specialists = { entertainer: 0, taxman: 0, scientist: 1 } as any;
    expect(cycleSpecialist(city, 'scientist').message).toBe('Now an entertainer.');
    expect(cycleSpecialist(city, 'entertainer').message).toBe('Now a taxman.');
  });
});

test.describe('COMBAT-ATTACK-RESULT-AMBIGUOUS', () => {
  test('every battle-card variant says who was destroyed', async ({ page }) => {
    await tiny(page);
    const texts = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const app = w.__epochApp;
      const p = g.config.playerCivId;
      const foe = g.cities.find((c: any) => c.civId !== p).civId;
      const adj = ['Roman', 'Egyptian', 'Chinese', 'Greek', 'American', 'Aztec', 'Babylonian', 'English', 'French', 'German'][foe] ?? '';
      const b = (o: any) => ({ seq: 1, turn: g.turn, at: { x: 0, y: 0 }, attack: 1, defense: 2, damageToAttacker: 10, damageToDefender: 0, ...o });
      const ours = (o: any) => b({ attackerCivId: p, defenderCivId: foe, attackerName: 'Archer', defenderName: 'Spearman', ...o });
      const theirs = (o: any) => b({ attackerCivId: foe, defenderCivId: p, attackerName: 'Catapult', defenderName: 'Spearman', ...o });
      const battles = [
        ours({ attackerWins: false, attackerDied: true, defenderDied: false }),
        ours({ attackerWins: true, attackerDied: false, defenderDied: true }),
        ours({ attackerWins: true, attackerDied: false, defenderDied: false }),
        theirs({ attackerWins: false, attackerDied: true, defenderDied: false }),
        theirs({ attackerWins: true, attackerDied: false, defenderDied: true }),
      ];
      const out = app.describeTurnDiff({ snap: { units: [], land: new Map() }, battles }, []).map((x: any) => x.text);
      return { out, adj };
    });
    const a = texts.adj;
    expect(texts.out).toEqual([
      expect.stringMatching(new RegExp(`^Your Archer was destroyed attacking the ${a} Spearman (in|near) \\w+\\.$|^Your Archer was destroyed attacking the ${a} Spearman at \\(0,0\\)\\.$`)),
      `Your Archer destroyed the ${a} Spearman.`,
      `Your Archer damaged the ${a} Spearman.`,
      `Your Spearman repelled the ${a} Catapult.`,
      expect.stringMatching(new RegExp(`^Your Spearman was destroyed by the ${a} Catapult( (in|near) \\w+| at \\(0,0\\))\\.$`)),
    ]);
    for (const t of texts.out) expect(t).not.toMatch(/: (defeated|victory)/);
  });

  test('a lost attack reads "Your Archer was destroyed attacking the … Spearman." in report, notification and log', async ({ page }) => {
    await tiny(page);
    const d = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const home = g.cities.find((c: any) => c.civId === p);
      const foe = g.cities.find((c: any) => c.civId !== p).civId;
      if (!g.playerCiv.met.includes(foe)) g.playerCiv.met.push(foe);
      if (!g.civs[foe].met.includes(p)) g.civs[foe].met.push(p);
      if (!g.playerCiv.atWar.includes(foe)) g.playerCiv.atWar.push(foe);
      if (!g.civs[foe].atWar.includes(p)) g.civs[foe].atWar.push(p);
      const x = home.x + 3;
      const y = home.y;
      for (let xx = x - 1; xx <= x; xx++) {
        const t = g.map.tiles[y][xx];
        t.terrain = 'grassland';
        t.river = false;
        t.improvement = null;
        t.hut = false;
        g.units = g.units.filter((u: any) => !(u.x === xx && u.y === y));
      }
      const spear = g.spawnUnit(foe, 'spearman', x, y);
      const archer = g.spawnUnit(p, 'archer', x - 1, y);
      g.refreshVision();
      w.__epochApp.notifs?.clear();
      const next = g.rng.next;
      g.rng.next = () => 0.999; // the defender wins every round
      g.tryMoveOrAttack(archer, x, y);
      g.rng.next = next;
      return { archerAlive: g.units.some((u: any) => u.id === archer.id), spearAlive: g.units.some((u: any) => u.id === spear.id) };
    });
    expect(d).toEqual({ archerAlive: false, spearAlive: true });
    await page.evaluate(() => {
      const a = (window as unknown as W).__epochApp;
      a.hideOverlay();
      a.doEndTurn();
    });
    const re = /Your Archer was destroyed attacking the \w+ Spearman\*? (in|near) \w+\./;
    await expect(page.getByTestId('turn-report')).toContainText(re);
    await expect(page.getByTestId('turn-report')).not.toContainText(/: defeated/);
    const notifs = await page.evaluate(() => (window as unknown as W).__epochApp.notifs.items.map((n: any) => n.text));
    expect(notifs.some((t: string) => re.test(t))).toBe(true);
    // The log keeps the engine's own clear line ("X repelled Y").
    const log = await page.evaluate(() => (window as unknown as W).__epochGame.logEntries.map((e: any) => e.text));
    expect(log.some((t: string) => /\w+ Spearman\*? repelled \w+ Archer (in|near) \w+\./.test(t))).toBe(true);
  });
});

test.describe('LOG-ORDER-POP-LOSS-BEFORE-KILL', () => {
  test('engine: the fight line is logged before the population loss', () => {
    const { g, p, e } = headless(0);
    declareWar(g.civs[p]!, g.civs[e]!);
    const home = g.cities.find((c) => c.civId === p)!;
    const x = home.x + 3;
    const y = home.y;
    clearAround(g, x, y);
    const city = g.spawnCity(e, x, y, 4);
    city.name = 'London';
    g.spawnUnit(e, 'warrior', x, y);
    const armor = g.spawnUnit(p, 'armor', x - 1, y);
    pinRng(g, 0);
    const mark = g.logEntries.length;
    g.tryMoveOrAttack(armor, x, y);
    const lines = g.logEntries.slice(mark).map((l) => l.text);
    const fight = lines.findIndex((t) => /Armor\*? defeated \w+ Warrior/.test(t));
    const pop = lines.findIndex((t) => t === 'London lost population in the attack (size 3).');
    expect(fight).toBeGreaterThanOrEqual(0);
    expect(pop).toBeGreaterThan(fight);
  });

  test('turn report and notifications: the population loss sits right under its battle', async ({ page }) => {
    await tiny(page);
    await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const home = g.cities.find((c: any) => c.civId === p);
      const foe = g.cities.find((c: any) => c.civId !== p).civId;
      if (!g.playerCiv.met.includes(foe)) g.playerCiv.met.push(foe);
      if (!g.civs[foe].met.includes(p)) g.civs[foe].met.push(p);
      if (!g.playerCiv.atWar.includes(foe)) g.playerCiv.atWar.push(foe);
      if (!g.civs[foe].atWar.includes(p)) g.civs[foe].atWar.push(p);
      const x = home.x + 3;
      const y = home.y;
      for (let xx = x - 1; xx <= x; xx++) {
        const t = g.map.tiles[y][xx];
        t.terrain = 'grassland';
        t.river = false;
        t.improvement = null;
        t.hut = false;
        g.units = g.units.filter((u: any) => !(u.x === xx && u.y === y));
      }
      const city = g.spawnCity(foe, x, y, 4);
      city.name = 'London';
      city.buildings = city.buildings.filter((b: string) => b !== 'walls');
      g.spawnUnit(foe, 'warrior', x, y);
      const armor = g.spawnUnit(p, 'armor', x - 1, y);
      g.refreshVision();
      w.__epochApp.notifs?.clear();
      const next = g.rng.next;
      g.rng.next = () => 0;
      g.tryMoveOrAttack(armor, x, y);
      g.rng.next = next;
      w.__epochApp.hideOverlay();
      w.__epochApp.doEndTurn();
    });
    const items = page.locator('[data-testid="turn-report"] .turn-report-text');
    await expect(items.first()).toBeVisible();
    const texts = await items.allTextContents();
    const battle = texts.findIndex((t) => /^Your Armor\*? destroyed the \w+ Warrior(?:; your Armor is now a veteran)?\./.test(t));
    const pop = texts.findIndex((t) => t === 'London lost population in the attack (size 3).');
    expect(battle).toBeGreaterThanOrEqual(0);
    expect(pop).toBe(battle + 1);
    const notifs: string[] = await page.evaluate(() => (window as unknown as W).__epochApp.notifs.items.map((n: any) => n.text));
    const nb = notifs.findIndex((t) => /^Your Armor\*? destroyed the \w+ Warrior(?:; your Armor is now a veteran)?\./.test(t));
    const np = notifs.indexOf('London lost population in the attack (size 3).');
    expect(nb).toBeGreaterThanOrEqual(0);
    expect(np).toBe(nb + 1);
    // Advisors > Log is newest first: the loss reads right above the fight that caused it.
    const log: string[] = await page.evaluate(() => (window as unknown as W).__epochGame.logEntries.map((e: any) => e.text).reverse());
    const lp = log.indexOf('London lost population in the attack (size 3).');
    expect(/Armor\*? defeated \w+ Warrior/.test(log[lp + 1] ?? '')).toBe(true);
  });
});

test.describe('MISSILE-PROMOTED-ON-SUICIDE', () => {
  test('a winning Cruise Missile is spent and never promoted; a Fighter in the same spot is', () => {
    const fight = (typeId: string) => {
      const { g, p, e } = headless(3); // Greeks, as in QA's shot
      declareWar(g.civs[p]!, g.civs[e]!);
      const home = g.cities.find((c) => c.civId === p)!;
      const x = home.x + 3;
      const y = home.y;
      clearAround(g, x, y);
      const target = g.spawnUnit(e, 'warrior', x, y);
      const shooter = g.spawnUnit(p, typeId, x - 1, y);
      pinRng(g, 0); // attacker wins every round, and any promotion roll would succeed
      const mark = g.logEntries.length;
      g.tryMoveOrAttack(shooter, x, y);
      return {
        lines: g.logEntries.slice(mark).map((l) => l.text).filter((t) => /defeated/.test(t)),
        shooter: g.units.find((u) => u.id === shooter.id),
        targetAlive: g.units.some((u) => u.id === target.id),
        fb: g.lastCombatFeedback as any,
      };
    };
    const m = fight('cruise_missile');
    expect(m.targetAlive).toBe(false);
    expect(m.shooter).toBeUndefined();
    expect(m.lines).toHaveLength(1);
    expect(m.lines[0]).toMatch(/^Greek Cruise Missile defeated \w+ Warrior\.$/);
    expect(m.fb.log).not.toMatch(/promoted|veteran|\*/);

    const f = fight('fighter');
    expect(f.targetAlive).toBe(false);
    expect(f.shooter?.veteran).toBe(1);
    // COMBAT-PROMOTED-AMBIGUOUS: the promotion is the winner's, said after the fight.
    expect(f.lines[0]).toMatch(/^Greek veteran Fighter defeated \w+ Warrior; your Fighter is now a veteran\.$/);
  });

  test('resolveCombat: no promotion roll for any missile attacker (Nuclear Missile too)', () => {
    const { g, p, e } = headless(0);
    const home = g.cities.find((c) => c.civId === p)!;
    clearAround(g, home.x + 3, home.y);
    const tile = g.map.tiles[home.y]![home.x + 3]!;
    for (const typeId of ['cruise_missile', 'nuclear_msl']) {
      const a = g.spawnUnit(p, typeId, home.x + 2, home.y);
      const d = g.spawnUnit(e, 'warrior', home.x + 3, home.y);
      let rolls = 0;
      pinRng(g, () => {
        rolls++;
        return 0;
      });
      const r = resolveCombat(a, d, tile, undefined, g.rng);
      expect(r.attackerWins).toBe(true);
      expect(r.veteranGained).toBe(false);
      expect(a.veteran).toBe(0);
      expect(r.log).not.toMatch(/promoted|veteran|\*/);
      expect(rolls).toBeGreaterThan(0);
    }
  });
});
