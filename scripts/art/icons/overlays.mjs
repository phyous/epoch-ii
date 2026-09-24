/**
 * Terrain-improvement overlays (64×32 iso) + tribal hut — see build-icons.mjs.
 *
 * Everything stays inside the tile diamond |x-31.5|/32 + |y-15.5|/16 ≤ 1 and is painted
 * procedurally in iso coordinates:
 *   p = X + Y  (constant along lines running NE–SW, direction (2,-1))
 *   q = X - Y  (constant along lines running NW–SE, direction (2,1))
 * with X = (x+.5-32)/32, Y = (y+.5-16)/16, so the diamond is max(|p|,|q|) ≤ 1.
 * One pixel down changes p/q by 1/16; one pixel across by 1/32.
 * Deterministic (fixed hash, no Math.random). 100% original art.
 */

const rgba = (r, g, b, a = 255) => [r, g, b, a];
const iso = (x, y) => {
  const X = (x + 0.5 - 32) / 32, Y = (y + 0.5 - 16) / 16;
  return { p: X + Y, q: X - Y, m: Math.abs(X) + Math.abs(Y) };
};
/** Fixed-seed integer hash → [0,1). */
const hash = (x, y, s = 0) => {
  let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const each = (f, fn) => { for (let y = 0; y < 32; y++) for (let x = 0; x < 64; x++) fn(x, y, iso(x, y)); };

/* ---------- irrigation ---------- */
const WATER_HI = rgba(150, 214, 245), WATER = rgba(74, 150, 214), WATER_LO = rgba(40, 96, 168);
const BANK_LIT = rgba(236, 222, 170, 170), BANK_SH = rgba(30, 24, 14, 120);
/** Channels along constant-p lines (running NE). */
function channels(f, ps = [-0.5, 0, 0.5], qMax = 0.8) {
  each(f, (x, y, { p, q, m }) => {
    if (m > 0.97 || Math.abs(q) > qMax) return;
    for (const p0 of ps) {
      const d = p - p0;
      if (d >= -0.0625 && d < 0) f.set(x, y, Math.abs(q) > qMax - 0.05 ? WATER : WATER_HI);
      else if (d >= 0 && d < 0.0625) f.set(x, y, WATER);
      else if (d >= 0.0625 && d < 0.09) f.set(x, y, WATER_LO);
      else if (d >= -0.125 && d < -0.0625) f.set(x, y, BANK_LIT);
      else if (d >= 0.09 && d < 0.14) f.set(x, y, BANK_SH);
    }
  });
}

/* ---------- farmland ---------- */
function furrows(f) {
  const A = rgba(196, 160, 92), B = rgba(128, 86, 44), EDGE = rgba(90, 60, 30);
  each(f, (x, y, { p, q, m }) => {
    if (m > 0.93) return;
    if (m > 0.88) return f.set(x, y, EDGE);
    const band = Math.floor((q + 1) * 8 + 0.5);
    let c = band & 1 ? B : A;
    // sparse sprouts on the ochre ridges
    if (!(band & 1) && hash(Math.round(p * 16), band, 3) < 0.28 && ((x + band) & 3) === 0) c = rgba(120, 160, 70);
    f.set(x, y, c);
  });
}

/* ---------- road / rail hub ---------- */
function hub(f, w, paint) {
  each(f, (x, y, { p, q, m }) => {
    if (m > 1) return;
    const a = Math.abs(q), b = Math.abs(p);
    // arm along q=0 (to (16,8)/(48,24)) and arm along p=0 (to (48,8)/(16,24))
    if (a < w) paint(x, y, q, p, 0);
    if (b < w) paint(x, y, p, q, 1);
  });
}

/* ---------- pollution ---------- */
function blob(f, cx, cy, rx, ry, seed) {
  const DARK = rgba(30, 32, 16, 205), MID = rgba(84, 96, 26, 185), RIM = rgba(190, 210, 60, 200);
  for (let y = Math.floor(cy - ry - 2); y <= cy + ry + 2; y++) for (let x = Math.floor(cx - rx - 2); x <= cx + rx + 2; x++) {
    const ang = Math.atan2(y - cy, x - cx);
    const wob = 1 + 0.22 * Math.sin(ang * 3 + seed) + 0.12 * Math.sin(ang * 5 + seed * 2);
    const d = Math.hypot((x + 0.5 - cx) / rx, (y + 0.5 - cy) / ry) / wob;
    if (iso(x, y).m > 0.97) continue;
    if (d < 0.62) f.set(x, y, DARK);
    else if (d < 0.86) f.set(x, y, MID);
    else if (d < 1) f.set(x, y, RIM);
  }
}

/* ---------- hut helper: conical thatch hut with its own ink edge ---------- */
function hut(f, L, ax, ay, h, wall) {
  const P = L.PAL, INK = P['#'];
  const rows = [];
  for (let i = 0; i < h; i++) rows.push([ax - i, ax + i, ay + i]); // cone
  const by = ay + h;
  const hw = h - 3;
  for (let j = 0; j < wall; j++) rows.push([ax - hw, ax + hw, by + j, true]);
  // ink ring first (4-neighbours only, so overlapping huts stay separate), then fill
  const key = (x, y) => y * 64 + x;
  const S = new Set();
  for (const [x0, x1, y] of rows) for (let x = x0; x <= x1; x++) S.add(key(x, y));
  for (const [x0, x1, y] of rows) for (let x = x0; x <= x1; x++) {
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!S.has(key(x + dx, y + dy))) f.set(x + dx, y + dy, INK);
  }
  rows.forEach(([x0, x1, y, isWall], r) => {
    for (let x = x0; x <= x1; x++) {
      const t = (x - x0) / Math.max(1, x1 - x0);
      let ch;
      if (isWall) ch = Math.abs(x - ax) <= 1 && y > by ? 'o' : t < 0.3 ? 'g' : t < 0.75 ? 'h' : 'i';
      else ch = t < 0.35 ? 'P' : t < 0.8 ? 'Q' : 'R';
      if (!isWall && r % 3 === 2 && x !== x0 && x !== x1) ch = t < 0.35 ? 'Q' : 'R'; // thatch rings
      f.set(x, y, P[ch]);
    }
  });
  f.set(ax, ay - 1, P.i); f.set(ax - 1, ay - 2, P.h); f.set(ax + 1, ay - 2, P.h); // poles poking out of the apex
}

