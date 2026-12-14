import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { claudeCodeVersion, compareVersions } from '../../src/agents/claude-version.js';
import { runInit } from '../../src/commands/init.js';
import { runStatus } from '../../src/commands/status.js';
import { findProjectRoot } from '../../src/engine/paths.js';
import type { Stdio } from '../../src/io/stdio.js';

const TOO_OLD =
  'Claude Code 2.1.123 is older than 2.1.139. Seatbelt\'s hooks need 2.1.139 or later, otherwise they silently do nothing. Update Claude Code (`claude update`), then run init again.\n';
const NOTE = 'Seatbelt needs Claude Code 2.1.139 or later.\n';
const temps: string[] = [];

afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 40 });
});

function project(): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'seatbelt-ccver-'));
  temps.push(dir);
  mkdirSync(path.join(dir, '.git'));
  writeFileSync(path.join(dir, '.git', 'HEAD'), 'ref: refs/heads/main\n');
  const root = findProjectRoot(dir);
  if (root !== path.resolve(dir)) throw new Error(`temp repo resolved to ${root}`);
  return dir;
}

function capture(cwd: string): { io: Stdio; stdout: () => string; stderr: () => string } {
  let out = '';
  let err = '';
  return {
    io: {
      stdout: { write(chunk: string) { out += chunk; } },
      stderr: { write(chunk: string) { err += chunk; } },
      env: { NO_COLOR: '1' },
      cwd,
      isTTY: false,
      columns: 80,
      readLine: () => '',
    },
    stdout: () => out,
    stderr: () => err,
  };
}

function enoent(file: string): NodeJS.ErrnoException {
  const error = new Error(`spawn ${file} ENOENT`) as NodeJS.ErrnoException;
  error.code = 'ENOENT';
  return error;
}

type Call = { file: string; args: readonly string[] };

function callsOf(outputs: Record<string, string | 'missing'>): { run: (file: string, args: readonly string[]) => Promise<{ stdout: string; stderr: string }>; calls: Call[] } {
  const calls: Call[] = [];
  const run = async (file: string, args: readonly string[]) => {
    calls.push({ file, args: [...args] });
    const script = outputs[file];
    if (script === undefined || script === 'missing') throw enoent(file);
    return { stdout: script, stderr: '' };
  };
  return { run, calls };
}

describe('claude code version', () => {
  it('compares 2.1.99 as older than 2.1.123', () => {
    expect(compareVersions('2.1.99', '2.1.123')).toBeLessThan(0);
    expect(compareVersions('2.1.123', '2.1.99')).toBeGreaterThan(0);
    expect(compareVersions('2.1.139', '2.1.139')).toBe(0);
    expect(compareVersions('2.10.0', '2.9.0')).toBeGreaterThan(0);
  });

  it('marks 2.1.99 and 2.1.123 too old, and 2.1.139 ok', async () => {
    const run = async (stdout: string) => claudeCodeVersion({ platform: 'linux', run: async () => ({ stdout, stderr: '' }) });
    expect(await run('2.1.99')).toEqual({ found: true, version: '2.1.99', ok: false });
    expect(await run('2.1.123 (Claude Code)')).toEqual({ found: true, version: '2.1.123', ok: false });
    expect(await run('2.1.138')).toEqual({ found: true, version: '2.1.138', ok: false });
    expect(await run('2.1.139')).toEqual({ found: true, version: '2.1.139', ok: true });
    expect(await run('2.1.346 (Claude Code)')).toEqual({ found: true, version: '2.1.346', ok: true });
  });

  it('tries claude.exe, then the fixed cmd shim when the exe is absent', async () => {
    const exe = callsOf({ 'claude.exe': '2.1.346 (Claude Code)' });
    const fromExe = await claudeCodeVersion({ platform: 'win32', run: exe.run });
    expect(fromExe).toEqual({ found: true, version: '2.1.346', ok: true });
    expect(exe.calls).toEqual([{ file: 'claude.exe', args: ['--version'] }]);

    const cmd = callsOf({ 'claude.exe': 'missing', 'cmd.exe': '2.1.99 (Claude Code)' });
    const fromCmd = await claudeCodeVersion({ platform: 'win32', run: cmd.run });
    expect(fromCmd).toEqual({ found: true, version: '2.1.99', ok: false });
    expect(cmd.calls).toEqual([
      { file: 'claude.exe', args: ['--version'] },
      { file: 'cmd.exe', args: ['/d', '/s', '/c', 'claude.cmd', '--version'] },
    ]);
  });

  it('returns not found when neither Windows file can run', async () => {
    const both = callsOf({ 'claude.exe': 'missing', 'cmd.exe': 'missing' });
    expect(await claudeCodeVersion({ platform: 'win32', run: both.run })).toEqual({ found: false });
    expect(both.calls.map((call) => call.file)).toEqual(['claude.exe', 'cmd.exe']);
    const unix = callsOf({});
    expect(await claudeCodeVersion({ platform: 'linux', run: unix.run })).toEqual({ found: false });
    expect(unix.calls).toEqual([{ file: 'claude', args: ['--version'] }]);
  });

  it('does not run the cmd shim when claude.exe ran without a version', async () => {
    const ran = callsOf({ 'claude.exe': 'not a version' });
    expect(await claudeCodeVersion({ platform: 'win32', run: ran.run })).toEqual({ found: false });
    expect(ran.calls).toEqual([{ file: 'claude.exe', args: ['--version'] }]);
  });
});

