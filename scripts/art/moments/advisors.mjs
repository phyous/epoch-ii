/**
 * The High Council: five fictional advisors as 48×48 pixel busts, three expressions each
 * (neutral, pleased, worried). Same toolkit and palette as the unit sprites, light from
 * the top-left, 1px dark outline. 100% original characters.
 *
 *   Steward (domestic)  Aldric Venn   — grey-bearded elder, green robe, chain of office
 *   Merchant (trade)    Sabra Quill   — headwrap and gold hoops, saffron and red silks
 *   Scholar (science)   Ilyan Thorne  — round spectacles, unruly hair, lapis gown, quill
 *   Marshal (military)  Brenna Stahl  — cropped red hair, scar, steel pauldrons, red cape
 *   Envoy (foreign)     Casimir Dove  — plumed hat, ruff, murex doublet, waxed moustache
 */
import { C } from '../icons/buildings.mjs';
import { Frame, grid, stamp, outline } from '../lib.mjs';

export const AW = 48;
export const AH = 48;
export const ADVISOR_ORDER = ['domestic', 'trade', 'science', 'military', 'foreign'];
export const MOODS = ['neutral', 'pleased', 'worried'];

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
};

function skinOf(tone) {
  return tone === 'deep' ? ['!', '%', '&'] : tone === 'olive' ? ['*', '+', '='] : ['a', 'b', 'c'];
}

/** Head, ears, neck in a skin ramp. */
function head(c, [hi, mid, dk], { jaw = 0 } = {}) {
  // neck
  c.rect(20, 30, 8, 7, mid).rect(26, 30, 2, 7, dk);
  // face ellipse, lit from the top-left
  c.ell(24, 21, 8, 10 + jaw * 0.3, (x, y, dx, dy) => (dx < -0.45 && dy < 0.3 ? hi : dx > 0.55 || dy > 0.75 ? dk : mid));
  // ears
  c.rect(15, 20, 1, 4, mid).rect(32, 20, 1, 4, dk);
  // nose
  c.px(24, 23, dk).px(24, 24, dk).px(23, 25, dk).px(24, 22, mid);
}

