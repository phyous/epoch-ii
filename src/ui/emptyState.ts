/**
 * Empty states (DIRECTION.md §10 "Empty states", task 29): every empty list gets an icon,
 * one serif line and, where one makes sense, an action.
 *
 *   emptyState({ icon: 'trade', line: 'No caravans on the road yet.',
 *                action: { label: 'Open Rome', attrs: 'data-city-open="3"' } })
 *
 * `icon` is a glyph name (glyphs.ts) or ready-made HTML (a pixel sprite span). The action
 * is plain markup: the caller binds it through `attrs` / `testId`, exactly like its other
 * buttons. Styles live in screens2.css (`.empty-state`).
 */
import { glyph } from './glyphs';

export interface EmptyStateAction {
  label: string;
  /** Extra attributes for binding, e.g. `data-panel="tech"`. */
  attrs?: string;
  testId?: string;
  /** Secondary by default: an empty list is never the view's one primary action. */
  variant?: 'secondary' | 'ghost' | 'primary';
  /** Leading glyph name. */
  glyph?: string;
}

export interface EmptyStateOpts {
  icon: string;
  line: string;
  /** Optional helper caption under the line (plain sans, 13 px). */
  sub?: string;
  action?: EmptyStateAction;
  testId?: string;
  /** Wrapper element: `li` inside lists, `div` elsewhere. */
  tag?: 'div' | 'li' | 'td';
  /** Extra attributes on the wrapper (e.g. `colspan="4"` for a table cell). */
  wrapAttrs?: string;
  /** Row layout for tight spots (tables, side panels, the oak turn report). */
  compact?: boolean;
  /** Surface: parchment (default) or oak chrome. */
  surface?: 'parch' | 'oak';
}

export function emptyState(o: EmptyStateOpts): string {
  const tag = o.tag ?? 'div';
  const icon = o.icon.trim().startsWith('<') ? o.icon : glyph(o.icon);
  const a = o.action;
  const action = a
    ? `<button type="button" class="btn btn--sm btn--${a.variant ?? 'secondary'} empty-state__action"${a.testId ? ` data-testid="${a.testId}"` : ''}${a.attrs ? ` ${a.attrs}` : ''}>${a.glyph ? glyph(a.glyph) : ''}${a.label}</button>`
    : '';
  const cls = ['empty-state', o.compact ? 'empty-state--compact' : '', o.surface === 'oak' ? 'empty-state--oak' : '']
    .filter(Boolean)
    .join(' ');
  return `<${tag} class="${cls}"${o.testId ? ` data-testid="${o.testId}"` : ''}${o.wrapAttrs ? ` ${o.wrapAttrs}` : ''}>
    <span class="empty-state__icon" aria-hidden="true">${icon}</span>
    <span class="empty-state__text"><span class="empty-state__line">${o.line}</span>${o.sub ? `<span class="empty-state__sub">${o.sub}</span>` : ''}</span>
    ${action}
  </${tag}>`;
}

/** An empty table body: one full-width cell holding a compact empty state. */
export function emptyRow(cols: number, o: Omit<EmptyStateOpts, 'tag' | 'wrapAttrs'>): string {
  return `<tr class="empty-state-row"><td colspan="${cols}">${emptyState({ compact: true, ...o })}</td></tr>`;
}