describe('init --claude version gate', () => {
  function deps(stdout: string | 'missing') {
    return {
      platform: 'linux' as const,
      run: async () => {
        if (stdout === 'missing') throw enoent('claude');
        return { stdout, stderr: '' };
      },
    };
  }

  function installed(cwd: string): { command?: string; args?: string[]; timeout?: number } {
    const settings = JSON.parse(readFileSync(path.join(cwd, '.claude', 'settings.json'), 'utf8')) as {
      hooks: { PreToolUse: { hooks: { command?: string; args?: string[]; timeout?: number }[] }[] };
    };
    const hook = settings.hooks.PreToolUse[0]?.hooks[0];
    if (!hook) throw new Error('missing hook');
    return hook;
  }

  it('installs when Claude Code is new enough', async () => {
    const cwd = project();
    const io = capture(cwd);
    expect(await runInit({ claude: true, yes: true }, io.io, deps('2.1.346 (Claude Code)'))).toBe(0);
    expect(io.stderr()).toBe('');
    expect(io.stdout()).not.toContain('Seatbelt needs Claude Code');
    const hook = installed(cwd);
    expect(hook.command).toBe(process.execPath);
    expect(hook.args?.[1]).toBe('hook');
    expect(hook.args?.[2]).toBe('claude');
    expect(hook.args).toHaveLength(3);
    expect(hook.timeout).toBe(10);
  });

  it('writes nothing when Claude Code is too old', async () => {
    const cwd = project();
    const io = capture(cwd);
    expect(await runInit({ claude: true, yes: true }, io.io, deps('2.1.123'))).toBe(1);
    expect(io.stderr()).toBe(TOO_OLD);
    expect(io.stdout()).toBe('');
    expect(existsSync(path.join(cwd, '.claude'))).toBe(false);
    expect(existsSync(path.join(cwd, '.seatbelt'))).toBe(false);
    expect(existsSync(path.join(cwd, '.gitignore'))).toBe(false);
  });

  it('writes anyway with --force, and keeps the same warning', async () => {
    const cwd = project();
    const io = capture(cwd);
    expect(await runInit({ claude: true, yes: true, force: true }, io.io, deps('2.1.123'))).toBe(0);
    expect(io.stderr()).toBe(TOO_OLD);
    expect(installed(cwd).args).toEqual([expect.any(String), 'hook', 'claude']);
  });

  it('does not look up Claude Code for a Cursor-only install', async () => {
    const cwd = project();
    const io = capture(cwd);
    let called = false;
    const code = await runInit({ cursor: true, yes: true }, io.io, {
      run: async () => {
        called = true;
        return { stdout: '1.0.0', stderr: '' };
      },
    });
    expect(code).toBe(0);
    expect(called).toBe(false);
    expect(existsSync(path.join(cwd, '.cursor', 'hooks.json'))).toBe(true);
  });

  it('notes a missing claude and still installs', async () => {
    const cwd = project();
    const io = capture(cwd);
    expect(await runInit({ claude: true, yes: true }, io.io, deps('missing'))).toBe(0);
    expect(io.stdout().startsWith(NOTE)).toBe(true);
    expect(io.stderr()).toBe('');
    expect(installed(cwd).timeout).toBe(10);
  });
});

describe('status claude code line', () => {
  async function line(stdout: string | 'missing'): Promise<string> {
    const cwd = project();
    const io = capture(cwd);
    const code = await runStatus(io.io, {
      platform: 'linux',
      run: async () => {
        if (stdout === 'missing') throw enoent('claude');
        return { stdout, stderr: '' };
      },
    });
    expect(code).toBe(0);
    return io.stdout();
  }

  it('prints ok, too old, and not found', async () => {
    expect(await line('2.1.346 (Claude Code)')).toContain('claude code: 2.1.346 (ok)');
    expect(await line('2.1.123')).toContain('claude code: 2.1.123 (too old, need 2.1.139)');
    expect(await line('missing')).toContain('claude code: not found');
  });
});
