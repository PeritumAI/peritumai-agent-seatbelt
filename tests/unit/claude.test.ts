import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { CLAUDE_EVENTS } from '../../src/agents/claude-map.js';
import { parse, respond } from '../../src/agents/claude.js';
import { planClaudeInstall, planClaudeUninstall, windowsHookCommand, windowsPowerShellHookCommand } from '../../src/agents/claude-settings.js';
import { handleClaudeText } from '../../src/commands/hook.js';
import { sinceMs } from '../../src/commands/log.js';
import { appendBlocked, readBlocked, TRIM_EVERY } from '../../src/io/blockedlog.js';
import { logDecision } from '../../src/io/blockedlog.js';
import type { AgentEvent, Decision } from '../../src/types.js';

const temps: string[] = [];

afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function temp(): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'seatbelt-unit-'));
  temps.push(dir);
  return dir;
}

function claudeEvent(name: string): AgentEvent {
  return {
    agent: 'claude-code',
    sessionId: 's',
    cwd: '/p',
    kind: 'pre_tool',
    raw: { hook_event_name: name },
  };
}

function decision(kind: Decision['decision'], ids: string[] = ['SB-RM-OUTSIDE']): Decision {
  return {
    decision: kind,
    ruleIds: ids,
    reasons: ['Seatbelt rule SB-RM-OUTSIDE: deleting outside the project is blocked. Ask the user to do it themselves.'],
    snapshotTargets: [],
    targets: ['../x'],
  };
}

describe('claude adapter', () => {
  it('parses every documented event and keeps the raw name', () => {
    expect(CLAUDE_EVENTS).toHaveLength(35);
    for (const name of CLAUDE_EVENTS) {
      const event = parse(JSON.stringify({ hook_event_name: name, session_id: 's', cwd: '/p', tool_name: 'Bash' }), {});
      expect(event?.agent, name).toBe('claude-code');
      expect(event?.sessionId, name).toBe('s');
      expect((event?.raw as { hook_event_name: string }).hook_event_name).toBe(name);
    }
    const pre = parse(JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'ls' } }), {});
    expect(pre?.kind).toBe('pre_tool');
    expect(parse(JSON.stringify({ hook_event_name: 'PreSkillShellCommand', tool_name: 'Bash' }), {})?.kind).toBe('pre_tool');
    expect(parse(JSON.stringify({ hook_event_name: 'Interrupt' }), {})?.kind).toBe('notification');
    expect(parse(JSON.stringify({ hook_event_name: 'BrandNew' }), {})?.kind).toBe('notification');
    expect(parse('', {})).toBeNull();
    expect(parse('{', {})).toBeNull();
  });

  it('returns deny or ask JSON and stays silent for allow and none', () => {
    const denied = JSON.parse(respond(decision('deny')).stdout) as {
      hookSpecificOutput: { permissionDecision: string; permissionDecisionReason: string };
    };
    expect(denied.hookSpecificOutput.permissionDecision).toBe('deny');
    expect(denied.hookSpecificOutput.permissionDecisionReason).toContain('SB-RM-OUTSIDE');
    expect(JSON.parse(respond(decision('ask')).stdout).hookSpecificOutput.permissionDecision).toBe('ask');
    expect(respond(decision('allow')).stdout).toBe('');
    expect(respond(decision('none')).stdout).toBe('');
    expect(respond(decision('deny')).exitCode).toBe(0);
    expect(respond(decision('deny')).stdout).not.toContain('"allow"');
  });

  it('writes PreSkillShellCommand for deny and ask', () => {
    for (const kind of ['deny', 'ask'] as const) {
      const body = JSON.parse(respond(decision(kind), claudeEvent('PreSkillShellCommand')).stdout) as {
        hookSpecificOutput: { hookEventName: string; permissionDecision: string };
      };
      expect(body.hookSpecificOutput.hookEventName).toBe('PreSkillShellCommand');
      expect(body.hookSpecificOutput.permissionDecision).toBe(kind);
    }
  });

  it('writes PreToolUse when no event is passed', () => {
    const nameOf = (stdout: string): string =>
      (JSON.parse(stdout) as { hookSpecificOutput: { hookEventName: string } }).hookSpecificOutput.hookEventName;
    expect(nameOf(respond(decision('deny')).stdout)).toBe('PreToolUse');
    expect(nameOf(respond(decision('ask')).stdout)).toBe('PreToolUse');
    expect(nameOf(respond(decision('deny'), claudeEvent('PostToolUse')).stdout)).toBe('PreToolUse');
  });
});

