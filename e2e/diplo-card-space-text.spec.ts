import { test, expect, type Page } from '@playwright/test';

/**
 * DIPLO-CARD-PEACE-CEASEFIRE-SILENT (QA): the Diplomacy overview's Peace / Cease-fire buttons
 * answered with a toast hidden under the window, so a refusal looked like nothing happened
 * (while it still soured the mood). They now go through the Audience's own proposal path and
 * open the Audience on the leader's reply.
 * SPACE-RACE-TEXT-NITS (QA): the Space Race panel said "arrives in 14 turns" beside a
 * "14 yrs" flight time (flight time is in turns), and "The Romans spaceship was lost…".
 */
type W = Window & { __epochGame: any; __epochApp: any };

async function boot(page: Page): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true }));
    localStorage.setItem('epoch-ii-coach-dismissed', '1');
    localStorage.setItem('epoch-ii-tips', JSON.stringify({ off: true }));
    localStorage.setItem('epoch-ii-lp-hint', '9');
  });
  await page.goto('/?scenario=tiny');
  await page.getByTestId('play-screen').waitFor({ timeout: 30_000 });
}

/** A met rival we have just declared war on; returns its id. */
async function stageWar(page: Page, longWar = false): Promise<number> {
  return page.evaluate((longWar) => {
    const w = window as unknown as W;
    const g = w.__epochGame;
    const p = g.config.playerCivId;
    const ai = g.civs.find((c: any) => c.id !== p && c.alive && !c.isBarbarian);
    if (!g.playerCiv.met.includes(ai.id)) g.playerCiv.met.push(ai.id);
    if (!ai.met.includes(p)) ai.met.push(p);
    g.pendingDiplomacy = [];
    g.playerDiplo(ai.id, 'war');
    if (longWar) {
      // A long, stale war with a friendly rival: they want out.
      const key = p < ai.id ? `${p}-${ai.id}` : `${ai.id}-${p}`;
      g.diplo.warSince[key] = g.turn - 200;
      if (g.diplo.lastGain) for (const k of Object.keys(g.diplo.lastGain)) delete g.diplo.lastGain[k];
      ai.attitudes[p] = 100;
    }
    w.__epochApp.showDiplo();
    return ai.id;
  }, longWar);
}

const rawAttitude = (page: Page, id: number) =>
  page.evaluate((id) => {
    const g = (window as unknown as W).__epochGame;
    return g.civs[id].attitudes[g.config.playerCivId] as number;
  }, id);

async function back(page: Page) {
  await page.getByTestId('dm-back').click();
  await expect(page.getByTestId('diplo-meeting')).toHaveCount(0);
}

