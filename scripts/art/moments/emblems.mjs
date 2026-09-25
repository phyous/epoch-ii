/**
 * Tech emblems, 32×32 on the gilded dusk plate the wonder icons use: one per Civ II
 * advance category, shown on the discovery moment when an advance unlocks no unit,
 * building or wonder of its own. 100% original art.
 */
import { C } from '../icons/buildings.mjs';
import { Frame, grid, stamp, outline, blit } from '../lib.mjs';

export const EMBLEM_ORDER = ['military', 'economic', 'social', 'academic', 'applied', 'government', 'future'];

function plate(size = 32) {
  const f = new Frame(size, size);
  const top = [58, 74, 120], bot = [150, 112, 92];
  for (let y = 0; y < size; y++) {
    const t = y / (size - 1);
    const c = top.map((v, i) => Math.round(v + (bot[i] - v) * t));
    for (let x = 0; x < size; x++) f.set(x, y, [...c, 255]);
  }
  // radiant rays behind the emblem
  for (let y = 1; y < size - 1; y++) for (let x = 1; x < size - 1; x++) {
    const a = Math.atan2(y - 14.5, x - 15.5);
    if (Math.floor(((a + Math.PI) / (2 * Math.PI)) * 16) % 2 === 0) f.set(x, y, [255, 230, 150, 34]);
  }
  for (let i = 0; i < size; i++) {
    f.set(i, 0, [255, 226, 130, 255]); f.set(0, i, [255, 226, 130, 255]);
    f.set(i, size - 1, [120, 88, 20, 255]); f.set(size - 1, i, [120, 88, 20, 255]);
  }
  return f;
}

const PAINT = {
  military(c) {
    // two crossed swords behind a round shield
    c.line(4, 4, 22, 22, 'd').line(5, 4, 23, 22, 'e');
    c.line(23, 4, 5, 22, 'd').line(24, 4, 6, 22, 'f');
    for (const [x, y] of [[20, 21], [7, 21]]) c.rect(x, y, 3, 1, 'r');
    c.ell(14, 14, 7, 7, (x, y, dx, dy) => (dx * dx + dy * dy > 0.6 ? 'r' : dx < -0.2 && dy < 0.1 ? 'x' : 'y'));
    c.ell(14, 14, 2, 2, (x, y, dx) => (dx < 0 ? 'q' : 'r'));
  },
  economic(c) {
    // a balance over a stack of coins
    c.rect(13, 3, 2, 17, 'h').px(13, 3, 'g');
    c.rect(4, 6, 20, 1, 'r').px(4, 6, 'q');
    c.line(5, 7, 3, 12, 't').line(5, 7, 8, 12, 't').rect(2, 12, 8, 2, 'r').rect(2, 12, 8, 1, 'q');
    c.line(22, 7, 19, 12, 't').line(22, 7, 25, 12, 't').rect(18, 12, 8, 2, 'r').rect(18, 12, 8, 1, 'q');
    for (let k = 0; k < 4; k++) c.ell(14, 24 - k * 2, 6, 1.6, (x, y, dx) => (dx < -0.3 ? 'q' : dx > 0.5 ? 't' : 'r'));
  },
  social(c) {
    // a laurel wreath around a torch
    for (let k = 0; k < 9; k++) {
      const a = Math.PI * (0.62 + k * 0.1);
      const x = 14 + Math.cos(a) * 10, y = 15 + Math.sin(a) * 10;
      c.ell(x, y, 1.6, 1.1, 'S').px(28 - x, y, 'T').px(27 - x, y, 'S');
    }
    c.rect(13, 12, 3, 12, 'h').rect(15, 12, 1, 12, 'i');
    c.rect(11, 10, 7, 3, 'r').rect(11, 10, 7, 1, 'q');
    c.ell(14, 6, 3, 4.5, (x, y, dx, dy) => (dy < -0.2 ? 'V' : dx > 0.3 ? 'X' : 'W'));
  },
  academic(c) {
    // an open book with a quill
    c.rect(2, 12, 12, 12, (i, j) => (j === 0 || i === 0 ? 'J' : i === 11 ? 'L' : j % 3 === 2 && i > 1 && i < 10 ? 'l' : 'K'));
    c.rect(14, 12, 12, 12, (i, j) => (j === 0 ? 'J' : i === 11 ? 'L' : j % 3 === 2 && i > 1 && i < 10 ? 'l' : 'K'));
    c.rect(13, 12, 2, 13, 'h');
    c.rect(2, 24, 24, 2, 'y').rect(2, 24, 24, 1, 'x');
    c.line(18, 18, 26, 2, 'J').line(19, 18, 27, 3, 'k').px(18, 19, 'p');
  },
  applied(c) {
    // a gear and a hammer
    c.ring(12, 15, 8, 8, 3, (x, y, a) => (Math.cos(a) < -0.2 ? 'd' : 'e'));
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      c.rect(12 + Math.cos(a) * 9 - 1, 15 + Math.sin(a) * 9 - 1, 3, 3, 'e');
    }
    c.ell(12, 15, 2, 2, 'f');
    c.line(15, 25, 25, 7, 'h').line(16, 25, 26, 7, 'i');
    c.rect(20, 3, 9, 4, (i, j) => (j === 0 ? 'd' : i === 8 ? 'f' : 'e'));
  },
  government(c) {
    // a crown on a cushion
    c.ell(14, 22, 11, 3.5, (x, y, dx, dy) => (dy < -0.3 ? 'x' : dx > 0.5 ? 'z' : 'y'));
    c.rect(6, 12, 17, 7, (i, j) => (j === 0 ? 'q' : i === 16 ? 't' : 'r'));
    for (const x of [6, 11, 14, 17, 22]) c.rect(x, 7, 1, 5, 'r').px(x, 6, 'q');
    c.px(14, 5, 'q');
    c.px(10, 15, 'y').px(14, 15, 'H').px(18, 15, 'S');
  },
  future(c) {
    // a star over an orbit
    c.ring(14, 15, 12, 5, 1, 'G');
    c.ell(14, 15, 4, 4, (x, y, dx) => (dx < 0 ? 'V' : 'W'));
    for (const [x, y] of [[14, 6], [14, 24], [5, 15], [23, 15]]) c.px(x, y, 's');
    c.px(24, 12, 'q').px(4, 18, 'q');
  },
};

export function emblemFrames() {
  return EMBLEM_ORDER.map((id) => {
    const c = C(28, 28);
    PAINT[id](c);
    const art = new Frame(32, 32);
    stamp(art, grid(c.toString()), 2, 2, { name: `emblem-${id}` });
    outline(art);
    const f = plate();
    blit(f, art, 0, 0);
    return { id, frame: f };
  });
}
