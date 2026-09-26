/**
 * Era art (Civ II ADV-08 / PRES-05 / PRES-23): which of the four art eras the player's
 * civ is in, and the era variants of the citizen faces.
 *
 * The art eras bucket the five tech eras like the music beds do: ancient + classical →
 * ancient, then medieval, industrial, modern (see techFlavor.ts ERA_ORDER and
 * soundClass.ts musicEraOf). The advisors' busts (public/assets/advisors.png) and the
 * citizen faces (public/assets/city-ui/<era>/*.png) are drawn by scripts/art.
 */
import type { Game } from '../game/game';
import type { CivState } from '../game/types';
import { civEra } from '../game/presentation';
import { eraRank } from '../game/techFlavor';

export type ArtEra = 'ancient' | 'medieval' | 'industrial' | 'modern';
export const ART_ERAS: readonly ArtEra[] = ['ancient', 'medieval', 'industrial', 'modern'];
export const ART_ERA_LABEL: Record<ArtEra, string> = {
  ancient: 'Ancient',
  medieval: 'Medieval',
  industrial: 'Industrial',
  modern: 'Modern',
};

/** Tech era id (ancient … modern) → art era. */
export function artEraOf(era: string | undefined): ArtEra {
  const r = eraRank(era);
  if (r >= eraRank('modern')) return 'modern';
  if (r >= eraRank('industrial')) return 'industrial';
  if (r >= eraRank('medieval')) return 'medieval';
  return 'ancient';
}

const CACHE = new WeakMap<CivState, { key: string; era: ArtEra }>();

/** The player's current art era (the latest era among the advances they know). */
export function playerArtEra(game: Game | null | undefined): ArtEra {
  const civ = game?.playerCiv;
  if (!civ) return 'ancient';
  const techs = civ.techs ?? [];
  const key = `${techs.length}|${techs[0] ?? ''}|${techs[techs.length - 1] ?? ''}`;
  const hit = CACHE.get(civ);
  if (hit && hit.key === key) return hit.era;
  const era = artEraOf(civEra(civ));
  CACHE.set(civ, { key, era });
  return era;
}

export type CitizenKind = 'happy' | 'content' | 'unhappy' | 'entertainer' | 'taxman' | 'scientist';

/** URL of a citizen face in the player's era (16×16). */
export function citizenSrc(kind: CitizenKind, game: Game | null | undefined): string {
  return `./assets/city-ui/${playerArtEra(game)}/${kind}.png`;
}
