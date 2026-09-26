/**
 * The High Council: five fictional advisors as 48×48 pixel busts, three expressions each
 * (neutral, pleased, worried), in four era costumes (ancient, medieval, industrial,
 * modern). Same toolkit and palette as the unit sprites, light from the top-left,
 * 1px dark outline. 100% original characters, fully deterministic.
 *
 * Identity (face, skin, hair, signature colour) never changes; costume, headgear and
 * props do:
 *
 *   Steward  Aldric Venn   grey-bearded elder, bald crown       GREEN
 *            toga + wax tablet → fur robe + chain of office → frock coat + watch chain → suit + tie
 *   Merchant Sabra Quill   deep skin, headwrap, gold hoops      SAFFRON / RED
 *            linen wrap + chiton + obol → silks + sash → bodice + ledger → blazer + phone
 *   Scholar  Ilyan Thorne  round spectacles, unruly brown hair  LAPIS
 *            himation + scroll → lapis gown + quill → tweed + bow tie + pencil → lab coat + badge
 *   Marshal  Brenna Stahl  cropped ginger hair, brow scar       RED
 *            bronze helm + cuirass + spear → steel pauldrons → redcoat + shako → fatigues + beret
 *   Envoy    Casimir Dove  olive skin, waxed moustache          PURPLE
 *            laurel + himation + herald's staff → plumed hat + ruff → top hat + tailcoat → suit + pin
 */
import { C } from '../icons/buildings.mjs';
import { Frame, grid, stamp, outline } from '../lib.mjs';

export const AW = 48;
export const AH = 48;
export const ADVISOR_ORDER = ['domestic', 'trade', 'science', 'military', 'foreign'];
export const MOODS = ['neutral', 'pleased', 'worried'];
export const ADVISOR_ERAS = ['ancient', 'medieval', 'industrial', 'modern'];

const hex = (h, a = 255) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16), a];
/** Extra ramps (keys unused by the shared palette). */
const XPAL = {
  // deep skin
  '!': hex('#b87a52'), '%': hex('#8f5a38'), '&': hex('#643a22'),
  // olive skin
  '*': hex('#e6b88c'), '+': hex('#c28e62'), '=': hex('#94603c'),
  // grey hair / beard
  '?': hex('#e4e0da'), '@': hex('#b4aea4'), '$': hex('#7e786e'),
  // ginger hair
  '^': hex('#f08a3c'), '~': hex('#c05a1c'), '0': hex('#7e3410'),
  // blush / lips
  '<': hex('#e88a7a'), '>': hex('#c05a4a'),
  // deep lapis
  '(': hex('#1e3f73'),
  // navy cloth
  ')': hex('#4a5f8c'), '[': hex('#2f3f66'), ']': hex('#1b2544'),
  // bronze
  '{': hex('#f0c070'), '}': hex('#c0843a'), '|': hex('#7a4c1c'),
  // charcoal suit
  ';': hex('#5a5f6a'), ':': hex('#3c404a'), ',': hex('#262930'),
  // wine
  '-': hex('#b0405a'), '_': hex('#7e2440'), '/': hex('#4e1428'),
  // tweed brown
  '"': hex('#a88a62'), "'": hex('#7c6444'), '`': hex('#54422c'),
};

function skinOf(tone) {
  return tone === 'deep' ? ['!', '%', '&'] : tone === 'olive' ? ['*', '+', '='] : ['a', 'b', 'c'];
}

/* ------------------------------------------------------------------ */
/* Shared anatomy                                                       */
/* ------------------------------------------------------------------ */

/** Head, ears, neck in a skin ramp. */
function head(c, [hi, mid, dk]) {
  c.rect(20, 30, 8, 7, mid).rect(26, 30, 2, 7, dk);
  c.ell(24, 21, 8, 10, (x, y, dx, dy) => (dx < -0.45 && dy < 0.3 ? hi : dx > 0.55 || dy > 0.75 ? dk : mid));
  c.rect(15, 20, 1, 4, mid).rect(32, 20, 1, 4, dk);
  c.px(24, 23, dk).px(24, 24, dk).px(23, 25, dk).px(24, 22, mid);
}

