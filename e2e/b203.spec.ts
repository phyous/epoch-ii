import { test, expect } from '@playwright/test';
import { tiny, type W } from './b176-helpers';

/** b203: diplomacy Cease-fire wording with no treaty; Senate named with The Republic. */
async function meet(page: import('@playwright/test').Page, setup: 'none' | 'war', gov: string) {
  await page.setViewportSize({ width: 1280, height: 800 });
  await tiny(page);
  const id = await page.evaluate(([setup, gov]) => {
    const g = (window as unknown as W).__epochGame; const p = g.config.playerCivId; const me = g.civs[p];
    const ai = g.civs.find((c: any) => c.id !== p && c.alive && !c.isBarbarian && c.inGame);
    if (!me.met.includes(ai.id)) me.met.push(ai.id);
    if (!ai.met.includes(p)) ai.met.push(p);
    ai.government = gov; ai.anarchyTurns = 0;
    me.atWar = me.atWar.filter((x: number) => x !== ai.id); ai.atWar = ai.atWar.filter((x: number) => x !== p);
    if (setup === 'war') { me.atWar.push(ai.id); ai.atWar.push(p); }
    (window as unknown as W).__epochApp.updateHUD();
    return ai.id as number;
  }, [setup, gov]);
  await page.evaluate(() => (window as unknown as W).__epochApp.showDiplo());
  await page.getByTestId(`diplo-meet-${id}`).click();
  await expect(page.getByTestId('diplo-meeting')).toBeVisible();
}

test('CEASEFIRE-GREYED-AT-WAR: with no treaty, Cease-fire says why (not at war) and points at peace', async ({ page }) => {
  await meet(page, 'none', 'monarchy');
  await expect(page.getByTestId('dm-treaty')).toHaveText('No treaty');
  const cf = page.getByTestId('dm-ceasefire');
  await expect(cf).toBeDisabled();
  await expect(page.getByTestId('diplo-meeting')).toContainText('Not at war: no treaty stands, so propose peace');
  await expect(page.getByTestId('dm-peace')).toBeEnabled();
});

test('CEASEFIRE-GREYED-AT-WAR: at war, Cease-fire is offered', async ({ page }) => {
  await meet(page, 'war', 'monarchy');
  await expect(page.getByTestId('dm-treaty')).toHaveText('At war');
  await expect(page.getByTestId('dm-ceasefire')).toBeEnabled();
});

test('DIPLO-GOV-SENATE: a Senate government reads "Senate (The Republic)" in the meeting', async ({ page }) => {
  await meet(page, 'none', 'senate');
  await expect(page.getByTestId('dm-government')).toHaveText('Senate (The Republic)');
});