export default {
  irrigation: {
    noOutline: true,
    draw(f) { channels(f); },
  },

  mine: {
    x: 33, y: 5,
    grid: `
      ....fef..............
      ...f#d#f.............
      ...ed#de.............
      ...f#d#f.............
      ....fhf..............
      ....g.h..............
      ...g...h.............
      ...gghhh.............
      ..g.....h............
      ..g.....h............
      .g.......h...........
      ghhhhhhhhhi..........
      gh.ooooo.hiMN........
      ghoooooooiMNyN..MNM..
      ghoooooooiNNNNO.ghhhi
      QQRRRRRRRRROOOO..o.o.
    `,
  },

  fortress: {
    noOutline: true,
    draw(f, L) {
      const P = L.PAL;
      const INK = rgba(20, 16, 12, 230);
      each(f, (x, y, { m }) => {
        if (m > 0.985 || m < 0.7) return;
        const lit = y < 16; // the two back (north) walls catch the light
        if (m > 0.95) f.set(x, y, INK);
        else if (m > 0.87) f.set(x, y, lit ? P.Q : P.R); // earth bank
        else if (m > 0.78) f.set(x, y, lit ? P.M : P.N); // stone parapet
        else if (m > 0.74) f.set(x, y, P.O);
        else f.set(x, y, rgba(20, 16, 12, 90)); // inner shadow
      });
      // merlons: every other 2px step on the parapet gets a dark gap
      each(f, (x, y, { m }) => {
        if (m > 0.82 && m <= 0.87 && ((x >> 1) & 1)) f.set(x, y, P.O);
      });
      const bast = (cx, cy) => {
        for (let y = cy - 3; y <= cy + 3; y++) for (let x = cx - 5; x <= cx + 5; x++) {
          const e = Math.abs(x + 0.5 - cx - 0.5) / 5 + Math.abs(y + 0.5 - cy - 0.5) / 3;
          if (iso(x, y).m > 0.985 || e > 1.05) continue;
          f.set(x, y, e > 0.78 ? P['#'] : y < cy ? P.M : y === cy ? P.N : P.O);
        }
        f.set(cx - 1, cy - 1, P.d);
      };
      bast(6, 16); bast(57, 16); bast(32, 3); bast(32, 28);
    },
  },

  road: {
    noOutline: true,
    draw(f, L) {
      const P = L.PAL;
      const W = 0.13;
      hub(f, W, (x, y, a, along, arm) => {
        const d = Math.abs(a);
        if (d > W - 0.0625) f.set(x, y, (arm ? a > 0 : a < 0) ? P.h : P.R); // shadowed lower lip
        else f.set(x, y, hash(x, y, 7) < 0.12 ? P.Q : P.P);
      });
      // re-lay the centre so the crossing is clean (no edge lines through it)
      each(f, (x, y, { p, q, m }) => {
        if (m <= 1 && (Math.abs(p) < W - 0.0625 || Math.abs(q) < W - 0.0625)) f.set(x, y, hash(x, y, 7) < 0.12 ? P.Q : P.P);
      });
      // wheel ruts along both arms (sparse)
      hub(f, 0.05, (x, y, a, along) => { if (Math.abs(a) > 0.02 && ((x + y) % 5 === 0) && Math.abs(along) > 0.15) f.set(x, y, P.Q); });
    },
  },

  rail: {
    noOutline: true,
    draw(f, L) {
      const P = L.PAL;
      const W = 0.15;
      // ballast
      hub(f, W, (x, y, a) => f.set(x, y, Math.abs(a) > W - 0.035 ? P.O : hash(x, y, 9) < 0.2 ? P.N : P.M));
      // sleepers
      hub(f, 0.12, (x, y, a, along) => { if (((along + 2) * 16) % 2.5 < 1) f.set(x, y, P.i); });
      // rails
      hub(f, 0.1, (x, y, a) => { const d = Math.abs(Math.abs(a) - 0.075); if (d < 0.03) f.set(x, y, a < 0 ? P.d : P.e); });
      // plate over the crossing
      each(f, (x, y, { p, q }) => { if (Math.abs(p) < 0.05 && Math.abs(q) < 0.05) f.set(x, y, P.f); });
    },
  },

  farmland: {
    noOutline: true,
    draw(f) { furrows(f); channels(f, [-0.5, 0.5], 0.84); },
  },

  pollution: {
    noOutline: true,
    draw(f, L) {
      blob(f, 20, 15, 7, 3.6, 1);
      blob(f, 41, 20, 8, 4, 4);
      blob(f, 36, 9, 5, 2.6, 2);
    },
    after(f, L) {
      // little skull on the big blob + a smog wisp over the small one
      const P = L.PAL;
      const skull = ['.kkk.', 'kjjjk', 'j#j#j', 'kjjjk', '.k#k.'];
      skull.forEach((r, y) => [...r].forEach((ch, x) => ch !== '.' && f.set(39 + x, 16 + y, P[ch])));
      const SMOG = rgba(170, 182, 96, 190);
      for (const [x, y] of [[33, 6], [34, 5], [35, 5], [36, 6], [37, 6], [38, 5], [39, 4], [40, 4], [19, 12], [20, 11], [21, 11], [22, 12], [23, 12], [24, 11]]) f.set(x, y, SMOG);
    },
  },

  hut: {
    draw(f, L) {
      const P = L.PAL;
      hut(f, L, 32, 8, 8, 3); // back, tallest
      hut(f, L, 25, 14, 6, 3); // front left
      hut(f, L, 39, 15, 6, 3); // front right
      // pennant on the back hut
      for (let y = 3; y < 7; y++) f.set(33, y, P.i);
      f.set(34, 3, P.y); f.set(35, 3, P.x); f.set(34, 4, P.z);
      // campfire between the front huts
      const fire = [[32, 23, 'V'], [31, 24, 'W'], [32, 24, 'V'], [33, 24, 'W'], [31, 25, 'X'], [32, 25, 'W'], [33, 25, 'X'], [30, 26, 'h'], [31, 26, 'i'], [32, 26, 'g'], [33, 26, 'i'], [34, 26, 'h']];
      for (const [x, y, c] of fire) f.set(x, y, P[c]);
    },
  },
};
