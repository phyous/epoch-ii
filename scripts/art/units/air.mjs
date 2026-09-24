/** Air unit sprites — see scripts/art/lib.mjs for the palette key. All face RIGHT. */
export default {
  fighter: {
    kind: 'air',
    pal: {'*':[226,232,240,150]},
    grid: `
      .1113.................................ee
      .12223................wwwwwww.........**
      .122223.............HsGGGww...........**
      .3222223...........GsGHHHHw...........**
      ..122223..........HHHHHHHHH...........**
      ..1222223.........IIIIIIIIIuuuuw......**
      ..1222uuuuuuuuuuuuuuHHHHHvvvvvvvmmmm..**
      ..uuuuvvvvvvvvvvvvvvvvvvvvvvvvvvnnnn12**
      uuuvvvvvvvvvvvvvvvvvvvvvvvvvpvpvnnnn22**
      .wwwwwwvvvvvvvvvvvvvvvvvvvvvvvvvnnnn23**
      .......wwwwwwwwwwwwwwwvvvvvvvvvvpppp..**
      .............uuuuuuuuuuuuuwwwwwwww....**
      ............uvvvvv33vvvvvvvv..........**
      ............uuuuu1123uuuuw............**
      ............uuuu12jj23uuw.............**
      ...........uuuuu32jj23uw..............**
      ...........wuuuu322223uw..............ee
      ............wuuuu3223ww
      .............wwwww33
    `,
  },
  bomber: {
    kind: 'air',
    pal: {'*':[226,232,240,150]},
    grid: `
      ..1113
      ..12223
      ..122223...............................emme*
      ..322223...............................nnnno
      ...122223...........................DD*nnnno
      ...122223........................emme**pppp*
      ...1222223....................EDDnnnnop*
      ...33333333.................DDDEEnnnnop*
      ....EDDDDDDDD.......sHH..EDDEEEEEpppp***
      DDDDDDDDDDDD11DD....HHHDDDEEEEE.FF....*
      .EEEDDDDDDDD22111DDDDDDDFFFFFFFF
      ....EEEEDDDD22222DDDDDDDDDDDDDGHH
      ....EEEEEEEE22222DDDDDDDDDDDDDDDDDDDHH
      ....FFFFEEEE22222EEEEEEEDDDDDDDDDDDDHsHH
      ........FFFF332EDFFFFFFEEEEEEEEEDDDDHHGHH
      .............EDDDDEEEEEFFFF*FFEEEEEEHHHGH
      ...........EDDDDEEEEEEEEEEF*FFFFEEEEHHHH
      .........EDDDDEEEEEEEemmme***...FFFFHII
      .......EDDDDEEEEEEEEEnnnnnop*
      .....EDDDDEEEEEEE*EFFnnnnnop*
      ...EDDDEEEEEEEEE.*F..ppppp***
      .EDDDEEEEEEemmme***........*
      DDDEEEEEEEEnnnnnop*........*
      EEEEEEEEE.Fnnnnnop*
      FFFFFFFFFF.ppppp***
      .................*
      .................*
    `,
  },
  helicopter: {
    kind: 'air',
    pal: {'*':[226,232,240,150]},
    grid: `
      .....................mmm
      *******nnnnnnnnnnnnnnnnnnnnnnnnnnnnnnn******
      ....ppppppppppppppppppppppppppppppppppppp
      113..................mnn
      323*.................nnn
      .n****..........uuuuuuuuuuu
      .*n***.........uvvv#vvvvvvvuuw
      ***p***.......uvvvv#vvvvvvvHHHH#
      .***n*.......uvvvvvvvvvvvvvHGsG#HH
      .****nvvvvwwuvvvvvvvvvvvvvvvHHH#GHHw
      ..1*..wwwwwwuvvvvvvvvvvvvvvvHHH#HHHHH
      ..3.........uvvvvvvvvvvvvvvvvvvvvvvvvw
      ............111111111111111111111111111
      ............w222222222222222222222222vw
      .............3333333333333333333333333
      ..............wvnnnnnnnnnnnwwwwwwwwww
      ...............wweeeeeeeeww
      .................mmmmmmmmp........nn
      .................nnnnnnnn........pp.nnn
      ...............pp................pp
      ...............pp
    `,
  },
  cruise_missile: {
    kind: 'air',
    grid: `
      .........................................de
      .......................................ed
      ......................................eee
      .....................................eeee
      ....................................1.eef
      ....................................1dde
      ..................................112de
      ................................11222ef
      ...............................122223f
      ..............................d22233
      .............................dd233f
      ...........................ddde3f
      ..........................dddeff
      .........................ddeef
      ..............3........ddeeff
      .............123....s.ddfee
      ............3223....dddeef.e
      .............1223..dddeff.f.e
      .............323.dddeef....f
      ..............3.dddeff
      ..............dddeef
      .............dddeff3
      .............deef.123
      ...........WWeff.1223
      .........XWWVf...3223
      ........XWVVXX....3333
      ......XWVVXX
      .X..XXWVXX
      ...XXWWXX
      ..XXWXX
      WXXXX
      XX
      ......X
    `,
  },
  stealth_fighter: {
    kind: 'air',
    grid: `
      ......333
      3113..333
      .1223.3333
      .1223.3333
      .32223.333
      ..122213333
      ..32222333mmeeeeeeeeeeeeeeee
      ...3333mmmmmmmmmmmmmmmmmoooofoe
      ....mmmmmmmmmmmmmmmmmmmmmooooofoem
      ..nnnnnnnnnnnnnnnnnnnnnnnnnnmmmmmeeem
      ...nnnnnnnnnnnnnnnpppppnnnnnnnnnnnnneeem
      ....nnnnnnnnnnnnnnnnnnnnnnnnnnnnnnppppppp
      .....pppppnnnnnnnnnnnnnnnnmmpppppp
      .........npnnnnnnnnnnnnmmee
      ........npnnnnnnnnnn.meee
      .......npnnnnnnnnnmeee
      ......nnpnnnnnnmmee
      .....nnpnnnn.meee
      ....nnpnn.meee
      ....pppppee
    `,
  },
  stealth_bomber: {
    kind: 'air',
    grid: `
      .........................mmppn
      ......................mmpppHGpnn
      ....................mmpp112IH2ppn
      ..................mppp112mmmn322pnn
      ...............mmpp1112pmmmnnn332ppn
      .............mppp112mpppmmmnnnnn322pnn
      ...........ppp1112emmppmmmmnnnnnp332ppnn
      ........mpp1112mmmmmmmmmnnnnnnnnnpp332pnn
      ......ppp112mmmmmnnnnnnnnnnnnnnnnnnnn32ppnn
      ....pp1112ennnnnnnnnnnnnnnnnnnnnnnnnnn332ppp
      .mpp112nnnnnnnnnppnnnnnnnnnnnnnnnnnpnnnn32
      pp112pppnnnnnnnp..pnnnnnnnppnnnnnnp.ppnnp
      ........pnnnnnp....pnnnnnp..pnnnnp....pp
      .........ppnnp......pnnpp....pnnp
      ...........pp........pp.......pp
    `,
  },
};
