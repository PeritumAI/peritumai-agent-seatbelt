export type StatusKind = 'blocked' | 'asked' | 'ok';
export type TermColor = 'red' | 'amber' | 'green' | 'dim';

const codes: Record<TermColor, string> = {
  red: '\u001b[31m',
  amber: '\u001b[33m',
  green: '\u001b[32m',
  dim: '\u001b[2m',
};

/** Colour follows https://no-color.org: a non-empty NO_COLOR wins over FORCE_COLOR. */
export function shouldColor(opts: { isTTY: boolean; env: NodeJS.ProcessEnv }): boolean {
  if (opts.env.NO_COLOR !== undefined && opts.env.NO_COLOR !== '') return false;
  if (opts.env.FORCE_COLOR === '0') return false;
  if (opts.env.FORCE_COLOR !== undefined && opts.env.FORCE_COLOR !== '') return true;
  return opts.isTTY;
}

export function paint(text: string, color: TermColor, enabled: boolean): string {
  if (!enabled) return text;
  return `${codes[color]}${text}\u001b[0m`;
}

/** Icon plus word. Colour is never the only signal. */
export function formatStatus(kind: StatusKind, enabled: boolean): string {
  if (kind === 'blocked') return paint('■ BLOCKED', 'red', enabled);
  if (kind === 'asked') return paint('◐ ASKED', 'amber', enabled);
  return paint('✓ OK', 'green', enabled);
}

export function escapeForTerminal(text: string): string {
  return text
    .replace(/\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)/g, '')
    .replace(/\u001b\[[0-?]*[ -/]*[@-~]/g, '')
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, '');
}

export function truncate(text: string, width: number): string {
  const chars = Array.from(text);
  if (chars.length <= width) return text;
  if (width <= 1) return chars.slice(0, Math.max(0, width)).join('');
  return `${chars.slice(0, width - 1).join('')}…`;
}
