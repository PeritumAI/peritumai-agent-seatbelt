import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { loadRules } from '../../src/engine/config.js';
import { decide } from '../../src/engine/decide.js';
import type { RuleSet } from '../../src/engine/rule-types.js';
import type { AgentEvent, Decision } from '../../src/types.js';
import { ruleCases, type RuleCase, type RuleExpect } from '../rules-table.js';

const root = mkdtempSync(path.join(tmpdir(), 'seatbelt-rules-'));
const user = mkdtempSync(path.join(tmpdir(), 'seatbelt-rules-user-'));
const base = loadRules({ projectRoot: root, userConfigDir: user });

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
  rmSync(user, { recursive: true, force: true });
});

function outcome(decision: Decision): RuleExpect {
  if (decision.decision === 'deny') return 'deny';
  if (decision.decision === 'ask' && decision.snapshotTargets.length > 0) return 'snapshot+ask';
  if (decision.decision === 'ask') return 'ask';
  if (decision.snapshotTargets.length > 0) return 'snapshot';
  return 'none';
}

function rulesFor(row: RuleCase): RuleSet {
  if (!row.custom) return base;
  const copy = structuredClone(base);
  copy.customRules.push({
    id: 'X-NO-DOCKER',
    tool: 'bash',
    regex: '^docker\\b',
    action: 'ask',
    message: 'Seatbelt rule X-NO-DOCKER: docker needs the user to confirm.',
  });
  return copy;
}

function eventFor(row: RuleCase): AgentEvent {
  const tool = row.tool ?? 'Bash';
  const name = tool.toLowerCase();
  const file = name === 'write' || name === 'edit' || name === 'read' || name === 'multiedit' || name === 'delete';
  const cwd = row.projectRoot ?? '/p';
  return {
    agent: 'claude-code',
    sessionId: 'rules',
    cwd,
    kind: 'pre_tool',
    tool,
    ...(row.shell ? { shell: row.shell } : {}),
    input: file ? { file_path: row.command } : name.startsWith('mcp') ? { tool } : { command: row.command },
    raw: { command: row.command },
  };
}

describe('rules table', () => {
  it.each(ruleCases)('row $n', (row) => {
    const decision = decide(eventFor(row), rulesFor(row), {
      projectRoot: row.projectRoot ?? '/p',
      branch: row.branch,
      fileExists: () => row.exists === true,
      blackBox: row.blackBox ?? true,
    });
    expect(outcome(decision), JSON.stringify({ ids: decision.ruleIds, decision: decision.decision })).toBe(row.expect);
    for (const id of row.ids) expect(decision.ruleIds).toContain(id);
    if (row.ids.length === 0) expect(decision.ruleIds).toEqual([]);
    else expect(decision.ruleIds[0]).toBe(row.ids[0]);
    if (row.oneTarget) {
      expect(decision.targets).toHaveLength(1);
      expect(decision.targets[0]).toContain(row.command);
    }
    if (row.expect === 'deny' || row.expect === 'ask') {
      expect(decision.reasons[0]).toContain(row.ids[0] ?? '');
    }
  });

  it('asks when a snapshot fails and onSnapshotFail is ask', () => {
    const decision = decide(eventFor({ n: 6, command: 'rm -rf logs', expect: 'ask', ids: ['SB-RM-INSIDE'] }), base, {
      projectRoot: '/p',
      fileExists: () => false,
      blackBox: true,
      snapshotFailed: true,
    });
    expect(decision.decision).toBe('ask');
    expect(decision.ruleIds).toContain('SB-RM-INSIDE');
    expect(decision.snapshotFailed).toBeUndefined();
  });

  it('does not ask or deny when onSnapshotFail is none', () => {
    const decision = decide(eventFor({ n: 41, command: 'src/app.ts', tool: 'Edit', expect: 'none', ids: [] }), base, {
      projectRoot: '/p',
      fileExists: () => true,
      blackBox: true,
      snapshotFailed: true,
    });
    expect(decision.decision).not.toBe('ask');
    expect(decision.decision).not.toBe('deny');
    expect(decision.snapshotFailed).toBe(true);
    expect(decision.onSnapshotFail).toBe('none');
  });

  it('lets a thrown branch lookup ask instead of denying a protected branch', () => {
    const decision = decide(eventFor({ n: 15, command: 'git push -f', expect: 'ask', ids: ['SB-GIT-FORCE'] }), base, {
      projectRoot: '/p',
      branch: () => {
        throw new Error('git failed');
      },
      fileExists: () => false,
      blackBox: true,
    });
    expect(decision.decision).toBe('ask');
    expect(decision.ruleIds).toContain('SB-GIT-FORCE');
    expect(decision.ruleIds).not.toContain('SB-GIT-FORCE-MAIN');
  });

  it('treats a throwing fileExists as missing, so a new redirect is not an overwrite', () => {
    const decision = decide(eventFor({ n: 12, command: 'echo hi > README.md', expect: 'none', ids: [] }), base, {
      projectRoot: '/p',
      fileExists: () => {
        throw new Error('stat failed');
      },
      blackBox: true,
    });
    expect(decision.ruleIds).not.toContain('SB-OVERWRITE');
  });

  it('does not fire a rule whose action was set to allow', () => {
    const copy = structuredClone(base);
    const rule = copy.rules.find((item) => item.id === 'SB-PUBLISH');
    if (!rule) throw new Error('missing SB-PUBLISH');
    rule.action = 'allow';
    const decision = decide(eventFor({ n: 36, command: 'npm publish', expect: 'none', ids: [] }), copy, {
      projectRoot: '/p',
      fileExists: () => false,
      blackBox: true,
    });
    expect(decision.decision).toBe('none');
    expect(decision.ruleIds).toEqual([]);
  });

  it('truncates a long target in the agent message', () => {
    const target = `../${'a'.repeat(200)}`;
    const decision = decide(eventFor({ n: 5, command: `rm -rf ${target}`, expect: 'deny', ids: ['SB-RM-OUTSIDE'] }), base, {
      projectRoot: '/p',
      fileExists: () => false,
      blackBox: true,
    });
    expect(decision.decision).toBe('deny');
    expect(decision.reasons[0]?.length).toBeLessThanOrEqual(240);
    expect(decision.reasons[0]).toContain('…');
  });

  it('blocks doas deleting a root', () => {
    const decision = decide(eventFor({ n: 4, command: 'doas rm -rf /', expect: 'deny', ids: ['SB-RM-ROOT', 'SB-SUDO'] }), base, {
      projectRoot: '/p',
      fileExists: () => false,
      blackBox: true,
    });
    expect(decision.decision).toBe('deny');
    expect(decision.ruleIds).toContain('SB-RM-ROOT');
    expect(decision.ruleIds).toContain('SB-SUDO');
  });

  it('allows a write into the OS temp directory', () => {
    const decision = decide(
      {
        agent: 'claude-code',
        sessionId: 'rules',
        cwd: '/p',
        kind: 'pre_tool',
        tool: 'Write',
        input: { file_path: '/tmp/seatbelt-note.txt' },
        raw: {},
      },
      base,
      { projectRoot: '/p', fileExists: () => false, blackBox: true },
    );
    expect(decision.decision).toBe('none');
  });
});
