/**
 * buildings icons — 32×32 city improvements. 100% original art.
 *
 * Each icon is painted on a 28×28 character canvas with a few tiny helpers
 * (rows of text, rects, lines, ellipses) and exported as an ordinary grid
 * string, palette in scripts/art/lib.mjs. Light from the top-left.
 * Canvas row 27 lands on frame row 30 (`bottom: 30`), so every building
 * shares one ground line. No team colours: these icons are never tinted.
 */

/** Character-canvas painter (w×h). Exported so other icon sheets can reuse the same API. */
export function C(W = 28, H = 28) {
  const g = Array.from({ length: H }, () => Array(W).fill('.'));
  const api = {
    px(x, y, c) {
      x = Math.round(x); y = Math.round(y);
      if (c && c !== '.' && c !== ' ' && x >= 0 && y >= 0 && x < W && y < H) g[y][x] = c;
      return api;
    },
    get(x, y) { return g[y]?.[x] ?? '.'; },
    /** Text rows at (x, y); '.' / ' ' leave what is underneath. */
    put(x, y, ...rows) {
      rows.forEach((r, j) => [...r].forEach((c, i) => api.px(x + i, y + j, c)));
      return api;
    },
    /** c: char or (i, j, w, h) => char (i, j relative). */
    rect(x, y, w, h, c) {
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) api.px(x + i, y + j, typeof c === 'function' ? c(i, j, w, h) : c);
      return api;
    },
    /** Shaded block: top row + left column hi, right column dark, body mid. */
    box(x, y, w, h, [hi, mid, dk]) {
      return api.rect(x, y, w, h, (i, j) => (i === w - 1 ? dk : j === 0 || i === 0 ? hi : mid));
    },
    line(x0, y0, x1, y1, c) {
      const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) || 1;
      for (let k = 0; k <= n; k++) api.px(x0 + ((x1 - x0) * k) / n, y0 + ((y1 - y0) * k) / n, typeof c === 'function' ? c(k, n) : c);
      return api;
    },
    /** Filled ellipse; c: char or (x, y, dx, dy) => char with dx, dy in -1..1. */
    ell(cx, cy, rx, ry, c) {
      for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++)
        for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
          const dx = (x - cx) / rx, dy = (y - cy) / ry;
          if (dx * dx + dy * dy <= 1.0) api.px(x, y, typeof c === 'function' ? c(x, y, dx, dy) : c);
        }
      return api;
    },
    /** Ellipse ring (outline only), thickness t in px. */
    ring(cx, cy, rx, ry, t, c) {
      for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++)
        for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
          const o = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2;
          const i = ((x - cx) / (rx - t)) ** 2 + ((y - cy) / (ry - t)) ** 2;
          if (o <= 1 && i > 1) api.px(x, y, typeof c === 'function' ? c(x, y, Math.atan2(y - cy, x - cx)) : c);
        }
      return api;
    },
    /** Grass patch: light top row, darker lip below (x0..x1 inclusive). */
    ground(x0 = 0, x1 = W - 1, top = 'S', bot = 'T', y = H - 2) {
      api.rect(x0, y, x1 - x0 + 1, 1, top);
      api.rect(x0 + 1, y + 1, x1 - x0 - 1, 1, bot);
      return api;
    },
    toString() { return g.map((r) => r.join('')).join('\n'); },
  };
  return api;
}

/** 3-tone shading by horizontal position (cylinders, domes). */
const byX = (x0, x1, [hi, mid, dk]) => (x) => {
  const t = (x - x0) / Math.max(1, x1 - x0);
  return t < 0.3 ? hi : t > 0.72 ? dk : mid;
};
const icon = (paint, opts = {}) => {
  const c = C();
  paint(c);
  return { grid: c.toString(), bottom: 30, ...opts };
};

/* ------------------------------------------------------------------ */

const palace = icon((c) => {
  c.ground();
  c.rect(1, 25, 26, 1, 'l');
  // wings + central block
  c.box(1, 15, 26, 10, ['j', 'k', 'l']);
  c.rect(1, 14, 26, 1, 'r').px(1, 14, 'q').px(26, 14, 't');
  // corner towers with gold caps
  for (const x of [1, 23]) {
    c.box(x, 10, 4, 5, ['j', 'k', 'l']);
    c.put(x, 8, '.qr.', 'qrrt');
    c.px(x + 1, 7, 'r');
    c.put(x + 1, 12, 'n');
  }
  // windows
  for (const x of [3, 6, 20, 23]) { c.rect(x, 17, 1, 2, 'n'); c.rect(x, 21, 1, 2, 'n'); }
  // central portico
  c.box(8, 12, 12, 13, ['j', 'k', 'l']);
  c.put(8, 11, 'qrrrrrrrrrrt');
  for (const x of [9, 11, 16, 18]) { c.rect(x, 14, 1, 11, 'j'); c.rect(x + 1, 14, 1, 11, 'l'); }
  c.rect(13, 18, 3, 7, 'o').put(13, 17, '.o.');
  c.rect(8, 13, 12, 1, 'k');
  // drum + dome
  c.box(9, 8, 10, 3, ['j', 'k', 'l']);
  for (const x of [11, 13, 15]) c.px(x, 9, 'n');
  c.ell(13.5, 8, 5.2, 5, (x, y, dx) => (y > 7 ? null : dx < -0.35 ? 'q' : dx > 0.45 ? 't' : 'r'));
  c.px(11, 4, 's');
  c.put(13, 2, 'qr');
  // flag
  c.rect(14, 0, 1, 3, 't');
  c.put(15, 0, 'xxxy', 'yyyz', 'yz');
});

const barracks = icon((c) => {
  c.ground();
  // hall
  c.box(4, 16, 21, 9, ['g', 'h', 'i']);
  c.rect(4, 24, 21, 1, 'i');
  for (let j = 0; j < 5; j++) c.rect(7 - j, 11 + j, 16 + 2 * j, 1, j === 4 ? 'p' : 'n');
  c.rect(7, 11, 16, 1, 'm');
  for (let j = 0; j < 4; j++) c.px(6 - j, 12 + j, 'm');
  c.rect(7, 18, 2, 3, 'o').rect(20, 18, 2, 3, 'o');
  c.rect(13, 19, 3, 5, 'o').put(13, 18, '.o.');
  // crossed spears behind a round shield
  c.line(9, 5, 20, 16, 'P').line(20, 5, 9, 16, 'P');
  c.put(8, 3, 'd', '.e').put(20, 3, '.d', 'e');
  c.ell(14.5, 11, 3, 3, (x, y, dx, dy) => (dx + dy < -0.6 ? 'x' : dx + dy > 0.7 ? 'z' : 'y'));
  c.put(14, 10, 'qr', 'rt');
  // red banner on a pole
  c.rect(1, 2, 1, 24, 'h').px(1, 1, 'q');
  c.put(2, 3, 'xxxxy', 'xyyyz', 'yyyyz', 'yz.yz');
});

