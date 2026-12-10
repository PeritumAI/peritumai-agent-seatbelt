import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { CURSOR_EVENTS } from '../../src/agents/cursor-map.js';
import { CURSOR_CANT_ASK, cursorShell, parse, presentCursor, respond } from '../../src/agents/cursor.js';
import { cursorHookCommand, planCursorInstall, planCursorUninstall } from '../../src/agents/cursor-settings.js';
import { handleCursorText } from '../../src/commands/hook.js';
import { readBlocked } from '../../src/io/blockedlog.js';
import type { AgentEvent, Decision } from '../../src/types.js';

const temps: string[] = [];

afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function temp(): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'seatbelt-cursor-'));
  temps.push(dir);
  return dir;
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

function event(name: string, tool = 'Shell'): AgentEvent {
  return {
    agent: 'cursor',
    sessionId: 's',
    cwd: '/p',
    kind: 'pre_tool',
    tool,
    input: {},
    raw: { hook_event_name: name },
  };
}

describe('cursor adapter', () => {
  it('parses every documented event and leaves the file body and email out of input', () => {
    expect(CURSOR_EVENTS).toHaveLength(21);
    for (const name of CURSOR_EVENTS) {
      const parsed = parse(
        JSON.stringify({
          hook_event_name: name,
          conversation_id: 's',
          cwd: '/p',
          user_email: 'person@example.com',
          content: 'SECRETFILE',
          command: 'echo ok',
        }),
        {},
      );
      expect(parsed?.agent, name).toBe('cursor');
      expect(parsed?.sessionId, name).toBe('s');
      expect((parsed?.raw as { hook_event_name: string }).hook_event_name).toBe(name);
      expect(JSON.stringify(parsed?.input ?? {})).not.toContain('SECRETFILE');
      expect(JSON.stringify(parsed?.input ?? {})).not.toContain('person@example.com');
    }
    expect(parse(JSON.stringify({ hook_event_name: 'beforeShellExecution', command: 'rm -rf ../x', cwd: '/repo' }), {})?.tool).toBe('Shell');
    expect(cursorShell('win32')).toBe('powershell');
    expect(cursorShell('linux')).toBe('posix');
    expect(cursorShell('darwin')).toBe('posix');
    const shellEvent = parse(JSON.stringify({ hook_event_name: 'beforeShellExecution', command: 'rm -r -fo ..\\other', cwd: '/repo' }), {});
    expect(shellEvent?.shell).toBe(cursorShell(process.platform));
    expect(parse(JSON.stringify({ hook_event_name: 'preToolUse', tool_name: 'Delete', tool_input: { path: 'my file.txt' } }), {})?.shell).toBeUndefined();
    expect(parse(JSON.stringify({ hook_event_name: 'beforeMCPExecution', tool_name: 'drop_database', mcp_server_name: 'db' }), {})?.tool).toBe(
      'mcp__db__drop_database',
    );
    expect(parse(JSON.stringify({ hook_event_name: 'preToolUse', tool_name: 'MCP:drop_database' }), {})?.tool).toBe('mcp__cursor__drop_database');
    expect(parse('', {})).toBeNull();
    expect(parse('{', {})).toBeNull();
    expect(parse(JSON.stringify({ hook_event_name: 'NotYet' }), {})?.kind).toBe('notification');
  });

  it('asks on shell and MCP, and turns an ask into a deny where Cursor cannot ask', () => {
    const shell = JSON.parse(respond(decision('deny'), event('beforeShellExecution')).stdout) as { permission: string; agent_message: string };
    expect(shell.permission).toBe('deny');
    expect(shell.agent_message).toContain('SB-RM-OUTSIDE');
    const asked = JSON.parse(respond(decision('ask', ['SB-MCP-DESTRUCTIVE']), event('beforeMCPExecution')).stdout) as { permission: string };
    expect(asked.permission).toBe('ask');
    const read = JSON.parse(respond(decision('ask', ['SB-READ-SECRETS']), event('beforeReadFile', 'Read')).stdout) as {
      permission: string;
      user_message: string;
      agent_message?: string;
    };
    expect(read.permission).toBe('deny');
    expect(read.user_message).toContain(CURSOR_CANT_ASK);
    expect(read.user_message).toContain('SB-READ-SECRETS');
    expect(read.agent_message).toBeUndefined();
    const write = JSON.parse(respond(decision('ask', ['SB-WRITE-OUTSIDE']), event('preToolUse', 'Write')).stdout) as {
      permission: string;
      agent_message: string;
    };
    expect(write.permission).toBe('deny');
    expect(write.agent_message).toContain(CURSOR_CANT_ASK);
    expect(respond(decision('none')).stdout).toBe('');
    expect(respond(decision('allow'), event('beforeShellExecution')).stdout).toBe('');
  });

  it('prints only empty stdout or one JSON object for every event and decision', () => {
    for (const name of CURSOR_EVENTS) {
      for (const kind of ['allow', 'ask', 'deny', 'none'] as const) {
        const result = respond(decision(kind, ['SB-READ-SECRETS']), event(name));
        expect(result.exitCode).toBe(0);
        if (!result.stdout) continue;
        const parsed = JSON.parse(result.stdout) as { permission: string };
        expect(parsed.permission === 'deny' || parsed.permission === 'ask').toBe(true);
        expect(result.stdout).not.toContain('"allow"');
        if (name === 'beforeReadFile' || name === 'preToolUse') expect(parsed.permission).not.toBe('ask');
      }
    }
  });
});

