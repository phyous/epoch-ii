/** Naval unit sprites — see scripts/art/lib.mjs for the palette. Face RIGHT; kind 'sea' (keel on row 42). */
export default {
  trireme: {
    kind: 'sea',
    draft: 3,
    grid: `
      
      .....................h111112
      .....................h22222
      .....................h
      .....................h
      ............hiiiiiiiiiiiiiiiiii
      .............JJJ111KKK222KKK23
      .............JJJ111KKK222KKK23
      .............JJJ111KKK222KKK23
      .............JJJ111KKK222KKK23
      .............JJJ111KKK222KKK23
      .............JJJ111KKK222KKK23
      .............JJJ111KKK222KKK23
      .............JJJ111KKK222KKK23
      .....ggg.....JJJ111KKK222KKK23
      ....ghhhg....JJJ111KKK222KKK23
      ...gh...h....JJJ111KKK222KKK23
      ...gh.........LL333LLL333LLL3
      ...gh................ii
      ...gh..............iih.iii...........g
      ....gh...........ii..h....ii........hh
      .....gh........ii....h......iii.....h
      ......ggggggggggggggggggggggggggggggg
      ......hhggggggggggggggggggggggggggghi
      .......hhhhhh#hh#hh#hh#hh#hh#hh#hs#i
      ........hhhhhghhghhghhghhghhghhghhhqqqq
      ..........iiigiigiigiigiigiigiigiirrrrrrrq
      ............giigiigiigiigiigiigiiitttttt
      ............P..P..P..P..P..P..P
      ...........P..P..P..P..P..P..P
      ...........P..P..P..P..P..P..P
      ..........P..P..P..P..P..P..P
      ..........P..P..P..P..P..P..P
    `,
  },
  caravel: {
    kind: 'sea',
    grid: `
      
      ......................h11111
      ................#.....h2222
      ................#i....h
      ................#Li...h
      ................#JLi..h
      ................#JJLi.h
      ................#JJJ3ih
      ................#JJJ23i........h
      .......#...h....#JJJ22Li...#...h
      .......#i..h....#JJJ22KLi..#i..h
      .......#Li.h....#JJJ22KKLi.#Li.h
      .......#JLih....#JJJ22KKKLi#JLih
      1111i..#JJLi....#1112222223#JJLi
      2222i..#JJJLi...#1112222222#JJJLi
      2222i..#JJJKLi..#JJJ22KKKKK#JJJKLi
      3333i..#111223i.#JJJ22KKKKK#JJJKKLi
      ....i..#1112223i#JJJ22KKKKK#JJJKKKLi
      ....i..#JJJKKKKLiJJJ22KKKKK#11122223i
      ....i..#LLLLLLLLLiLL33LLLLL#111222223i
      ....ggggggggggg...i...h....#JJJKKKKKKLi
      .....gggggggggi.......h....#LLLLLLLLLLLi..h
      .....hh#hh#hhhi.......h........h........ih
      .....hh#hh#hhhi.......h........h.......hh
      .....2222222222.......h........h.gggggh
      .....3333333333.......h........h.hhhhh
      ....ggggggggggggggggggggggggggggggggggg
      .....h22222222222222222222222222222222i
      .....iiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiii
      ......hhhghhhhghhhhghhhhghhhhghhhhhhhi
      .......hhhhhhhhhhhhhhhhhhhhhhhhhhhhhi
      ........hhhhhhhhhhhhhhhhhhhhhhhhhhhi
      ..........hhhhhhhhhhhhhhhhhhhhhhhi
      ............iiiiiiiiiiiiiiiiiiii
      ..............iiiiiiiiiiiiiiii
      .................iiiiiiiiii
    `,
  },
  galleon: {
    kind: 'sea',
    grid: `
      .......................111111
      ......................h2222
      ......................h
      ................iiiiiiiiiiiii
      .................JJJJKKKKKKL
      .................JJJJKKKKKKL......1111
      ...........1111..JJJJKKKKKKL.....h222
      ..........h222...11112222223.....h
      ......iiiiiiiii..JJJJKKKKKKL.iiiiiiiii
      .......JJJKKKL....LLLLLLLLL...JJJKKKL
      .......JJJKKKL........h.......JJJKKKL
      .......JJJKKKLiiiiiiiiiiiiiiiiJJJKKKL
      .......JJJKKKL.JJJJJKKKKKKKKKL1112223
      .......1112223.JJJJJK222KKKKKL.LLLLL
      .......1112223.JJJJJK222KKKKKL...h
      .......JJJKKKL.JJJ112222222Kiiiiiiiiiiii
      ........LLLLL..JJJ112222222KKJJJJKKKKKL
      ..........h....JJJJJK222KKKKKJJJJKKKKKL
      ..........h....JJJJJK222KKKKKJJJJKKKKKL
      ..qqqqqqqqqqqqqqJJJJK222KKKKKJJJJKKKKKL
      ...rrggggggggggiJJJJK222KKKKK1111222223
      ...qqhhqhhqhhqhiLLLLLLLLLLLLL1111222223....h
      ...rrhh#hh#hh#hi......h......JJJJKKKKKL...h
      ...rrhh#hh#hh#hi......h.......LLLLqqqqqq.h
      ...qqhhhhhhhhhhi......h..........hhggggi.h
      ...rrrrrrrrrrrrr......h..........hhhhhhih
      ...rrttttttttttt......h..........hhh#h#h
      ...qqhhhhhhhhhhi......h..........hhhhhhi
      ...rrhhhhhhhhhhi......h..........hhhhhhi
      ...qgggggggggggggggggggggggggggggggggggg
      ...qrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrr
      ...qttttttttttttttttttttttttttttttttttttti
      ...qhhhh#hhh#hhh#hhh#hhh#hhh#hhh#hhh#hhhi
      ....hhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhi
      .....hhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhi
      ......hhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhi
      ........iiiiiiiiiiiiiiiiiiiiiiiiiiii
      ..........iiiiiiiiiiiiiiiiiiiiiiii
      .............iiiiiiiiiiiiiiiiii
    `,
  },
  frigate: {
    kind: 'sea',
    grid: `
      
      ......................h11111
      ......................h22222
      ..................iiiiiiiii
      ...................JJJKKKL......h1111
      ...................JJJKKKL......h2222
      ...........h1111...JJJKKKL..iiiiiiiii
      ...........h2222....LLLLL....JJJKKiL
      ........iiiiiii..iiiiiiiiiii.JJJKKiL
      .........JJKKL....JJJKKKKKL..JJJKKKi
      .........JJKKL....JJJKKKKKL...LLLLLi
      .........JJKKL....JJJKKKKKLiiiiiiiiiii
      ..........LLL.....JJJKKKKKL.JJJKKKL#i
      .......iiiiiiiii..JJJKKKKKL.JJJKKKKL#i
      ........JJJKKKL....LLLLLLL..JJJKKKKL#i
      ........JJJKKKLiiiiiiiiiiiiiJJJKKKKKL#i
      ........JJJKKKL.JJJJJKKKKKKK.LLLLLKKL#i
      ........JJJKKKL.JJJJJKKKKKiiiiiiiiKKKLi
      .........LLLLL..JJJJJKKKKKKJJJJKKKKKKL#i
      ......iiiiiiiiiii1111222222JJJJKKKKKKKLi
      .......JJJKKKKKL11111222222JJJJKKKKKKKL#i
      111....JJJKKKKKLJJJJJKKKKKK1111222KKKKKLi
      222....111222223JJJJJKKKKKK1111222KKKKKKLi
      222i...111222223.LLLLLLLLLLJJJJKKKKKKKKKLi
      333i...JJJKKKKKL......h.....LLLLLLKKKKKKKLi
      ...i....LLLLLLL.......h.........h.KKKKKKKLi
      ...i.......h..........h.........h..........h
      ....i......h..........h.........h.........hi
      ....i......h..........h.........h.......hh
      ....i......h..........h.........h......h
      ...rrrnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnn
      ...pppppppppppppppppppppppppppppppppppppo
      ...pJJJoJJoJJoJJoJJoJJoJJoJJoJJoJJoJJoJJo
      ....KKKoKKoKKoKKoKKoKKoKKoKKoKKoKKoKKoKKo
      ....pppppppppppppppppppppppppppppppppppo
      .....oooooooooooooooooooooooooooooooooo
      .......oooooooooooooooooooooooooooooo
      ..........oooooooooooooooooooooooo
    `,
  },
  ironclad: {
    kind: 'sea',
    grid: `
      .........eeeeeeee.e
      ........edeeedeeeeeee
      .........fffedeeeeeee
      ..........f.fffffdeeee
      ............ffffffffeee
      ..............f.fffeeeee
      ..................f.pppp
      ....................mnnp
      ....................mnnp
      .....f1111111.......2222
      .....f1222223.......3333
      .....f1222223.......mnnp
      .....f1222223.......mnnp
      .....f1333333.......mnnp
      .....f..............mnnp
      .....f..............mnnp
      .....f.........mmmmmmmmmmmmmmmm
      .....f........mmennennennennenpp
      .....f.......mmoonnnnnoonnnnnoopp
      .....f......mmnoonnnnnoonnnnnoonpp
      .....f.....mmnnnnnnnnnnnnnnnnnnnnpp
      ...mmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmm
      ...n22222222222222222222222222222222222
      ...n333333333333333333333333333333333333
      ....nnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnp
      .....nnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnned
      ......ppppppppppppppppppppppppppppppppppp
      ........pppppppppppppppppppppppppppppp
    `,
  },
  destroyer: {
    kind: 'sea',
    grid: `
      
      ..................f11111
      ..................f22222
      ..................f33333
      ................fffff
      ..................f
      ..................f
      111f........ooo...f
      222f........DEF...f
      333f........222...fDDDDD
      ...f........DEF....E####
      ...f..DDDDD.DEF....EEEEF.DEE
      ...f..EEEEE.DEF....EEEEF.FFFFeeeeep
      ...f..EEEEE.DEF....EEEEF.nnnn
      ...DDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDD
      ...EEEEEEEEEEEEEEEEEEEEEEEEEEEssEEF
      ...E222222222222222222222222222222
      ....33333333333333333333333333333
      .....EEEEEEEEEEEEEEEEEEEEEEEEEEF
      ......FFFFFFFFFFFFFFFFFFFFFFFF
      ........FFFFFFFFFFFFFFFFFFFF
      ..........FFFFFFFFFFFFFFFF
    `,
  },
  cruiser: {
    kind: 'sea',
    grid: `
      .........................111111
      ........................f222222
      ........................f333333
      ........................f
      ......................fffff
      ........................f
      ........................f
      ........................f
      .............ooo..ooo...f
      .............DEF..DEF.DDDDDDD
      .............222..222.EEEEEEF
      .............DEF..DEF.E#####F
      .............DEF..DEF.EEEEEEF
      .............DEF..DEF.EEEEEEF
      .............DEF..DEF.EEEEEEF
      ............DDDDDDDDDDDDDDDDD
      ............EEEEEEEEEEEEEEEEF
      ............EEEEEEEEEEEEEEEEF
      ......EEEED.EEEEEEEEEEEEEEEEF.DEEEE
      .peeeFFFFFF.EEEEEEEEEEEEEEEEF.FFFFFFeeeeeep
      .....nnnnnn.EEEEEEEEEEEEEEEEF.nnnnnn
      ..DDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDD
      ..EEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEF
      ..E2222222222222222222222222222222222222
      ...333333333333333333333333333333333333F
      ...EEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEF
      ....EEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEF
      .....FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF
      .......FFFFFFFFFFFFFFFFFFFFFFFFFFF
      .........FFFFFFFFFFFFFFFFFFFFFFF
    `,
  },
  battleship: {
    kind: 'sea',
    grid: `
      .......................f111111
      .......................f222222
      .....................fff333333
      .......................f
      ......................DDD
      ......................E#F
      .....................DDDDD
      .....................E###F
      ..............oooo...EEEEF
      ..............DEEF..DDDDDDD
      ..............2222..E#####F
      ..............3333..EEEEEEF
      ..............DEEF.DDDDDDDDD
      ..............DEEF.E#######F
      ..........mmmmmFEF.EEEEEEEEFFmmmmm
      .ommmmmmmnnnnnnmEFDDDDDDDDDDmnnnnnnmmmmmmmmo
      .opppppppnnnnnnnEFE########Fnnnnnnnppppppppo
      .........pppppppEFEEEEEEEEEFppppppp
      .........DDDDDDDDDDDDDDDDDDDDDDDDDD
      .........EEEEEEEEEEEEEEEEEEEEEEEEEF
      .........EEEEEEEEEEEEEEEEEEEEEEEEEF
      .........EEEEEEEEEEEEEEEEEEEEEEEEEF
      ...mmmmmFEEEEEEEEEEEEEEEEEEEEEEEEEF.Fmmmmm
      omnnnnnnmEEEEEEEEEEEEEEEEEEEEEEEEEF.mnnnnnnmm
      opnnnnnnnEEEEEEEEEEEEEEEEEEEEEEEEEF.nnnnnnnpp
      ..pppppppEEEEEEEEEEEEEEEEEEEEEEEEEF.ppppppp
      .DDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDD
      .EEEEE#EEE#EEE#EEE#EEE#EEE#EEE#EEE#EEE#EEEEEF
      .EEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEF
      .E22222222222222222222222222222222222222222F
      ..33333333333333333333333333333333333333333
      ..EEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEF
      ..EEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEF
      ...EEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEF
      ....EEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEF
      ......FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF
      ........FFFFFFFFFFFFFFFFFFFFFFFFFFF
      ...........FFFFFFFFFFFFFFFFFFFFF
    `,
  },
  shield_cruiser: {
    kind: 'sea',
    grid: `
      ...................f11111
      ...................f22222
      ...................f33333
      ...................df
      .................ffffff
      ..................fdfd
      ..................dfdf
      ..................fdfd
      .................fdfdfd
      .................dfdfdf
      ................ssssssssssss
      ................sdddddddddDD
      ................sFFFFFFddddDD
      ...............sddddddmmmddDD
      ...............sdddddmnnnmddDD
      ...............sddddmn8nnnmdDD
      ........sssssssdddddm8nnnnpddDD
      ........sdddddsdddddpnnnnnpddDD
      .......sEEEEEEsddddddpnnnpddddDD
      .......sdddddsddddddddpppdddddDD...dd
      ......sddddddsdddddddddddddddddDD..DDEffff
      ......sddddddsdddddddddddddddFdFDF.DDE
      ..ddddddddddddddddddddddddddddddddddddddd
      ..DDDDDDDDDDDDDDDDDDDDDDDDDDDsssDsssDDDDE
      ..D2222222222222222222222222222s22ss222E
      ...333333333333333333333333333s33sss333
      ...DDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDE
      ....EEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEE
      .....EEEEEEEEEEEEEEEEEEEEEEEEEEEEEE
      .......EEEEEEEEEEEEEEEEEEEEEEEEEE
    `,
  },
  carrier: {
    kind: 'sea',
    grid: `
      ..................................f11111
      ..................................f22222
      ................................fff33333
      ..................................f
      ................................DDDDDDD
      ................................EEEEEEF
      ................................E#####F
      ................................EEEEEEF
      ................................EE111EF
      ................................EE222EF
      ................................EE333EF
      ......mmmmDdDmmmmmmmmmmmmmmmmmmmEEEEEEFmmmmmmm
      .....nnnnddddddennnnDnDnnnnnnqqqEEEEEEFqqqqqnn
      ....nnnddnneennssnnsdddddenssnnssnnssnnssnnnn
      ...nnddnnnnnnnnnnnnnneennnnnnnnnnnnnnnnnnnnnn
      ..nddnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnn
      .2222222222222222222222222222222222222222222
      .3333333333333333333333333333333333333333333
      .DDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDD
      ..EEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEF
      ...EEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEF
      ...EEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEF
      ....EEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEF
      .....EEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEF
      .......FFFFFFFFFFFFFFFFFFFFFFFFFFFFFF
      .........FFFFFFFFFFFFFFFFFFFFFFFFFF
      ...........FFFFFFFFFFFFFFFFFFFFFF
    `,
  },
  transport_ship: {
    kind: 'sea',
    grid: `
      
      
      
      ......ooooooo
      ......ppppppp
      ......DEEEEEF
      ......1111111
      ......2222222..............rt
      ......3333333...rt.........rr
      ......DEEEEEF...rr.........rtrr
      ......DEEEEEF...rtr........rt.rr
      ......DEEEEEF...rt.r.......rt..rrr
      ...JJJJJJJJJJJJJrt..rr.....rt....rrr
      ...KKKKKKKKKKKL.rt....r....rt.....r.r
      ...KK#K#K#K#K#L.rt.....r...rt......n
      ...KKKKKKKKKKKL.rt......nPPrt......n
      ...KKKKKKKKKKKL.rt......nQQrt......n
      ...KK#K#K#K#K#L.rt......nQQrt......n
      ...KKKKKKKKKKKL.rt.11111nHHrtxxxxx
      ...KKKKKKKKKKKL.rt.2222#IIIrtyyyy#
      ...KK#K#K#K#K#L.rt.2222#IIIrtyyyy#
      ...KKKKKKKKKKKL.rt.11111xxxrtSSSSS11111
      ...K##########L.rt.2222#yyyrtTTTT#2222#
      ...KKKKKKKKKKKL.rt.2222#yyyrtTTTT#2222#
      ..DDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDD
      ..EEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEF
      ..2222222222222222222222222222222222222222
      ...EEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEF
      ...EEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEF
      ....EEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEF
      ...yyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyy
      ....zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz
      ........FFFFFFFFFFFFFFFFFFFFFFFFFFFF
      ..........FFFFFFFFFFFFFFFFFFFFFFFF
    `,
  },
  submarine: {
    kind: 'sea',
    draft: 4,
    grid: `
      ........................ee
      ........................e
      ........................e..f
      ........................e..f
      ........................e..f
      .....................mmmmmmmm
      ....................mmnnnnnnpp
      ....................1122222233
      ..................nnn122222233nn
      ..nn................1122222233
      ..nn................mmnnnnnnnpp
      ..nn................mmnnnnnnnnpp
      ..nn....mmmmmmmmmmmmmmmmmmmmmmmmmmmm
      ..nn.n2222222222222222222222222222222np
      ...nnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnp
      ..nnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnp
      ..nnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnp
      ...pppppppppppppppppppppppppppppppppppppp
      .....pppppppppppppppppppppppppppppppppp
      ........pppppppppppppppppppppppppppp
    `,
  },
};
