import { test, expect } from '@playwright/test';
import { readFileSync } from 'fs';
import { type W } from './b176-helpers';
import { loadExport } from './b204-helpers';

/** b212 DISBAND-SINGLE-CLICK: one click on the armed Confirm disbands, however it is sent. */

const QA = () => readFileSync('e2e/fixtures/qa176-end.export.json.gz');
const alive = (page: any, id: number) => page.evaluate((i: number) => ((window as unknown as W).__epochGame as any).units.some((u: any) => u.id === i), id);

async function arm(page: any, width: number, wait = 600) {
  await loadExport(page, QA(), 525);
  await page.setViewportSize({ width, height: 844 });
  await page.keyboard.press('Escape');
  const id = await page.evaluate(() => {
    const a = (window as unknown as W).__epochApp as any;
    a.hideOverlay?.();
    const g = a.game;
    const athens = g.cities.find((c: any) => c.name === 'Athens') ?? g.cities.find((c: any) => c.civId === g.config.playerCivId);
    const u = g.units.find((x: any) => x.civId === g.config.playerCivId && x.typeId === 'warrior' && x.x === athens.x && x.y === athens.y)
      ?? g.units.find((x: any) => x.civId === g.config.playerCivId && x.typeId !== 'settler');
    u.fortified = false; u.orders = null; u.sentry = false;
    g.selectedUnitId = u.id;
    a.updateHUD();
    return u.id;
  });
  const more = page.locator('[data-testid="btn-sheet-more"]:visible');
  if (await more.count()) await more.first().click();
  const btn = page.locator('[data-action="disband"]:visible').first();
  await btn.click();
  await expect(btn).toContainText('Confirm');
  await page.waitForTimeout(wait);
  return { id, btn };
}

for (const width of [1280, 390]) {
  test(`DISBAND-SINGLE-CLICK ${width}: page.mouse.click on Confirm disbands`, async ({ page }) => {
    const { id, btn } = await arm(page, width);
    const b = (await btn.boundingBox())!;
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    await page.waitForTimeout(300);
    expect(await alive(page, id)).toBe(false);
  });
  test(`DISBAND-SINGLE-CLICK ${width}: move then down/up with no delay disbands`, async ({ page }) => {
    const { id, btn } = await arm(page, width);
    const b = (await btn.boundingBox())!;
    await page.mouse.move(b.x + 3, b.y + 3);
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 4 });
    await page.mouse.down();
    await page.mouse.up();
    await page.waitForTimeout(300);
    expect(await alive(page, id)).toBe(false);
  });
  test(`DISBAND-SINGLE-CLICK ${width}: synthetic mousedown/mouseup/click (no pointer events) disbands`, async ({ page }) => {
    const { id, btn } = await arm(page, width);
    const b = (await btn.boundingBox())!;
    await page.evaluate(({ x, y }) => {
      const el = document.elementFromPoint(x, y)!;
      const o = { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, view: window };
      el.dispatchEvent(new MouseEvent('mousemove', o));
      el.dispatchEvent(new MouseEvent('mousedown', { ...o, buttons: 1 }));
      el.dispatchEvent(new MouseEvent('mouseup', o));
      el.dispatchEvent(new MouseEvent('click', { ...o, detail: 1 }));
    }, { x: b.x + b.width / 2, y: b.y + b.height / 2 });
    await page.waitForTimeout(300);
    expect(await alive(page, id)).toBe(false);
  });
}

test('DISBAND-SINGLE-CLICK: a click just after the arm lapsed and re-armed is not eaten; the next click disbands', async ({ page }) => {
  const { id, btn } = await arm(page, 1280);
  await page.evaluate(() => { const a = (window as unknown as W).__epochApp as any; a.expireDisbandArm(); });
  await btn.click(); // re-arms
  await expect(btn).toContainText('Confirm');
  expect(await alive(page, id)).toBe(true);
  await page.waitForTimeout(150);
  const b = (await btn.boundingBox())!;
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
  await page.waitForTimeout(300);
  expect(await alive(page, id)).toBe(false);
});

for (const wait of [50, 250, 900]) {
  test(`DISBAND-SINGLE-CLICK: a held click ${wait} ms after arming disbands`, async ({ page }) => {
    const { id, btn } = await arm(page, 1280, wait);
    const b = (await btn.boundingBox())!;
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(120);
    await page.mouse.up();
    await page.waitForTimeout(300);
    expect(await alive(page, id)).toBe(false);
  });
}

test('DEBUG-POINTER: ?debugPointer=1 records pointer events with the Disband arm state', async ({ page }) => {
  await page.goto('/?debugPointer=1');
  await page.waitForFunction(() => !!(window as unknown as { __pointerLog?: string[] }).__pointerLog);
  await page.mouse.click(10, 10);
  const log = await page.evaluate(() => (window as unknown as { __pointerLog?: string[] }).__pointerLog ?? null);
  expect(log).not.toBeNull();
  expect(log!.some((l) => / pointerdown .*armedId=/.test(l))).toBe(true);
  expect(log!.some((l) => / click /.test(l))).toBe(true);
});
