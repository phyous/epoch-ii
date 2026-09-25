import { chromium } from 'playwright';
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 3 });
const p = await ctx.newPage();
await p.addInitScript(() => { localStorage.setItem('epoch-ii-coach-dismissed','1'); localStorage.setItem('epoch-ii-tips', JSON.stringify({off:true})); localStorage.setItem('epoch2-audio', JSON.stringify({ musicMuted: true, sfxMuted: true })); });
await p.goto('http://127.0.0.1:4229/?scenario=tiny');
await p.getByTestId('play-screen').waitFor();
await p.evaluate(() => { const w = window; w.__epochApp.startGame({ mapSize: 'small', difficulty: 'prince', playerCivId: 0, seed: 7 }); const g=w.__epochGame; for (let i=0;i<30;i++){const pc=g.config.playerCivId; g.config.playerCivId=-1; g.runAiCiv(pc); g.config.playerCivId=pc; g.endTurn();} });
await p.waitForTimeout(500);
const r = await p.evaluate(async () => {
  const out = [];
  const el = document.querySelector('[data-testid="btn-menu"]');
  for (let i=0;i<5;i++){ out.push(JSON.stringify(el.getBoundingClientRect())); await new Promise(r=>requestAnimationFrame(r)); }
  const anims = document.getAnimations().map(a => (a.effect?.target?.className||'') + ':' + (a.animationName||a.transitionProperty||''));
  return { out, anims: anims.slice(0,10), scrollY: window.scrollY, docH: document.documentElement.scrollHeight };
});
console.log(JSON.stringify(r, null, 1));
await b.close();
