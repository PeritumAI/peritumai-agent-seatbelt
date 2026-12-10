import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { afterAll, describe, expect, it } from 'vitest';
import { loadRules } from '../../src/engine/config.js';
import { decide } from '../../src/engine/decide.js';
import { parseShell } from '../../src/engine/shellparse.js';
import type { ShellKind } from '../../src/engine/shelltoken.js';
import type { AgentEvent } from '../../src/types.js';

const root = mkdtempSync(path.join(tmpdir(), 'seatbelt-fuzz-'));
const user = mkdtempSync(path.join(tmpdir(), 'seatbelt-fuzz-user-'));
const rules = loadRules({ projectRoot: root, userConfigDir: user });
const shells: ShellKind[] = ['posix', 'powershell', 'cmd'];
const words = ['echo', 'rm', 'git', 'status', 'C:\\Windows', '..\\other', '$HOME', 'a b', 'file.txt', '--force'];

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
  rmSync(user, { recursive: true, force: true });
});

function random(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function pick<T>(next: () => number, items: T[]): T {
  return items[Math.floor(next() * items.length)] ?? items[0];
}

function commandAt(index: number, next: () => number): { text: string; shell: ShellKind } {
  const shell = shells[index % shells.length] ?? 'posix';
  if (index % 10 === 0) return { text: `echo "unterminated ${index}`, shell };
  const parts: string[] = [];
  const count = 1 + Math.floor(next() * 4);
  for (let i = 0; i < count; i += 1) {
    const word = pick(next, words);
    const quoted = next() < 0.34 ? `'${word}'` : next() < 0.5 ? `"${word}"` : word;
    parts.push(quoted);
  }
  let text = parts.join(' ');
  if (next() < 0.4) text = `${text}${pick(next, [' && ', ' || ', ' | ', '; ', '\n'])}${pick(next, words)}`;
  if (next() < 0.25) text = `bash -c "${text.replaceAll('"', '')}"`;
  if (next() < 0.2) text = `cmd /c ${text}`;
  return { text: text.slice(0, 400), shell };
}

describe('shell parser fuzz', () => {
  it('parses 500 generated commands without throwing or hanging', () => {
    const next = random(20261210);
    let unparseable = 0;
    for (let i = 0; i < 500; i += 1) {
      const sample = commandAt(i, next);
      const started = performance.now();
      const parsed = parseShell(sample.text, { shell: sample.shell });
      const elapsed = performance.now() - started;
      expect(elapsed, sample.text).toBeLessThanOrEqual(50);
      expect(parsed.commands).toBeInstanceOf(Array);
      if (!parsed.unparseable) continue;
      unparseable += 1;
      const event: AgentEvent = {
        agent: 'claude-code',
        sessionId: 'fuzz',
        cwd: '/p',
        kind: 'pre_tool',
        tool: 'Bash',
        shell: sample.shell,
        input: { command: sample.text },
        raw: {},
      };
      const decision = decide(event, rules, { projectRoot: '/p', fileExists: () => false, blackBox: true });
      expect(decision.ruleIds, sample.text).toContain('SB-PARSE');
      if (decision.decision !== 'deny') expect(decision.decision, sample.text).toBe('ask');
    }
    expect(unparseable).toBeGreaterThan(20);
  });
});
