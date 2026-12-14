import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { loadRules } from '../../src/engine/config.js';
import { decide } from '../../src/engine/decide.js';
import type { RuleSet } from '../../src/engine/rule-types.js';
import type { AgentEvent, DecideContext, Decision } from '../../src/types.js';

const root = mkdtempSync(path.join(tmpdir(), 'seatbelt-snap-'));
const user = mkdtempSync(path.join(tmpdir(), 'seatbelt-snap-user-'));
const base = loadRules({ projectRoot: root, userConfigDir: user });

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
  rmSync(user, { recursive: true, force: true });
});

const ASK = ' Nothing was copied. The user needs to confirm.';
const DENY = ' Nothing was copied, so this is blocked.';

interface Case {
  id: string;
  command: string;
  tool?: string;
  exists?: boolean;
  fail: string;
  saved: string;
}

const cases: Case[] = [
  { id: 'SB-RM-INSIDE', command: 'rm -rf build/', fail: 'before deleting.', saved: 'before deleting.' },
  { id: 'SB-OVERWRITE', command: 'echo hi > README.md', exists: true, fail: 'before it is overwritten.', saved: 'before it was overwritten.' },
  { id: 'SB-GIT-REWRITE', command: 'git reset --hard HEAD~3', fail: 'before this git command.', saved: 'before running this git command.' },
  { id: 'SB-WRITE-SNAPSHOT', command: 'src/app.ts', tool: 'Edit', exists: true, fail: 'previous version', saved: 'previous version' },
];

function eventFor(row: Case): AgentEvent {
  const tool = row.tool ?? 'Bash';
  const name = tool.toLowerCase();
  const file = name === 'write' || name === 'edit' || name === 'read' || name === 'multiedit' || name === 'delete';
  return {
    agent: 'claude-code',
    sessionId: 'snap',
    cwd: '/p',
    kind: 'pre_tool',
    tool,
    input: file ? { file_path: row.command } : { command: row.command },
    raw: {},
  };
}

function ctx(snapshotFailed: boolean, exists = false): DecideContext {
  return { projectRoot: '/p', fileExists: () => exists, blackBox: true, snapshotFailed };
}

function withPolicy(id: string, policy: 'ask' | 'deny'): RuleSet {
  const copy = structuredClone(base);
  const rule = copy.rules.find((item) => item.id === id);
  if (!rule) throw new Error(`missing ${id}`);
  rule.onSnapshotFail = policy;
  return copy;
}

function reason(decision: Decision): string {
  return decision.reasons.join('\n');
}

describe('snapshot failure messages', () => {
  it.each(cases)('$id asks and does not claim a copy was saved', (row) => {
    const decision = decide(eventFor(row), withPolicy(row.id, 'ask'), ctx(true, row.exists === true));
    const text = reason(decision);
    expect(decision.decision).toBe('ask');
    expect(decision.ruleIds).toContain(row.id);
    expect(text).toContain('could not save');
    expect(text).toContain(row.fail);
    expect(text).toContain(ASK);
    expect(text).not.toContain('Black Box saved');
  });

  it.each(cases)('$id denies when the snapshot policy is deny', (row) => {
    const decision = decide(eventFor(row), withPolicy(row.id, 'deny'), ctx(true, row.exists === true));
    const text = reason(decision);
    expect(decision.decision).toBe('deny');
    expect(decision.ruleIds).toContain(row.id);
    expect(text).toContain('could not save');
    expect(text).toContain(row.fail);
    expect(text).toContain(DENY);
    expect(text).not.toContain('Black Box saved');
  });

  it.each(cases)('$id keeps the saved-copy message when the snapshot worked', (row) => {
    const decision = decide(eventFor(row), base, ctx(false, row.exists === true));
    const text = reason(decision);
    expect(decision.decision).toBe('allow');
    expect(decision.ruleIds).toContain(row.id);
    expect(text).toContain('Black Box saved');
    expect(text).toContain(row.saved);
    expect(text).not.toContain('could not save');
    expect(text).not.toContain('Nothing was copied');
  });

  it('returns no reasons when onSnapshotFail is none', () => {
    const decision = decide(eventFor(cases[3]!), base, ctx(true, true));
    expect(decision.decision).toBe('none');
    expect(decision.reasons).toEqual([]);
    expect(decision.snapshotFailed).toBe(true);
    expect(decision.onSnapshotFail).toBe('none');
  });
});

