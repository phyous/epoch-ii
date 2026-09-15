import type { Game } from '../game/game';
import { Game as GameClass } from '../game/game';
import type { Difficulty, MapSize, GovernmentId } from '../game/types';
import { CIVS, UNIT_TYPES, BUILDINGS, TECHS, VETERAN_LABELS } from '../game/types';
import { availableTechs, unlockedUnits, unlockedBuildings } from '../game/tech';
import { hasSave } from '../game/save';
import { relationLabel, attitudeLabel, ensureAttitude } from '../game/diplomacy';
import type { AssetPack } from './assets';
import { MapRenderer } from './renderer';
import { calcCityYield } from '../game/economy';
import { GOVERNMENTS, availableGovernments, getGovernment } from '../game/government';
import { buildAdvisorReports } from '../game/advisors';
import { isCoastal } from '../game/map';

export class App {
  root: HTMLElement;
  assets: AssetPack;
  game: Game | null = null;
  renderer: MapRenderer | null = null;
  screen: 'title' | 'newgame' | 'playing' | 'city' | 'tech' | 'diplomacy' | 'victory' | 'defeat' | 'gov' | 'advisors' =
    'title';
  keys = new Set<string>();
  newGameOpts = {
    mapSize: 'small' as MapSize,
    difficulty: 'warlord' as Difficulty,
    civId: 0,
    opponents: 3,
    seed: Math.floor(Math.random() * 1e9),
  };
  raf = 0;

  constructor(root: HTMLElement, assets: AssetPack) {
    this.root = root;
    this.assets = assets;
    window.addEventListener('keydown', (e) => this.onKeyDown(e));
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
  }

  start(): void {
    const params = new URLSearchParams(location.search);
    const scenario = params.get('scenario');
    if (scenario === 'tiny' || scenario === 'tiny-duel') {
      this.startGame({
        mapSize: 'tiny',
        difficulty: 'chieftain',
        playerCivId: 0,
        seed: 42,
        scenario: 'tiny',
      });
      return;
    }
    this.showTitle();
  }

  showTitle(): void {
    this.screen = 'title';
    this.root.innerHTML = `
      <div class="screen title-screen" data-testid="title-screen">
        <div class="title-bg"></div>
        <div class="civ2-frame title-frame">
          <div class="civ2-titlebar">Epoch II</div>
          <div class="title-frame-body">
            <img class="title-banner" src="./assets/title_banner.png" alt="" />
            <h1 class="game-title">EPOCH II</h1>
            <p class="subtitle">An original homage to classic turn-based empire building</p>
            <div class="title-menu">
              <button data-testid="btn-new" class="menu-btn">New Game</button>
              <button data-testid="btn-continue" class="menu-btn" ${hasSave() ? '' : 'disabled'}>Continue</button>
              <button data-testid="btn-tiny" class="menu-btn secondary">Tiny Duel</button>
            </div>
            <p class="ip-note">Original pixel art &amp; design. Not affiliated with Civilization or MicroProse.</p>
          </div>
        </div>
      </div>`;
    this.root.querySelector('[data-testid="btn-new"]')!.addEventListener('click', () =>
      this.showNewGame()
    );
    this.root.querySelector('[data-testid="btn-continue"]')!.addEventListener('click', () => {
      const g = GameClass.tryLoad();
      if (g) this.attachGame(g);
    });
    this.root.querySelector('[data-testid="btn-tiny"]')!.addEventListener('click', () => {
      this.startGame({
        mapSize: 'tiny',
        difficulty: 'chieftain',
        playerCivId: 0,
        seed: 42,
        scenario: 'tiny',
      });
    });
  }