/** Eyes, brows, mouth for a mood. `ink`: brow colour. */
function face(c, mood, skin, { ink = 'Y', glasses = false, lip = '>' } = {}) {
  const [, mid, dk] = skin;
  const eye = (x, inner) => {
    c.px(x, 21, inner ? 's' : 'Y').px(x + 1, 21, inner ? 'Y' : 's');
    c.px(x, 22, mid).px(x + 1, 22, mid);
    c.px(x, 20, dk).px(x + 1, 20, dk);
  };
  if (mood === 'pleased') {
    for (const x of [19, 27]) c.px(x, 21, dk).px(x + 1, 21, dk).px(x - 1, 22, dk).px(x + 2, 22, dk).px(x, 22, mid).px(x + 1, 22, mid);
  } else {
    eye(19, true);
    eye(27, false);
  }
  if (mood === 'neutral') {
    c.rect(18, 19, 4, 1, ink).rect(26, 19, 4, 1, ink);
    c.rect(22, 28, 5, 1, dk);
  } else if (mood === 'pleased') {
    c.rect(18, 18, 4, 1, ink).rect(26, 18, 4, 1, ink);
    c.px(21, 27, dk).px(27, 27, dk).rect(22, 28, 5, 1, dk).rect(23, 29, 3, 1, lip).rect(23, 28, 3, 1, 's');
    c.px(18, 25, '<').px(19, 25, '<').px(29, 25, '<').px(30, 25, '<');
  } else {
    c.px(18, 20, ink).px(19, 20, ink).px(20, 19, ink).px(21, 18, ink);
    c.px(26, 18, ink).px(27, 19, ink).px(28, 20, ink).px(29, 20, ink);
    c.rect(23, 28, 3, 1, dk).px(22, 29, dk).px(26, 29, dk);
    c.px(33, 16, 'G').px(33, 17, 'H').px(34, 17, 'G');
  }
  if (glasses) {
    for (const x of [18, 26]) {
      c.rect(x, 20, 4, 1, 't').rect(x, 23, 4, 1, 't').rect(x - 1, 21, 1, 2, 't').rect(x + 4, 21, 1, 2, 't');
      c.px(x, 21, c.get(x, 21) === 's' ? 'G' : c.get(x, 21));
    }
    c.rect(22, 21, 4, 1, 't');
  }
}

/** Shoulders: a rounded torso block in a 3-tone ramp. */
function torso(c, [hi, mid, dk], y = 36) {
  for (let j = 0; j < 48 - y; j++) {
    const inset = Math.max(0, 4 - j);
    for (let x = 5 + inset; x <= 42 - inset; x++) {
      const t = (x - 5) / 37;
      c.px(x, y + j, t < 0.25 ? hi : t > 0.75 ? dk : mid);
    }
  }
}

/** Half-width of a V opening at row j of `depth`. */
const halfAt = (j, depth, halfTop) => Math.max(0, Math.round(halfTop * (1 - j / depth)));

/** A V-shaped opening at the neck, `depth` rows deep, filled by fill(x, y, edge). */
function vee(c, y0, depth, halfTop, fill) {
  for (let j = 0; j <= depth; j++) {
    const half = halfAt(j, depth, halfTop);
    for (let x = 24 - half; x < 24 + half; x++) c.px(x, y0 + j, fill(x, y0 + j, x === 24 - half ? -1 : x === 23 + half ? 1 : 0));
  }
}

/** Lapels either side of a V: a lit left lapel and a shaded right one. */
function lapels(c, y0, depth, halfTop, [hi, , dk], w = 2) {
  for (let j = 0; j <= depth; j++) {
    const half = halfAt(j, depth, halfTop);
    for (let k = 0; k < w; k++) {
      c.px(24 - half - 1 - k, y0 + j, k === 0 ? hi : dk);
      c.px(24 + half + k, y0 + j, k === 0 ? dk : hi);
    }
  }
}

/** Shirt collar points either side of the neck. */
function collar(c, y = 35, col = 'J', sh = 'K') {
  c.put(18, y, `${col}${col}${col}`, `.${col}${col}`, `..${sh}`);
  c.put(27, y, `${col}${col}${sh}`, `${col}${sh}.`, `${sh}..`);
}

/** Necktie: knot then a blade widening downwards. */
function necktie(c, [hi, mid, dk], y0 = 36, y1 = 47) {
  c.rect(23, y0, 2, 2, mid).px(23, y0, hi);
  for (let y = y0 + 2; y <= y1; y++) {
    if (y - y0 < 4) c.px(23, y, hi).px(24, y, mid);
    else c.px(22, y, hi).px(23, y, mid).px(24, y, mid).px(25, y, dk);
  }
}

/**
 * A toga / himation: plain cloth with one broad overfold running from the left shoulder
 * to the right hip (border stripe on its upper edge) and two soft folds below it.
 */