describe('custom snapshot failMessage', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'seatbelt-snap-custom-'));
  const customUser = mkdtempSync(path.join(tmpdir(), 'seatbelt-snap-custom-user-'));
  const own = 'Black Box could not save {target} before the custom edit ({tool}).';
  const long = `Black Box could not save {target} ${'x'.repeat(170)}`;
  const file = path.join(dir, '.seatbelt', 'config.json');
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(
    file,
    JSON.stringify({
      customRules: [
        {
          id: 'X-SNAP-OWN',
          tool: 'write',
          regex: 'custom-wipe',
          action: 'snapshot',
          message: 'Black Box saved {target} before the custom edit.',
          failMessage: own,
        },
        {
          id: 'X-SNAP-DEF',
          tool: 'write',
          regex: 'custom-plain',
          action: 'snapshot',
          message: 'Black Box saved {target} before the plain edit.',
        },
        {
          id: 'X-SNAP-LONG',
          tool: 'bash',
          regex: '^long-wipe\\b',
          action: 'snapshot',
          message: 'Black Box saved the long target.',
          failMessage: long,
        },
        {
          id: 'X-ASK-ONLY',
          tool: 'bash',
          regex: '^ask-only\\b',
          action: 'ask',
          message: 'Seatbelt rule X-ASK-ONLY: the user needs to confirm.',
          failMessage: 'Black Box could not save {target} to the 7-day trash first.',
        },
        {
          id: 'X-TOO-LONG',
          tool: 'bash',
          regex: '^too-long\\b',
          action: 'snapshot',
          message: 'too long',
          failMessage: 'x'.repeat(241),
        },
        { id: 'X-BAD-TYPE', tool: 'bash', regex: '^bad-type\\b', action: 'snapshot', message: 'bad', failMessage: 12 },
      ],
    }),
  );
  const rules = loadRules({ projectRoot: dir, userConfigDir: customUser });

  afterAll(() => {
    rmSync(dir, { recursive: true, force: true });
    rmSync(customUser, { recursive: true, force: true });
  });

  function run(command: string, tool: string, snapshotFailed: boolean): Decision {
    const name = tool.toLowerCase();
    const fileTool = name === 'write' || name === 'edit';
    return decide(
      {
        agent: 'claude-code',
        sessionId: 'snap',
        cwd: '/p',
        kind: 'pre_tool',
        tool,
        input: fileTool ? { file_path: command } : { command },
        raw: {},
      },
      rules,
      { projectRoot: '/p', fileExists: () => false, blackBox: true, snapshotFailed },
    );
  }

  it('accepts an optional failMessage and rejects a bad one', () => {
    expect(rules.customRules.map((item) => item.id)).toEqual(['X-SNAP-OWN', 'X-SNAP-DEF', 'X-SNAP-LONG', 'X-ASK-ONLY']);
    expect(rules.customRules.find((item) => item.id === 'X-SNAP-OWN')?.failMessage).toBe(own);
    expect(rules.customRules.find((item) => item.id === 'X-SNAP-DEF')?.failMessage).toBeUndefined();
    expect(rules.warnings.some((line) => line.includes('failMessage is over 240'))).toBe(true);
    expect(rules.warnings.some((line) => line.includes('failMessage must be a string'))).toBe(true);
  });

  it('uses the custom fail text, with the same placeholders, when the snapshot failed', () => {
    const decision = run('src/custom-wipe.txt', 'Write', true);
    const text = reason(decision);
    expect(decision.decision).toBe('ask');
    expect(text).toContain('could not save');
    expect(text).toContain('src/custom-wipe.txt');
    expect(text).toContain('(Write)');
    expect(text).toContain(ASK);
    expect(text).not.toContain('{target}');
    expect(text).not.toContain('Black Box saved');
    expect(text).not.toContain('trash first');
  });

  it('uses the default fail text when a snapshot rule has no failMessage', () => {
    const decision = run('src/custom-plain.txt', 'Write', true);
    const text = reason(decision);
    expect(decision.decision).toBe('ask');
    expect(text).toContain('Black Box could not save src/custom-plain.txt to the 7-day trash first.');
    expect(text).toContain(ASK);
    expect(text).not.toContain('Black Box saved');
  });

  it('keeps the custom success message when the snapshot worked', () => {
    const decision = run('src/custom-wipe.txt', 'Write', false);
    const text = reason(decision);
    expect(decision.decision).toBe('allow');
    expect(text).toContain('Black Box saved src/custom-wipe.txt before the custom edit.');
    expect(text).not.toContain('could not save');
    expect(text).not.toContain('Nothing was copied');
  });

  it('does not use failMessage on a rule the failed snapshot did not raise', () => {
    const decision = run('ask-only please', 'Bash', true);
    expect(decision.decision).toBe('ask');
    expect(reason(decision)).toContain('Seatbelt rule X-ASK-ONLY: the user needs to confirm.');
    expect(reason(decision)).not.toContain('could not save');
  });

  it('keeps the failure sentence inside the 240-character reason', () => {
    const decision = run('long-wipe now', 'Bash', true);
    const text = reason(decision);
    expect(text.length).toBeLessThanOrEqual(240);
    expect(text).toContain('could not save');
    expect(text).toContain(ASK);
    expect(text).not.toContain('Black Box saved');
  });
});