const granary = icon((c) => {
  c.ground();
  // clay silo
  c.rect(7, 12, 14, 13, (i) => byX(0, 13, ['A', 'B', 'C'])(i));
  for (const y of [16, 20]) c.rect(7, y, 14, 1, (i) => (i < 4 ? 'B' : 'C'));
  c.rect(12, 19, 4, 6, 'o').put(12, 18, '.oo.');
  c.rect(13, 21, 1, 1, 'i');
  // conical thatch roof
  for (let y = 2; y <= 13; y++) {
    const hw = (y - 2) * 0.86;
    for (let x = Math.ceil(13.5 - hw); x <= Math.floor(13.5 + hw); x++) {
      const t = (x - (13.5 - hw)) / (2 * hw + 0.01);
      c.px(x, y, y === 13 ? 't' : (y + x) % 4 === 0 && t > 0.2 && t < 0.8 ? 't' : t < 0.35 ? 'q' : t > 0.7 ? 't' : 'r');
    }
  }
  c.put(13, 1, 'rt');
  // wheat sheaves
  for (const x0 of [0, 22]) {
    c.put(x0, 14, '.q.q.', 'qrqrq', '.rqr.', '..r..', '.r.r.', '.rrr.', '.hhh.', '.rrr.', 'r.r.r', 'r.r.r', 'r.r.r');
  }
});

const temple = icon((c) => {
  c.ground();
  // steps
  c.rect(2, 25, 24, 1, 'O').rect(3, 24, 22, 1, 'N').rect(4, 23, 20, 1, 'M');
  // cella shadow + columns
  c.rect(6, 14, 16, 9, 'O');
  c.rect(10, 14, 8, 9, 'o');
  for (const x of [5, 8, 18, 21]) { c.rect(x, 14, 1, 9, 'M'); c.rect(x + 1, 14, 1, 9, 'N'); }
  // entablature + pediment
  c.rect(4, 12, 20, 2, 'M').rect(4, 13, 20, 1, 'N').px(23, 12, 'N');
  c.line(4, 11, 13, 6, 'M').line(23, 11, 14, 6, 'N');
  for (let j = 1; j < 5; j++) c.rect(6 + 2 * j, 11 - j, 16 - 4 * j, 1, 'N');
  c.rect(5, 11, 18, 1, 'N');
  // sacred flame in the cella
  c.put(12, 15, '.V..', '.WV.', 'WVW.', 'XWVW', 'XWWX', '.XX.');
  c.put(11, 21, 'qrrrrt', '.rrrt.');
});

const library = icon((c) => {
  c.ground(2, 25, 'k', 'l');
  // stack of three closed books
  const book = (x, y, w, [hi, mid, dk], band) => {
    c.rect(x, y, w, 4, mid).rect(x, y, w, 1, hi).rect(x, y + 3, w, 1, dk);
    c.rect(x + w, y, 2, 4, (i, j) => (j === 0 ? 'j' : j === 3 ? 'l' : 'k'));
    c.rect(x + 3, y + 1, 1, 2, band).rect(x + w - 4, y + 1, 1, 2, band);
  };
  book(3, 21, 18, ['x', 'y', 'z'], 'r');
  book(5, 17, 16, ['S', 'T', 'U'], 'q');
  book(4, 13, 17, ['4', '5', '6'], 'q');
  // open book on top: two page blocks, dark spine, lines of text
  c.put(1, 4,
    '.jjjjjjj......jjjjjjj..',
    'jjjjjjjjjj..jjjjjjjjjk.',
    'jjnnnnnjjjj#jjnnnnnnjkl',
    'jjjjjjjjjjj#jjjjjjjjjkl',
    'jjnnnnnnjjj#jjnnnnjjjkl',
    'jjjjjjjjjjj#jjjjjjjjjkl',
    'jjnnnnjjjjj#jjnnnnnnjkl',
    'kkkkkkkkkkk#kkkkkkkkkkl',
    '.hhhhhhhhhhhhhhhhhhhhhi',
    '..iiiiiiiiiiiiiiiiiiii.');
  // oil lamp flame
  c.put(24, 0, '.V', 'VW', 'WX').put(23, 3, 'qrt');
});

const marketplace = icon((c) => {
  c.ground();
  // posts
  c.rect(3, 10, 1, 15, 'h').rect(24, 10, 1, 15, 'i');
  // striped awning (sloped 3/4 top)
  for (let j = 0; j < 6; j++)
    c.rect(4 - j, 4 + j, 20 + 2 * j, 1, (i) => (((i + j) >> 1) % 2 ? (j < 2 ? 'x' : 'y') : j < 2 ? 'J' : 'K'));
  c.rect(0, 10, 28, 1, (i) => ((i >> 1) % 2 ? 'z' : 'L'));
  for (let i = 0; i < 28; i += 4) c.put(i + 1, 11, (i >> 2) % 2 ? 'zz' : 'LL');
  // counter
  c.box(2, 18, 24, 7, ['g', 'h', 'i']);
  c.rect(2, 21, 24, 1, 'i');
  // produce
  c.put(4, 15, '.xy.WWX.', 'xyyzWXXS', 'yyzzXXST');
  c.put(13, 15, '.SS.', 'STTU', 'TTUU');
  c.put(17, 16, 'xWxW', 'WXWX');
  // pots in front
  c.put(7, 19, '.AA.', 'ABBC', 'ABBC', '.BC.');
  c.put(18, 20, '.gh', 'ghhi', 'ghhi', '.hi');
  c.rect(13, 13, 1, 2, 'h');
});

const walls = icon((c) => {
  c.ground();
  const stone = (x, y, w, h) => {
    c.box(x, y, w, h, ['M', 'N', 'O']);
    for (let j = 2; j < h; j += 3) c.rect(x + 1, y + j, w - 2, 1, 'N');
    for (let j = 1; j < h; j += 3) for (let i = (j % 2) * 2 + 1; i < w - 1; i += 4) c.px(x + i, y + j, 'O');
  };
  // curtain + crenels
  stone(0, 11, 28, 14);
  for (let x = 0; x < 28; x += 3) c.rect(x, 9, 2, 2, 'M').px(x + 1, 10, 'N');
  // towers
  for (const x of [0, 20]) {
    stone(x, 6, 8, 19);
    for (let i = 0; i < 8; i += 3) c.rect(x + i, 3, 2, 3, 'M').px(x + i + 1, 4, 'N').px(x + i + 1, 5, 'N');
    c.rect(x + 3, 11, 2, 3, 'o');
  }
  // gate
  c.ell(14, 17, 4.5, 4.5, (x, y) => (y > 17 ? null : 'O'));
  c.ell(14, 17.5, 3.5, 3.5, (x, y) => (y > 17 ? null : 'o'));
  c.rect(10, 17, 9, 8, 'O').rect(11, 17, 7, 8, 'o');
  for (let x = 11; x < 18; x += 2) c.rect(x, 15, 1, 10, 'n');
  c.rect(11, 18, 7, 1, 'n').rect(11, 21, 7, 1, 'n');
});