describe('claude settings merge', () => {
  const nodePath = 'C:\\Program Files\\nodejs\\node.exe';
  const cliPath = 'C:\\Program Files\\seatbelt\\dist\\cli.js';

  it('merges, stays idempotent, and keeps a user hook', () => {
    const root = temp();
    const settings = path.join(root, '.claude', 'settings.json');
    mkdirSync(path.dirname(settings), { recursive: true });
    writeFileSync(
      settings,
      `${JSON.stringify({
        permissions: { allow: ['Read'] },
        hooks: {
          PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'echo user-hook' }] }],
          Stop: [{ hooks: [{ type: 'command', command: 'echo stop-hook' }] }],
        },
      }, null, 2)}\n`,
    );
    const first = planClaudeInstall({ projectRoot: root, user: false, nodePath, cliPath, strict: false });
    expect(first.changed).toBe(true);
    expect(first.after).toContain('Program Files');
    writeFileSync(settings, first.after);
    const installed = JSON.parse(first.after) as {
      permissions: { allow: string[] };
      hooks: { PreToolUse: { matcher?: string; hooks: { command?: string; args?: string[] }[] }[] };
    };
    expect(installed.permissions.allow).toEqual(['Read']);
    const commands = JSON.stringify(installed);
    expect(commands).toContain('echo user-hook');
    expect(commands).toContain('echo stop-hook');
    const ours = installed.hooks.PreToolUse.find((group) => group.matcher === '*')?.hooks[0];
    expect(ours?.command).toBe(nodePath);
    expect(ours?.args).toEqual([cliPath, 'hook', 'claude']);
    expect(commands).not.toContain('onFailure');
    const second = planClaudeInstall({ projectRoot: root, user: false, nodePath, cliPath, strict: false });
    expect(second.changed).toBe(false);
    const removed = planClaudeUninstall({ projectRoot: root, user: false, nodePath, cliPath });
    expect(removed.changed).toBe(true);
    const after = JSON.parse(removed.after) as { hooks: { PreToolUse: { matcher?: string; hooks: { command: string }[] }[]; Stop: unknown[] } };
    expect(JSON.stringify(after)).toContain('echo user-hook');
    expect(JSON.stringify(after)).toContain('echo stop-hook');
    expect(JSON.stringify(after)).not.toContain(cliPath);
    expect(after.hooks.PreToolUse.some((group) => group.matcher === '*')).toBe(false);
  });

  it('refuses comments and trailing commas and stops for Black Box', () => {
    const root = temp();
    const settings = path.join(root, '.claude', 'settings.json');
    mkdirSync(path.dirname(settings), { recursive: true });
    writeFileSync(settings, '{\n  // note\n  "hooks": {}\n}\n');
    const commented = planClaudeInstall({ projectRoot: root, user: false, nodePath, cliPath });
    expect(commented.error).toContain('strict JSON');
    expect(readFileSync(settings, 'utf8')).toContain('// note');
    writeFileSync(settings, '{ "hooks": {}, }\n');
    expect(planClaudeInstall({ projectRoot: root, user: false, nodePath, cliPath }).error).toContain('strict JSON');
    writeFileSync(
      settings,
      JSON.stringify({ hooks: { PreToolUse: [{ matcher: '*', hooks: [{ type: 'command', command: 'node', args: ['/opt/peritumai-agent-blackbox/dist/cli.js', 'hook', 'claude'] }] }] } }),
    );
    const blocked = planClaudeInstall({ projectRoot: root, user: false, nodePath, cliPath });
    expect(blocked.blackBox).toBe(true);
    expect(blocked.changed).toBe(false);
  });

  it('keeps the shell-form strings for the versions that needed them', () => {
    expect(windowsHookCommand(nodePath, cliPath)).toBe(
      '"C:/Program Files/nodejs/node.exe" "C:/Program Files/seatbelt/dist/cli.js" hook claude',
    );
    expect(windowsPowerShellHookCommand(nodePath, cliPath)).toBe(
      '& "C:/Program Files/nodejs/node.exe" "C:/Program Files/seatbelt/dist/cli.js" hook claude',
    );
  });

  it('writes onFailure only for a strict install', () => {
    const root = temp();
    const plan = planClaudeInstall({ projectRoot: root, user: false, nodePath, cliPath, strict: true });
    expect(plan.after).toContain('"onFailure": "block"');
    expect(plan.after).toContain('"timeout": 10');
  });
});

