/**
 * The one year formatter (DIRECTION.md §1.2): `3950 BC`, `AD 810`. Game years are signed
 * (negative = BC); there is no year 0, so 0 reads as AD 1. Never show a bare or negative year.
 */
export function formatYear(y: number): string {
  // LOAD-CONFIRM-AD-NAN (b182-6): an undefined/NaN year printed "AD NaN"; Civ II starts 4000 BC.
  if (!Number.isFinite(y)) return '4000 BC';
  if (y < 0) return `${-y} BC`;
  return `AD ${Math.max(1, y)}`;
}
