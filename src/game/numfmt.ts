/**
 * Signed numbers for the UI (MAINT-MINUS-ZERO). Zero never carries a sign.
 * signed(5) → "+5", signed(-12) → "−12" (a real minus), signed(0) → "0".
 */
export function signed(n: number): string {
  return n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '0';
}

/** A cost shown as a deduction: minus(3) → "−3", minus(0) → "0" (never "−0"). */
export function minus(n: number): string {
  return n > 0 ? `−${n}` : '0';
}
