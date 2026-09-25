/**
 * Special-resource icons, 20×20 (grid ≤ 18×18; the 1px outline is added automatically).
 * Drawn 1:1 on the left of the map tile, on top of their terrain. Every icon has its own
 * silhouette class so the two specials sharing a terrain differ in shape, not just colour.
 * 100% original art. Palette: scripts/art/lib.mjs.
 */

/* Pink silk ramp (not in the shared palette). */
const PINK = { '%': [246, 158, 196, 255], '^': [214, 92, 150, 255], '&': [140, 44, 96, 255] };

/** Bresenham line in palette char `ch` (absolute frame coords). */
function line(f, L, x0, y0, x1, y1, ch, pal) {
  const c = (pal && pal[ch]) || L.PAL[ch];
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  for (;;) {
    f.set(x0, y0, c);
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x0 += sx; }
    if (e2 <= dx) { err += dx; y0 += sy; }
  }
}

export default {
  /* grassland: piebald cow, side-on, horns up — horizontal animal */
  cattle: {
    grid: `
      ...........L.....L
      ...........KJJJJJK
      .KJJJooJJJJJoJJJJ.
      .JJJoooJJJJJoo#JJ.
      .JJJoooJJJJJKJJJJ.
      kKJJJooJJJooKbbbbb
      kKJJJJJJJoooKbb#bb
      kKKJJJJJJJooK.bbb.
      o.LKKKKKKKKKL.....
      ..LL..LbbL..LL....
      ..LL...bb...LL....
      ..oo........oo....
    `,
  },

  /* grassland: blue-flowered flax stalks tied in a bundle — tall thin plant */
  flax: {
    grid: `
      ..H.......H.....
      .HqH.....HqH....
      ..IS..H...SI..H.
      ...S.HqH..S..HqH
      .H.S..IS..S..SI.
      HqHS...S..S.S...
      .ISS...S..SS....
      ...S...S..S..H..
      ....S..S..S.HqH.
      ....S..S.S..SI..
      .....S.S.S.S....
      .....SSSSSS.....
      .....hrrrrh.....
      .....STSSTU.....
      ....ST.ST.TU....
      ...ST..ST..TU...
    `,
  },

  /* plains: golden sheaf tied at the waist — hourglass */
  wheat: {
    grid: `
      ....q..q..q....
      ...qr.qr.qr.q..
      ..qrt.rt.rt.qr.
      .qrt.qrtqrt.rt.
      .rt.qrrtrrtqrt.
      ..rtqrtrtrtrt..
      ...rrtrrtrtr...
      ....rrtrrtr....
      .....QrrrQ.....
      .....hhhhh.....
      .....QrrtQ.....
      ....QrQrQtQ....
      ....rQ.rQ.tQ...
      ...rQ..rQ..tQ..
      ...Q...rQ...Q..
      ..Q....rQ....Q.
    `,
  },

  /* plains: humped dark bison, head low, pale horn + beard — front-heavy wedge */
  bison: {
    grid: `
      ......ABBA........
      ....AABBBBBB......
      ...ABBBBBBBBC.....
      ..gABBBBBBBBCC.K..
      .ghhABBBBBBBCCCKK.
      ghhhhABBBBBCCYYYC.
      ghhhhhABBBCCYYqYYo
      ihhhhhhBBCCCYYYYYo
      ihhhhhhhCCCCYYYYY.
      .iiiiiiiCCCCCYYY..
      ..ii.ii..CC.CYY...
      ..ii.ii..CC..Y....
      ..oo.oo..oo.......
    `,
  },

  /* forest: cock pheasant, red face, long barred tail — bird with long diagonal */
  pheasant: {
    grid: `
      ..............88..
      .............8y#8.
      .............yyyyr
      ..............y9..
      QR............98..
      .QRQ.......AAJJA..
      ..RQRQ...AAWAAAB..
      ....QRQRAAWAAABBC.
      ......RQAAAABBBBC.
      ........AABBBBBCC.
      .........BBBCCCC..
      ...........hh.h...
      ...........h..h...
      ..........hh.hh...
    `,
  },

  /* forest: pink silk draped over a rod + white cocoon — hanging cloth */
  silk: {
    pal: PINK,
    grid: `
      g...............g
      ggggggggggggggggh
      hhhhhhhhhhhhhhhhi
      .%%%^%%%^&%%^&%%.
      .%%^^%%^^&%^^&%^.
      .%%^&%%^&&%^&&%^.
      .%%^&%%^&.%^&.%&.
      .%%^&%%^&.%^&....
      .%%^&%%^&..%&....
      .%%^&%%^&........
      .%%^&.%%^&.......
      .%^&..%%^&.JJJ...
      .rr...%^&.JJKKL..
      ..rr..rr.JJKJKL..
      .........KKJKLL..
      ..........LLLL...
    `,
  },

  /* hills: heap of faceted black coal lumps with a glint — angular mound */
  coal: {
    grid: `
      .......ms........
      ......mnnp.......
      .....mnnnpo......
      ....mmnnppo#.....
      ...mmnnppoo#mn...
      ...#nnppoo#mnnp..
      ..mm#pppo#mmnppo.
      .mnnm#oo#mnnnppo.
      mmnnnp##mnnnpppoo
      mnnnppo#nnnppoooo
      nnnpppoo#npppoooo
    `,
  },

  /* hills: grape bunch + vine leaf — round cluster */
  wine: {
    grid: `
      .....h........
      .....hh.SSS...
      ......hSSSTTS.
      ......hSTTTTU.
      .45#45#45#TU..
      .56#56#56#U...
      ..45#45#45#...
      ..56#56#56....
      ...45#45#4....
      ...56#56#5....
      ....45#45.....
      ....56#56.....
      .....45.......
      .....56.......
    `,
  },

  /* mountains: stacked gold ingots with a sparkle — bars */
  gold: {
    grid: `
      ..............s.
      .............sVs
      .....qqqqqq...s.
      ....qqqqqqqr....
      ....rrrrrrrt....
      ....rrrrrrtt....
      .qqqqqq..qqqqqq.
      qqqqqqqrqqqqqqqr
      rrrrrrrtrrrrrrrt
      rrrrrrttrrrrrrtt
    `,
  },

  /* mountains: rusty grey ore chunk with a pick leaning on it — chunk + tool */
  iron: {
    draw(f, L) {
      line(f, L, 15, 3, 7, 11, 'h');
      line(f, L, 16, 4, 8, 12, 'i');
      line(f, L, 10, 2, 13, 1, 'd'); line(f, L, 14, 1, 16, 2, 'e'); line(f, L, 17, 3, 18, 6, 'f');
      line(f, L, 11, 2, 13, 2, 'e'); line(f, L, 14, 2, 17, 5, 'f');
    },
    x: 1, y: 7,
    grid: `
      ....MMMN....
      ..MMMNyNN...
      .MMNNyzNNO..
      MMNNNNNNyNO.
      MNNyyNNNzNOO
      NNNyzNNNNOOO
      .NNNNNNOyOO.
      ..OOOOOOOO..
    `,
  },

  /* desert: palm over a blue pool — tree */
  oasis: {
    grid: `
      ....SSS....SS.....
      ..SSTTTS.SSTTS....
      .STU..TTSTTUUTS...
      .T...STTiTTS..TU..
      ....STU.hh.TS..U..
      ...ST...h...TS....
      ...T....hg...U....
      ........hg........
      ........hg........
      .........hg.......
      .........hg.......
      ..GGGGGG.hg.GGG...
      .GHHHHHHHhgHHHHG..
      GHHHHHHHHHHHHHHHI.
      .IHHHHHHHHHHHHHI..
      ..IIIIIIIIIIIII...
    `,
  },

  /* desert / glacier: lattice derrick + black oil drop — tall A-frame tower */
  oil: {
    draw(f, L) {
      line(f, L, 6, 2, 2, 17, 'n');
      line(f, L, 7, 2, 11, 17, 'n');
      line(f, L, 5, 1, 8, 1, 'm');
      line(f, L, 4, 7, 9, 7, 'm');
      line(f, L, 3, 12, 10, 12, 'm');
      line(f, L, 5, 3, 9, 10, 'f'); line(f, L, 8, 3, 4, 10, 'f');
      line(f, L, 4, 8, 10, 15, 'f'); line(f, L, 9, 8, 3, 15, 'f');
      line(f, L, 1, 18, 12, 18, 'p');
      const P = L.PAL;
      const drop = [
        '...o...',
        '...o...',
        '..ooo..',
        '..mooo.',
        '.mooooo',
        '.mooooo',
        'smoooop',
        '.moooop',
        '.ooooop',
        '..oppp.',
      ];
      drop.forEach((r, y) => [...r].forEach((ch, x) => ch !== '.' && f.set(12 + x, 8 + y, P[ch])));
    },
  },

  /* swamp: stepped stack of turf sods with grassy tops — blocks */
  peat: {
    grid: `
      ......SSSSS.......
      .....STTTTTU......
      .....BBBBBBC......
      .....BiBBiBC......
      ..SSSSS#SSSSS.....
      .STTTTTUTTTTTU....
      .BBBBBC#BBBBBC....
      .BiBBiC#BiBBiC....
      .CCCCCC#CCCCCC....
      SSSSS#SSSSS#SSSSS.
      TTTTTUTTTTTUTTTTTU
      BBBBBCBBBBBCBBBBBC
      BiBBiCBBiBCBiBBBiC
      CCCCCCCCCCCCCCCCCC
    `,
  },

  /* swamp: burlap sack spilling red spice + a chilli — round sack */
  spice: {
    grid: `
      .....yxy..........
      ....xxyyz.........
      ...PxyyzzQ........
      ...QPPPQQR........
      ....hRRRh.........
      ...PPPQQQR........
      ..PPPPQQQQR.......
      .PPPQPQQQQRR......
      .PPPPQQQQQRR......
      .PPQPQQQQRRR.xyy..
      .QPPQQQQQRRRxyzz..
      ..QQQQQRRRRxyyz.yx
      ...RRRRRRR.zz.xyyz
      ..............zzz.
    `,
  },

  /* tundra: antlered stag head, front view — branching crown */
  game: {
    grid: `
      .L..L......L..L.
      .K..K.K..K.K..K.
      ..K.K.K..K.K.K..
      ...KKK....KKK...
      ....K......K....
      ....KK....KK....
      .AA..KABBAK..AA.
      .ABB.AAABBB.BBC.
      ..BBAAABBBBBBC..
      .....AAABBBB....
      .....AAjBBBB....
      .....AAABBBB....
      ......AABBB.....
      ......AkkkB.....
      .......ooo......
    `,
  },

  /* tundra: fox pelt laced into a square stretching frame — splayed hide in a box */
  furs: {
    grid: `
      gggggggggggggggggh
      gL.....X..X.....Li
      g.L....XWWX....L.i
      g..L....WW....L..i
      g...XXXWWWWXXXz..i
      g....XWWWWWXXz...i
      g.....WWKKWXz....i
      g.....WKKKKXz....i
      g.....WKKKKXz....i
      g.....WKKKKXz....i
      g.....WWKKXXz....i
      g....XWWWXXXzz...i
      g...XXXX..XXzzz..i
      g..L...XXz....L..i
      g.L.....Xz.....L.i
      gL.......z......Li
      g................i
      hiiiiiiiiiiiiiiiii
    `,
  },

  /* glacier: pair of crossed curved tusks bound with leather — crescents */
  ivory: {
    grid: `
      ..J............J..
      .JK............KJ.
      .JK............KJ.
      .JKL..........LKJ.
      ..JKL........LKK..
      ..JKKL......LKKL..
      ...JKKL....LKKL...
      ....JKKL..LKKL....
      .....JKKhhKKL.....
      ......JKhhKL......
      .....LKKhhKKL.....
      ....LKKL..JKKL....
      ...LLLL....JKLL...
    `,
  },

  /* jungle: big faceted cyan gem + small ruby — angular kite */
  gems: {
    grid: `
      .....77777........
      ....7s7788.8......
      ...77s78888.......
      ..777788889.......
      .7777788889999....
      888888889999999...
      .88888889999999...
      ..8888889999......
      ...888889999......
      ....888899....ss..
      .....88899...xxyy.
      ......8899..xxyyyz
      .......89....yyzz.
      ..............zz..
    `,
  },

  /* jungle: pineapple with a spiky crown — tall round fruit */
  fruit: {
    draw(f, L) {
      const P = L.PAL;
      const cx = 9.5, cy = 13, rx = 5.2, ry = 5.4;
      for (let y = 6; y < 19; y++) for (let x = 3; x < 17; x++) {
        const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry;
        const d = dx * dx + dy * dy;
        if (d > 1) continue;
        const lit = dx + dy; // light from top-left
        let ch = lit < -0.55 ? 'q' : lit < 0.35 ? 'r' : lit < 0.9 ? 'W' : 'X';
        if ((x + y) % 3 === 0 || (x - y + 30) % 3 === 0) ch = lit < 0.35 ? 'W' : 't';
        f.set(x, y, P[ch]);
      }
    },
    x: 3, y: 1,
    grid: `
      .....S..S.....
      ..S..ST.ST..S.
      ...STST.TST.T.
      ....STSTSTUT..
      .STSSTTSTTUTU.
      ...STTSTTUU...
      .....TTUT.....
    `,
  },

  /* ocean: trout leaping out of a splash — small arc */
  fish: {
    draw(F, L) {
      const P = L.PAL;
      const f = { set: (x, y, c) => x >= 0 && x <= 17 && y >= 1 && y <= 18 && F.set(x + 1, y, c) }; // shift so 1px stays free for the outline
      const W = (u) => (u > 11 ? 1 : u > 8 ? 2.2 : u > -3 ? 3.1 : u > -7 ? 2.2 : u > -10 ? 1.1 : 0);
      for (let y = 0; y < 20; y++) for (let x = 0; x < 20; x++) {
        const u = x - y, vc = -1.4 * (1 - (u / 13) ** 2);
        const v = (x + y - 17) / 2 - vc; // perpendicular (up-left < 0)
        if (u > 12 || u < -14) continue;
        let w = W(u);
        if (u <= -11) { // forked tail
          if (Math.abs(Math.abs(v) - (-(u + 10) * 0.9)) < 0.8) f.set(x, y, P[v < 0 ? 'F' : 'E']);
          continue;
        }
        if (Math.abs(v) > w) {
          if (u > -1 && u < 5 && v < 0 && v > -w - 1.6 + (u - 2) ** 2 * 0.15) f.set(x, y, P.F); // dorsal fin
          continue;
        }
        const n = v / (w || 1);
        f.set(x, y, P[n < -0.45 ? 'F' : n < -0.05 ? 'E' : n < 0.3 ? 'x' : n < 0.7 ? 'D' : 'J']);
      }
      f.set(14, 4, P['#']);
      const P2 = [[1, 17], [2, 17], [3, 18], [4, 18], [5, 18], [6, 18], [7, 17], [8, 17], [2, 16], [9, 16], [0, 18], [9, 18], [10, 18]];
      for (const [x, y] of P2) f.set(x, y, P.G);
      for (const [x, y] of [[4, 15], [3, 14], [8, 15], [9, 14]]) f.set(x, y, P.J);
    },
  },

  /* ocean: dark whale back + tall spout — big hump + vertical spray */
  whales: {
    grid: `
      ......G..G........
      .....GJ.JG........
      ......JGJ.........
      .......J..........
      .......J..........
      .....mmmmm........
      ...mmnnnnnnn......
      ..mnnnnnnnnnn...m.
      .mnnnnnnnnnnnn.mn.
      mnnnnnnnnnnnnnnnp.
      Gppppppppppppppp..
      .GGGG..GGGGGG..GG.
    `,
  },

  /* grassland: small bronze heraldic shield with a gold rim, boss and chevron — heater-shield silhouette */
  grass_shield: {
    grid: `
      rqqqqqqqqqqqr
      qrrrrrrrrrrrt
      qrAAAAABBBBrt
      qrAAAqqrBBBrt
      qrAAAqVrBBCrt
      qrAAArttBBCrt
      qrAAAABBBBCrt
      qrAAAAqBBBCrt
      qrAAAqrtBBCrt
      qrAAqrBrtBCrt
      .qrqrBBBrtrt.
      ..qrABBBCrt..
      ...qrBBCrt...
      ....qrCrt....
      .....qrt.....
      ......t......
    `,
  },
};