const courthouse = icon((c) => {
  c.ground();
  // small classical block, cool white
  c.rect(3, 24, 22, 1, 'F').rect(4, 23, 20, 1, 'E');
  c.rect(5, 16, 18, 7, 'F');
  for (const x of [5, 9, 13, 17, 21]) { c.rect(x, 16, 1, 7, 'd'); c.rect(x + 1, 16, 1, 7, 'e'); }
  c.rect(4, 15, 20, 1, 'E').rect(4, 14, 20, 1, 'd');
  for (let j = 0; j < 3; j++) c.rect(6 + 3 * j, 13 - j, 16 - 6 * j, 1, 'D');
  c.line(4, 14, 11, 11, 'd').line(23, 14, 16, 11, 'E');
  // balance scales standing on the pediment
  c.rect(13, 3, 2, 9, (i) => (i ? 't' : 'r'));
  c.put(12, 1, '.qr.', 'qrrt');
  c.rect(2, 4, 24, 1, 'q').rect(2, 5, 24, 1, 't').px(25, 4, 'r');
  c.put(12, 3, 'q..t');
  // chains
  c.line(4, 6, 1, 11, 'r').line(4, 6, 7, 11, 't');
  c.line(23, 6, 20, 11, 'r').line(23, 6, 26, 11, 't');
  // pans
  c.put(0, 11, 'qqrrrrrrt', '.rrrrrtt.', '..ttttt..');
  c.put(19, 11, 'qqrrrrrrt', '.rrrrrtt.', '..ttttt..');
  c.put(12, 12, 'rrrt');
});

const aqueduct = icon((c) => {
  c.ground();
  // water channel on top
  c.rect(0, 3, 28, 1, (i) => (i % 6 === 2 ? 's' : 'G'));
  c.rect(0, 4, 28, 2, (i, j) => (j ? 'I' : (i % 5 === 1 ? 'G' : 'H')));
  c.rect(0, 6, 28, 1, 'P');
  c.rect(0, 7, 28, 2, (i, j) => (j ? 'R' : 'Q'));
  // upper tier: 5 small arches
  c.rect(0, 9, 28, 6, 'Q').rect(0, 9, 28, 1, 'P');
  for (let k = 0; k < 5; k++) {
    const x = 1 + k * 5 + (k > 1 ? 1 : 0);
    c.rect(x + 1, 11, 3, 4, 'o').put(x + 1, 10, '.o.');
    c.px(x, 10, 'P').px(x + 4, 11, 'R');
  }
  // lower tier: 3 tall arches
  c.rect(0, 15, 28, 10, 'Q').rect(0, 15, 28, 1, 'R').rect(0, 16, 28, 1, 'P');
  for (let k = 0; k < 3; k++) {
    const x = 1 + k * 9;
    c.ell(x + 3.5, 20.5, 3.3, 3.8, (xx, yy) => (yy > 20 ? null : 'o'));
    c.rect(x + 1, 20, 6, 5, 'o');
    c.rect(x + 7, 17, 1, 8, 'R');
  }
});

const harbor = icon((c) => {
  // water
  c.rect(0, 21, 28, 7, (i, j) => (j === 0 ? ((i % 6 < 3) ? 'G' : 'H') : (i + j * 3) % 9 === 0 ? 'G' : j > 3 ? 'I' : 'H'));
  // pier
  c.rect(0, 18, 14, 2, (i, j) => (j ? 'h' : 'g'));
  for (const x of [1, 6, 11]) c.rect(x, 20, 2, 4, (i) => (i ? 'i' : 'h'));
  for (let x = 3; x < 14; x += 3) c.px(x, 18, 'h');
  // bollard + rope
  c.put(8, 15, 'mn', 'nn', 'mnp');
  c.line(10, 16, 14, 18, 'k');
  // moored sailboat
  c.put(12, 19, 'BAAAAAAAAAAAAAA', '.BBBBBBBBBBBBBC', '..CCCCCCCCCCCC');
  c.rect(19, 3, 1, 16, 'h');
  for (let j = 0; j < 14; j++) c.rect(20, 4 + j, Math.max(1, Math.round(j * 0.55)), 1, (i) => (i === 0 ? 'J' : 'K'));
  for (let j = 0; j < 12; j++) c.rect(19 - Math.max(1, Math.round(j * 0.45)), 6 + j, Math.max(1, Math.round(j * 0.45)), 1, 'J');
  c.put(19, 1, 'y', 'yx').px(20, 1, 'x');
});

const colosseum = icon((c) => {
  c.ground();
  const cx = 13.5, cy = 9, rx = 13.5, ry = 4.5;
  const rim = (x) => {
    const dx = (x - cx) / rx;
    return Math.round(cy + ry * Math.sqrt(Math.max(0, 1 - dx * dx)));
  };
  // top rim + seating bowl + sand
  c.ell(cx, cy, rx, ry, 'A');
  c.ell(cx, cy + 0.6, 10.5, 3, 'B');
  c.ell(cx, cy + 1, 8.5, 2, 'C');
  c.ell(cx, cy + 1.3, 6.5, 1.3, 'P');
  // front wall with three tiers of arches
  for (let x = 0; x < 28; x++) {
    const r0 = rim(x);
    const sh = x < 6 ? 0 : x > 21 ? 2 : 1;
    for (let y = r0; y <= 24; y++) {
      const o = y - r0;
      let ch = ['A', 'B', 'C'][sh];
      if (o % 4 === 0) ch = ['P', 'A', 'B'][sh];
      else if (x % 3 !== 0 && o % 4 !== 1) ch = 'o';
      c.px(x, y, ch);
    }
    c.px(x, r0, 'P');
  }
  c.rect(0, 25, 28, 1, 'C');
});

const cathedral = icon((c) => {
  c.ground();
  // aisles + nave
  c.box(1, 16, 26, 9, ['M', 'N', 'O']);
  for (let j = 0; j < 4; j++) c.rect(1 + j, 15 - j, 26 - 2 * j, 1, j === 3 ? 'm' : 'n');
  // tower
  c.box(10, 8, 8, 17, ['M', 'N', 'O']);
  // spire
  for (let j = 0; j < 8; j++) {
    const hw = j * 0.55 + 0.5;
    c.rect(Math.round(13.5 - hw), 1 + j, Math.round(2 * hw), 1, (i, jj, w) => (i < w / 2 ? 'm' : 'n'));
  }
  c.px(13, 0, 'q').px(14, 0, 'r');
  c.rect(10, 8, 8, 1, 'n');
  // rose window
  c.ell(13.5, 12.5, 2.6, 2.6, (x, y, dx, dy) => (dx * dx + dy * dy < 0.2 ? 'x' : (x + y) % 2 ? '4' : '5'));
  c.px(12, 11, 's');
  // pointed door
  c.put(12, 18, '.oo.', 'oooo', 'oooo', 'oooo', 'oooo', 'oooo', 'oooo');
  c.px(13, 17, 'o').px(14, 17, 'o');
  // lancet windows on aisles
  for (const x of [3, 6, 21, 24]) c.put(x, 18, '5', '4', '5', '5');
  // pinnacles
  c.put(1, 10, 'm', 'm', 'mn', 'mn').put(25, 10, '.n', '.n', 'mn', 'mn');
});