function drape(c, [hi, mid, dk], stripe, y = 36) {
  torso(c, [hi, mid, dk], y);
  c.ell(24, y, 6, 2.2, (x, yy, dx) => (dx < 0 ? mid : dk));
  const on = (x, yy, ch) => c.get(x, yy) !== '.' && c.px(x, yy, ch);
  for (let k = 0; k <= 36; k++) {
    const x = 6 + k, top = y + 1 + Math.round(k * 0.3);
    on(x, top, stripe ? stripe[0] : hi);
    on(x, top + 1, stripe ? stripe[1] : hi);
    on(x, top + 2, hi);
    on(x, top + 3, k > 26 ? mid : hi);
    on(x, top + 4, dk);
  }
  // soft folds under the overfold
  for (const [x0, y0] of [[11, 43], [17, 45]]) c.line(x0, y0, x0 + 3, y0 + 3, dk).line(x0 + 1, y0, x0 + 4, y0 + 3, mid);
}

/** A small round medallion / pin. */
function pin(c, x, y, r, [hi, mid]) {
  c.ell(x, y, r, r, (xx, yy, dx) => (dx < 0 ? hi : mid));
}

/* ------------------------------------------------------------------ */
/* Advisors: identity (head, hair, face) + era costume                  */
/* ------------------------------------------------------------------ */

const STEWARD = {
  skin: skinOf('light'),
  head(c, mood, era) {
    const skin = this.skin;
    head(c, skin);
    // a fringe of grey around a bald crown, long at the sides
    c.ell(24, 17, 9.5, 8, (x, y, dx, dy) => (dy > -0.25 && Math.abs(dx) > 0.78 ? (dx < 0 ? '?' : '$') : null));
    c.rect(15, 15, 2, 9, '@').rect(31, 15, 2, 9, '$').px(15, 15, '?').px(16, 14, '?').px(31, 14, '@');
    c.px(20, 12, 'a').px(21, 12, 'a').px(22, 11, 'a');
    // beard: long in antiquity, trimmed in the modern age
    const len = era === 'ancient' ? 6.5 : era === 'modern' ? 4 : 5;
    c.ell(24, 29 + (len - 5) * 0.7, 7, len, (x, y, dx, dy) => (dy < -0.25 && Math.abs(dx) < 0.45 ? null : dx < -0.3 ? '?' : dx > 0.4 ? '$' : '@'));
    c.rect(22, 26, 5, 1, '@');
    face(c, mood, skin, { ink: '$' });
    if (mood === 'pleased') c.rect(22, 28, 5, 1, 'c').rect(23, 28, 3, 1, 's');
    if (era === 'ancient') {
      // a gold-leaf circlet of an elder of the city
      for (let x = 16; x <= 32; x += 2) c.px(x, 13 + (Math.abs(x - 24) > 5 ? 1 : 0), 'S').px(x + 1, 13 + (Math.abs(x - 24) > 5 ? 1 : 0), 'T');
    }
  },
  body: {
    ancient(c) {
      drape(c, ['j', 'k', 'l'], ['S', 'T']);
    },
    medieval(c) {
      torso(c, ['S', 'T', 'U']);
      c.rect(10, 35, 28, 3, 'k').rect(10, 35, 28, 1, 'j').rect(34, 36, 4, 2, 'l');
    },
    industrial(c) {
      // black frock coat, green waistcoat, white stock
      torso(c, ['n', 'p', 'o']);
      vee(c, 35, 12, 7, (x, y, e) => (e ? 'U' : x < 22 ? 'S' : 'T'));
      lapels(c, 35, 12, 7, ['m', 'p', 'o'], 2);
      collar(c, 34);
      c.rect(21, 35, 6, 3, 'J').rect(21, 37, 6, 1, 'K').px(24, 36, 'k');
      for (const y of [41, 44]) c.px(24, y, 'r');
    },
    modern(c) {
      torso(c, [';', ':', ',']);
      vee(c, 35, 12, 6, (x, y, e) => (e ? 'K' : 'J'));
      lapels(c, 35, 12, 6, [';', ':', ','], 2);
      collar(c, 34);
      necktie(c, ['S', 'T', 'U'], 36, 47);
    },
  },
  props: {
    ancient(c) {
      // wax tablet and bronze stylus
      c.box(29, 39, 10, 9, ['g', 'h', 'i']).rect(30, 40, 8, 7, 'v').rect(31, 41, 6, 1, 'u').rect(31, 43, 5, 1, 'u').rect(31, 45, 6, 1, 'u');
      c.line(27, 47, 33, 37, 'r').px(33, 37, 'q');
    },
    medieval(c) {
      for (let x = 12; x <= 36; x++) {
        const y = 37 + Math.round(Math.sin(((x - 12) / 24) * Math.PI) * 6);
        c.px(x, y, (x & 1) ? 'q' : 'r');
      }
      c.rect(23, 43, 3, 3, 'r').px(23, 43, 'q').rect(24, 46, 1, 2, 't').px(25, 47, 't');
    },
    industrial(c) {
      // a watch chain across the waistcoat
      for (let x = 19; x <= 28; x++) c.px(x, 43 + Math.round(Math.sin(((x - 19) / 9) * Math.PI) * 1.6), (x & 1) ? 'q' : 'r');
      pin(c, 28, 44, 1.5, ['q', 'r']);
      // green ribbon of office in the lapel
      c.rect(33, 39, 2, 4, 'S').px(34, 42, 'U').px(33, 43, 'T');
    },
    modern(c) {
      // lapel pin and a fountain pen in the breast pocket
      pin(c, 15, 40, 1.4, ['S', 'T']);
      c.rect(31, 42, 5, 1, ',').rect(32, 39, 1, 3, 'r').rect(34, 40, 1, 2, 'd').px(32, 39, 'q');
    },
  },
};