describe('cursor hook failures', () => {
  it('prints nothing when decide throws, and exits 2 only for a fail-closed input', () => {
    const root = temp();
    let stdout = '';
    let stderr = '';
    const io = {
      cwd: root,
      env: process.env,
      stdout: { write(chunk: string) { stdout += chunk; } },
      stderr: { write(chunk: string) { stderr += chunk; } },
    };
    const boom = { decide: () => { throw new Error('boom'); } };
    expect(handleCursorText(JSON.stringify({ hook_event_name: 'beforeShellExecution', command: 'echo hi', cwd: root }), io, boom)).toBe(0);
    expect(stdout).toBe('');
    stdout = '';
    stderr = '';
    expect(handleCursorText(JSON.stringify({ hook_event_name: 'beforeShellExecution', command: 'rm -rf /', cwd: root }), io, boom)).toBe(2);
    expect(stdout).toBe('');
    expect(stderr).toContain('blocked');
    expect(handleCursorText('{', io)).toBe(0);
  });

  it('does not write the file body or the user email into the block log', () => {
    const root = temp();
    mkdirSync(path.join(root, '.git'));
    writeFileSync(path.join(root, '.git', 'HEAD'), 'ref: refs/heads/main\n');
    const envFile = path.join(root, '.env');
    let stdout = '';
    const code = handleCursorText(
      JSON.stringify({
        hook_event_name: 'beforeReadFile',
        conversation_id: 's',
        cwd: root,
        file_path: envFile,
        content: 'SUPERSECRETVALUE',
        user_email: 'person@example.com',
      }),
      { cwd: root, env: process.env, stdout: { write(chunk: string) { stdout += chunk; } }, stderr: { write() {} } },
    );
    expect(code).toBe(0);
    expect(stdout).toContain('deny');
    expect(stdout).toContain(CURSOR_CANT_ASK);
    const log = readFileSync(path.join(root, '.seatbelt', 'blocked.jsonl'), 'utf8');
    expect(log).not.toContain('SUPERSECRETVALUE');
    expect(log).not.toContain('person@example.com');
    expect(log).toContain('SB-READ-SECRETS');
    expect(readBlocked(root).some((row) => row.decision === 'deny')).toBe(true);
    expect(presentCursor(decision('ask', ['SB-READ-SECRETS']), event('beforeReadFile')).permission).toBe('deny');
  });
});

describe('cursor hooks.json', () => {
  const nodePath = 'C:\\Program Files\\nodejs\\node.exe';
  const cliPath = 'C:\\Program Files\\seatbelt\\dist\\cli.js';

  it('merges, stays idempotent, and keeps a user hook', () => {
    const root = temp();
    const file = path.join(root, '.cursor', 'hooks.json');
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(
      file,
      `${JSON.stringify({ version: 1, hooks: { stop: [{ command: 'echo user-hook' }] } }, null, 2)}\n`,
    );
    const first = planCursorInstall({ projectRoot: root, user: false, nodePath, cliPath, strict: false });
    expect(first.changed).toBe(true);
    writeFileSync(file, first.after);
    const installed = JSON.parse(first.after) as {
      version: number;
      hooks: Record<string, { command: string; timeout?: number; matcher?: string; failClosed?: boolean }[]>;
    };
    expect(installed.version).toBe(1);
    expect(installed.hooks.stop?.[0]?.command).toBe('echo user-hook');
    expect(installed.hooks.beforeShellExecution?.[0]?.command).toBe(cursorHookCommand(nodePath, cliPath));
    expect(installed.hooks.beforeShellExecution?.[0]?.timeout).toBe(10);
    expect(installed.hooks.preToolUse?.[0]?.matcher).toBe('^(Write|Delete)$');
    expect(installed.hooks.beforeShellExecution?.[0]?.failClosed).toBeUndefined();
    const second = planCursorInstall({ projectRoot: root, user: false, nodePath, cliPath, strict: false });
    expect(second.changed).toBe(false);
    const removed = planCursorUninstall({ projectRoot: root, user: false, nodePath, cliPath });
    expect(removed.changed).toBe(true);
    const after = JSON.parse(removed.after) as { hooks: { stop?: { command: string }[] } };
    expect(after.hooks.stop?.[0]?.command).toBe('echo user-hook');
    expect(JSON.stringify(after)).not.toContain('hook cursor');
  });

  it('refuses a bad version, comments, and Black Box', () => {
    const root = temp();
    const file = path.join(root, '.cursor', 'hooks.json');
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, '{\n  // note\n  "version": 1\n}\n');
    expect(planCursorInstall({ projectRoot: root, user: false, nodePath, cliPath }).error).toContain('strict JSON');
    expect(readFileSync(file, 'utf8')).toContain('// note');
    writeFileSync(file, JSON.stringify({ version: 2, hooks: {} }));
    expect(planCursorInstall({ projectRoot: root, user: false, nodePath, cliPath }).error).toContain('version 2');
    writeFileSync(file, JSON.stringify({ version: 1, hooks: { beforeShellExecution: [{ command: 'node /opt/peritumai-agent-blackbox/dist/cli.js' }] } }));
    const blocked = planCursorInstall({ projectRoot: root, user: false, nodePath, cliPath });
    expect(blocked.blackBox).toBe(true);
    expect(blocked.changed).toBe(false);
  });

  it('sets failClosed only for a strict install', () => {
    const root = temp();
    const plan = planCursorInstall({ projectRoot: root, user: false, nodePath, cliPath, strict: true });
    expect(plan.after).toContain('"failClosed": true');
    expect(plan.after).not.toContain('onFailure');
    if (process.platform === 'win32') expect(cursorHookCommand(nodePath, cliPath)).toMatch(/^& "/);
    else expect(cursorHookCommand(nodePath, cliPath, 'linux').startsWith('&')).toBe(false);
  });
});