const university = icon((c) => {
  c.ground();
  // brick wings
  c.box(1, 14, 26, 11, ['x', 'y', 'z']);
  c.rect(1, 13, 26, 1, 'j').rect(1, 24, 26, 1, 'z');
  for (const x of [3, 6, 20, 23]) { c.rect(x, 16, 2, 3, 'H').px(x, 16, 'G'); c.rect(x, 21, 2, 3, 'I'); }
  // clock tower
  c.box(10, 6, 8, 19, ['x', 'y', 'z']);
  c.rect(10, 5, 8, 1, 'j');
  for (let j = 0; j < 5; j++) c.rect(10 + j, 4 - j, 8 - 2 * j, 1, (i, jj, w) => (i < w / 2 ? '7' : '9'));
  c.ell(13.5, 10, 2.8, 2.8, (x, y, dx, dy) => (dx * dx + dy * dy > 0.7 ? 'r' : 'j'));
  c.rect(13, 8, 1, 3, '#').rect(14, 10, 2, 1, '#');
  // door + steps
  c.put(12, 19, '.jj.', 'jooj', 'jooj', 'jooj', 'jooj', 'jooj');
  c.rect(11, 25, 6, 1, 'k');
});

const bank = icon((c) => {
  // vault door: bevelled rim, recessed ring, door face
  c.ell(13.5, 13, 13, 13, (x, y, dx, dy) => (dx + dy < -0.8 ? 'd' : dx + dy > 0.8 ? 'f' : 'e'));
  c.ell(13.5, 13, 10.4, 10.4, 'n');
  c.ell(13.5, 13, 9.5, 9.5, (x, y, dx, dy) => (dx + dy < -0.9 ? 'D' : dx + dy > 0.7 ? 'F' : 'E'));
  // bolts on the rim
  for (let a = 0; a < 8; a++) {
    const t = (a / 8) * Math.PI * 2 + Math.PI / 8;
    c.rect(Math.round(13.5 + Math.cos(t) * 11.7) - 0.5, Math.round(13 + Math.sin(t) * 11.7) - 0.5, 1, 1, 'r');
  }
  // spoked wheel
  for (let a = 0; a < 3; a++) {
    const t = (a / 3) * Math.PI + 0.35;
    const [ux, uy] = [Math.cos(t) * 6.5, Math.sin(t) * 6.5];
    c.line(13.5 - ux, 13 - uy, 13.5 + ux, 13 + uy, 'p');
    c.line(14.5 - ux, 13 - uy, 14.5 + ux, 13 + uy, 'p');
    for (const s of [-1, 1]) c.rect(Math.round(13.5 + s * ux * 1.08), Math.round(13 + s * uy * 1.08), 2, 2, (i, j) => (i + j ? 'r' : 'q'));
  }
  c.ell(14, 13, 2.6, 2.6, (x, y, dx, dy) => (dx + dy < -0.3 ? 'q' : dx + dy > 0.5 ? 't' : 'r'));
  c.px(4, 6, 's').px(5, 5, 's');
  // coin stack
  c.put(18, 19,
    '.qqrrrt.',
    'qrrrrrtt',
    'rttttttt',
    'qrrrrrrt',
    'rttttttt',
    'qrrrrrrt',
    'rttttttt',
    '.tttttt.');
});

const coastal_defense = icon((c) => {
  // sea
  c.rect(0, 21, 28, 7, (i, j) => (j === 0 ? (i % 5 < 2 ? 'G' : 'H') : (i * 2 + j * 5) % 11 === 0 ? 'G' : j > 3 ? 'I' : 'H'));
  // stone bastion with sloped face
  for (let j = 0; j < 12; j++) c.rect(0, 11 + j, 17 + Math.floor(j / 3), 1, (i, jj, w) => (i === w - 1 ? 'O' : j === 0 ? 'M' : (i + j * 2) % 7 === 0 && j % 3 === 1 ? 'O' : 'N'));
  for (let j = 0; j < 12; j += 3) for (let i = (j % 2) * 3 + 1; i < 16; i += 6) c.rect(i, 13 + j, 4, 1, 'O');
  for (let j = 1; j < 12; j += 3) c.rect(0, 12 + j, 16 + Math.floor(j / 3), 1, (i) => ((i + j) % 6 === 0 ? 'O' : null));
  c.rect(0, 11, 17, 1, 'M');
  for (let x = 0; x < 16; x += 4) c.rect(x, 9, 2, 2, 'M').px(x + 1, 10, 'N');
  // big cannon pointing out to sea
  c.line(8, 10, 27, 3, 'p');
  c.line(8, 9, 26, 3, 'm');
  c.line(8, 11, 26, 4, 'n');
  c.line(8, 8, 24, 2, 'm');
  c.put(24, 1, '.nn', 'mnnp', 'nnpp', '.pp');
  c.ell(8, 10, 3, 3, (x, y, dx, dy) => (dx + dy < -0.5 ? 'm' : 'n'));
  c.px(7, 9, 'e');
  // carriage wheel
  c.ell(9, 13, 2, 2, 'h').px(9, 13, 'i');
  // shot pile
  c.put(2, 7, '.n.', 'nmn').put(1, 7, 'n');
  c.put(1, 8, 'mnnn');
  // spray at the base
  c.put(17, 20, 'J.J', '.JJJ');
});

const sewer = icon((c) => {
  // stone headwall
  c.box(1, 3, 26, 20, ['M', 'N', 'O']);
  for (let j = 3; j < 22; j += 3) c.rect(2, j + 2, 24, 1, 'O');
  for (let j = 0; j < 7; j++) for (let i = (j % 2) * 3 + 3; i < 25; i += 6) c.rect(i, 3 + j * 3, 1, 2, 'O');
  // brick ring + dark culvert mouth
  c.ell(13.5, 13, 10, 10, (x, y, dx, dy) => (dx + dy < -0.3 ? 'A' : dx + dy > 0.5 ? 'C' : 'B'));
  c.ring(13.5, 13, 10, 10, 1, (x, y, a) => (((Math.round(a * 6) % 2) + 2) % 2 ? 'C' : null));
  c.ell(13.5, 13, 7.6, 7.6, 'o');
  c.ell(12.5, 12.5, 5, 5, 'p');
  // grate bars
  for (let x = 8; x <= 19; x += 3) c.rect(x, 6, 1, 15, (i, j) => (c.get(x, 6 + j) === 'o' || c.get(x, 6 + j) === 'p' ? 'm' : null));
  // outflow into a pool
  c.rect(8, 18, 12, 3, (i, j) => (j === 0 ? 'G' : (i + j) % 4 ? 'H' : 'G'));
  c.rect(6, 21, 16, 2, (i) => (i % 5 ? 'H' : 'G'));
  c.rect(0, 23, 28, 5, (i, j) => (j === 0 ? (i % 6 < 3 ? 'G' : 'H') : (i + j * 4) % 9 ? (j > 2 ? 'I' : 'H') : 'G'));
});

const factory = icon((c) => {
  c.ground();
  // smokestacks
  for (const x of [18, 23]) {
    c.rect(x, 4, 3, 21, (i) => (i === 0 ? 'x' : i === 2 ? 'z' : 'y'));
    c.rect(x, 7, 3, 1, 'j').rect(x - 1, 3, 5, 1, 'z').rect(x - 1, 3, 1, 1, 'y');
  }
  // smoke
  c.put(12, 0, '..MMM..MMM.', '.MMMNNMMMMN', 'MMNNN.NNNN.', '.NN.........');
  c.put(22, 1, '.MM', 'MMN');
  // sawtooth hall
  c.box(1, 15, 22, 10, ['m', 'n', 'p']);
  for (let k = 0; k < 3; k++) {
    const x = 1 + k * 7;
    for (let j = 0; j < 5; j++) c.rect(x, 10 + j, 1 + j + 1, 1, (i) => (i === 0 ? 'e' : 'f'));
    c.rect(x + 6, 10, 1, 5, (i, j) => (j % 2 ? 'H' : 'G'));
    c.rect(x, 14, 7, 1, 'f');
  }
  // lit windows + door
  for (const x of [3, 7, 11, 15]) c.rect(x, 17, 2, 2, 'W').px(x, 17, 'V');
  c.rect(18, 20, 4, 5, 'p').rect(18, 20, 4, 1, 'o');
});

