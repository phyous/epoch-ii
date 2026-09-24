/** ui icons — 16×16 HUD / yield / citizen icons. ASCII grids (≤14×14), palette in scripts/art/lib.mjs. */

// shared magenta ramp for the luxury gem (the shared palette's 4/5/6 is violet)
const MAG = { '!': [255, 150, 230, 255], '%': [214, 60, 178, 255], '^': [120, 22, 104, 255] };

export default {
  // fanned wheat sheaf: three kernelled ears with awns, splayed, tied at the waist
  food: {
    grid: `
      t.....t.......
      .t..q.t.q..t..
      ..qrq.qrq.qrq.
      .qtrq.rtr.rtrq
      .rqtr.qrq.qtr.
      ..rtq.rtr.qrt.
      ...qrtqrqtrq..
      ....rrrtrrr...
      ....hhhhhi....
      ....rrrtrr....
      ...rrt.rt.rt..
      ..rrt..rt..rt.
      .rrt...rt...rt
      .rt....t.....t
    `,
  },
  // heraldic shield: steel rim, brown field, iron hammer
  shield: {
    grid: `
      deeeeeeeeeeeef
      dghhhhhhhhhhif
      dghhhhhdehhhif
      dghhhhhdeehhif
      dghhhhhhdefhif
      dghhhhhhPeefif
      dghhhhhPQhefif
      dghhhhPQhhhhif
      .dghhPQhhhhif.
      ..dgPQhhhhif..
      ...dPhhhhif...
      ....dhhhif....
      .....dhif.....
      ......ff......
    `,
  },
  // two opposing arrows (orange east, amber west)
  trade: {
    grid: `
      .......W......
      .......WW.....
      VVVVVVVWWW....
      WWWWWWWWWXX...
      XXXXXXXWXX....
      .......XX.....
      .......X......
      ......q.......
      .....qq.......
      ....qqrqqqqqqq
      ...qrrrrrrrrrr
      ....rrtttttttt
      .....tt.......
      ......t.......
    `,
  },
  // stack of coins + one big coin in front
  gold: {
    grid: `
      .qqqqqq.......
      qrrrrrrt......
      tttttttt......
      qqqqqqqq......
      rrrrrrrt......
      tttttttt......
      qqqqq...qqqq..
      rrrrt..qsrrrr.
      ttttt.qqrrrrrt
      qqqqq.qrr##rrt
      rrrrt.qrr##rrt
      ttttt.qrrrrrtt
      qqqqq..rrrrtt.
      rrrrt...tttt..
    `,
  },
  // light bulb: pale-blue glass, gold filament, ribbed steel base
  science: {
    grid: `
      ....JJJJJJ....
      ...JsGGGGGH...
      ..JsGGGGGGGH..
      ..JGGGGGGGGH..
      ..JGGqGGqGGH..
      ..JGGGqqGGHI..
      ...JGGqqGHI...
      ....HGqqHI....
      ....eddddf....
      ....#eeee#....
      ....deeeef....
      ....#eeee#....
      .....ffff.....
    `,
  },
  // gold round face, big open grin, raised cheeks, sparkle
  happy: {
    grid: `
      ...........V..
      ....qqqq..VsV.
      ..qqqqqqrr.V..
      .qqsqqqqrrr...
      .qq#qqqq#rr...
      qqq#qqqq#rrr..
      qxxqqqqqqxxr..
      qx########xr..
      rr#ssssss#rt..
      .r#yyyyyy#t...
      .rr#yyyy#tt...
      ..rr####tt....
      ....tttt......
    `,
  },
  // brick-red drooping face: angry brows, frown, sweat drop
  unhappy: {
    grid: `
      .G............
      GH...xxxxx....
      HI..xxxxxxyy..
      ...x##xxx##y..
      ...xx##x##yy..
      ..xxxxxxxxyyy.
      ..xxx#xxx#yyy.
      .xxxxxxxxxyyyy
      .xxxxxxxxyyyyy
      .xxxx#####yyyz
      .xxx#yyyyy#yyz
      .yyyyyyyyyyzzz
      ..yyyyyyyyyzz.
      ...zzzzzzzzz..
    `,
  },
  // winged boot
  move: {
    grid: `
      ...gggggh.....
      J..kkkkkl.....
      JJ.gggghi.....
      KJJgggghi.....
      .KKgggghi.....
      ..Lgggghi.....
      ...ggggghh....
      ...gggggghhh..
      ...ggggggghhhi
      ...gggggggghhi
      ...iiiiiiiiiii
    `,
  },
  // crenellated stone tower with a red heater shield
  fortify: {
    grid: `
      MM.MM.MN.NN.
      MMMMMMMNNNNO
      MMMMMMMMNNNO
      .MM#MMMNNNO.
      .MM#MMMNNNO.
      .MMMMMMMNNO.
      .MMMMxxxxxxy
      .MMMMxxxxxyy
      .MMMMxxqxyyy
      .MM##xqqqyyy
      .MM##xxqyyyz
      .MMMMMxyyyz.
      NNNNNNOyyzO.
      OOOOOOOOzOO.
    `,
  },
  // hourglass: wooden caps, pale glass, running sand
  endturn: {
    grid: `
      .gggggggggg.
      .hhhhhhhhhi.
      ..GqqqqqqH..
      ..GrrrrrrH..
      ...GrrrrH...
      ....GrrH....
      .....rt.....
      ....GGrH....
      ...GGGrGH...
      ..GGGqrrGH..
      ..GqrrrrtH..
      .gggggggggg.
      .hhhhhhhhhi.
    `,
  },
  // open book with a brass gear
  tech: {
    grid: `
      ......qr......
      ....qqqrrt....
      ....qqrrrt....
      ...qqr##rtt...
      ...qrr##ttt...
      ....rrrttt....
      ....rttttt....
      .jjjjjttkkkkk.
      jjjjjjjkkkkkkl
      jlllljjkkllllk
      jjjjjjjkkkkkkl
      jlllljjkkllllk
      jjjjjjjkkkkkkl
      yyyyyyyzzzzzzz
    `,
  },
  // sealed treaty scroll with red wax seal and ribbons
  diplo: {
    grid: `
      .KJJJJJJJJJJL.
      hKKKKKKKKKKKLh
      ..jjjjjjjjjk..
      ..jllllllljk..
      ..jjjjjjjjjk..
      ..jlllllljjk..
      ..jjjjjjjjjk..
      ..jlllljxyjk..
      ..jjjjjxxyyk..
      ..jjjjjxyyzk..
      .KJJJJJJyzJJL.
      hKKKKKKKKKKKLh
      ........yz....
      .......yy.zz..
    `,
  },
  // floppy disk: blue body, steel shutter, white label
  save: {
    grid: `
      GHHHddddddH..
      GHHHdde#eeHH.
      GHHHdde#eeHHH
      GHHHddeeeeHHI
      GHHHHHHHHHHHI
      GHHHHHHHHHHHI
      GHjjjjjjjjkHI
      GHjlllllllkHI
      GHjjjjjjjjkHI
      GHjlllllllkHI
      GHjjjjjjjjkHI
      IIIIIIIIIIIII
    `,
  },
  // open folder with a green up arrow
  load: {
    grid: `
      ......S.......
      .....SST......
      ....SSSTT.....
      ...SSSSTTT....
      .....STT......
      PPP..STT......
      PQQP.STT.PPP..
      PQQQPSTTPQQQR.
      PQQPPPPPPPPPPP
      PQPPPPPPPPPPQR
      PQPPPPPPPPPPQR
      PPQQQQQQQQQQRR
      .RRRRRRRRRRRR.
    `,
  },
  speaker: {
    grid: `
      .....de.......
      ....dde...d...
      ...ddee....d..
      dddddee.d...d.
      deeeeee..d..d.
      deeeeef..d..d.
      deeeeef..d..d.
      dffffff.d...d.
      ...eeff....d..
      ....eff...d...
      .....ff.......
    `,
  },
  speaker_mute: {
    grid: `
      .....de.......
      ....dde.......
      ...ddee.......
      dddddee.xx..yy
      deeeeee..xyyy.
      deeeeef...yy..
      deeeeef..yyyy.
      dffffff.yy..yz
      ...eeff.......
      ....eff.......
      .....ff.......
    `,
  },
  // beamed pair of notes
  music: {
    grid: `
      .....qqqqqqqr.
      .....qrrrrrrt.
      .....q......t.
      .....q......t.
      .....q......t.
      .....q......t.
      .....q......t.
      ..qqrt...qqrt.
      .qrrrt..qrrrt.
      .rrrt...rrrt..
      ..tt.....tt...
    `,
  },
  music_mute: {
    grid: `
      ...qr.........
      ...qrt........
      ...q.rt.......
      ...q..t.......
      ...q..........
      ...q...xx..yy.
      ...q....xyyy..
      .qqrt....yy...
      qrrrt...yyyy..
      rrrt...yy..yz.
      .tt...........
    `,
  },
  // calm grey-blue citizen: rounded square, level eyes, flat mouth
  content: {
    grid: `
      .DDDDDDDDDD.
      DDDEEEEEEEEE
      DDEEEEEEEEEF
      DE##EEEE##EF
      DEEEEEEEEEEF
      DEEEEEEEEEEF
      DEEEEEEEEEEF
      DEE######EFF
      DEEEEEEEEEFF
      DEEEEEEEEFFF
      .FFFFFFFFFF.
    `,
  },
  // jester: purple + green horns with gold bells, gold band
  entertainer: {
    grid: `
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
  },
  // tied money bag with a gold coin mark
  taxman: {
    grid: `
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
  },
  // Erlenmeyer flask with bubbling cyan liquid
  scientist: {
    grid: `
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
  },
  // faceted magenta gem
  luxury: {
    pal: MAG,
    grid: `
      ...!s!!%%%...
      ..!!!!!%%%%..
      .!!!!!!%%%%^.
      !!!!!!!%%%%^^
      #############
      .!!!!%%%%^^^.
      ..!!!%%%%^^..
      ...!!%%%^^...
      ....!%%%^....
      .....%%^.....
      ......%......
    `,
  },
  // wheat sheaf with a green "+" badge
  food_surplus: {
    grid: `
      t....t........
      .t.q.t.q.t....
      ..qrqqrqqrq...
      .qtrqrtrrtrq..
      ..rtqqrqqtr...
      ...qrtrtrq....
      ....rrtrr.....
      ....hhhhi.....
      ....rrtrr.SS..
      ...rt.rt.rST..
      ..rt..rt.SSSST
      .rt...rt.STTTU
      .t....t....TU.
      ...........TU.
    `,
  },
};
