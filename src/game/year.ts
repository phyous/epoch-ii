/**
 * The one year formatter (DIRECTION.md §1.2): `3950 BC`, `AD 810`. Game years are signed
 * (negative = BC); there is no year 0, so 0 reads as AD 1. Never show a bare or negative year.
 */
export function formatYear(y: number): string {
  if (y < 0) return `${-y} BC`;
  return `AD ${Math.max(1, y)}`;
}
