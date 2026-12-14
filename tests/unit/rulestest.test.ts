import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { rulesTestEvent as fromModule } from '../../src/commands/rulestest.js';
import { loadRules } from '../../src/engine/config.js';
import { main } from '../../src/main.js';
import { formatRulesTest, rulesTestEvent } from '../../src/index.js';
import type { Decision } from '../../src/types.js';

const root = mkdtempSync(path.join(tmpdir(), 'seatbelt-rulestest-'));
const user = mkdtempSync(path.join(tmpdir(), 'seatbelt-rulestest-user-'));
const rules = loadRules({ projectRoot: root, userConfigDir: user });

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
  rmSync(user, { recursive: true, force: true });
});

function snapshotDecision(): Decision {
  const target = path.join(root, 'src', 'app.ts');
  return {
    decision: 'allow',
    ruleIds: ['SB-WRITE-SNAPSHOT'],
    reasons: ['Black Box saved the previous version.'],
    snapshotTargets: [{ path: target, kind: 'path', ruleId: 'SB-WRITE-SNAPSHOT' }],
    targets: [target],
  };
}

describe('rulesTestEvent', () => {
  it('is the function the library exports', () => {
    expect(rulesTestEvent).toBe(fromModule);
  });

  it('puts shell tools on command, mcp on tool, and other tools on file_path', () => {
    const command = 'Remove-Item -Recurse -Force ..\\other';
    for (const tool of ['Bash', 'PowerShell', 'powershell', 'Monitor', 'MONITOR']) {
      const event = rulesTestEvent({ command, tool, cwd: root });
      expect(event.tool, tool).toBe(tool);
      expect(event.input, tool).toEqual({ command });
      expect(event.cwd).toBe(root);
      expect(event.kind).toBe('pre_tool');
      expect(event.sessionId).toBe('rules-test');
      expect(event.raw).toEqual({ command, tool });
    }
    expect(rulesTestEvent({ command: 'drop', tool: 'mcp', cwd: root })).toMatchObject({
      tool: 'drop',
      input: { tool: 'drop' },
      raw: { command: 'drop', tool: 'drop' },
    });
    expect(rulesTestEvent({ command: 'drop', tool: 'MCP', cwd: root }).input).toEqual({ tool: 'drop' });
    expect(rulesTestEvent({ command: 'note.txt', tool: 'Write', cwd: root }).input).toEqual({ file_path: 'note.txt' });
    expect(rulesTestEvent({ command: 'note.txt', tool: 'Read', cwd: root }).input).toEqual({ file_path: 'note.txt' });
    expect(rulesTestEvent({ command: 'rm -rf /', tool: 'pwsh', cwd: root }).input).toEqual({ file_path: 'rm -rf /' });
  });
});

describe('formatRulesTest blackBox', () => {
  it('drops the snapshot message, and the Seatbelt-alone note only inside Black Box', () => {
    const decision = snapshotDecision();
    const plain = formatRulesTest(decision, rules, root, false);
    const omitted = formatRulesTest(decision, rules, root, false, { blackBox: true });
    const kept = formatRulesTest(decision, rules, root, false, { blackBox: false });
    expect(plain).toContain('· SNAPSHOT');
    expect(plain).toContain('SB-WRITE-SNAPSHOT');
    expect(plain).not.toContain('message');
    expect(plain).not.toContain('Black Box saved the previous version.');
    expect(plain).toContain('Seatbelt alone allows this. Snapshot runs when Black Box is installed.');
    expect(kept).toBe(plain);
    expect(formatRulesTest(decision, rules, root, false, {})).toBe(plain);
    expect(omitted).toBe(plain.replace('  note     Seatbelt alone allows this. Snapshot runs when Black Box is installed.\n', ''));
    expect(omitted).not.toContain('Seatbelt alone allows this');
    expect(omitted).not.toContain('message');
    const deny: Decision = {
      decision: 'deny',
      ruleIds: ['SB-RM-OUTSIDE'],
      reasons: ['blocked'],
      snapshotTargets: [],
      targets: [path.join(root, '..', 'other')],
    };
    const denied = formatRulesTest(deny, rules, root, false);
    expect(formatRulesTest(deny, rules, root, false, { blackBox: true })).toBe(denied);
    expect(denied).toContain('  message  blocked');
    const ask: Decision = {
      decision: 'ask',
      ruleIds: ['SB-DEPLOY-PROD'],
      reasons: ['Seatbelt rule SB-DEPLOY-PROD: this looks like a production deploy. The user needs to confirm.'],
      snapshotTargets: [{ path: path.join(root, 'src'), kind: 'path', ruleId: 'SB-DEPLOY-PROD' }],
      targets: [],
    };
    const asked = formatRulesTest(ask, rules, root, false);
    expect(asked).toContain('  message  Seatbelt rule SB-DEPLOY-PROD');
    expect(formatRulesTest(ask, rules, root, false, { blackBox: true })).toContain('  message  Seatbelt rule SB-DEPLOY-PROD');
    const allow: Decision = {
      decision: 'allow',
      ruleIds: ['SB-WRITE-SNAPSHOT'],
      reasons: ['kept'],
      snapshotTargets: [],
      targets: [],
    };
    expect(formatRulesTest(allow, rules, root, false)).toContain('  message  kept');
  });
});

describe('main module', () => {
  it('prints the version when tests import main, not the bin entry', () => {
    let out = '';
    const code = main(['--version'], {
      stdout: { write(chunk) { out += String(chunk); } },
      stderr: { write() {} },
    });
    expect(code).toBe(0);
    expect(out).toBe('1.0.1\n');
  });
});