  showNewGame(): void {
    this.screen = 'newgame';
    const o = this.newGameOpts;
    const civOptions = CIVS.filter((c) => c.id < 4);
    const selected = CIVS[o.civId] ?? civOptions[0]!;
    this.root.innerHTML = `
      <div class="screen newgame-screen" data-testid="newgame-screen">
        <div class="civ2-frame newgame-frame">
          <div class="civ2-titlebar">Select Your Civilization</div>
          <div class="newgame-body">
            <div class="civ-picker">
              <div class="civ-portrait" data-testid="civ-portrait" style="--civ-color:${selected.color}; --civ-dark:${selected.colorDark}">
                <div class="civ-portrait-inner">${selected.name.slice(0, 1)}</div>
                <div class="civ-portrait-label">${selected.leader}</div>
              </div>
              <div class="form-grid">
                <label>Civilization
                  <select data-testid="sel-civ">
                    ${civOptions
                      .map(
                        (c) =>
                          `<option value="${c.id}" ${c.id === o.civId ? 'selected' : ''}>${c.leader} — ${c.name}</option>`
                      )
                      .join('')}
                  </select>
                </label>
                <label>Difficulty
                  <select data-testid="sel-diff">
                    ${(['chieftain', 'warlord', 'prince', 'king'] as Difficulty[])
                      .map(
                        (d) =>
                          `<option value="${d}" ${d === o.difficulty ? 'selected' : ''}>${d}</option>`
                      )
                      .join('')}
                  </select>
                </label>
                <label>Map Size
                  <select data-testid="sel-size">
                    ${(['tiny', 'small', 'medium', 'large'] as MapSize[])
                      .map(
                        (s) =>
                          `<option value="${s}" ${s === o.mapSize ? 'selected' : ''}>${s}</option>`
                      )
                      .join('')}
                  </select>
                </label>
                <label>Opponents
                  <select data-testid="sel-opponents">
                    ${[1, 2, 3]
                      .map(
                        (n) =>
                          `<option value="${n}" ${n === o.opponents ? 'selected' : ''}>${n}</option>`
                      )
                      .join('')}
                  </select>
                </label>
                <label>Seed
                  <input data-testid="input-seed" type="number" value="${o.seed}" />
                </label>
              </div>
            </div>
            <div class="title-menu horizontal-menu">
              <button data-testid="btn-back" class="menu-btn secondary">Cancel</button>
              <button data-testid="btn-start" class="menu-btn">Start Game</button>
            </div>
          </div>
        </div>
      </div>`;
    const portrait = this.root.querySelector('[data-testid="civ-portrait"]') as HTMLElement;
    const civSel = this.root.querySelector('[data-testid="sel-civ"]') as HTMLSelectElement;
    const refreshPortrait = () => {
      const c = CIVS[Number(civSel.value)]!;
      portrait.style.setProperty('--civ-color', c.color);
      portrait.style.setProperty('--civ-dark', c.colorDark);
      portrait.querySelector('.civ-portrait-inner')!.textContent = c.name.slice(0, 1);
      portrait.querySelector('.civ-portrait-label')!.textContent = c.leader;
    };
    civSel.addEventListener('change', refreshPortrait);
    this.root.querySelector('[data-testid="btn-back"]')!.addEventListener('click', () =>
      this.showTitle()
    );
    this.root.querySelector('[data-testid="btn-start"]')!.addEventListener('click', () => {
      const civId = Number(civSel.value);
      const mapSize = (this.root.querySelector('[data-testid="sel-size"]') as HTMLSelectElement)
        .value as MapSize;
      const difficulty = (
        this.root.querySelector('[data-testid="sel-diff"]') as HTMLSelectElement
      ).value as Difficulty;
      const opponents = Number(
        (this.root.querySelector('[data-testid="sel-opponents"]') as HTMLSelectElement).value
      );
      const seed = Number(
        (this.root.querySelector('[data-testid="input-seed"]') as HTMLInputElement).value
      );
      this.newGameOpts = { mapSize, difficulty, civId, opponents, seed };
      this.startGame({ mapSize, difficulty, playerCivId: civId, seed, opponents });
    });
  }

  startGame(config: {
    mapSize: MapSize;
    difficulty: Difficulty;
    playerCivId: number;
    seed: number;
    opponents?: number;
    scenario?: string;
  }): void {
    const game = new GameClass(config);
    this.attachGame(game);
  }

  attachGame(game: Game): void {
    this.game = game;
    (window as unknown as { __epochGame: Game; __epochApp: App }).__epochGame = game;
    (window as unknown as { __epochApp: App }).__epochApp = this;
    const params = new URLSearchParams(location.search);
    if (params.get('autowin') === '1') {
      this.forceScienceVictory();
    }
    this.screen = game.screen === 'victory' || game.screen === 'defeat' ? game.screen : 'playing';
    this.mountPlayUI();
    if (game.screen === 'victory' || game.screen === 'defeat') {
      this.showEndScreen();
    }
    this.loop();
  }

  forceScienceVictory(): void {
    const g = this.game;
    if (!g) return;
    const city = g.cities.find((c) => c.civId === g.config.playerCivId);
    if (city && !city.buildings.includes('apollo')) city.buildings.push('apollo');
    const name = CIVS[g.config.playerCivId]!.name;
    g.victory = {
      type: 'science',
      winnerCivId: g.config.playerCivId,
      message: `${name} completed the Epoch Spire — Science Victory!`,
    };
    g.screen = 'victory';
    g.log(g.victory.message, 'victory');
  }

