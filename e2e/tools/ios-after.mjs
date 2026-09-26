import { chromium, devices } from 'playwright';
const out = 'docs/ios-feedback/after';
const d = { ...devices['iPhone 15'] }; delete d.defaultBrowserType; const b = await chromium.launch();
async function fresh() { const ctx = await b.newContext(d); return [ctx, await ctx.newPage()]; }
// 1. New Game bottom
{ const [ctx,p]=await fresh(); await p.goto('http://127.0.0.1:4237/'); await p.waitForTimeout(2000);
  await p.getByTestId('btn-new').tap(); await p.waitForTimeout(900);
  await p.evaluate(()=>{ document.querySelectorAll('*').forEach(e=>{ if(e.scrollHeight>e.clientHeight+4 && /auto|scroll/.test(getComputedStyle(e).overflowY)) e.scrollTop=99999; }); });
  await p.waitForTimeout(400); await p.screenshot({path:`${out}/newgame-bottom.png`});
  const f = await p.getByRole('button',{name:/Start Game/}).boundingBox(); console.log('start btn', JSON.stringify(f), 'vh', await p.evaluate(()=>innerHeight));
  await ctx.close(); }
// 2. Game: disc, world map, city sheet
{ const [ctx,p]=await fresh(); await p.goto('http://127.0.0.1:4237/?scenario=tiny'); await p.waitForTimeout(3500);
  await p.screenshot({path:`${out}/hud.png`});
  const mapBtn = p.locator('[data-testid*="minimap"], button[aria-label*="map" i]').first();
  console.log('map btn', await mapBtn.getAttribute('data-testid'));
  await mapBtn.tap(); await p.waitForTimeout(600); await p.screenshot({path:`${out}/worldmap-open.png`});
  await mapBtn.tap(); await p.waitForTimeout(600); await p.screenshot({path:`${out}/worldmap-closed.png`});
  const scrollTop = await p.evaluate(()=>{ window.scrollBy(0,500); return document.scrollingElement.scrollTop; }); console.log('doc scrollTop after scrollBy', scrollTop);
  const cityId = await p.evaluate(()=>{const g=window.__epochGame; return g.cities.find(c=>c.civId===g.config.playerCivId).id;});
  await p.evaluate((id)=>window.__epochApp.openCityById(id), cityId); await p.waitForTimeout(1200);
  await p.screenshot({path:`${out}/city.png`});
  await ctx.close(); }
await b.close();