test.describe('DIPLO-CARD-PEACE-CEASEFIRE-SILENT', () => {
  test('card Cease-fire / Peace at war: the Audience shows the refusal; once patience is spent, a click still answers and costs nothing', async ({ page }) => {
    await boot(page);
    const id = await stageWar(page);
    const speech = page.getByTestId('dm-speech');

    let before = await rawAttitude(page, id);
    await page.getByTestId(`diplo-cease-${id}`).click();
    await expect(page.getByTestId('diplo-meeting')).toBeVisible();
    // CEASEFIRE-AUTO-PROPOSE: the card opens the Audience with the offer picked; nothing
    // is proposed (no patience, no mood) until Propose.
    await expect(page.getByTestId('dm-primary')).toHaveText('Propose cease-fire');
    expect(await rawAttitude(page, id)).toBe(before);
    await page.getByTestId('dm-primary').click();
    await expect(speech).toContainText('The war has only just begun');
    await expect(speech).toContainText('Refused');
    await expect(page.getByTestId('dm-treaty')).toHaveText('At war');
    await expect(page.getByTestId('dm-patience')).toHaveText('2 of 3 proposals');
    // Exactly one mood effect per click.
    expect(await rawAttitude(page, id)).toBe(before - 1);

    await back(page);
    before = await rawAttitude(page, id);
    // DIPLO-DUPLICATE-CEASEFIRE: at war there is no Peace button (a cease-fire comes first,
    // Civ II); the audience's own Peace pick still offers the cease-fire instead.
    await expect(page.getByTestId(`diplo-peace-${id}`)).toBeHidden();
    await page.getByTestId(`diplo-cease-${id}`).click();
    await expect(page.getByTestId('dm-primary')).toHaveText('Propose cease-fire');
    expect(await rawAttitude(page, id)).toBe(before);
    await page.getByTestId('dm-primary').click();
    await expect(speech).toContainText('Refused');
    await expect(page.getByTestId('dm-patience')).toHaveText('1 of 3 proposals');
    expect(await rawAttitude(page, id)).toBe(before - 1);

    await back(page);
    await page.getByTestId(`diplo-cease-${id}`).click();
    await page.getByTestId('dm-primary').click();
    await expect(page.getByTestId('dm-patience')).toHaveText('Exhausted');

    // Patience exhausted: the card button still gives an answer, with no further penalty.
    for (const kind of ['cease', 'cease']) {
      await back(page);
      before = await rawAttitude(page, id);
      await page.getByTestId(`diplo-${kind}-${id}`).click();
      await expect(page.getByTestId('diplo-meeting')).toBeVisible();
      await page.getByTestId('dm-primary').click();
      await expect(speech).toContainText('Our patience is exhausted');
      await expect(speech).toContainText('Refused');
      await expect(page.getByTestId('dm-treaty')).toHaveText('At war');
      expect(await rawAttitude(page, id)).toBe(before);
    }
  });

  test('card Cease-fire accepted: the Audience shows the agreement and the new treaty', async ({ page }) => {
    await boot(page);
    const id = await stageWar(page, true);
    await page.getByTestId(`diplo-cease-${id}`).click();
    await expect(page.getByTestId('diplo-meeting')).toBeVisible();
    await page.getByTestId('dm-primary').click();
    await expect(page.getByTestId('dm-speech')).toContainText('Agreed');
    await expect(page.getByTestId('dm-treaty')).toHaveText('Cease-fire');
    const atWar = await page.evaluate((id) => (window as unknown as W).__epochGame.playerCiv.atWar.includes(id), id);
    expect(atWar).toBe(false);
    // Back on the overview the card reads the new status too.
    await back(page);
    await expect(page.getByTestId(`diplo-cease-${id}`)).toBeHidden();
    // DIPLO-DUPLICATE-CEASEFIRE: in a cease-fire the card offers Peace (one button).
    await expect(page.getByTestId(`diplo-peace-${id}`)).toBeVisible();
  });
});

test.describe('SPACE-RACE-TEXT-NITS', () => {
  test('in flight: the flight-time tile and the arrival line are both in turns and agree', async ({ page }) => {
    await boot(page);
    const r = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const cap = g.cities.find((c: any) => c.civId === p && c.buildings.includes('palace'));
      cap.buildings.push('apollo');
      g.playerCiv.space = { structure: 9, component: 2, module: 3, launchedTurn: null, arrivalTurn: null, successAtLaunch: 0 };
      g.launchSpaceship(p);
      const sp = g.playerCiv.space;
      // A later Fusion Power changes the planned thrust, not the flight already under way.
      g.playerCiv.techs.push('fusion_power');
      w.__epochApp.showSpaceship();
      return { flight: sp.arrivalTurn - sp.launchedTurn, arrival: sp.arrivalTurn, turn: g.turn };
    });
    await expect(page.getByTestId('space-modal')).toBeVisible();
    await expect(page.getByTestId('ss-flight')).toHaveText(`${r.flight} turns`);
    await expect(page.getByTestId('ss-eta')).toHaveText(String(r.arrival - r.turn));
    await expect(page.getByTestId('space-modal')).toContainText(`(turn ${r.arrival})`);
    await expect(page.getByTestId('space-modal')).not.toContainText(/\byrs\b/);
  });

  test('a ship lost with its capital: "The Roman spaceship", not "The Romans spaceship"', async ({ page }) => {
    await boot(page);
    const r = await page.evaluate(() => {
      const w = window as unknown as W;
      const g = w.__epochGame;
      const p = g.config.playerCivId;
      const cap = g.cities.find((c: any) => c.civId === p && c.buildings.includes('palace'));
      g.playerCiv.space = { structure: 9, component: 2, module: 3, launchedTurn: g.turn, arrivalTurn: g.turn + 10, successAtLaunch: 1, launchCityId: cap.id };
      g.loseSpaceshipWithCapital(p, cap);
      return { text: g.logEntries.map((e: any) => e.text as string), cap: cap.name as string };
    });
    const lost = r.text.filter((t) => /spaceship was lost/.test(t));
    expect(lost.at(-1)).toBe(`The Roman spaceship was lost when ${r.cap} fell.`);
    expect(r.text.some((t) => /Romans spaceship/.test(t))).toBe(false);
  });
});
