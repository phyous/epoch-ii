// Click through the diplomacy list and audience flows against a built dist (no port) and
// fail on any page error. Also writes review captures of states the wave captures miss.
// Usage: node docs/design/tools/diplo-flow.mjs <distDir> [outDir]
//   needs /tmp/epoch-d1-stage-mid.json (stage.mjs).
import { chromium } from 'playwright';
import fs from 'fs';
import { routeDist, BASE } from './route-dist.mjs';

const dist = process.argv[2];
const out = process.argv[3] || '/tmp/diplo-flow';
if (!dist) throw new Error('usage: diplo-flow.mjs <distDir> [outDir]');
fs.mkdirSync(out, { recursive: true });
const storage = JSON.parse(fs.readFileSync('/tmp/epoch-d1-stage-mid.json', 'utf8'));
const browser = await chromium.launch();
const errors = [];
const VPS = [
  { name: 'desktop', width: 1440, height: 900, touch: false },
  { name: 'phone', width: 390, height: 844, touch: true },
];

function check(cond, msg) {
  if (!cond) {
    errors.push(msg);
    console.log('  FAIL', msg);
  }
}

for (const vp of VPS) {
  console.log('==', vp.name);
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 1, hasTouch: vp.touch, isMobile: vp.touch });
  await ctx.addInitScript((s) => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.clear();
      for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v);
      sessionStorage.setItem('seeded', '1');
    }
  }, storage);
  await routeDist(ctx, dist);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`[${vp.name}] pageerror ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') console.log(`  [console] ${m.text()}`); });
  const click = (id) => page.getByTestId(id).click();
  const shot = (n) => page.screenshot({ path: `${out}/${n}-${vp.name}.png` });

  await page.goto(BASE + '/');
  await page.getByTestId('btn-continue').click();
  await page.getByTestId('play-screen').waitFor();
  await page.waitForTimeout(500);
  // Meet every rival; give both sides tradeable techs and gold.
  const rivals = await page.evaluate(() => {
    const g = window.__epochGame;
    const a = window.__epochApp;
    g.pendingPrompts = [];
    try { a.closeOverlayToMap(); } catch {}
    const p = g.config.playerCivId;
    const me = g.civs[p];
    me.gold = 300;
    const ids = [];
    for (const c of g.civs) {
      if (!c || c.id === p || !c.alive || c.isBarbarian || c.inGame === false) continue;
      if (!me.met.includes(c.id)) me.met.push(c.id);
      if (!c.met.includes(p)) c.met.push(p);
      c.gold = Math.max(c.gold, 150);
      ids.push(c.id);
    }
    for (const t of ['alphabet', 'ceremonial_burial', 'pottery', 'writing']) if (!me.techs.includes(t)) me.techs.push(t);
    const r = g.civs[ids[0]];
    // Swap material: drop two of the player's techs that the rival knows (and that nothing
    // the player knows depends on), and give the rival nothing new; so both sides can trade.
    const deps = (id) => me.techs.some((t) => (window.__epochTechs?.[t] ?? []).includes(id));
    for (const t of r.techs.filter((t) => me.techs.includes(t)).slice(-2)) if (!deps(t)) me.techs.splice(me.techs.indexOf(t), 1);
    a.updateHUD();
    return ids;
  });
  console.log('  rivals', rivals.join(','));
  const rival = rivals[0];

  // List
  await page.evaluate(() => window.__epochApp.showDiplo());
  await page.getByTestId('diplo-modal').waitFor();
  await page.waitForTimeout(400);
  await shot('list');
  check((await page.locator('.diplo-row').count()) === rivals.length, 'one card per met rival');
  check((await page.getByTestId(`gift-amt-${rival}`).count()) === 1, 'gift select present');
  await click(`gift-send-${rival}`);
  await page.getByTestId('diplo-modal').waitFor();

  // Medallion click opens the audience
  await page.locator(`[data-medal="${rival}"]`).click();
  await page.getByTestId('diplo-meeting').waitFor();
  await page.waitForTimeout(500);
  await shot('audience');
  check(await page.getByTestId('dm-treaty').isVisible(), 'treaty label visible');
  // Treaties tab: propose the primary
  const primary = page.getByTestId('dm-primary');
  if (await primary.count()) {
    await primary.click();
    await page.getByTestId('diplo-meeting').waitFor();
    check((await page.getByTestId('dm-speech').innerText()).length > 3, 'speech after primary');
  }
  // Envoys tab
  await click('dm-tab-envoys');
  check(await page.getByTestId('dm-embassy').isVisible(), 'embassy row visible in envoys tab');
  if (await page.getByTestId('dm-embassy').isEnabled()) {
    await click('dm-embassy');
    check(/envoy/i.test(await page.getByTestId('dm-speech').innerText()), 'embassy reply mentions envoys');
  }
  check(await page.getByTestId('dm-tab-envoys').getAttribute('aria-selected') === 'true', 'tab survives re-render');
  await shot('audience-envoys');
  await page.evaluate(() => { const sc = document.querySelector('.au-scene'); const b = document.querySelector('.au-body'); if (sc) sc.scrollTop = 99999; if (b) b.scrollTop = 99999; });
  await page.waitForTimeout(150);
  await shot('audience-envoys-bottom');
  await page.getByTestId('dm-gift-amt').selectOption({ index: 0 });
  await click('dm-gift');
  check((await page.getByTestId('dm-speech').innerText()).length > 3, 'gift reply');
  // Knowledge tab
  await click('dm-tab-knowledge');
  if (await page.getByTestId('dm-swap').count()) {
    await page.getByTestId('dm-swap-take').selectOption({ index: 1 }).catch(() => {});
    await page.waitForTimeout(100);
    await shot('audience-knowledge');
    await click('dm-swap');
    check((await page.getByTestId('dm-speech').innerText()).length > 3, 'swap reply');
  } else console.log('  (no swap row)');
  // Tribute (a refusal likely)
  await click('dm-tab-envoys');
  if (await page.getByTestId('dm-tribute').isEnabled()) await click('dm-tribute');
  await shot('audience-reply');
  // Back to list, reopen, war confirm: cancel then declare
  await click('dm-back');
  await page.getByTestId('diplo-modal').waitFor();
  await click(`diplo-meet-${rival}`);
  await page.getByTestId('diplo-meeting').waitFor();
  if (await page.getByTestId('dm-war').isEnabled()) {
    await click('dm-war');
    await page.getByTestId('diplo-war-confirm').waitFor();
    await page.waitForTimeout(300);
    await shot('war-confirm');
    await click('diplo-war-cancel');
    check((await page.getByTestId('diplo-war-confirm').count()) === 0, 'cancel closes confirm');
    check(await page.getByTestId('diplo-meeting').isVisible(), 'audience still open after cancel');
    await click('dm-war');
    await click('diplo-war-yes');
    await page.waitForTimeout(200);
    check(await page.getByTestId('overlay').evaluate((o) => o.classList.contains('hidden')), 'war returns to the map');
    const atWar = await page.evaluate((id) => window.__epochGame.playerCiv.atWar.includes(id), rival);
    console.log('  at war after declare:', atWar);
  }
  // At-war audience, then take leave
  await page.evaluate((id) => window.__epochApp.showDiploMeeting(id), rival);
  await page.getByTestId('diplo-meeting').waitFor();
  await page.waitForTimeout(400);
  await shot('audience-war');
  // Patience exhausted state
  await page.evaluate((id) => {
    const g = window.__epochGame;
    g.diplo.patience = g.diplo.patience || {};
    g.diplo.patience[id] = { refused: 3, since: g.turn };
    window.__epochApp.showDiploMeeting(id);
  }, rivals[1] ?? rival);
  await page.waitForTimeout(300);
  await shot('audience-exhausted');
  await click('dm-close');
  check(await page.getByTestId('overlay').evaluate((o) => o.classList.contains('hidden')), 'take leave closes');
  // List with a war row
  await page.evaluate(() => window.__epochApp.showDiplo());
  await page.waitForTimeout(400);
  await shot('list-war');
  // Esc closes
  await page.keyboard.press('Escape');
  await ctx.close();
}
await browser.close();
if (errors.length) {
  console.log('ERRORS\n' + errors.join('\n'));
  process.exit(1);
}
console.log('ok');
