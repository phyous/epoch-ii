/**
 * Citizens by era (Civ II PRES-23): the happy / content / unhappy faces and the three
 * specialists in four era variants (ancient, medieval, industrial, modern). 16×16 frames,
 * ASCII grids (≤14×14) in the shared palette, outlined like every other UI icon.
 *
 * Readability rules from the icon pass hold in every era:
 *   happy   = round YELLOW face, big grin          content = grey-blue rounded SQUARE, flat mouth
 *   unhappy = drooping RED face, frown, angry brows
 *   entertainer = smiling face under PURPLE/GREEN festive headgear
 *   taxman  = TAN money bag with a GOLD coin       scientist = glass vessel of CYAN liquid
 * Only the headgear / material / prop changes with the era:
 *   mood faces: ancient laurel → medieval hood → industrial flat cap → modern headphones
 *   entertainer: ivy and grapes → jester → ringmaster's top hat → pop star with shades
 *   taxman: leather purse → coin sack → sack stuffed with banknotes → sack and a bank card
 *   scientist: alembic over a flame → swan-neck retort → Erlenmeyer flask → flask and atom
 */

export const CITIZEN_KINDS = ['happy', 'content', 'unhappy', 'entertainer', 'taxman', 'scientist'];
export const CITIZEN_ERAS = ['ancient', 'medieval', 'industrial', 'modern'];

const W = 14;
const rows = (s) =>
  s
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => l.padEnd(W, '.'));

/** Lay `over` on `under` ('.' in `over` leaves `under`). */
function overlay(under, over) {
  const u = rows(under), o = rows(over);
  const h = Math.max(u.length, o.length);
  const out = [];
  for (let y = 0; y < h; y++) {
    const a = u[y] ?? '.'.repeat(W), b = o[y] ?? '.'.repeat(W);
    out.push([...a].map((ch, x) => (b[x] && b[x] !== '.' ? b[x] : ch)).join(''));
  }
  return out.join('\n');
}

/* Mood faces: rows 3–13; headgear sits over rows 0–5. */
const FACE = {
  happy: `
    ..............
    ..............
    ..............
    ....qqqqqr....
    ..qqqqqqqqrr..
    .qqsqqqqqqqrr.
    .qqq#qqqq#qrr.
    qqqq#qqqq#qrrr
    qxxqqqqqqqqxxr
    qq##########rr
    .q#ssssssss#r.
    .rr#yyyyyy#rt.
    ..rr######rt..
    ....rrtttt....
  `,
  content: `
    ..............
    ..............
    ..............
    ..DDDDDDDDDD..
    .DDDEEEEEEEEE.
    .DDEEEEEEEEEF.
    .DE##EEEE##EF.
    .DEEEEEEEEEEF.
    .DEEEEEEEEEEF.
    .DEEEEEEEEEEF.
    .DEE######EFF.
    .DEEEEEEEEEFF.
    .DEEEEEEEEFFF.
    ..FFFFFFFFFF..
  `,
  unhappy: `
    ..............
    ..............
    ..............
    .....xxxxx....
    ...xxxxxxxyy..
    ..##xxxxxx##y.
    .xxx##xx##yyy.
    .xxxx#xx#xyyy.
    .xxxxxxxxxyyyy
    xxxxxxxxxyyyyy
    xxxx######yyyz
    xxx#yyyyyy#yzz
    .yyyyyyyyyyzz.
    ..zzzzzzzzzz..
  `,
};

/* Era headgear for the mood faces. */
const HAT = {
  // a laurel wreath: leaf sprigs rising at the temples, a band of leaves on the brow
  ancient: `
    ..............
    ..............
    ..............
    ...S.T..S.T...
    ..SSTSTSTSTTU.
    .ST........TU.
    .S..........U.
  `,
  // a brown peasant's hood framing the face
  medieval: `
    .....ggghh....
    ...ggggghhhi..
    ..ggghhhhhhii.
    .gghh.....hhi.
    .ggh.......hi.
    ggh.........ii
    gg..........ii
    gh..........ii
    .h..........i.
  `,
  // a grey flat cap with a short peak
  industrial: `
    ..............
    ...mmmmmmnn...
    ..mmmmmmmmnnn.
    .mmmmmmmmnnnnp
    .ppppppppppp..
  `,
  // headphones: a dark band over the crown and blue ear cups
  modern: `
    ....nnnnnn....
    ..nn......nn..
    .n..........p.
    .n..........p.
    HH..........II
    HI..........II
    HI..........II
    .I..........I.
  `,
};

