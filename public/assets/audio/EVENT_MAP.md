# Epoch II MVP Audio Event Map

Relative paths are under `assets/audio/`. Prefer `.ogg` for runtime; `.wav` masters sit alongside.

## Music beds & loops

| Event | Path |
|-------|------|
| Title / menu | `music/themes/music-title-loop.ogg` |
| Peace bed (Antiquity) | `music/eras/music-era-antiquity-peace.ogg` |
| War bed (Antiquity) | `music/eras/music-era-antiquity-war.ogg` |

## Stingers / cues

| Event | Path | Notes |
|-------|------|-------|
| Wonder complete | `music/stingers/stinger-wonder.ogg` | |
| Tech discovered | `music/stingers/stinger-tech.ogg` | Also replace `sfxTech` beep |
| War declared | `music/stingers/stinger-war-declared.ogg` | |
| Victory | `music/stingers/stinger-victory.ogg` | |
| Defeat | `music/stingers/stinger-defeat.ogg` | |

## UI SFX

| Event | Path |
|-------|------|
| UI click | `sfx/ui/sfx-ui-click.ogg` |
| UI confirm | `sfx/ui/sfx-ui-confirm.ogg` |
| UI cancel | `sfx/ui/sfx-ui-cancel.ogg` |
| UI open modal | `sfx/ui/sfx-ui-open-modal.ogg` |
| End turn | `sfx/ui/sfx-ui-confirm.ogg` | Prefer confirm for now (TBD dedicated) |
| City interact | `sfx/ui/sfx-ui-confirm.ogg` | Soft confirm for now; pending city-specific |

## Unit & combat SFX

| Event | Path |
|-------|------|
| Unit select | `sfx/units/sfx-unit-select.ogg` |
| Unit move | `sfx/units/sfx-unit-move.ogg` |
| Combat melee | `sfx/combat/sfx-combat-melee.ogg` |
| Combat ranged | `sfx/combat/sfx-combat-ranged.ogg` |

## Source

ElevenLabs flow `tXzt1kIZlkrQoPvoZUnd`. See `/workspace/game-audio/mvp-manifest.json` for node/session IDs and file sizes.
