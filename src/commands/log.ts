import { findProjectRoot } from '../engine/paths.js';
import { readBlocked, type LogRow } from '../io/blockedlog.js';
import type { Stdio } from '../io/stdio.js';
import { escapeForTerminal, formatStatus, shouldColor, truncate } from '../ui/term.js';

export function sinceMs(spec: string, now = Date.now()): number | undefined {
  const match = /^(\d+)(s|m|h|d)$/i.exec(spec.trim());
  if (!match) return undefined;
  const amount = Number(match[1]);
  const unit = (match[2] ?? '').toLowerCase();
  const scale = unit === 's' ? 1000 : unit === 'm' ? 60_000 : unit === 'h' ? 3_600_000 : 86_400_000;
  return now - amount * scale;
}

function stamp(row: LogRow): number | undefined {
  if (typeof row.ts !== 'string') return undefined;
  const value = Date.parse(row.ts);
  return Number.isNaN(value) ? undefined : value;
}

function brief(value: unknown): string {
  if (typeof value === 'string') return value;
  if (!value || typeof value !== 'object') return '';
  const record = value as Record<string, unknown>;
  const command = record.command ?? record.file_path ?? record.filePath ?? record.path;
  return typeof command === 'string' ? command : '';
}

function formatRow(row: LogRow, color: boolean): string {
  const ts = typeof row.ts === 'string' ? row.ts : '';
  if (typeof row.error === 'string') return `· error  ${ts}  ${escapeForTerminal(row.error)}\n`;
  if (row.kind === 'snapshot-failed') {
    const ids = Array.isArray(row.ruleIds) ? row.ruleIds.join(', ') : '';
    const target = typeof row.path === 'string' ? row.path : '';
    return `· snapshot failed  ${ts}  ${ids}  ${escapeForTerminal(target)}\n`;
  }
  const word = row.decision === 'deny' ? formatStatus('blocked', color) : row.decision === 'ask' ? formatStatus('asked', color) : '·';
  const ids = Array.isArray(row.ruleIds) ? row.ruleIds.join(', ') : '';
  const tool = typeof row.tool === 'string' ? row.tool : '';
  const detail = truncate(escapeForTerminal(brief(row.input)), 120);
  return `${word}  ${ts}  ${ids}\n  ${tool}  ${detail}\n`;
}

export function runLog(flags: Record<string, string | true>, io: Stdio): number {
  const projectRoot = findProjectRoot(io.cwd);
  let from: number | undefined;
  if (typeof flags.since === 'string') {
    from = sinceMs(flags.since);
    if (from === undefined) {
      io.stderr.write('Seatbelt: --since expects a duration like 2h, 30m, 1d or 45s.\n');
      return 1;
    }
  }
  const rows = readBlocked(projectRoot).filter((row) => {
    if (from === undefined) return true;
    const ts = stamp(row);
    return ts !== undefined && ts >= from;
  });
  if (flags.json === true) {
    io.stdout.write(`${JSON.stringify(rows, null, 2)}\n`);
    return 0;
  }
  const color = shouldColor({ isTTY: io.isTTY, env: io.env });
  if (rows.length === 0) {
    io.stdout.write('No blocks or asks.\n');
    return 0;
  }
  for (const row of rows) io.stdout.write(formatRow(row, color));
  return 0;
}
