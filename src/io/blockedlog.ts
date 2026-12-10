import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { maskDeep } from '../engine/mask.js';
import type { Decision } from '../types.js';

export const TRIM_EVERY = 100;

export function blockedLogPath(projectRoot: string): string {
  return path.join(projectRoot, '.seatbelt', 'blocked.jsonl');
}

function shrink(value: unknown, depth = 0): unknown {
  if (depth > 5) return '…';
  if (typeof value === 'string') return value.length > 500 ? `${value.slice(0, 500)}…` : value;
  if (Array.isArray(value)) return value.slice(0, 20).map((item) => shrink(item, depth + 1));
  if (!value || typeof value !== 'object') return value;
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value).slice(0, 20)) out[key] = shrink(item, depth + 1);
  return out;
}

function countLines(file: string): number {
  try {
    const text = readFileSync(file, 'utf8');
    if (text.length === 0) return 0;
    return text.split('\n').filter((line) => line.length > 0).length;
  } catch {
    return 0;
  }
}

function trimTo(file: string, maxLines: number): void {
  const lines = readFileSync(file, 'utf8')
    .split('\n')
    .filter((line) => line.length > 0);
  if (lines.length <= maxLines) return;
  writeFileSync(file, `${lines.slice(lines.length - maxLines).join('\n')}\n`);
}

/** Append one masked JSON line. Rewrites the file at most once every 100 appends. */
export function appendBlocked(projectRoot: string, record: unknown, maxLines: number): void {
  const dir = path.join(projectRoot, '.seatbelt');
  mkdirSync(dir, { recursive: true });
  const file = blockedLogPath(projectRoot);
  const countFile = path.join(dir, 'blocked.count');
  const masked = maskDeep(shrink(record)).value;
  appendFileSync(file, `${JSON.stringify(masked)}\n`, 'utf8');
  let count = Number.NaN;
  try {
    count = Number.parseInt(readFileSync(countFile, 'utf8'), 10);
  } catch {
    count = Number.NaN;
  }
  if (!Number.isFinite(count) || count < 0) count = Math.max(0, countLines(file) - 1);
  count += 1;
  writeFileSync(countFile, `${count}\n`);
  if (count % TRIM_EVERY !== 0) return;
  try {
    trimTo(file, Math.max(1, maxLines));
  } catch {
    // The new line is already appended. A failed trim waits for the next 100th write.
  }
}

export function logDecision(
  projectRoot: string,
  decision: Decision,
  event: { tool?: string; sessionId: string; cwd: string; input?: unknown },
  maxLines: number,
): void {
  const ts = new Date().toISOString();
  if (decision.snapshotFailed) {
    appendBlocked(
      projectRoot,
      { ts, kind: 'snapshot-failed', ruleIds: decision.ruleIds, path: decision.targets.join(', ') },
      maxLines,
    );
  }
  if (decision.decision !== 'deny' && decision.decision !== 'ask') return;
  appendBlocked(
    projectRoot,
    {
      ts,
      kind: 'decision',
      decision: decision.decision,
      ruleIds: decision.ruleIds,
      tool: event.tool ?? '',
      sessionId: event.sessionId,
      cwd: event.cwd,
      input: event.input ?? null,
      reasons: decision.reasons,
    },
    maxLines,
  );
}

export function logHookError(projectRoot: string, message: string, maxLines: number): void {
  appendBlocked(projectRoot, { ts: new Date().toISOString(), error: message }, maxLines);
}

export interface LogRow {
  [key: string]: unknown;
}

export function readBlocked(projectRoot: string): LogRow[] {
  let text = '';
  try {
    text = readFileSync(blockedLogPath(projectRoot), 'utf8');
  } catch {
    return [];
  }
  const rows: LogRow[] = [];
  for (const line of text.split('\n')) {
    if (!line) continue;
    try {
      const value = JSON.parse(line) as unknown;
      if (value && typeof value === 'object' && !Array.isArray(value)) rows.push(value as LogRow);
    } catch {
      // Skip a torn line. The next append is still valid JSONL.
    }
  }
  return rows;
}
