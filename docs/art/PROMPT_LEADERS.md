# Prompt sheets — Epoch II leader portraits

Paste into image tool. Export **256×256** PNG → `public/assets/leaders/{civId}.png`.  
Append negatives from template. Original art only.

**Shared negatives:** no Civilization II / MicroProse art or logos, no photoreal photo, no text, no watermark, no anime, no pixel art.

---

## Master template
```
Painted historical leader portrait bust for Epoch II strategy game, mid-1990s painted advisor-card style (gouache/oil illustration, NOT photograph, NOT 3D render, NOT anime, NOT pixel art). Subject: {LEADER} — {CUE}. Crop: head and upper shoulders, face large and readable, three-quarter view, soft Rembrandt lighting from upper-left. Background: soft warm parchment-to-dark vignette, no text, no logos. Mood: dignified, iconic, slightly idealized historical painting. Canvas: square 256x256, quiet margin at edges for UI frame.
```



## CivId → leader (filename)

| id | Leader | File |
|----|--------|------|
| 0 | Caesar | `0.png` |
| 1 | Cleopatra | `1.png` |
| 2 | Mao | `2.png` |
| 3 | Alexander | `3.png` |
| 4 | Lincoln | `4.png` |
| 5 | Montezuma | `5.png` |
| 6 | Hammurabi | `6.png` |
| 7 | Elizabeth | `7.png` |
| 8 | Napoleon | `8.png` |
| 9 | Frederick | `9.png` |
| 10 | Gandhi | `10.png` |
| 11 | Tokugawa | `11.png` |
| 12 | Genghis Khan | `12.png` |
| 13 | Xerxes | `13.png` |
| 14 | Catherine | `14.png` |
| 15 | Philip II | `15.png` |
| 16 | Shaka | `16.png` |
| 17 | Canute | `17.png` |
| 18 | Brennus | `18.png` |

## Per-leader fills

| File | Leader | Cue |
|------|--------|-----|
| `0.png` | Caesar | Roman statesman, laurel wreath, crimson toga rim, short Roman hair |
| `1.png` | Cleopatra | Egyptian queen, gold uraeus diadem, lapis collar, kohl-lined eyes, dark hair |
| `2.png` | Mao | Mid-century Chinese leader, plain high-collar tunic, short black hair |
| `3.png` | Alexander | Young Macedonian king, curly hair, bronze armor at shoulders |
| `4.png` | Lincoln | Abraham Lincoln, beard, black 19th-century coat and bow tie |
| `5.png` | Montezuma | Aztec emperor, feathered headdress suggestion, jade and gold ornaments |
| `6.png` | Hammurabi | Babylonian king, full curled beard, horned or coiled crown, robe |
| `7.png` | Elizabeth | Elizabeth I, red hair, pearl necklace, white ruff, Tudor gown |
| `8.png` | Napoleon | Napoleon Bonaparte, intense eyes, blue coat with gold braid, short dark hair |
| `9.png` | Frederick | Frederick the Great, powdered hair, blue Prussian military coat |
| `10.png` | Gandhi | Mahatma Gandhi, round glasses, bald head, simple white shawl |
| `11.png` | Tokugawa | Tokugawa Ieyasu, elder samurai, topknot, dark kamishimo or armor plates |
| `12.png` | Genghis Khan | Mongol khan, weathered face, fur hat, leather and fur cloak |
| `13.png` | Xerxes | Persian king, curled beard, tall vertical crown, patterned robe |
| `14.png` | Catherine | Catherine the Great, powdered hair, jewels, imperial blue gown |
| `15.png` | Philip II | Philip II of Spain, pale Habsburg features, white ruff, dark court dress |
| `16.png` | Shaka | Zulu king, headring, strong features, bare shoulder with hide cloak |
| `17.png` | Canute | Viking king Canute, full beard, metal circlet, wool cloak and mail hint |
| `18.png` | Brennus | Celtic chieftain, torc necklace, long hair or mustache, checked cloak |

Example full prompt (Caesar):
```
Painted historical leader portrait bust for Epoch II strategy game, mid-1990s painted advisor-card style (gouache/oil illustration, NOT photograph, NOT 3D render, NOT anime, NOT pixel art). Subject: Caesar — Roman statesman, laurel wreath, crimson toga rim, short Roman hair. Crop: head and upper shoulders, face large and readable, three-quarter view, soft Rembrandt lighting from upper-left. Background: soft warm parchment-to-dark vignette, no text, no logos. Mood: dignified, iconic, slightly idealized historical painting. Canvas: square 256x256, quiet margin at edges for UI frame. Negatives: no Civilization II art, no MicroProse, no photoreal modern photo, no text, no watermark.
```
