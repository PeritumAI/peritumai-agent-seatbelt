import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import * as source from '../src/index.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const runtime = [
  'agents',
  'claudeHookEntry',
  'currentBranch',
  'cursorHookCommand',
  'decide',
  'findProjectRoot',
  'formatRulesTest',
  'isBlackBoxHook',
  'isSeatbeltHook',
  'listedRules',
  'loadRules',
  'maskDeep',
  'parseShell',
  'rulesJson',
  'rulesTable',
  'rulesTestEvent',
];
const types = [
  'Agent',
  'AgentAdapter',
  'AgentEvent',
  'BuiltinRule',
  'CustomRule',
  'DecideContext',
  'Decision',
  'GitLookup',
  'ListedRule',
  'LoosenedRule',
  'ParsedCommand',
  'Redirect',
  'RuleAction',
  'RuleSet',
  'ShellKind',
  'SimpleCommand',
  'SnapshotTarget',
];

describe('api surface', () => {
  it('snapshots the runtime export names', () => {
    expect(Object.keys(source).sort()).toEqual(runtime);
  });

  it('snapshots the type exports from the built declaration file', () => {
    const dts = readFileSync(path.join(root, 'dist', 'index.d.ts'), 'utf8');
    const exported = [...dts.matchAll(/export(?:\s+type)?\s+\{([^}]+)\}/g)]
      .flatMap((match) => match[1]?.split(',') ?? [])
      .map((name) => name.trim())
      .filter((name) => name.length > 0);
    expect([...new Set(exported)].sort()).toEqual([...runtime, ...types].sort());
    expect(dts).toContain('loosened: LoosenedRule[]');
    expect(dts).toContain('targets: string[]');
    expect(dts).toContain('snapshotFailed?: boolean');
    expect(dts).toContain('onSnapshotFail?:');
    expect(dts).toContain('event?: AgentEvent');
    expect(dts).toContain("shell?: 'posix' | 'powershell' | 'cmd';");
  });

  it('imports the built package the way Black Box will and decides a fixture', async () => {
    const dist = (await import(pathToFileURL(path.join(root, 'dist', 'index.js')).href)) as typeof source;
    expect(Object.keys(dist).sort()).toEqual(runtime);
    const rules = dist.loadRules({ projectRoot: root, userConfigDir: root });
    const decision = dist.decide(
      {
        agent: 'claude-code',
        sessionId: 'blackbox',
        cwd: '/p',
        kind: 'pre_tool',
        tool: 'Bash',
        input: { command: 'rm -rf /' },
        raw: {},
      },
      rules,
      { projectRoot: '/p', fileExists: () => false, blackBox: true },
    );
    expect(decision.decision).toBe('deny');
    expect(decision.ruleIds).toContain('SB-RM-ROOT');
    expect(dist.agents.claude.parse('', {})).toBeNull();
    const cursorEvent = {
      agent: 'cursor' as const,
      sessionId: 'blackbox',
      cwd: '/p',
      kind: 'pre_tool' as const,
      tool: 'Shell',
      input: { command: 'rm -rf /' },
      raw: { hook_event_name: 'beforeShellExecution' },
    };
    const cursorOut = dist.agents.cursor.respond(decision, cursorEvent);
    expect(JSON.parse(cursorOut.stdout).permission).toBe('deny');
    expect(cursorOut.stdout).not.toContain('"allow"');
    expect(dist.agents.cursor.parse('', {})).toBeNull();
    const masked = dist.maskDeep('AKIAIOSFODNN7EXAMPLE');
    expect(JSON.stringify(masked.value)).not.toContain('AKIAIOSFODNN7EXAMPLE');
    const parsed = dist.parseShell('echo hi');
    expect(parsed.commands[0]?.program).toBe('echo');
  });
});