const MERCHANT = {
  skin: skinOf('deep'),
  head(c, mood, era) {
    const skin = this.skin;
    head(c, skin);
    const [hi, mid, dk, band] = {
      ancient: ['j', 'k', 'l', 'y'],
      medieval: ['V', 'W', 'X', 'y'],
      industrial: ['x', 'y', 'z', 'r'],
      modern: ['V', 'W', 'X', '8'],
    }[era];
    c.ell(24, 13, 10, 7, (x, y, dx, dy) => (dy > 0.55 ? null : dx < -0.4 ? hi : dx > 0.45 ? dk : mid));
    c.rect(14, 14, 20, 2, mid).rect(14, 15, 20, 1, dk);
    if (era === 'ancient') {
      // plain linen wrap, a woven red band and a gold diadem pin
      c.rect(14, 13, 20, 1, band).rect(14, 12, 20, 1, 'x').px(24, 12, 'q').px(24, 13, 'r').px(24, 11, 'q');
      c.line(17, 9, 20, 7, hi).line(28, 7, 31, 9, dk);
    } else if (era === 'medieval') {
      c.ell(31, 9, 3, 3, (x, y, dx) => (dx < 0 ? hi : mid));
      c.line(16, 11, 30, 7, band);
    } else if (era === 'industrial') {
      // a crimson wrap tied high, brass pin
      c.ell(24, 11, 11, 8.5, (x, y, dx, dy) => (dy > 0.45 ? null : dx < -0.4 ? hi : dx > 0.45 ? dk : mid));
      c.rect(13, 14, 22, 2, mid).rect(13, 15, 22, 1, dk);
      // crossing pleats
      c.line(15, 11, 25, 4, dk).line(16, 12, 26, 5, hi).line(33, 11, 24, 5, dk).line(20, 13, 29, 6, hi);
      pin(c, 31, 12, 1.5, ['q', 'r']);
    } else {
      // a bold printed wrap: saffron with teal diamonds, knot to the side
      for (const [x, y] of [[18, 10], [22, 8], [26, 10], [30, 9], [19, 13], [27, 13], [23, 12]]) c.px(x, y, band).px(x + 1, y, '9');
      c.ell(32, 7, 3.5, 3, (x, y, dx) => (dx < 0 ? hi : mid)).px(32, 7, band);
    }
    face(c, mood, skin, { ink: '&', lip: 'z' });
    for (const x of [15, 32]) c.px(x, 25, 'q').px(x, 26, 'r').px(x - (x < 24 ? 1 : -1), 26, 'r').px(x, 27, 'q');
  },
  body: {
    ancient(c) {
      // saffron chiton pinned at both shoulders
      torso(c, ['V', 'W', 'X']);
      c.ell(24, 36, 7, 2, (x, y, dx) => (dx < 0 ? '!' : '%'));
      for (const x of [16, 21, 27, 32]) c.line(x, 40, x - 1, 47, 'X');
      c.rect(7, 45, 34, 2, 'y').rect(7, 45, 34, 1, 'x');
      for (const x of [12, 36]) pin(c, x, 38, 1.6, ['q', 'r']);
    },
    medieval(c) {
      torso(c, ['W', 'X', 'z']);
      c.line(10, 37, 34, 47, 'y').line(11, 37, 35, 47, 'x').line(12, 37, 36, 47, 'y');
    },
    industrial(c) {
      // a wine bodice with brass buttons, high white collar, saffron shawl
      torso(c, ['-', '_', '/']);
      c.rect(20, 33, 8, 4, 'J').rect(20, 36, 8, 1, 'K').px(21, 33, 's').px(27, 34, 'K');
      c.rect(23, 37, 2, 11, '/');
      for (const y of [39, 42, 45]) c.px(22, y, 'q').px(25, y, 'r');
      c.ell(11, 38, 6, 3, (x, y, dx) => (dx < 0 ? 'V' : 'W')).ell(37, 38, 6, 3, (x, y, dx) => (dx < 0 ? 'W' : 'X'));
    },
    modern(c) {
      // a red blazer over a cream blouse
      torso(c, ['x', 'y', 'z']);
      vee(c, 35, 11, 6, (x, y, e) => (e ? 'L' : x < 23 ? 'j' : 'K'));
      lapels(c, 35, 11, 6, ['x', 'z', 'z'], 2);
    },
  },
  props: {
    ancient(c) {
      // a silver obol on a leather cord
      c.line(20, 36, 23, 39, 'i').line(28, 36, 25, 39, 'i');
      c.ell(24, 41, 2.4, 2.4, (x, y, dx) => (dx < 0 ? 'd' : 'e')).px(24, 41, 'f');
    },
    medieval(c) {
      c.ell(24, 40, 2.4, 2.4, (x, y, dx) => (dx < 0 ? 'q' : 'r')).px(24, 37, 'r').px(24, 38, 'r');
    },
    industrial(c) {
      // a clasped ledger held to the chest
      c.box(29, 38, 10, 10, ['h', 'i', 'C']).rect(30, 39, 8, 1, 'j').rect(38, 39, 1, 8, 'k');
      c.rect(33, 42, 2, 3, 'r').px(33, 42, 'q');
    },
    modern(c) {
      // gold chain and a phone in hand, screen aglow
      for (let x = 19; x <= 29; x++) c.px(x, 36 + Math.round(Math.sin(((x - 19) / 10) * Math.PI) * 3), x & 1 ? 'q' : 'r');
      c.box(31, 38, 7, 10, ['n', 'p', 'o']).rect(32, 39, 5, 7, 'H').rect(32, 39, 5, 2, 'G').px(34, 46, 'm');
      c.rect(30, 44, 2, 4, '!').rect(38, 43, 1, 4, '%');
    },
  },
};