describe('blocked log', () => {
  it('masks secrets, records a failed snapshot, and trims every 100 appends', () => {
    const root = temp();
    logDecision(
      root,
      { ...decision('none', ['SB-WRITE-SNAPSHOT']), snapshotFailed: true, onSnapshotFail: 'none' },
      { tool: 'Write', sessionId: 's', cwd: root, input: { file_path: 'a.ts' } },
      5,
    );
    const failed = readBlocked(root);
    expect(failed[0]?.kind).toBe('snapshot-failed');
    appendBlocked(root, { input: 'API_KEY=supersecretvalue' }, 5);
    expect(readFileSync(path.join(root, '.seatbelt', 'blocked.jsonl'), 'utf8')).not.toContain('supersecretvalue');
    for (let i = 0; i < TRIM_EVERY - 2; i += 1) appendBlocked(root, { n: i }, 5);
    const lines = readFileSync(path.join(root, '.seatbelt', 'blocked.jsonl'), 'utf8').split('\n').filter(Boolean);
    expect(lines.length).toBe(5);
    expect(lines.at(-1)).toContain(`"n":${TRIM_EVERY - 3}`);
  });

  it('parses --since durations', () => {
    const now = Date.parse('2026-12-10T12:00:00Z');
    expect(sinceMs('2h', now)).toBe(now - 2 * 3_600_000);
    expect(sinceMs('30m', now)).toBe(now - 30 * 60_000);
    expect(sinceMs('later')).toBeUndefined();
  });
});

describe('hook failures', () => {
  it('exits 2 with no stdout when a fail-closed command hits an internal error', () => {
    const root = temp();
    let stdout = '';
    let stderr = '';
    const text = JSON.stringify({
      hook_event_name: 'PreToolUse',
      cwd: root,
      tool_name: 'Bash',
      tool_input: { command: 'rm -rf /' },
    });
    const code = handleClaudeText(
      text,
      {
        cwd: root,
        env: {},
        stdout: { write(chunk) { stdout += chunk; } },
        stderr: { write(chunk) { stderr += chunk; } },
      },
      { decide: () => { throw new Error('boom'); } },
    );
    expect(code).toBe(2);
    expect(stdout).toBe('');
    expect(stderr).toContain('internal error');
    expect(stderr).not.toContain('rm -rf');
  });

  it('fails open on an internal error for an ordinary command', () => {
    const root = temp();
    let stdout = '';
    const text = JSON.stringify({
      hook_event_name: 'PreToolUse',
      cwd: root,
      tool_name: 'Bash',
      tool_input: { command: 'ls' },
    });
    const code = handleClaudeText(
      text,
      { cwd: root, env: {}, stdout: { write(chunk) { stdout += chunk; } }, stderr: { write() {} } },
      { decide: () => { throw new Error('boom'); } },
    );
    expect(code).toBe(0);
    expect(stdout).toBe('');
    expect(readBlocked(root)[0]?.error).toBe('boom');
  });
});
