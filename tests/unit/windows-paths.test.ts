import { describe, expect, it } from 'vitest';
import { parseShell } from '../../src/engine/shellparse.js';
import { buildSubject } from '../../src/engine/rules/subject.js';
import { decide } from '../../src/engine/decide.js';
import { loadRules } from '../../src/engine/config.js';
import type { AgentEvent } from '../../src/types.js';

const rules = loadRules({ projectRoot: '/p', userConfigDir: '/p-user-missing' });

function event(partial: Partial<AgentEvent> & Pick<AgentEvent, 'tool' | 'input'>): AgentEvent {
  return {
    agent: 'claude-code',
    sessionId: 'win',
    cwd: '/p',
    kind: 'pre_tool',
    raw: {},
    ...partial,
  };
}

describe('Windows paths stay intact', () => {
  it('builds a Delete as one rm record and does not parse the path', () => {
    const subject = buildSubject(
      event({ agent: 'cursor', tool: 'Delete', input: { path: 'C:\\Users\\Dell\\Documents' } }),
      4000,
    );
    expect(subject.commands).toHaveLength(1);
    expect(subject.commands[0]?.program).toBe('rm');
    expect(subject.commands[0]?.args).toEqual(['-r', '-f', 'C:\\Users\\Dell\\Documents']);
    const spaced = buildSubject(event({ agent: 'cursor', tool: 'Delete', input: { path: 'my file.txt' } }), 4000);
    expect(spaced.commands[0]?.args).toEqual(['-r', '-f', 'my file.txt']);
  });

  it('keeps a backslash inside cmd /c when the outer shell is PowerShell', () => {
    const parsed = parseShell('cmd /c rd /s /q ..\\other', { shell: 'powershell' });
    const nested = parsed.commands[0]?.nested?.commands[0];
    expect(parsed.unparseable).toBeUndefined();
    expect(nested?.program).toBe('rd');
    expect(nested?.args).toContain('..\\other');
    const bash = parseShell('bash -c "rm -rf ../other"', { shell: 'powershell' });
    expect(bash.commands[0]?.nested?.commands[0]?.args).toContain('../other');
  });

  it('documents that Claude Bash treats a backslash as an escape', () => {
    const subject = buildSubject(event({ tool: 'Bash', input: { command: 'rm -rf ..\\other' } }), 4000);
    expect(subject.shell).toBe('posix');
    expect(subject.commands[0]?.args).toContain('..other');
    expect(subject.commands[0]?.args).not.toContain('..\\other');
    const decision = decide(event({ tool: 'Bash', input: { command: 'rm -rf ..\\other' } }), rules, {
      projectRoot: '/p',
      fileExists: () => false,
      blackBox: true,
    });
    expect(decision.ruleIds).not.toContain('SB-RM-OUTSIDE');
    expect(decision.ruleIds).toContain('SB-RM-INSIDE');
  });
});