const SCHOLAR = {
  skin: skinOf('light'),
  head(c, mood, era) {
    const skin = this.skin;
    head(c, skin);
    c.ell(24, 13, 9.5, 6, (x, y, dx, dy) => (dy > 0.5 && Math.abs(dx) < 0.55 ? null : dx < -0.3 ? 'g' : dx > 0.4 ? 'i' : 'h'));
    const tufts = era === 'industrial' ? [[15, 10], [33, 11], [14, 13]] : [[15, 9], [18, 7], [22, 6], [27, 6], [31, 8], [33, 11], [14, 13]];
    for (const [x, y] of tufts) c.px(x, y, 'h');
    if (era === 'industrial') c.line(20, 8, 22, 12, 'i');
    c.rect(15, 15, 2, 6, 'h').rect(31, 15, 2, 6, 'i');
    if (era === 'ancient') c.rect(15, 13, 18, 1, 'H').px(15, 13, 'G').rect(30, 13, 3, 1, 'I');
    face(c, mood, skin, { ink: 'i', glasses: true });
  },
  body: {
    ancient(c) {
      drape(c, ['J', 'K', 'L'], ['H', 'I']);
    },
    medieval(c) {
      torso(c, ['H', 'I', '(']);
      c.rect(20, 36, 3, 6, 'J').rect(25, 36, 3, 6, 'K');
    },
    industrial(c) {
      // tweed jacket, lapis waistcoat, white shirt, red bow tie
      torso(c, ['"', "'", '`']);
      vee(c, 35, 12, 7, (x, y, e) => (e ? '(' : x < 22 ? 'H' : 'I'));
      vee(c, 35, 6, 3, () => 'J');
      lapels(c, 35, 12, 7, ['"', '`', '`'], 2);
      collar(c, 34);
      c.put(21, 35, 'xy.yz', 'yyxzz', 'xz.zz');
      for (const y of [43, 46]) c.px(24, y, 'd');
      for (const [x, y] of [[9, 40], [12, 44], [15, 38], [33, 41], [37, 45], [40, 42], [11, 47], [35, 47]]) c.px(x, y, 'P');
    },
    modern(c) {
      // white lab coat over a lapis shirt
      torso(c, ['J', 'K', 'L']);
      vee(c, 35, 11, 6, (x, y, e) => (e ? '(' : 'I'));
      c.rect(23, 38, 2, 9, 'H');
      lapels(c, 35, 11, 6, ['J', 'L', 'L'], 2);
      collar(c, 34, 'H', 'I');
      c.line(13, 41, 13, 47, 'L');
    },
  },
  props: {
    ancient(c) {
      // a scroll held across the chest
      c.rect(26, 40, 13, 5, 'j').rect(26, 44, 13, 1, 'k').rect(28, 41, 8, 1, 'l').rect(28, 43, 6, 1, 'l');
      c.ell(26, 42, 1.6, 3, (x, y, dx) => (dx < 0 ? 'g' : 'h')).ell(39, 42, 1.6, 3, (x, y, dx) => (dx < 0 ? 'h' : 'i'));
      c.rect(29, 45, 3, 2, 'b').rect(34, 45, 3, 2, 'b');
    },
    medieval(c) {
      c.line(33, 22, 38, 8, 'J').line(34, 22, 39, 9, 'K').px(33, 23, 'n');
    },
    industrial(c) {
      c.line(33, 19, 37, 12, 'r').px(37, 12, 'b').px(38, 11, 'Y').px(33, 19, 'y');
    },
    modern(c) {
      // pens in the pocket and a clip-on ID badge
      c.rect(29, 41, 7, 1, 'L').rect(30, 38, 1, 3, 'I').rect(32, 39, 1, 2, 'y').rect(34, 38, 1, 3, 'n');
      c.box(14, 41, 6, 6, ['d', 'e', 'f']).rect(15, 42, 4, 2, 'H').rect(15, 45, 4, 1, 'n');
      c.line(16, 37, 16, 40, 'I');
    },
  },
};