const power_plant = icon((c) => {
  c.ground();
  // cooling tower (hyperbolic)
  for (let y = 7; y <= 24; y++) {
    const t = (y - 13) / 11;
    const hw = 4.2 + 3.2 * t * t * (y < 13 ? 0.35 : 1);
    const x0 = Math.round(8 - hw), x1 = Math.round(8 + hw);
    c.rect(x0, y, x1 - x0 + 1, 1, (i, j, w) => (i < w * 0.3 ? 'D' : i > w * 0.72 ? 'F' : 'E'));
  }
  c.rect(4, 7, 9, 1, 'd').rect(5, 9, 7, 1, 'F');
  // steam
  c.put(2, 0, '..jjj.jj...', '.jjkkjjjk..', 'jjkk.kkk...', '.kk..k.....', '...k.......');
  // boiler house + chimney
  c.box(14, 15, 12, 10, ['E', 'F', 'n']);
  c.rect(14, 15, 12, 1, 'e');
  c.rect(22, 8, 2, 7, (i) => (i ? 'z' : 'y')).rect(21, 7, 4, 1, 'z');
  for (const x of [16, 19]) c.rect(x, 18, 2, 2, 'V');
  // lightning bolt
  c.put(15, 0,
    '....qqqr',
    '...qqrrt',
    '..qqrrt.',
    '.qqrrrrr',
    'qqqqrrrt',
    '...qrrt.',
    '..qrrt..',
    '..qrt...',
    '.qrt....',
    '.rt.....');
});

const stock_exchange = icon((c) => {
  c.ground();
  // columned hall (white marble)
  c.rect(2, 25, 24, 1, 'L').rect(3, 24, 22, 1, 'K');
  c.rect(4, 15, 20, 9, 'L');
  c.rect(4, 15, 20, 9, 'N');
  for (const x of [4, 8, 12, 16, 20]) c.rect(x, 15, 2, 9, (i) => (i ? 'K' : 'J'));
  c.rect(22, 15, 2, 9, 'L');
  c.rect(3, 14, 22, 1, 'K').rect(3, 13, 22, 1, 'J');
  for (let j = 0; j < 4; j++) c.rect(5 + 3 * j, 12 - j, 18 - 6 * j, 1, j % 2 ? 'K' : 'J');
  // rising chart arrow
  const pts = [[1, 20], [7, 14], [11, 17], [18, 8], [22, 10], [25, 4]];
  for (let k = 0; k < pts.length - 1; k++) {
    const [a, b] = [pts[k], pts[k + 1]];
    c.line(a[0], a[1], b[0], b[1], 'S');
    c.line(a[0], a[1] + 1, b[0], b[1] + 1, 'T');
    c.line(a[0], a[1] + 2, b[0], b[1] + 2, 'U');
  }
  c.put(22, 1, '.SSSS', '..SSS', '.STTT', 'STT.U', 'TT...');
  c.put(24, 1, 'SSS', '.ST', '..T');
});

const port = icon((c) => {
  // quay + water
  c.rect(0, 22, 13, 4, (i, j) => (j === 0 ? 'M' : j === 3 ? 'O' : 'N'));
  c.rect(13, 22, 15, 6, (i, j) => (j === 0 ? ((i % 5) < 2 ? 'G' : 'H') : (i + j * 3) % 8 ? (j > 3 ? 'I' : 'H') : 'G'));
  c.rect(0, 26, 13, 2, 'O');
  // containers
  c.box(1, 18, 5, 4, ['x', 'y', 'z']);
  c.box(6, 18, 5, 4, ['S', 'T', 'U']);
  c.box(2, 14, 5, 4, ['H', 'I', 'I']);
  for (const x of [2, 4, 7, 9]) c.px(x, 20, x < 6 ? 'z' : 'U');
  // ship hull
  c.put(14, 19, 'EEEEEEEEEEEEE', '.FFFFFFFFFFFF', '..yyyyyyyyyy.');
  c.rect(22, 15, 4, 4, 'D').rect(23, 16, 2, 1, 'I').rect(25, 15, 1, 4, 'E');
  c.box(15, 16, 5, 3, ['r', 't', 't']);
  // gantry crane
  c.rect(3, 4, 2, 10, (i) => (i ? 'X' : 'W'));
  c.rect(12, 4, 2, 18, (i) => (i ? 'X' : 'W'));
  c.line(4, 13, 12, 5, 'X');
  c.rect(0, 2, 28, 2, (i, j) => (j ? 'X' : 'W'));
  c.rect(0, 1, 5, 1, 'n');
  c.rect(4, 0, 1, 2, 'X').rect(12, 0, 2, 2, (i) => (i ? 'X' : 'W'));
  c.line(5, 0, 12, 1, 'n');
  // trolley + hanging box
  c.rect(19, 4, 3, 1, 'n');
  c.rect(20, 5, 1, 6, 'n');
  c.box(18, 11, 5, 3, ['S', 'T', 'U']);
});

const police = icon((c) => {
  c.ground();
  // station (blue)
  c.box(3, 12, 22, 13, ['H', 'I', '!']);
  c.rect(2, 11, 24, 1, 'D').rect(2, 12, 24, 1, 'E');
  c.rect(3, 24, 22, 1, '!');
  // windows
  for (const x of [5, 20]) c.rect(x, 15, 3, 3, 'G').px(x + 2, 17, 'H').rect(x, 20, 3, 3, 'G').px(x + 2, 22, 'H');
  // door
  c.rect(12, 20, 4, 5, 'n').rect(12, 20, 4, 1, 'm');
  // badge star
  c.put(10, 13,
    '...qr...',
    '...rr...',
    'qqrrrrrt',
    '.rrttrt.',
    '..rttr..',
    '.rt..rt.',
    '.t....t.');
  // blue beacon on the roof
  c.rect(11, 9, 6, 2, (i) => (i < 2 ? 'e' : 'f'));
  c.put(12, 5, '.GG.', 'GsHH', 'GHHI', 'HHII');
  c.put(8, 4, 'G').put(19, 4, 'G').put(9, 6, 'G').put(18, 6, 'G').put(13, 3, 'G');
}, { pal: { '!': [26, 52, 104, 255] } });

