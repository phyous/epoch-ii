# Leader portraits — style lock (Epoch II)

**Status:** Art direction for Overseer / image gen · wires to New Game + Diplo  
**Owner:** Art Director (lock + prompts) · Overseer (GenerateImage → `public/assets/leaders/`) · Game Dev (UI)  
**Replaces:** CSS fake busts (`.civ-portrait-inner` / `.leader-hair`)

## Hard rules
- **Original painted art only.** Historical figures as subjects — do **not** trace, remix, or evoke Civilization II / MicroProse portrait assets, UI frames, or trademarks.
- Locked palette accents OK on frames/costume hints; faces may use skin `#DAA880` + natural period dyes within guide roles where possible.
- Consistent crop and light across the full set so the New Game carousel doesn’t jump.

## Look statement
Mid-90s empire-builder **advisor / leader card**: oil-or-gouache *painted* bust (not pixel sprite, not photoreal photo). Warm, slightly idealized historical portrait. Reads at **128×128** and **256×256**. Sits on parchment/oak chrome from Batch 11.

## Spec
| Field | Value |
|-------|--------|
| Canvas | **256×256** master (also export **128×128** nearest/downscale for UI) |
| Crop | Head + upper shoulders; face ~55–65% of frame height |
| Camera | Three-quarter view, subject looking slightly toward viewer-left or center |
| Light | Soft Rembrandt — key upper-left, warm; cool fill right; no hard studio flash |
| Background | Soft vignette: parchment `#E4D09E` → steel `#1C2030`, or muted period interior — **no text, no logos** |
| Frame | Leave 8–12px quiet margin; Game Dev may overlay oak/brass frame in CSS |
| File | `public/assets/leaders/{civId}.png` — numeric civId matching `CIVS[]` (0=Caesar … 18=Brennus; skip 19 Barbarian). Game Dev wires this path. |

## Costume / identity cues (period-accurate, readable silhouette)

| Leader | Civ | Costume cue (1 line) |
|--------|-----|----------------------|
| Caesar | Romans | Laurel, crimson/purple toga rim, short Roman crop |
| Cleopatra | Egyptians | Dark hair, gold uraeus / lapis collar, kohl eyes |
| Mao | Chinese | Mid-century tunic (era-game shorthand), short black hair |
| Alexander | Greeks | Helmet or bare curls, bronze armor rim, youthful |
| Lincoln | Americans | Beard, black 19th-c coat, stovepipe optional (bust may crop hat) |
| Montezuma | Aztecs | Feathered headdress cue, jade/gold ornaments, warm skin |
| Hammurabi | Babylonians | Beard, coiled crown / Mesopotamian robe |
| Elizabeth | English | Ruff, red hair / pearls, Tudor gown neckline |
| Napoleon | French | Bicorne optional, blue coat + gold braid, intense stare |
| Frederick | Germans | 18th-c powdered queue / tricorne cue, blue Prussian coat |
| Gandhi | Indians | Round glasses, bald head, simple shawl / white cloth |
| Tokugawa | Japanese | Topknot, armor or kamishimo, stern elder |
| Genghis Khan | Mongols | Fur hat / queue, leather & fur, weathered |
| Xerxes | Persians | Curled beard, vertical crown, patterned robe |
| Catherine | Russians | Powdered hair, jewels, imperial gown |
| Philip II | Spanish | Ruff, Habsburg look, dark Spanish court dress |
| Shaka | Zulus | Headring, ear plugs cue, warrior bare shoulder / hide |
| Canute | Vikings | Beard, circlet / mail coif cue, northern cloak |
| Brennus | Celts | Torc, mustache / long hair, checked cloak cue |

Barbarian **Attila** optional later — not in playable New Game list.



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

## Shared prompt template (paste + fill)

```
Painted historical leader portrait bust for Epoch II strategy game, mid-1990s painted advisor-card style (gouache/oil illustration, NOT photograph, NOT 3D render, NOT anime, NOT pixel art).
Subject: [LEADER], [1-line costume cue].
Crop: head and upper shoulders, face large and readable, three-quarter view, soft Rembrandt lighting from upper-left.
Background: soft warm parchment-to-dark vignette, no text, no logos, no watermark.
Mood: dignified, iconic, slightly idealized historical painting.
Canvas: square 256x256, quiet margin at edges for UI frame.
Negatives: no Civilization II art, no MicroProse, no photoreal modern photo, no celebrity lookalike photo, no text, no watermark, no duplicate of known game portraits.
```

## Generation order (suggested)
1. Caesar, Cleopatra, Alexander, Elizabeth — establish light + crop  
2. Rest of playable set  
3. Spot-fix: same eye-line height, same shoulder crop, palette warmth match  

## Acceptance
- [ ] All 19 playable leaders have PNGs at 256×256 (+ 128 optional)
- [ ] No two share identical pose/costume template (vary hair/costume)
- [ ] Readable at 64×64 thumbnail
- [ ] Zero Civ II asset likeness
- [ ] New Game portrait slot no longer CSS hair blob