const MARSHAL = {
  skin: skinOf('light'),
  head(c, mood, era) {
    const skin = this.skin;
    head(c, skin);
    c.ell(24, 13, 9, 5.5, (x, y, dx, dy) => (dy > 0.45 && Math.abs(dx) < 0.6 ? null : dx < -0.3 ? '^' : dx > 0.4 ? '0' : '~'));
    c.rect(15, 14, 2, 5, '~').rect(31, 14, 2, 5, '0');
    face(c, mood, skin, { ink: '0' });
    c.px(18, 17, 'x').px(19, 18, 'x').px(20, 19, 'c').px(21, 20, 'x');
    if (era === 'ancient') {
      // bronze helmet pushed up on the brow, red horsehair crest
      c.ell(24, 10, 9.5, 5.5, (x, y, dx, dy) => (dy > 0.55 ? null : dx < -0.35 ? '{' : dx > 0.45 ? '|' : '}'));
      c.rect(15, 12, 19, 2, '}').rect(15, 12, 19, 1, '{').rect(31, 12, 3, 2, '|');
      for (let x = 16; x <= 32; x++) {
        const top = 1 + Math.round(Math.abs(x - 24) / 3);
        c.rect(x, top, 1, 6 - top, x < 21 ? 'x' : x > 27 ? 'z' : 'y');
      }
      c.px(18, 11, 'q').px(19, 10, 'q');
    } else if (era === 'industrial') {
      // a tall navy shako with a brass plate and red plume
      c.rect(16, 3, 17, 10, (i) => (i < 3 ? ')' : i > 13 ? ']' : '['));
      c.rect(16, 3, 17, 1, ')').rect(15, 12, 19, 2, 'p').rect(15, 12, 19, 1, 'm');
      c.ell(24, 8, 2.5, 3, (x, y, dx) => (dx < 0 ? 'q' : 'r')).px(24, 8, 't');
      c.ell(24, 1.5, 2, 2.2, (x, y, dx) => (dx < 0 ? 'x' : 'y')).px(24, 3, 'z');
    } else if (era === 'modern') {
      // a red beret with a brass badge, pulled to the right
      c.ell(26, 11, 11, 4.5, (x, y, dx, dy) => (dy > 0.6 ? null : dx < -0.3 ? 'x' : dx > 0.5 ? 'z' : 'y'));
      c.rect(15, 13, 18, 2, 'z').rect(15, 13, 18, 1, 'y');
      pin(c, 19, 11, 1.6, ['q', 'r']);
    }
  },
  body: {
    ancient(c) {
      // red cloak behind a bronze muscle cuirass
      torso(c, ['x', 'y', 'z'], 37);
      c.rect(13, 38, 22, 10, (i) => (i < 5 ? '{' : i > 16 ? '|' : '}'));
      // pectorals and a centre line
      c.line(15, 42, 19, 43, '|').line(20, 43, 23, 42, '|').line(25, 42, 28, 43, '|').line(29, 43, 33, 42, '|');
      c.line(24, 43, 24, 47, '|').px(20, 46, '|').px(28, 46, '|');
      c.rect(13, 38, 22, 1, '{').rect(14, 39, 6, 1, '{');
      c.rect(12, 37, 6, 2, '{').rect(30, 37, 6, 2, '}');
    },
    medieval(c) {
      torso(c, ['x', 'y', 'z'], 37);
      c.ell(12, 39, 7, 4, (x, y, dx, dy) => (dy < -0.3 ? 'd' : dx > 0.4 ? 'f' : 'e'));
      c.ell(36, 39, 7, 4, (x, y, dx, dy) => (dy < -0.3 ? 'd' : dx > 0.4 ? 'f' : 'e'));
      c.rect(15, 41, 18, 7, (i) => (i < 4 ? 'd' : i > 13 ? 'f' : 'e'));
      c.rect(23, 42, 2, 5, 'r');
    },
    industrial(c) {
      // a redcoat with white crossbelts, navy standing collar, gold epaulettes
      torso(c, ['x', 'y', 'z']);
      c.rect(19, 34, 10, 3, '[').rect(19, 34, 10, 1, ')').px(20, 35, 'q').px(27, 35, 'q');
      c.line(11, 38, 29, 47, 'J').line(12, 38, 30, 47, 'K');
      c.line(37, 38, 19, 47, 'K').line(36, 38, 18, 47, 'J');
      for (const [x, d] of [[12, -1], [36, 1]]) {
        c.ell(x, 37, 5, 2.2, (xx, y, dx) => (dx * d > 0.3 ? 't' : dx * d < -0.3 ? 'q' : 'r'));
        for (let k = -4; k <= 4; k += 2) c.px(x + k, 40, 'r').px(x + k, 39, 'q');
      }
    },
    modern(c) {
      // olive fatigues, open collar with a sand tee
      torso(c, ['u', 'v', 'w']);
      vee(c, 35, 5, 4, () => 'P');
      collar(c, 34, 'u', 'v');
      c.rect(10, 40, 7, 5, 'v').rect(10, 40, 7, 1, 'u').rect(31, 40, 7, 5, 'w').rect(31, 40, 7, 1, 'v');
      c.px(13, 42, 'w').px(34, 42, 'n');
      c.rect(8, 37, 4, 2, 'z').px(9, 37, 'q').rect(36, 37, 4, 2, 'z').px(38, 37, 'q');
    },
  },
  props: {
    ancient(c) {
      // spear shaft over the shoulder
      c.line(39, 47, 43, 18, 'h').line(40, 47, 44, 18, 'i');
      c.put(42, 12, '.d.', 'dde', 'def', 'def', '.e.', '.h.');
    },
    medieval() {},
    industrial(c) {
      c.rect(30, 42, 3, 2, 'H').px(31, 42, 'y');
      pin(c, 31, 45, 1.5, ['q', 'r']);
    },
    modern(c) {
      // dog tags on a ball chain
      c.line(21, 36, 23, 40, 'e').line(27, 36, 25, 40, 'e');
      c.rect(23, 41, 3, 4, 'd').px(25, 44, 'f').rect(26, 42, 1, 2, 'e');
    },
  },
};