  mountPlayUI(): void {
    const g = this.game!;
    this.root.innerHTML = `
      <div class="play-root game-shell" data-testid="play-screen">
        <header class="hud-top" data-testid="hud">
          <div class="hud-civ" data-testid="hud-civ"></div>
          <div class="hud-stats">
            <span data-testid="hud-year"></span>
            <span data-testid="hud-gold"></span>
            <span data-testid="hud-science"></span>
            <span data-testid="hud-turn"></span>
          </div>
          <nav class="hud-actions" aria-label="Game menus">
            <button data-testid="btn-tech" title="Research (Game → Science)">Tech</button>
            <button data-testid="btn-diplo" title="Diplomacy">Diplo</button>
            <button data-testid="btn-gov" title="Government">Gov</button>
            <button data-testid="btn-advisors" title="Advisors">Advisors</button>
            <button data-testid="btn-save" title="Save Game">Save</button>
            <button data-testid="btn-endturn" class="end-turn" title="End Turn (Enter)">End Turn</button>
          </nav>
        </header>
        <div class="game-main">
          <div class="map-stage">
            <canvas id="map-canvas" data-testid="map-canvas" width="1280" height="720"></canvas>
          </div>
          <aside class="hud-side" id="hud-side" data-testid="hud-side">
            <div class="side-label">World Map</div>
            <div class="minimap-wrap">
              <canvas id="minimap" data-testid="minimap" width="240" height="160"></canvas>
            </div>
            <div class="side-label">Orders</div>
            <div class="panel unit-panel" data-testid="unit-panel"></div>
          </aside>
        </div>
        <footer class="status-bar" data-testid="status-bar">
          <span class="status-ticker" data-testid="log-panel"></span>
        </footer>
        <div class="overlay hidden" data-testid="overlay"></div>
      </div>`;

    const canvas = this.root.querySelector('#map-canvas') as HTMLCanvasElement;
    this.fitCanvas(canvas);
    this.renderer = new MapRenderer(canvas, this.assets);

    canvas.addEventListener('click', (e) => this.onMapClick(e));
    canvas.addEventListener('mousemove', (e) => this.onMapHover(e));
    canvas.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      const u = g.selectedUnit();
      if (u && u.civId === g.config.playerCivId) g.fortifyUnit(u);
    });
    const onResize = () => this.fitCanvas(canvas);
    window.addEventListener('resize', onResize);
    const stage = canvas.parentElement;
    if (stage && typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => onResize());
      ro.observe(stage);
    }
    // Layout may settle after paint
    requestAnimationFrame(() => this.fitCanvas(canvas));

    this.root.querySelector('[data-testid="btn-endturn"]')!.addEventListener('click', () => {
      g.endTurn();
      this.afterTurn();
    });
    this.root.querySelector('[data-testid="btn-tech"]')!.addEventListener('click', () =>
      this.showTech()
    );
    this.root.querySelector('[data-testid="btn-diplo"]')!.addEventListener('click', () =>
      this.showDiplo()
    );
    this.root.querySelector('[data-testid="btn-gov"]')!.addEventListener('click', () =>
      this.showGov()
    );
    this.root.querySelector('[data-testid="btn-advisors"]')!.addEventListener('click', () =>
      this.showAdvisors()
    );
    this.root.querySelector('[data-testid="btn-save"]')!.addEventListener('click', () => g.save());

    this.updateHUD();
  }

  fitCanvas(canvas: HTMLCanvasElement): void {
    const stage = canvas.parentElement!;
    const w = Math.max(320, stage.clientWidth || 1280);
    const h = Math.max(240, stage.clientHeight || 720);
    canvas.width = w;
    canvas.height = h;
  }

  onMapClick(e: MouseEvent): void {
    const g = this.game;
    const r = this.renderer;
    if (!g || !r || this.screen !== 'playing') return;
    const canvas = r.canvas;
    const rect = canvas.getBoundingClientRect();
    const sx = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const sy = ((e.clientY - rect.top) / rect.height) * canvas.height;
    const tile = r.screenToTile(
      sx,
      sy,
      g.cameraX,
      g.cameraY,
      g.zoom,
      canvas.width / 2,
      canvas.height / 2 + 20
    );
    if (
      tile.x >= 0 &&
      tile.y >= 0 &&
      tile.x < g.map.width &&
      tile.y < g.map.height
    ) {
      g.selectTile(tile.x, tile.y);
      if (g.screen === 'city') this.showCity();
      this.updateHUD();
    }
  }

  onMapHover(e: MouseEvent): void {
    const g = this.game;
    const r = this.renderer;
    if (!g || !r) return;
    const canvas = r.canvas;
    const rect = canvas.getBoundingClientRect();
    const sx = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const sy = ((e.clientY - rect.top) / rect.height) * canvas.height;
    const tile = r.screenToTile(
      sx,
      sy,
      g.cameraX,
      g.cameraY,
      g.zoom,
      canvas.width / 2,
      canvas.height / 2 + 20
    );
    r.hoverX = tile.x;
    r.hoverY = tile.y;
  }

  onKeyDown(e: KeyboardEvent): void {
    const k = e.key.toLowerCase();
    this.keys.add(k);
    const g = this.game;
    if (!g) return;

    if (k === 'enter' && this.screen === 'playing') {
      e.preventDefault();
      g.endTurn();
      this.afterTurn();
      return;
    }
    if (k === 'escape') {
      this.hideOverlay();
      g.screen = 'playing';
      this.screen = 'playing';
      return;
    }
    if (this.screen !== 'playing') return;

    const u = g.selectedUnit();
    if (k === 'b' && u) {
      g.foundCity(u);
      this.updateHUD();
    }
    if (k === 'f' && u) {
      g.fortifyUnit(u);
      this.updateHUD();
    }
    if (k === 'i' && u) {
      g.improveTile(u, 'irrigation');
      this.updateHUD();
    }
    if (k === 'm' && u && e.shiftKey === false && !e.ctrlKey) {
      // mine
      g.improveTile(u, 'mine');
      this.updateHUD();
    }
    if (k === 'r' && u) {
      g.improveTile(u, 'road');
      this.updateHUD();
    }
    if (k === '=' || k === '+') g.zoom = Math.min(2.5, g.zoom + 0.1);
    if (k === '-' || k === '_') g.zoom = Math.max(0.5, g.zoom - 0.1);
    if (k === ' ') {
      // next unit
      const units = g.units.filter(
        (x) => x.civId === g.config.playerCivId && x.movesLeft > 0 && !x.fortified
      );
      if (units.length) {
        const idx = units.findIndex((x) => x.id === g.selectedUnitId);
        g.selectedUnitId = units[(idx + 1) % units.length]!.id;
        const nu = g.selectedUnit()!;
        g.cameraX = nu.x;
        g.cameraY = nu.y;
        this.updateHUD();
      }
    }
  }

  afterTurn(): void {
    const g = this.game!;
    if (g.screen === 'victory' || g.screen === 'defeat') {
      this.showEndScreen();
    }
    this.updateHUD();
  }

  loop = (): void => {
    const g = this.game;
    if (g && this.renderer && (this.screen === 'playing' || this.screen === 'city')) {
      // pan
      const speed = 0.25 / g.zoom;
      if (this.keys.has('w') || this.keys.has('arrowup')) g.cameraY -= speed;
      if (this.keys.has('s') || this.keys.has('arrowdown')) g.cameraY += speed;
      if (this.keys.has('a') || this.keys.has('arrowleft')) g.cameraX -= speed;
      if (this.keys.has('d') || this.keys.has('arrowright')) g.cameraX += speed;
      g.cameraX = Math.max(0, Math.min(g.map.width - 1, g.cameraX));
      g.cameraY = Math.max(0, Math.min(g.map.height - 1, g.cameraY));

      this.renderer.render(g);
      const mini = this.root.querySelector('#minimap') as HTMLCanvasElement | null;
      if (mini) this.renderer.renderMinimap(g, mini);
    }
    this.raf = requestAnimationFrame(this.loop);
  };

  updateHUD(): void {
    const g = this.game;
    if (!g) return;
    const civ = g.playerCiv;
    const def = CIVS[g.config.playerCivId]!;
    const civEl = this.root.querySelector('[data-testid="hud-civ"]');
    if (civEl) {
      civEl.innerHTML = `<span class="civ-swatch" style="background:${def.color}"></span> ${def.name} — ${def.leader}`;
    }
    const set = (sel: string, t: string) => {
      const el = this.root.querySelector(sel);
      if (el) el.textContent = t;
    };
    const y = g.year < 0 ? `${Math.abs(g.year)} BC` : `${g.year} AD`;
    set('[data-testid="hud-year"]', y);
    set('[data-testid="hud-gold"]', `💰 ${civ.gold} · ${getGovernment(civ.government).name}`);
    const tech = civ.researching
      ? TECHS.find((t) => t.id === civ.researching)?.name ?? '—'
      : '—';
    set(
      '[data-testid="hud-science"]',
      `🔬 ${tech} (${civ.researchProgress})`
    );
    set('[data-testid="hud-turn"]', `Turn ${g.turn}`);
    const latest = g.logEntries.length
      ? g.logEntries[g.logEntries.length - 1]!.text
      : g.statusMessage;
    const ticker = this.root.querySelector('[data-testid="log-panel"]');
    if (ticker) ticker.textContent = latest || g.statusMessage || 'Ready.';
    const statusBar = this.root.querySelector('[data-testid="status-bar"]');
    if (statusBar && !ticker) statusBar.textContent = latest || g.statusMessage || 'Ready.';

    // Unit / selection panel (docked side — never mid-map)
    const up = this.root.querySelector('[data-testid="unit-panel"]');
    if (up) {
      const u = g.selectedUnit();
      const gov = getGovernment(civ.government);
      if (u && u.civId === g.config.playerCivId) {
        const ut = UNIT_TYPES.find((t) => t.id === u.typeId)!;
        const vet = VETERAN_LABELS[u.veteran] ?? 'Recruit';
        up.innerHTML = `
          <h3 data-testid="unit-name">${ut.name}</h3>
          <p>ATK ${ut.attack} DEF ${ut.defense} MOV ${u.movesLeft.toFixed(1)}/${ut.moves}</p>
          <p>HP ${u.hp}/${u.maxHp} · ${vet}${u.fortified ? ' · 🛡' : ''}</p>
          ${ut.domain === 'air' ? `<p>Fuel ${u.fuel}/${u.maxFuel}</p>` : ''}
          ${ut.transport ? `<p>Cargo ${u.cargo.length}/${ut.transport}</p>` : ''}
          <div class="btn-row">
            ${ut.settler ? `<button data-testid="btn-found">Found City (B)</button>` : ''}
            <button data-testid="btn-fortify">Fortify (F)</button>
            ${ut.settler ? `<button data-testid="btn-irrigate">Irrigate</button><button data-testid="btn-road">Road</button><button data-testid="btn-clean">Clean Pollution</button>` : ''}
            ${ut.spy ? `<button data-testid="btn-spy-inv">Investigate</button><button data-testid="btn-spy-steal">Steal Tech</button><button data-testid="btn-spy-sab">Sabotage</button><button data-testid="btn-spy-incite">Incite</button><button data-testid="btn-spy-emb">Embassy</button>` : ''}
            ${ut.caravan ? `<button data-testid="btn-trade">Establish Route</button>` : ''}
            ${ut.transport && u.cargo.length ? `<button data-testid="btn-disembark">Disembark</button>` : ''}
          </div>
          <p class="muted">Gov: ${gov.name}</p>`;
        up.querySelector('[data-testid="btn-found"]')?.addEventListener('click', () => {
          g.foundCity(u);
          this.updateHUD();
        });
        up.querySelector('[data-testid="btn-fortify"]')?.addEventListener('click', () => {
          g.fortifyUnit(u);
          this.updateHUD();
        });
        up.querySelector('[data-testid="btn-irrigate"]')?.addEventListener('click', () => {
          g.improveTile(u, 'irrigation');
          this.updateHUD();
        });
        up.querySelector('[data-testid="btn-road"]')?.addEventListener('click', () => {
          g.improveTile(u, 'road');
          this.updateHUD();
        });
        up.querySelector('[data-testid="btn-clean"]')?.addEventListener('click', () => {
          g.improveTile(u, 'clean');
          this.updateHUD();
        });
        up.querySelector('[data-testid="btn-spy-inv"]')?.addEventListener('click', () => { g.doSpy(u, 'investigate'); this.updateHUD(); });
        up.querySelector('[data-testid="btn-spy-steal"]')?.addEventListener('click', () => { g.doSpy(u, 'steal_tech'); this.updateHUD(); });
        up.querySelector('[data-testid="btn-spy-sab"]')?.addEventListener('click', () => { g.doSpy(u, 'sabotage'); this.updateHUD(); });
        up.querySelector('[data-testid="btn-spy-incite"]')?.addEventListener('click', () => { g.doSpy(u, 'incite'); this.updateHUD(); });
        up.querySelector('[data-testid="btn-spy-emb"]')?.addEventListener('click', () => { g.doSpy(u, 'embassy'); this.updateHUD(); });
        up.querySelector('[data-testid="btn-trade"]')?.addEventListener('click', () => { g.beginTradeRoute(u); this.updateHUD(); });
        up.querySelector('[data-testid="btn-disembark"]')?.addEventListener('click', () => {
          for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
            if (g.disembark(u, u.x + dx, u.y + dy)) break;
          }
          this.updateHUD();
        });
      } else {
        const selCity = g.selectedCity();
        if (selCity && selCity.civId === g.config.playerCivId) {
          up.innerHTML = `
            <h3 data-testid="unit-name">${selCity.name}</h3>
            <p>Size ${selCity.size} · ${selCity.production ?? 'Idle'}</p>
            <p>${gov.name}${civ.anarchyTurns ? ` · Anarchy ${civ.anarchyTurns}` : ''}</p>
            <p class="muted">Open city screen by clicking the city again, or use Advisors.</p>`;
        } else {
          const nCities = g.cities.filter((c) => c.civId === g.config.playerCivId).length;
          const nUnits = g.units.filter((x) => x.civId === g.config.playerCivId).length;
          up.innerHTML = `
            <h3>No selection</h3>
            <p class="muted">${nCities} cities · ${nUnits} units</p>
            <p class="muted">${gov.name}</p>
            <p class="muted">Click a unit or city. WASD pan · +/- zoom · Enter end turn.</p>`;
        }
      }
    }
  }

  showCity(): void {
    const g = this.game!;
    const city = g.selectedCity();
    if (!city) return;
    this.screen = 'city';
    const civ = g.civs[city.civId]!;
    const cap = g.cities.find(
      (c) => c.civId === city.civId && c.buildings.includes('palace')
    );
    const dist = cap ? Math.hypot(cap.x - city.x, cap.y - city.y) : 0;
    const yld = calcCityYield(city, g.map, civ, dist, g.cities);
    const units = unlockedUnits(civ);
    const buildings = unlockedBuildings(civ).filter((b) => !city.buildings.includes(b));

    const overlay = this.root.querySelector('[data-testid="overlay"]') as HTMLElement;
    overlay.classList.remove('hidden');
    overlay.innerHTML = `
      <div class="modal city-modal" data-testid="city-modal">
        <div class="civ2-titlebar">${city.name} <span class="title-meta">Size ${city.size}</span></div>
        <div class="modal-body">
        <p>🍎 Food ${yld.food >= 0 ? '+' : ''}${yld.food} · 🛡 Shields +${yld.shields} · 💱 Trade ${yld.trade}</p>
        <p>💰 +${yld.gold} 🔬 +${yld.science} · Happy ${city.happy} / Unhappy ${city.unhappy}</p>
        <p>Buildings: ${city.buildings.map((b) => BUILDINGS.find((x) => x.id === b)?.name ?? b).join(', ') || 'none'}</p>
        <p>Trade routes: ${city.tradeRoutes.length} · ${isCoastal(g.map, city.x, city.y) ? 'Coastal port city' : 'Inland'}</p>
        <h3>Production: ${city.production ?? '—'}</h3>
        <div class="prod-list" data-testid="prod-list">
          ${units
            .map(
              (id) =>
                `<button data-prod="${id}" class="${city.production === id ? 'active' : ''}">${UNIT_TYPES.find((u) => u.id === id)!.name} (${UNIT_TYPES.find((u) => u.id === id)!.cost})</button>`
            )
            .join('')}
          ${buildings
            .map((id) => {
              const b = BUILDINGS.find((x) => x.id === id)!;
              return `<button data-prod="${id}" class="${city.production === id ? 'active' : ''}">${b.name} (${b.cost})</button>`;
            })
            .join('')}
        </div>
        <button data-testid="btn-close-city" class="menu-btn">Close</button>
        </div>
      </div>`;
    overlay.querySelectorAll('[data-prod]').forEach((btn) => {
      btn.addEventListener('click', () => {
        g.setProduction(city.id, (btn as HTMLElement).dataset.prod!);
        this.showCity();
      });
    });
    overlay.querySelector('[data-testid="btn-close-city"]')!.addEventListener('click', () => {
      this.hideOverlay();
      g.screen = 'playing';
      this.screen = 'playing';
    });
  }

  showTech(): void {
    const g = this.game!;
    const civ = g.playerCiv;
    const avail = availableTechs(civ);
    this.screen = 'tech';
    const overlay = this.root.querySelector('[data-testid="overlay"]') as HTMLElement;
    overlay.classList.remove('hidden');
    overlay.innerHTML = `
      <div class="modal tech-modal" data-testid="tech-modal">
        <div class="civ2-titlebar">Research</div>
        <div class="modal-body">
        <p>Science rate: <input data-testid="sci-rate" type="range" min="0" max="10" value="${civ.scienceRate}" /> <span data-testid="sci-val">${civ.scienceRate * 10}%</span></p>
        <p>Current: <strong>${civ.researching ? TECHS.find((t) => t.id === civ.researching)?.name : 'None'}</strong> (${civ.researchProgress})</p>
        <div class="tech-list">
          ${avail
            .map(
              (t) =>
                `<button data-tech="${t.id}" class="${civ.researching === t.id ? 'active' : ''}">${t.name} (${t.cost}) — ${t.unlocks}</button>`
            )
            .join('')}
        </div>
        <h3>Discovered (${civ.techs.length})</h3>
        <p class="tech-known">${civ.techs.map((id) => TECHS.find((t) => t.id === id)?.name ?? id).join(', ') || 'None yet'}</p>
        <button data-testid="btn-close-tech" class="menu-btn">Close</button>
        </div>
      </div>`;
    const range = overlay.querySelector('[data-testid="sci-rate"]') as HTMLInputElement;
    range.addEventListener('input', () => {
      civ.scienceRate = Number(range.value);
      (overlay.querySelector('[data-testid="sci-val"]') as HTMLElement).textContent =
        `${civ.scienceRate * 10}%`;
    });
    overlay.querySelectorAll('[data-tech]').forEach((btn) => {
      btn.addEventListener('click', () => {
        civ.researching = (btn as HTMLElement).dataset.tech!;
        civ.researchProgress = 0;
        this.showTech();
        this.updateHUD();
      });
    });
    overlay.querySelector('[data-testid="btn-close-tech"]')!.addEventListener('click', () => {
      this.hideOverlay();
      this.screen = 'playing';
    });
  }

  showDiplo(): void {
    const g = this.game!;
    const civ = g.playerCiv;
    this.screen = 'diplomacy';
    const overlay = this.root.querySelector('[data-testid="overlay"]') as HTMLElement;
    overlay.classList.remove('hidden');
    const rows = CIVS.filter((c) => c.id !== civ.id && c.id < 4)
      .map((c) => {
        const st = g.civs[c.id];
        if (!st || !st.alive) return `<div>${c.name}: Eliminated</div>`;
        const rel = relationLabel(civ, c.id);
        const met = civ.met.includes(c.id);
        const att = ensureAttitude(civ, c.id);
        return `<div class="diplo-row" data-testid="diplo-${c.id}">
          <span class="civ-swatch" style="background:${c.color}"></span>
          <strong>${c.leader}</strong> (${c.name}) — ${met ? rel : 'Unknown'}
          ${met ? `· Attitude: ${attitudeLabel(att)} (${att})` : ''}
          ${civ.embassies.includes(c.id) ? ' · Embassy' : ''}
          ${
            met
              ? `<div class="btn-row">
                  <button data-war="${c.id}">War</button>
                  <button data-peace="${c.id}">Peace</button>
                  <button data-cease="${c.id}">Cease-fire</button>
                  <button data-ally="${c.id}">Alliance</button>
                  <button data-gift="${c.id}">Gift 50¤</button>
                </div>`
              : ''
          }
        </div>`;
      })
      .join('');
    overlay.innerHTML = `
      <div class="modal diplo-modal" data-testid="diplo-modal">
        <div class="civ2-titlebar">Diplomacy</div>
        <div class="modal-body">
        ${rows}
        <button data-testid="btn-close-diplo" class="menu-btn">Close</button>
        </div>
      </div>`;
    const bind = (sel: string, action: 'war' | 'peace' | 'alliance' | 'ceasefire' | 'gift') => {
      overlay.querySelectorAll(sel).forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = Number((btn as HTMLElement).dataset[sel.replace(/[\[\]data-]/g, '')] ?? (btn as HTMLElement).getAttribute(sel.slice(1, -1)));
          // dataset from attribute
          const raw = (btn as HTMLElement).getAttributeNames().find((n) => n.startsWith('data-'));
          const tid = Number((btn as HTMLElement).getAttribute(raw!));
          g.playerDiplo(tid, action);
          this.showDiplo();
          this.updateHUD();
        });
      });
    };
    overlay.querySelectorAll('[data-war]').forEach((btn) => {
      btn.addEventListener('click', () => {
        g.playerDiplo(Number((btn as HTMLElement).dataset.war), 'war');
        this.showDiplo();
        this.updateHUD();
      });
    });
    overlay.querySelectorAll('[data-peace]').forEach((btn) => {
      btn.addEventListener('click', () => {
        g.playerDiplo(Number((btn as HTMLElement).dataset.peace), 'peace');
        this.showDiplo();
        this.updateHUD();
      });
    });
    overlay.querySelectorAll('[data-cease]').forEach((btn) => {
      btn.addEventListener('click', () => {
        g.playerDiplo(Number((btn as HTMLElement).dataset.cease), 'ceasefire');
        this.showDiplo();
        this.updateHUD();
      });
    });
    overlay.querySelectorAll('[data-ally]').forEach((btn) => {
      btn.addEventListener('click', () => {
        g.playerDiplo(Number((btn as HTMLElement).dataset.ally), 'alliance');
        this.showDiplo();
        this.updateHUD();
      });
    });
    overlay.querySelectorAll('[data-gift]').forEach((btn) => {
      btn.addEventListener('click', () => {
        g.playerDiplo(Number((btn as HTMLElement).dataset.gift), 'gift', 50);
        this.showDiplo();
        this.updateHUD();
      });
    });
    void bind;
    overlay.querySelector('[data-testid="btn-close-diplo"]')!.addEventListener('click', () => {
      this.hideOverlay();
      this.screen = 'playing';
    });
  }

  showGov(): void {
    const g = this.game!;
    const civ = g.playerCiv;
    this.screen = 'gov';
    const overlay = this.root.querySelector('[data-testid="overlay"]') as HTMLElement;
    overlay.classList.remove('hidden');
    const cur = getGovernment(civ.government);
    const avail = availableGovernments(civ);
    overlay.innerHTML = `
      <div class="modal gov-modal" data-testid="gov-modal">
        <div class="civ2-titlebar">Government</div>
        <div class="modal-body">
        <p data-testid="gov-current">Current: <strong>${cur.name}</strong>${civ.anarchyTurns ? ` · Anarchy ${civ.anarchyTurns} → ${civ.pendingGovernment}` : ''}</p>
        <p>${cur.desc}</p>
        <div class="tech-list">
          ${GOVERNMENTS.map((gov) => {
            const unlocked = avail.some((a) => a.id === gov.id);
            return `<button data-gov="${gov.id}" data-testid="gov-${gov.id}" class="${civ.government === gov.id ? 'active' : ''}" ${unlocked ? '' : 'disabled'}>
              ${gov.name}${unlocked ? '' : ' (locked)'} — corr×${gov.corruption} prod×${gov.production} sci×${gov.science}
            </button>`;
          }).join('')}
        </div>
        <button data-testid="btn-close-gov" class="menu-btn">Close</button>
        </div>
      </div>`;
    overlay.querySelectorAll('[data-gov]').forEach((btn) => {
      btn.addEventListener('click', () => {
        g.changeGovernment((btn as HTMLElement).dataset.gov as GovernmentId);
        this.showGov();
        this.updateHUD();
      });
    });
    overlay.querySelector('[data-testid="btn-close-gov"]')!.addEventListener('click', () => {
      this.hideOverlay();
      this.screen = 'playing';
    });
  }

  showAdvisors(): void {
    const g = this.game!;
    this.screen = 'advisors';
    const overlay = this.root.querySelector('[data-testid="overlay"]') as HTMLElement;
    overlay.classList.remove('hidden');
    const reports = buildAdvisorReports(g);
    overlay.innerHTML = `
      <div class="modal advisors-modal" data-testid="advisors-modal">
        <div class="civ2-titlebar">Advisors</div>
        <div class="modal-body">
        <div class="advisor-grid">
          ${reports
            .map(
              (r) => `<div class="advisor-card" data-testid="advisor-${r.id}">
                <h3>${r.title}</h3>
                ${r.lines.map((l) => `<p>${l}</p>`).join('')}
              </div>`
            )
            .join('')}
        </div>
        <button data-testid="btn-close-advisors" class="menu-btn">Close</button>
        </div>
      </div>`;
    overlay.querySelector('[data-testid="btn-close-advisors"]')!.addEventListener('click', () => {
      this.hideOverlay();
      this.screen = 'playing';
    });
  }

  showEndScreen(): void {
    const g = this.game!;
    const v = g.victory!;
    const win = v.winnerCivId === g.config.playerCivId;
    this.screen = win ? 'victory' : 'defeat';
    const overlay = this.root.querySelector('[data-testid="overlay"]') as HTMLElement;
    overlay.classList.remove('hidden');
    overlay.innerHTML = `
      <div class="modal end-modal" data-testid="${win ? 'victory-screen' : 'defeat-screen'}">
        <div class="civ2-titlebar">${win ? 'Victory' : 'Defeat'}</div>
        <div class="modal-body">
        <h1>${win ? 'Victory!' : 'Defeat'}</h1>
        <p data-testid="victory-message">${v.message}</p>
        <p>Type: ${v.type} · Turns: ${g.turn} · Year: ${g.year}</p>
        <button data-testid="btn-title" class="menu-btn">Title Screen</button>
        </div>
      </div>`;
    overlay.querySelector('[data-testid="btn-title"]')!.addEventListener('click', () => {
      cancelAnimationFrame(this.raf);
      this.game = null;
      this.showTitle();
    });
  }

  hideOverlay(): void {
    const overlay = this.root.querySelector('[data-testid="overlay"]') as HTMLElement | null;
    if (overlay) {
      overlay.classList.add('hidden');
      overlay.innerHTML = '';
    }
  }
}
