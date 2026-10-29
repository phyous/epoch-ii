import { test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { loadExport } from './b204-helpers';
test('dbg', async ({ page }) => {
  test.setTimeout(120000);
  await loadExport(page, readFileSync(new URL('./fixtures/qa192-b183-t715.export.json.gz', import.meta.url)), 715);
  await page.evaluate(() => { (window as any).__toasts = []; const a=(window as any).__epochApp; const o=a.showToast.bind(a); a.showToast=(m:string,...r:any[])=>{(window as any).__toasts.push(m); return o(m,...r);}; });
  // buy in Antium
  await page.evaluate(() => { const a=(window as any).__epochApp; const g=a.game; const c=g.cities.find((x:any)=>x.name==='Antium'); a.showToast(g.hurryProduction(c.id)); });
  for (let i = 0; i < 4; i++) {
    const t0 = await page.evaluate(() => { const a=(window as any).__epochApp; a.hideOverlay?.(); (window as any).__toasts=[]; a.doEndTurnNow(); return a.game.turn; });
    for (let k = 0; k < 60 && (await page.evaluate(() => (window as any).__epochGame.turn)) <= t0; k++) { await page.evaluate(() => { const b = document.querySelector('[data-testid="overlay"]:not(.hidden) [data-prod-id], [data-testid="overlay"]:not(.hidden) .prod-item') as HTMLElement | null; if (b) b.click(); else (window as any).__epochApp.hideOverlay?.(); }); await page.waitForTimeout(250); }
    await page.waitForTimeout(1200);
    const r = await page.evaluate(() => ({ rep: [...document.querySelectorAll('[data-testid="turn-report"] .turn-report-text')].map((e:any)=>e.textContent), notif: [...document.querySelectorAll('[data-testid="notif"] .notif-text')].map((e:any)=>e.textContent), toasts: (window as any).__toasts }));
    console.log('T', t0 + 1, JSON.stringify(r, null, 1));
  }
});