const research_lab = icon((c) => {
  c.ground();
  // low white lab
  c.box(1, 17, 18, 8, ['d', 'e', 'f']);
  c.rect(1, 20, 18, 2, (i) => (i % 3 === 2 ? 'e' : '8'));
  c.rect(1, 20, 18, 1, (i) => (i % 3 === 2 ? 'e' : '7'));
  // glass dome
  c.ell(9.5, 17, 7.5, 7, (x, y, dx, dy) => (y > 16 ? null : dx + dy < -0.9 ? '7' : dx > 0.4 ? '9' : '8'));
  for (let y = 11; y <= 16; y++) c.px(9, y, '9');
  c.rect(3, 14, 14, 1, (i) => (i % 2 ? null : '9'));
  c.px(6, 12, 's').px(5, 13, 's');
  c.rect(1, 16, 18, 1, 'e');
  // big flask
  c.put(17, 5,
    '..jjj..',
    '..kGk..',
    '..kGk..',
    '..kGk..',
    '.jGGGk.',
    '.jGsGGk',
    'jGGGGGk',
    'j77777k',
    'j7s7887l',
    '7777888l',
    '7787888l',
    '77888889',
    '88888899',
    '.889999.');
  c.put(21, 1, 's', '.', '7').put(18, 2, '7').put(24, 3, 's');
});

const airport = icon((c) => {
  // runway
  c.rect(0, 22, 28, 4, (i, j) => (j === 0 ? 'm' : j === 3 ? 'p' : 'n'));
  c.rect(1, 23, 27, 1, (i) => (i % 5 < 3 ? 'j' : null));
  c.rect(0, 26, 28, 1, 'S').rect(1, 27, 26, 1, 'T');
  // control tower
  c.rect(4, 8, 4, 14, (i) => (i === 0 ? 'D' : i === 3 ? 'F' : 'E'));
  c.rect(2, 4, 8, 1, 'e').rect(1, 5, 10, 3, (i, j) => (i === 0 || i === 9 ? 'f' : j === 0 ? 'G' : i % 3 === 0 ? 'e' : 'H'));
  c.rect(2, 8, 8, 1, 'f');
  c.rect(5, 1, 1, 3, 'n').px(5, 0, 'x');
  // airliner seen from above, climbing north
  c.put(12, 1,
    '.......dD.......',
    '......dDDe......',
    '......dIIe......',
    '......dDDe......',
    '......dDDe......',
    '.....ddDDee.....',
    '...ddDDDDDDee...',
    '.ddDDDDDDDDDDee.',
    'dDDDDeeDDeeEEEEf',
    'ddee.eeDDe..eeff',
    '.......DDe......',
    '.......DDe......',
    '.....ddDDee.....',
    '....dDDeeEEf....',
    '....ee..e..ff...');
  // its shadow on the runway
  c.put(15, 21, 'ZZZZZZZZZZ');
});

const mfg_plant = icon((c) => {
  c.ground();
  // long modern plant (steel + teal band)
  c.box(1, 15, 26, 10, ['d', 'e', 'f']);
  c.rect(1, 18, 26, 2, (i) => (i % 4 === 3 ? 'e' : '8'));
  c.rect(1, 18, 26, 1, (i) => (i % 4 === 3 ? 'e' : '7'));
  for (let x = 3; x < 26; x += 4) c.rect(x, 21, 1, 2, 'f');
  c.rect(1, 14, 26, 1, 'f');
  // conveyor + product boxes
  c.rect(1, 23, 26, 1, 'n');
  for (const x of [4, 10, 16]) c.box(x, 21, 3, 2, ['P', 'Q', 'R']);
  // big robot arm (yellow) on the roof, gripping a crate
  c.put(2, 11, '.nnnnn.', 'nmmmmmn', 'nnnnnnn');
  c.put(3, 10, '.rrt');
  for (let k = 0; k <= 7; k++) c.rect(4 + Math.round(k * 0.6), 10 - k, 3, 1, (i) => (i === 0 ? 'q' : i === 1 ? 'r' : 't'));
  c.ell(9, 2.5, 2.2, 2.2, (x, y, dx, dy) => (dx + dy < -0.2 ? 'm' : 'n')).px(9, 2, 'e');
  for (let k = 0; k <= 11; k++) c.rect(10 + k, 2 + Math.round(k * 0.45), 1, 3, (i, j) => (j === 0 ? 'q' : j === 1 ? 'r' : 't'));
  c.ell(22, 7, 1.6, 1.6, 'n');
  c.put(21, 8, 'n.n', 'n.n');
  c.box(20, 10, 5, 4, ['P', 'Q', 'R']);
  c.put(5, 11, 'o');
});

const mass_transit = icon((c) => {
  // rails + sleepers
  c.rect(0, 24, 28, 1, 'i');
  for (let x = 0; x < 28; x += 3) c.rect(x, 24, 2, 3, 'h');
  c.rect(0, 25, 28, 1, 'e').rect(0, 26, 28, 1, 'f');
  // overhead wire + pantograph
  c.rect(0, 0, 28, 1, 'n');
  c.line(10, 5, 14, 1, 'n').line(18, 5, 14, 1, 'm');
  c.rect(12, 1, 5, 1, 'm');
  // tram body
  c.rect(4, 6, 20, 16, (i, j) => (j === 0 ? 'S' : i < 3 ? 'S' : i > 16 ? 'U' : 'T'));
  c.rect(5, 5, 18, 1, 'S');
  // windshield
  c.rect(6, 8, 16, 6, (i, j) => (i === 0 || j === 0 ? 'G' : (i + j) % 7 === 0 ? 'G' : 'H'));
  c.rect(13, 8, 2, 6, 'U');
  c.rect(6, 13, 16, 1, 'I');
  // white stripe + lights
  c.rect(4, 16, 20, 2, (i, j) => (j ? 'K' : 'J'));
  c.put(6, 19, 'VW').put(20, 19, 'VW');
  c.rect(11, 19, 6, 1, 'U');
  c.rect(5, 22, 18, 2, 'p');
  c.put(7, 22, 'nn').put(19, 22, 'nn');
});

const recycling = icon((c) => {
  // three chasing arrows (clockwise) around a bin
  const cx = 13.5, cy = 13, Ro = 12.5, Ri = 9, Rc = (Ro + Ri) / 2;
  for (let y = 0; y < 28; y++) for (let x = 0; x < 28; x++) {
    const r = Math.hypot(x - cx, y - cy);
    const deg = ((Math.atan2(y - cy, x - cx) * 180) / Math.PI + 360 + 100) % 120;
    const shade = x + y < 22 ? 'S' : x + y > 31 ? 'U' : 'T';
    if (deg >= 50 && r <= Ro && r >= Ri) { c.px(x, y, shade); continue; }
    if (deg < 40) {
      const along = ((deg) * Math.PI / 180) * Rc; // 0 at head base, grows toward tip
      const half = 5.2 * (1 - along / 6.5);
      if (along <= 6.5 && Math.abs(r - Rc) <= half) c.px(x, y, shade === 'U' ? 'U' : x + y < 22 ? 'S' : 'T');
    }
  }
  // bin
  c.rect(9, 8, 10, 2, (i, j) => (j ? 'e' : 'd'));
  c.rect(12, 7, 4, 1, 'f');
  c.rect(10, 10, 8, 9, (i) => (i < 2 ? 'e' : i > 5 ? 'n' : 'f'));
  for (const x of [12, 15]) c.rect(x, 11, 1, 7, 'm');
});