const SPECIALIST = {
  entertainer: {
    // a reveller crowned with ivy and grapes
    ancient: `
      ..............
      ...S..T..S....
      ..STSSTTSSTS..
      .4STTSTSTTST5.
      455aaaaaaaab56
      45aaaaaaaaabb6
      .5aa#aaaa#abb.
      ..aaaaaaaaabb.
      ..axaaaaaaxbb.
      ..ab#aaaa#bbc.
      ...ab####bcc..
      ....bbbbbcc...
      ...4455556....
      ..44455555666.
    `,
    // the jester: purple and green horns with gold bells
    medieval: `
      qq..........qq
      rt..........rt
      .45........ST.
      .455......STT.
      ..4555..SSTT..
      ..45555SSTTT..
      ..455556STTU..
      .qqqqqqrrrrrt.
      ..aaaaaaaabb..
      ..a#aaaa#abb..
      ..aaaaaaaabb..
      ..ab#aa#abbc..
      ...ab##bbcc...
      ....bbbcc.....
    `,
    // the ringmaster: violet top hat, gold band, waxed moustache
    industrial: `
      ....445556....
      ....445556....
      ....445556....
      ....qqqrrt....
      ..4444555566..
      ...aaaaaaabb..
      ...a#aaa#abb..
      ...aaaaaaabb..
      .i.aiiiiiibb.i
      ..iiiabbbiiii.
      ....ab##bcc...
      .....bbbcc....
      ....yy.yyz....
      ....yyxyyz....
    `,
    // the pop star: spiky violet and green hair, dark shades
    modern: `
      ..4..S..5..T..
      .44.SS.55.TT..
      .445ST555STT6.
      .4455SS555TT6.
      .445aaaaaab66.
      ..4aaaaaaabb6.
      .pppppp.pppppp
      .pspppbbppsppp
      ..pppaaabpppb.
      ..aaaaaaaabb..
      ..ab#aaaa#bc..
      ...ab####bc...
      ....bbbbbc....
      ..............
    `,
  },
  taxman: {
    // a leather purse on a cord, stamped silver coin
    ancient: `
      ...h......h...
      ....h....h....
      .....iiii.....
      ....gghhh.....
      ...ggghhhi....
      ..gggqqqrhi...
      .ggggqrrrthi..
      .gggqrrtrrthi.
      .gggqrtttrthi.
      .gggqrrtrrthi.
      .ggggqrrrthhi.
      ..ghhhhhhhhii.
      ...iiiiiiiii..
    `,
    // the coin sack
    medieval: `
      ....P.QR.R....
      .....PQQR.....
      .....hhhh.....
      ....PPQQR.....
      ...PPPQQQR....
      ..PPPqqqrQR...
      .PPPqrrrrtQR..
      .PPPqrt#rtQR..
      .PPPqr#rrtQR..
      .PPPqrrrrtQR..
      .PPPPqrrtQQR..
      ..PQQQQQQQRR..
      ...RRRRRRRR...
    `,
    // the sack stuffed with banknotes
    industrial: `
      ...uuuuuu.....
      ...uvvvvuSS...
      ....uuvvuSTT..
      .....hhhh.....
      ....PPQQR.....
      ...PPPQQQR....
      ..PPPqqqrQR...
      .PPPqrrrrtQR..
      .PPPqrt#rtQR..
      .PPPqr#rrtQR..
      .PPPPqrrtQQR..
      ..PQQQQQQQRR..
      ...RRRRRRRR...
    `,
    // the sack and a bank card
    modern: `
      ....P.QR.R....
      .....PQQR.....
      .....hhhh.....
      ....PPQQR.....
      ...PPPQQQR....
      ..PPPqqqrQR...
      .PPPqrrrrtQR..
      .PPPqrt#rtQR..
      .PPPqGGGGGGGG.
      .PPPqHqqHHHHI.
      .PPPPHppppppI.
      ..PQQHHHHHHHI.
      ...RRIIIIIIII.
    `,
  },
  scientist: {
    // a round alembic warmed over a flame on a tripod
    ancient: `
      ......dd......
      ......GH......
      ......GH......
      .....JGGH.....
      ...JJG77GHH...
      ..JG7s7888H...
      ..J77788889H..
      ..J77888889H..
      ...H99999HH...
      ....hhhhhi....
      ...h..VW..i...
      ..h..VWXW..i..
      .h....XX....i.
    `,
    // a swan-neck retort on a stand
    medieval: `
      ..............
      ...JGGH.......
      ..JG77GH......
      .JG7s788HHH...
      .J7778888GGHH.
      .J77788889..HH
      .J7788889....H
      ..H88889.....H
      ...HHHHH......
      ....hhh.......
      ....hhh.......
      ..hhhhhhi.....
    `,
    // the Erlenmeyer flask
    industrial: `
      ........7.....
      ......7...7...
      .....dddd.....
      .....JGGH.....
      .....JGGH.....
      ....JGG7GH....
      ....J7778H....
      ...J777888H...
      ...J7s78889...
      ..J7777788899.
      ..J777888888H.
      .J77788888899H
      .H99999999999H
    `,
    // a flask circled by an atom's orbit
    modern: `
      ........7.....
      ......7...7...
      .....dddd.....
      .....JGGH.....
      .....JGGH.....
      ....JGG7GH....
      .sssJ7778Hsss.
      s..J777888H..s
      x..J7s78889..s
      .ssssssssssss.
      ..J777888888H.
      .J77788888899H
      .H99999999999H
    `,
  },
};

/** { grid } defs for every kind × era, keyed `${kind}@${era}`. */
export function citizenDefs() {
  const out = {};
  for (const era of CITIZEN_ERAS) {
    for (const k of ['happy', 'content', 'unhappy']) out[`${k}@${era}`] = { grid: overlay(FACE[k], HAT[era]) };
    for (const k of ['entertainer', 'taxman', 'scientist']) out[`${k}@${era}`] = { grid: SPECIALIST[k][era] };
  }
  return out;
}