const ENVOY = {
  skin: skinOf('olive'),
  head(c, mood, era) {
    const skin = this.skin;
    head(c, skin);
    c.rect(15, 14, 2, 8, 'Y').rect(31, 14, 2, 8, 'Y');
    if (era === 'ancient') {
      // curled black hair crowned with a gold laurel
      c.ell(24, 13, 9.5, 6, (x, y, dx, dy) => (dy > 0.5 && Math.abs(dx) < 0.6 ? null : dx > 0.4 ? 'o' : 'Y'));
      for (const [x, y] of [[18, 9], [21, 8], [26, 8], [29, 9]]) c.px(x, y, 'n');
      for (let k = 0; k < 8; k++) {
        const y = 14 - Math.round(Math.sin(((k / 7) * Math.PI) / 2) * 4);
        c.px(15 + k, y, 'r').px(15 + k, y - 1, k & 1 ? 'q' : 'V');
        c.px(33 - k, y, 't').px(33 - k, y - 1, k & 1 ? 'r' : 'q');
      }
    } else if (era === 'medieval') {
      c.ell(24, 11, 12, 3, (x, y, dx, dy) => (dy < -0.2 ? 'n' : 'p'));
      c.ell(24, 8, 7, 4.5, (x, y, dx) => (dx < -0.4 ? 'm' : dx > 0.4 ? 'p' : 'n'));
      c.rect(18, 10, 13, 1, 'q');
      for (let k = 0; k < 12; k++) {
        const x = 28 + k * 0.9, y = 8 - Math.sin((k / 11) * Math.PI) * 5;
        c.px(x, y, 'J').px(x, y + 1, k > 8 ? 'L' : 'K');
      }
    } else if (era === 'industrial') {
      // a silk top hat with a violet band
      c.ell(24, 13, 12, 2.2, (x, y, dx, dy) => (dy < -0.2 ? 'n' : 'p'));
      c.rect(17, 1, 15, 12, (i) => (i < 3 ? 'n' : i > 11 ? 'o' : 'p'));
      c.rect(17, 1, 15, 1, 'm').rect(17, 9, 15, 2, '5').rect(17, 9, 15, 1, '4').rect(29, 9, 3, 2, '6');
      c.px(18, 2, 'm').px(18, 3, 'm');
    } else {
      // slicked-back hair with a neat parting
      c.ell(24, 13, 9.5, 5.5, (x, y, dx, dy) => (dy > 0.5 && Math.abs(dx) < 0.6 ? null : dx > 0.4 ? 'o' : 'Y'));
      c.line(19, 9, 29, 8, 'n').line(20, 11, 30, 10, 'n').px(19, 10, 'm');
    }
    face(c, mood, skin, { ink: 'Y' });
    c.rect(21, 26, 7, 1, 'Y').px(20, 25, 'Y').px(28, 25, 'Y');
  },
  body: {
    ancient(c) {
      // a murex-purple himation over white, gold border, gold fibula
      drape(c, ['4', '5', '6'], ['q', 'r']);
      c.ell(24, 36, 6, 2, () => 'j');
      pin(c, 35, 38, 2.2, ['q', 'r']);
    },
    medieval(c) {
      torso(c, ['4', '5', '6']);
      c.ell(24, 35, 10, 2.6, (x, y, dx) => ((x & 1) ? 'J' : dx > 0.3 ? 'L' : 'K'));
      c.line(12, 38, 30, 47, 'q').line(13, 38, 31, 47, 'r');
      c.px(36, 41, 'q').px(35, 42, 'q').px(37, 42, 'q').px(36, 42, 's').px(36, 43, 'q');
    },
    industrial(c) {
      // black tailcoat, white wing collar and tie, violet sash with a silver star
      torso(c, ['n', 'p', 'o']);
      vee(c, 35, 12, 6, (x, y, e) => (e ? 'K' : 'J'));
      lapels(c, 35, 12, 6, ['m', 'o', 'o'], 2);
      collar(c, 34);
      c.put(21, 35, 'JJ.JJ', 'JKKKJ', 'KK.KK');
      c.line(11, 38, 30, 47, '4').line(12, 38, 31, 47, '5').line(13, 38, 32, 47, '6');
      c.px(36, 41, 'd').px(35, 42, 'd').px(37, 42, 'd').px(36, 42, 'q').px(36, 43, 'd');
    },
    modern(c) {
      torso(c, [')', '[', ']']);
      vee(c, 35, 12, 6, (x, y, e) => (e ? 'K' : 'J'));
      lapels(c, 35, 12, 6, [')', ']', ']'], 2);
      collar(c, 34);
      necktie(c, ['4', '5', '6'], 36, 47);
    },
  },
  props: {
    ancient(c) {
      // the herald's staff: a gilded wand with twin ribbons
      c.line(40, 47, 40, 20, 'r').line(41, 47, 41, 20, 't');
      pin(c, 40.5, 18, 2, ['q', 'r']);
      c.px(38, 22, 'J').px(39, 23, 'J').px(42, 23, 'K').px(43, 24, 'K').px(38, 27, 'J').px(39, 26, 'J').px(42, 26, 'K').px(43, 27, 'K');
    },
    medieval() {},
    industrial() {},
    modern(c) {
      c.put(31, 40, 'J4J.', '5555').rect(31, 42, 5, 1, ']');
      pin(c, 16, 40, 1.4, ['4', '5']);
      c.px(16, 40, 'q');
    },
  },
};

const PAINTERS = { domestic: STEWARD, trade: MERCHANT, science: SCHOLAR, military: MARSHAL, foreign: ENVOY };

/** 48×48 frame for one advisor, mood and era. */
export function advisorFrame(id, mood, era = 'medieval') {
  const a = PAINTERS[id];
  const c = C(AW, AH);
  a.body[era](c);
  a.head(c, mood, era);
  a.props[era](c);
  const f = new Frame(AW, AH);
  stamp(f, grid(c.toString()), 0, 0, { pal: XPAL, name: `${id}-${mood}-${era}` });
  outline(f);
  return f;
}

/** Sheet order: era-major, then advisor rows, then mood columns (row = era × 5 + advisor). */
export function advisorFrames() {
  const out = [];
  for (const era of ADVISOR_ERAS) for (const id of ADVISOR_ORDER) for (const mood of MOODS) out.push({ id, mood, era, frame: advisorFrame(id, mood, era) });
  return out;
}