const offshore_platform = icon((c) => {
  // sea
  c.rect(0, 20, 28, 8, (i, j) => (j === 0 ? (i % 6 < 3 ? 'G' : 'H') : (i + j * 5) % 10 === 0 ? 'G' : j > 3 ? 'I' : 'H'));
  // legs + bracing
  for (const x of [4, 12, 20]) c.rect(x, 14, 2, 10, (i) => (i ? 'n' : 'm'));
  c.line(5, 15, 12, 20, 'n').line(12, 15, 5, 20, 'n').line(13, 15, 20, 20, 'n').line(20, 15, 13, 20, 'n');
  // deck
  c.rect(1, 12, 25, 3, (i, j) => (j === 0 ? 'W' : j === 1 ? 'X' : 'z'));
  c.box(15, 8, 8, 4, ['J', 'K', 'L']);
  c.rect(16, 9, 5, 1, 'G');
  // derrick
  for (let j = 0; j < 11; j++) {
    const hw = 0.5 + j * 0.3;
    c.px(8 - hw, 1 + j, 'r').px(8 + hw, 1 + j, 't');
    if (j % 3 === 2) c.rect(Math.round(8 - hw), 1 + j, Math.round(2 * hw), 1, 'r');
  }
  c.px(8, 0, 'x');
  // flare boom + flame
  c.line(22, 11, 26, 6, 'f');
  c.put(24, 0, '.V.', 'VWV', 'WXW', '.WX', '..X');
});

const sam_battery = icon((c) => {
  c.ground();
  // sandbag ring
  c.put(0, 22, '.PPQPPQPPQ........PQPPQPPQ.', 'PQRPQRPQRPQPQPQPQPQRPQRPQRPR', 'QRQRQRQRQRQRQRQRQRQRQRQRQRQR');
  // turntable + mount
  c.rect(8, 18, 12, 4, (i, j) => (j === 0 ? 'u' : i > 9 ? 'w' : 'v'));
  c.put(10, 14, '.uuuv', 'uuvvvw', 'uvvvvw', 'vvvvww');
  // twin barrels raised to the upper right
  c.line(13, 14, 24, 3, 'n').line(14, 14, 25, 3, 'p');
  c.line(15, 16, 26, 5, 'n').line(16, 16, 27, 5, 'p');
  c.put(23, 2, 'mm').put(25, 4, 'mm');
  c.put(11, 12, 'uv', 'uvw', '.vw');
  // flak puffs
  c.put(1, 1, '.MMN.', 'MNXNN', 'NWVXO', '.NNO.');
  c.put(7, 5, '.MN.', 'MWXN', '.NO.');
  c.put(14, 0, '.MN', 'NVO', '.O');
});

const clinic = icon((c) => {
  c.ground();
  // white clinic
  c.box(2, 10, 17, 15, ['J', 'K', 'L']);
  c.rect(1, 9, 19, 1, 'L').rect(2, 8, 17, 1, 'K');
  for (const x of [4, 8, 12]) c.rect(x, 20, 2, 3, 'H').px(x, 20, 'G');
  c.rect(15, 19, 3, 6, 'H').rect(15, 19, 1, 6, 'G');
  // red cross
  c.rect(8, 11, 4, 8, (i) => (i ? 'y' : 'x'));
  c.rect(6, 13, 8, 4, (i, j) => (j === 0 ? 'x' : 'y'));
  c.rect(12, 14, 2, 3, 'z').rect(10, 17, 2, 2, 'z');
  // DNA helix
  for (let y = 0; y < 26; y++) {
    const s = Math.sin(y * 0.52);
    const xa = 23 + s * 3, xb = 23 - s * 3;
    const front = Math.cos(y * 0.52) > 0;
    if (y % 3 === 1) c.line(Math.min(xa, xb) + 1, y, Math.max(xa, xb) - 1, y, 'k');
    c.px(front ? xb : xa, y, front ? '8' : '9');
    c.px(front ? xa : xb, y, front ? '4' : '5');
    c.px((front ? xa : xb) + 1, y, front ? '5' : '6');
  }
});

const atomics_lab = icon((c) => {
  c.ground();
  // concrete bunker (half-dome)
  c.ell(13.5, 25, 12.5, 11, (x, y, dx, dy) => (y > 24 ? null : dx + dy < -1.0 ? 'M' : dx > 0.45 ? 'O' : 'N'));
  // hazard stripe band
  c.rect(1, 20, 26, 3, (i, j) => ((i + j) % 4 < 2 ? 'q' : 'o'));
  c.rect(11, 21, 6, 4, 'p').rect(11, 20, 6, 1, 'o');
  // atom
  c.ring(13.5, 9, 10, 3.2, 1.1, (x) => (x < 11 ? '7' : '8'));
  const rot = (a) => (x, y) => {
    const u = (x - 13.5) * Math.cos(a) + (y - 9) * Math.sin(a);
    const v = -(x - 13.5) * Math.sin(a) + (y - 9) * Math.cos(a);
    const o = (u / 10) ** 2 + (v / 3.2) ** 2, i = (u / 8.9) ** 2 + (v / 2.1) ** 2;
    return o <= 1 && i > 1;
  };
  for (const a of [Math.PI / 3, -Math.PI / 3]) for (let y = 0; y < 20; y++) for (let x = 0; x < 28; x++) if (rot(a)(x, y)) c.px(x, y, x < 12 ? '7' : '8');
  c.ell(13.5, 9, 2.2, 2.2, (x, y, dx, dy) => (dx + dy < -0.3 ? 'x' : 'y'));
  c.px(13, 8, 's');
});

const coinage = icon((c) => {
  // big standing coin
  c.ell(17.5, 10, 9, 9, (x, y, dx, dy) => (dx + dy < -0.9 ? 'q' : dx + dy > 0.8 ? 't' : 'r'));
  c.ring(17.5, 10, 7, 7, 1, (x, y) => (x + y < 27 ? 't' : 'q'));
  c.put(15, 6, '.qrr', 'qt..', '.qrr.', '...rt', 'qrrt.');
  // coin stacks
  const stack = (x, yb, n) => {
    for (let k = 0; k < n; k++) c.put(x, yb - k * 2, 'rrrrrrt', 'tttttti');
    c.put(x, yb - n * 2 + 1, '.qqqqr.');
  };
  stack(1, 24, 7);
  stack(8, 24, 4);
  c.put(0, 26, '..hhhhhhhhhhhhhhhhhhhhhhh', '...iiiiiiiiiiiiiiiiiiiiii');
  // striking hammer
  c.line(16, 25, 23, 18, 'h').line(17, 25, 24, 18, 'i');
  c.put(21, 14, '.dde', 'deef', 'deef', '.eff', '..f');
});

const ss_structure = icon((c) => {
  // lattice truss cube in 3/4
  const F = [[2, 9], [18, 9], [18, 25], [2, 25]], B = [[9, 2], [25, 2], [25, 18], [9, 18]];
  const beam = (a, b, hi = 'd', lo = 'f') => { c.line(a[0], a[1], b[0], b[1], hi); c.line(a[0] + 1, a[1] + 1, b[0] + 1, b[1] + 1, lo); };
  beam(B[0], B[1], 'e', 'f'); beam(B[1], B[2], 'e', 'f'); beam(B[2], B[3], 'e', 'f'); beam(B[3], B[0], 'e', 'f');
  c.line(9, 2, 25, 18, 'f');
  for (let k = 0; k < 4; k++) beam(F[k], B[k], 'e', 'f');
  c.line(2, 9, 25, 2, 'f');
  c.line(18, 9, 25, 18, 'f');
  beam(F[0], F[1]); beam(F[1], F[2]); beam(F[2], F[3], 'd', 'f'); beam(F[3], F[0]);
  c.line(2, 9, 18, 25, 'e').line(18, 9, 2, 25, 'e');
  for (const p of [...F, ...B]) c.rect(p[0], p[1], 2, 2, (i, j) => (i + j ? 'r' : 'q'));
});