/** Eyes, brows, mouth for a mood. `ink`: brow colour. */
function face(c, mood, skin, { ink = 'Y', glasses = false, lip = '>' } = {}) {
  const [, mid, dk] = skin;
  // eye sockets
  // pupils sit on the inner side so both eyes look at the viewer
  const eye = (x, inner) => {
    c.px(x, 21, inner ? 's' : 'Y').px(x + 1, 21, inner ? 'Y' : 's');
    c.px(x, 22, mid).px(x + 1, 22, mid);
    c.px(x, 20, dk).px(x + 1, 20, dk);
  };
  if (mood === 'pleased') {
    // smiling eyes: closed arcs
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
    // worried: inner brow ends lifted, a small downturned mouth, a bead of sweat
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

const PAINT = {
  domestic(c, mood) {
    const skin = skinOf('light');
    torso(c, ['S', 'T', 'U']);
    // fur-trimmed collar
    c.rect(10, 35, 28, 3, 'k').rect(10, 35, 28, 1, 'j').rect(34, 36, 4, 2, 'l');
    head(c, skin);
    // grey hair: receding, long at the sides
    // a fringe of grey around a bald crown, long at the sides
    c.ell(24, 17, 9.5, 8, (x, y, dx, dy) => (dy > -0.25 && Math.abs(dx) > 0.78 ? (dx < 0 ? '?' : '$') : null));
    c.rect(15, 15, 2, 9, '@').rect(31, 15, 2, 9, '$').px(15, 15, '?').px(16, 14, '?').px(31, 14, '@');
    c.px(20, 12, 'a').px(21, 12, 'a').px(22, 11, 'a');
    // beard
    c.ell(24, 29, 7, 5, (x, y, dx, dy) => (dy < -0.25 && Math.abs(dx) < 0.45 ? null : dx < -0.3 ? '?' : dx > 0.4 ? '$' : '@'));
    c.rect(22, 26, 5, 1, '@');
    face(c, mood, skin, { ink: '$' });
    if (mood === 'pleased') c.rect(22, 28, 5, 1, 'c').rect(23, 28, 3, 1, 's');
    // chain of office and key
    for (let x = 12; x <= 36; x++) {
      const y = 37 + Math.round(Math.sin(((x - 12) / 24) * Math.PI) * 6);
      c.px(x, y, (x & 1) ? 'q' : 'r');
    }
    c.rect(23, 43, 3, 3, 'r').px(23, 43, 'q').rect(24, 46, 1, 2, 't').px(25, 47, 't');
  },
  trade(c, mood) {
    const skin = skinOf('deep');
    torso(c, ['W', 'X', 'z']);
    // red silk sash
    c.line(10, 37, 34, 47, 'y').line(11, 37, 35, 47, 'x').line(12, 37, 36, 47, 'y');
    head(c, skin);
    // saffron headwrap with a knot
    c.ell(24, 13, 10, 7, (x, y, dx, dy) => (dy > 0.55 ? null : dx < -0.4 ? 'V' : dx > 0.45 ? 'X' : 'W'));
    c.rect(14, 14, 20, 2, 'W').rect(14, 15, 20, 1, 'X');
    c.ell(31, 9, 3, 3, (x, y, dx) => (dx < 0 ? 'V' : 'W'));
    c.line(16, 11, 30, 7, 'y');
    face(c, mood, skin, { ink: '&', lip: 'z' });
    // gold hoops
    for (const x of [15, 32]) c.px(x, 25, 'q').px(x, 26, 'r').px(x - (x < 24 ? 1 : -1), 26, 'r').px(x, 27, 'q');
    // coin pendant
    c.ell(24, 40, 2.4, 2.4, (x, y, dx) => (dx < 0 ? 'q' : 'r')).px(24, 37, 'r').px(24, 38, 'r');
  },
  science(c, mood) {
    const skin = skinOf('light');
    torso(c, ['H', 'I', '(']);
    // white collar bands
    c.rect(20, 36, 3, 6, 'J').rect(25, 36, 3, 6, 'K');
    head(c, skin);
    // unruly brown hair
    c.ell(24, 13, 9.5, 6, (x, y, dx, dy) => (dy > 0.5 && Math.abs(dx) < 0.55 ? null : dx < -0.3 ? 'g' : dx > 0.4 ? 'i' : 'h'));
    for (const [x, y] of [[15, 9], [18, 7], [22, 6], [27, 6], [31, 8], [33, 11], [14, 13]]) c.px(x, y, 'h');
    c.rect(15, 15, 2, 6, 'h').rect(31, 15, 2, 6, 'i');
    face(c, mood, skin, { ink: 'i', glasses: true });
    // quill behind the ear
    c.line(33, 22, 38, 8, 'J').line(34, 22, 39, 9, 'K').px(33, 23, 'n');
  },
  military(c, mood) {
    const skin = skinOf('light');
    // red cape behind, steel pauldrons
    torso(c, ['x', 'y', 'z'], 37);
    c.ell(12, 39, 7, 4, (x, y, dx, dy) => (dy < -0.3 ? 'd' : dx > 0.4 ? 'f' : 'e'));
    c.ell(36, 39, 7, 4, (x, y, dx, dy) => (dy < -0.3 ? 'd' : dx > 0.4 ? 'f' : 'e'));
    c.rect(15, 41, 18, 7, (i) => (i < 4 ? 'd' : i > 13 ? 'f' : 'e'));
    c.rect(23, 42, 2, 5, 'r');
    head(c, skin);
    // cropped ginger hair
    c.ell(24, 13, 9, 5.5, (x, y, dx, dy) => (dy > 0.45 && Math.abs(dx) < 0.6 ? null : dx < -0.3 ? '^' : dx > 0.4 ? '0' : '~'));
    c.rect(15, 14, 2, 5, '~').rect(31, 14, 2, 5, '0');
    face(c, mood, skin, { ink: '0' });
    // scar across the left brow
    c.px(18, 17, 'x').px(19, 18, 'x').px(20, 19, 'c').px(21, 20, 'x');
  },
  foreign(c, mood) {
    const skin = skinOf('olive');
    torso(c, ['4', '5', '6']);
    // ruff
    c.ell(24, 35, 10, 2.6, (x, y, dx) => ((x & 1) ? 'J' : dx > 0.3 ? 'L' : 'K'));
    head(c, skin);
    // black hair
    c.rect(15, 14, 2, 8, 'Y').rect(31, 14, 2, 8, 'Y');
    // plumed hat
    c.ell(24, 11, 12, 3, (x, y, dx, dy) => (dy < -0.2 ? 'n' : 'p'));
    c.ell(24, 8, 7, 4.5, (x, y, dx) => (dx < -0.4 ? 'm' : dx > 0.4 ? 'p' : 'n'));
    c.rect(18, 10, 13, 1, 'q');
    // a white ostrich plume curling back over the brim
    for (let k = 0; k < 12; k++) {
      const x = 28 + k * 0.9, y = 8 - Math.sin((k / 11) * Math.PI) * 5;
      c.px(x, y, 'J').px(x, y + 1, k > 8 ? 'L' : 'K');
    }
    face(c, mood, skin, { ink: 'Y' });
    // waxed moustache
    c.rect(21, 26, 7, 1, 'Y').px(20, 25, 'Y').px(28, 25, 'Y');
    // sash with a star
    c.line(12, 38, 30, 47, 'q').line(13, 38, 31, 47, 'r');
    c.px(36, 41, 'q').px(35, 42, 'q').px(37, 42, 'q').px(36, 42, 's').px(36, 43, 'q');
  },
};

/** 48×48 frame for one advisor and mood. */
export function advisorFrame(id, mood) {
  const c = C(AW, AH);
  PAINT[id](c, mood);
  const f = new Frame(AW, AH);
  stamp(f, grid(c.toString()), 0, 0, { pal: XPAL, name: `${id}-${mood}` });
  outline(f);
  return f;
}

export function advisorFrames() {
  const out = [];
  for (const id of ADVISOR_ORDER) for (const mood of MOODS) out.push({ id, mood, frame: advisorFrame(id, mood) });
  return out;
}
