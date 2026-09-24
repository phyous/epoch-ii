/** Modern-era land unit sprites — see scripts/art/lib.mjs for the palette key. All face RIGHT. */
export default {
  artillery: {
    kind: 'land',
    grid: `
      ........................................uuv
      ........................................www
      ................13....................uuwww
      .............11123..................uuvvwww
      ..........1112122#................uuvvww
      .........112231223.............uuuvvww
      .........11#231223...........uuvvvww
      .........112231223.........uuvvwww
      .........112231223......uuuvvww
      .........112231223....usvvvwwv
      .........112231222wwuuvvwwwvvw
      .........112231222wwvvww.vvww
      .........112231222wwww.vvww
      .........1122312223w.vvww
      .........1122312223vvwwn
      .........1122312223wnnnhnnnw
      .........112231222nnhhhhhhhnn
      .........11223122nnhgpppgpphnn
      .........11#23133nhpgpppgppphn
      .........313331nnhpppgppgpphhhn
      ..........pnnnnnnhppppggpphpphn
      .........ppnnnnnnhgggpdeehppphn
      ..........pnnnnnhhpppgeeehppphhn
      ..........pnnnnnnhpppheefphhhhn
      ........vvpnnnnnnhpphpphhpppphn
      ......vvwwwpnnnnnhhhpphpphppphn
      ....vvww...ppnnnnnhppphppphphn
      vwwwww......ppnnnnnhpphppphhnn
      wwww..........ppppnnhhhhhhhnn
      wwww.............p..nnnhnnn
    `,
  },
  howitzer: {
    kind: 'land',
    pal: {'+':[158,170,140,255],'=':[112,125,98,255],'~':[70,80,60,255]},
    grid: `
      .n
      .n........................................n
      .n......................................++n
      ..n....................................+==p
      ..n..................................++==p~
      ..n.................................+===~~
      ..n...............................++===~
      ...n.............................~===~~
      ...n.....+++++..................~===~
      ...n.....=====................++==~~
      ..+++++++++++++++++++........+===~
      ..+==================+.....++===~
      ..+====#=============++++++===~~
      ..+====#=============+==++===~
      ..+====#=============+=+===~~
      ..+====#=============+====~
      ..+====#=============+==~~~
      ..+~~~~~~~~~~~~~~~~~~+~~~~~
      ..=+++++++++++++++++++++++++++++++++
      .=+=================================+
      =111111111111111111111111111111111111+
      +2222222222222222222222222222222222222+
      +2222222222222222222222222222222222222=+
      +3333333333333333333333333333333333333==+
      +======================================
      ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
      ...nmmmmmmmmmmmmmmmmmmmmmmmmmmmmmm
      ..nnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnn
      .nnnnnennnnennnnennnnennnnennnnennnn
      .nnnnemmnnemmnnemmnnemmnnemmnnemmnnn
      ..nnemfmpemfmpemfmpemfmpemfmpemfmpn
      ...nnmmpnnmmpnnmmpnnmmpnnmmpnnmmpn
      ....nnpnnnnpnnnnpnnnnpnnnnpnnnnpn
      .....npnpnpnpnpnpnpnpnpnpnpnpnpnpn
    `,
  },
  tank: {
    kind: 'land',
    grid: `
      ............vvvvv
      ............wwwww
      ........vuuuuuuuuuuu
      ........uvvvvvvvvvvvv.mmmmmp
      ........uv#vvv#vvv#vv.nnnnnp
      ........uvvvvvvvvvvvv.pppppp
      ........uvvvvvvvvvvvvw
      .....uuuwwwwwwwwwwwwwwuuuuu
      .....uvvvvvvvvvvvvv#vvvvvvvu
      .....uvwvvwvvwvvwvv#vvvvvvvvu
      .....uvvvvvvvvvvvvv#vvvvvvv##u
      .....uvvvvvvvvvvvvv#vvvvvvvvvvu
      .....uvvvvvvvvvvvvv#vvvvvvvvvvvu
      ....muvvvvvvvvvvvvv#vvvvvvvvvvvvu
      ...mnwwwwwwwwwwwwwwwwwwwwwwwwwwww
      ..nm111111111111111111111111113nnn
      .nmn12#22#22#22#22#22#22#22#223nnnn
      nmnn122222222222222222222222223nnnn
      mnnn122222222222222222222222223nnnn
      nnnn122222222222222222222222223nnnn
      nnnn122222222222222222222222223nnnn
      nnnn12#22#22#22#22#22#22#22#223nnnnp
      nnnn333333333333333333333333333nnnp
      nnnnnnnmnnnnmnnnnmnnnnmnnnnmnnnnn.p
      .nnnnnmnnnnmnnnnmnnnnmnnnnmnnnnnnp
      ..nnnmnenpmnenpmnenpmnenpmnenpnnp
      ...nnnnnpnnnnpnnnnpnnnnpnnnnpnnp
      ....nnnpnnnnpnnnnpnnnnpnnnnpnn.p
      ......p.p.p.p.p.p.p.p.p.p.p.p.p
    `,
  },
  armor: {
    kind: 'land',
    grid: `
      .........n
      ..........n
      ..........n..PPPPPP
      ...........n.QQQQQR
      ..........PPPPPPPPPPPPPPPP
      .........PQQQQQQQQQQQQQQQQQQQ.....PPPPPPPPPn
      ........211111111111111111111PPPPPQQQRRRRRRp
      .......Q222222222222222222222RRRRRQQR
      .......P3333333333333333333333
      .QPPPPPPPPPPPPPPPPPPPPPPPPPPPPPP
      PQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQPP
      PQQQQQQPPPPPPPPPPPPPPPPPPPPPPPPPPPPP
      PQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQPP
      PRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRR
      PRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRR
      .mnmnpQQnnPQQnnPQQnnPQQnnPQQnnPQQnnn
      ..nnpQnQRPQnQRPQnQRPQnQRPQnQRPQnQRnn
      ...pnQQRnnQQRnnQQRnnQQRnnQQRnnQQRnn
      ....nnRnnnnRnnnnRnnnnRnnnnRnnnnRnn
      .....npnpnpnpnpnpnpnpnpnpnpnpnpnpn
    `,
  },
  mech_inf: {
    kind: 'land',
    grid: `
      ............SSS
      ............TTT
      ..........SSSSSSSS
      .........TTTTTTTTTT.nnnnnnnnnnnnnnnpp
      .........TTTTTTTTTTT
      .........UUUUUUUUUUUU
      SSSSSSSSSSSSSSSSSSSSSSSSS
      STTTTTTT#TTTTTTTTT#TTTTTTSS
      STTTTTTT#TTTTTTTTT#TTTTTTTTS
      STTTTTTT#TTTTTTTTT#TTTTTTTTTST
      S11111111111111111111111111111H
      S222222222222222222222222222222GT
      S2222222222222222222222222222222SS
      S3333333333333333333333333333333333U
      STTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTU
      STTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTU
      SUUnppUUUUnppUUTTTUUnppUUUUnppUUTTTU
      SUnppppUUnppppUUUUUnppppUUnppppUUUUU
      .npemmppnpemmpp...npemmppnpemmpp
      .ppmmmppppmmmpp...ppmmmppppmmmpp
      .ppmmnppppmmnpp...ppmmnppppmmnpp
      ..ppppp..ppppp.....ppppp..ppppp
      ...ppp....ppp.......ppp....ppp
    `,
  },
  paratroopers: {
    kind: 'land',
    bottom: 40,
    grid: `
      ...........12222221111112
      ........11112222221111112233
      ......111111222222111111223333
      .....21111112222221111112233332
      ...222111111222222111111223333222
      ..22221111112222221111112233332222
      ..22221111112222221111112233332222
      .2222211111122222211111122333322222
      .2222211111122222211111122333322222
      222222111111222222111111223333222222
      222223333333333333333333333333332222
      2k333333333333333333333333333333333k
      ..k..33k33333k333333333k33333k333.k
      ...kk...k....k.........k....k...kk
      .....k...k...k.........k...k...k
      ......k..k....k.......k....k..k
      .......k..k...k.......k...k..k
      ........kk.k..k.......k..k.kk
      ..........k.k.k.......k.k.k
      ...........k.kkv.....vkk.k
      ............kk.a.nnn.a.kk
      ..............kvnmmnnak
      ...............vnnnnnv
      ...............vaaaab.v
      ...............va#aab.v
      ...............vvbbbvvv
      ...............uvkvvkvw
      ...............uvvkkvvw
      ...............uvvkkvvw
      ...............uvkvvkvw
      ...............hhhhhhhh
      ...............uvvw.vvw
      ...............uvvw.vvw
      ...............uvw..vvw
      ...............uvw..vw
      ...............ppp..pp
      ...............pppp.ppp
    `,
  },
  marines: {
    kind: 'land',
    grid: `
      ...........DDDD
      ..........DDEEEEF
      .........DEEEEEEEE
      .........EEEFEEEEFE
      .........EEEEEEEEEF
      ........FFFFFFFFFFF
      ..........EEEnaa#b
      ...........EEnaaab
      ............nnaaab
      .........EEE1111E
      ...EEEEn111122222E..............ed
      ...EFFFn112222222EE...........ee
      ...EFFF21E3333333FEE........nn
      ...EFFF11FE2222222FEE....nnnpp
      ...EFFF112F22222222FFnaanppp
      ...EFFFn22FE222222nnnpaap
      ...EFFFn223Faa3nnnppp.F
      ...Ennnn222naanppp3
      .......gghhpppp223E
      ......nhhhh3333333
      ......phhhhnnnnnnnn
      ..s....DEEFF...DEFF..s
      G.......EEFF....FEFF....G
      .G..G.FEEFF......EEGF.G
      .GG.GGEEFF........EGGFGG
      GGHGHGEGG.......G.GHHGHG
      .HHHHHGHHGG...GGHGHHHHHHG
      ...HHHHHHHHHHHHHHHHHHHH
      .HHHHHHHHHHHHHHHHHHHHHHHHH
      .HHHHHHHHHHHHHHHHHHHHHHHHH
      .IIIIIIIIIIIIIIIIIIIIIIIII
    `,
  },
};