const ss_component = icon((c) => {
  // plume
  c.put(4, 20, '.WVVVVVVVVVVVVVVVVW.', '..XWVVVVVVVVVVVVWX..', '...XWWVVssVVVWWX....', '....XXWWVVVVWWX.....', '.....XXWWWWWWX......', '.......XXWWXX.......', '.........XX.........');
  // bell nozzle
  for (let y = 9; y <= 19; y++) {
    const t = (y - 9) / 10;
    const hw = 3 + t * t * 7.5;
    c.rect(Math.round(13.5 - hw), y, Math.round(2 * hw) + 1, 1, (i, j, w) => (i < w * 0.28 ? 'D' : i > w * 0.7 ? 'F' : 'E'));
  }
  c.rect(4, 19, 20, 1, 'f');
  for (const y of [12, 15]) for (let x = 0; x < 28; x++) if (['D', 'E', 'F'].includes(c.get(x, y))) c.px(x, y, 'f');
  // combustion chamber + turbopumps
  c.rect(10, 3, 8, 6, (i) => (i < 2 ? 'd' : i > 5 ? 'f' : 'e'));
  c.rect(9, 2, 10, 1, 'e');
  c.put(4, 3, '.qrt', 'qrrt', 'qrrt', '.rt.', '..tt').put(20, 3, 'qrt.', 'qrrt', 'qrrt', '.rt.', 'tt..');
  c.put(12, 0, 'nnnn', '.mn.');
  c.line(8, 5, 10, 5, 'r').line(18, 5, 19, 5, 't');
});

const ss_module = icon((c) => {
  const panel = (y) => c.rect(1, y, 26, 6, (i, j) => (i % 5 === 4 || j === 2 ? 'e' : j < 2 && i < 13 ? 'H' : 'I'));
  panel(0);
  panel(21);
  c.rect(13, 6, 2, 15, (i) => (i ? 'f' : 'd'));
  // pressurised cylinder
  c.rect(3, 9, 22, 9, (i, j) => (j < 2 ? 'J' : j > 6 ? 'L' : 'K'));
  c.rect(2, 10, 1, 7, 'K').rect(25, 10, 1, 7, 'L');
  for (const x of [3, 10, 17, 24]) c.rect(x, 9, 1, 9, (i, j) => (j < 3 ? 'e' : 'f'));
  for (const x of [6, 13, 20]) c.put(x, 12, 'GH', 'HI');
  c.px(6, 12, 's');
  c.put(0, 11, 'ee', 'df', 'df', 'ff').put(26, 11, 'ef', 'ef', 'ff', 'ff');
});

const supermarket = icon((c) => {
  c.ground();
  // flat-roofed white store with parapet
  c.box(2, 8, 24, 17, ['J', 'K', 'L']);
  c.rect(1, 7, 26, 1, 'e').px(1, 7, 'd').px(26, 7, 'f');
  // green sign band with lettering dots
  c.rect(4, 9, 20, 3, (i, j) => (j === 0 ? 'S' : i === 19 ? 'U' : 'T'));
  for (const x of [6, 8, 9, 11, 13, 14, 16, 18, 19, 21]) c.px(x, 10, x % 3 ? 'q' : 'V');
  // glass shopfront + sliding doors
  c.rect(3, 15, 22, 10, (i, j) => (i % 5 === 0 ? 'f' : j < 2 && i < 12 ? 'G' : j > 7 ? 'I' : 'H'));
  c.rect(11, 16, 6, 9, (i) => (i === 0 || i === 5 ? 'e' : i === 3 ? 'f' : i < 3 ? 'H' : 'I'));
  c.px(12, 17, 's').px(4, 16, 's');
  // green / white striped awning, sloping out
  for (let j = 0; j < 3; j++)
    c.rect(3 - j, 12 + j, 22 + 2 * j, 1, (i) => (((3 - j + i) >> 1) % 2 ? (j < 2 ? 'S' : 'T') : j < 2 ? 'J' : 'K'));
  for (let x = 0; x < 28; x += 2) if (((x >> 1) % 2)) c.put(x, 15, 'TU');
  // produce crates out front: apples (left), oranges (middle), wheat sheaf (right)
  const crate = (x, top) => {
    c.box(x, 21, 6, 4, ['g', 'h', 'i']);
    c.rect(x, 22, 6, 1, 'i');
    c.put(x, 19, ...top);
  };
  crate(1, ['.xyxy.', 'xyzyxz']);
  crate(8, ['.WXWX.', 'WXWXWX']);
  crate(21, ['.qrqr.', 'qrtrqt']);
  c.put(22, 15, '.q.q.', 'qrqrq', '.rtr.', '.hhh.');
  // shopping cart
  c.put(14, 20, 'e.....', 'deeeef', '.efef.', '.eeef.', '..n.n.');
});

const superhighways = icon((c) => {
  c.ground();
  // lower road running under the overpass
  c.rect(0, 20, 28, 6, (i, j) => (j === 0 ? 'e' : j === 5 ? 'p' : j === 3 && i % 4 < 2 ? 'q' : j > 3 ? 'n' : 'm'));
  // yellow cab + blue car on the lower road
  c.put(1, 21, '.qqr.', 'qGGrt', 'rrrrt', '.o.o.');
  c.put(20, 22, '.HHI', 'HHHII', '.o.o.');
  // slim concrete pylons with hammerhead caps
  for (const x of [5, 13, 21]) {
    c.rect(x, 11, 3, 10, (i) => (i === 0 ? 'M' : i === 2 ? 'O' : 'N'));
    c.put(x - 2, 10, 'MMMMMNO', '.MNNNO.');
  }
  // elevated deck: parapet, four lanes seen from above, girder face
  c.rect(0, 2, 28, 1, (i) => (i % 3 === 0 ? 'e' : 'd'));
  c.rect(0, 3, 28, 5, (i, j) => (j === 2 ? 'r' : (j === 1 || j === 3) && i % 4 < 2 ? 'J' : j < 2 ? 'm' : 'n'));
  c.rect(0, 8, 28, 1, 'e');
  c.rect(0, 9, 28, 1, 'O');
  // cars on the deck: red (westbound) and white (eastbound)
  c.put(4, 3, '.xxy.', 'xGGyz');
  c.put(17, 6, '.JJK.', 'JGGKL');
  // green direction sign on a gantry
  c.rect(25, 0, 1, 2, 'f');
  c.put(21, 0, 'STTT', 'TsTU');
});

export default {
  palace, barracks, granary, temple, library, marketplace, walls, courthouse,
  aqueduct, harbor, colosseum, cathedral, university, bank, coastal_defense, sewer,
  factory, power_plant, stock_exchange, port, police, research_lab, airport, mfg_plant,
  mass_transit, recycling, offshore_platform, sam_battery, clinic, atomics_lab, coinage,
  ss_structure, ss_component, ss_module, supermarket, superhighways,
};
