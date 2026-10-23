import { plural } from './plural';

/**
 * B196 RESEARCH-COST-TEXT: the one way a research cost is written: "N beakers · T turns"
 * ("≥N beakers" for a locked advance, "—" when known; turns omitted when null, "∞ turns"
 * plus `inf` when no science comes in). Tree nodes, tooltips, detail pane and picker share it.
 */
export function researchCostText(cost: string | number, turns: number | null, inf = ''): string {
  const c = String(cost);
  const head = c === '—' ? c : `${c} beakers`;
  if (turns === null) return head;
  return `${head} · ${Number.isFinite(turns) ? plural(turns, 'turn') : `∞ turns${inf}`}`;
}

