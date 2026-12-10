import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const cli = path.join(packageRoot, 'dist', 'cli.js');
const fixtures = path.join(packageRoot, 'tests', 'fixtures', 'cursor');
const temps: string[] = [];

afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 40 });
});

function project(): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'seatbelt-cursor-'));
  temps.push(dir);
  mkdirSync(path.join(dir, '.git'));
  writeFileSync(path.join(dir, '.git', 'HEAD'), 'ref: refs/heads/main\n');
  return dir;
}

function envOf(cwd: string): NodeJS.ProcessEnv {
  const home = path.join(cwd, 'home');
  mkdirSync(home, { recursive: true });
  return { ...process.env, APPDATA: home, HOME: home, USERPROFILE: home, NO_COLOR: '1' };
}

function run(args: string[], cwd: string, input?: string) {
  return spawnSync(process.execPath, [cli, ...args], {
    cwd,
    input,
    encoding: 'utf8',
    windowsHide: true,
    env: envOf(cwd),
    timeout: 20_000,
  });
}

function fill(name: string, cwd: string): string {
  const encoded = (value: string): string => JSON.stringify(value).slice(1, -1);
  return readFileSync(path.join(fixtures, name), 'utf8')
    .replaceAll('__CWD__', encoded(cwd))
    .replaceAll('__ENV__', encoded(path.join(cwd, '.env')))
    .replaceAll('__HOOKS__', encoded(path.join(cwd, '.cursor', 'hooks.json')));
}

function permission(stdout: string): string {
  return (JSON.parse(stdout) as { permission: string }).permission;
}

describe('cursor hook fixtures', () => {
  it('returns a valid decision or silence for every event fixture', () => {
    const cwd = project();
    for (const name of readdirSync(fixtures)) {
      const result = run(['hook', 'cursor'], cwd, fill(name, cwd));
      expect(result.status, name).toBe(0);
      expect(result.stdout.includes('person@example.com'), name).toBe(false);
      expect(result.stdout.includes('SUPERSECRETVALUE'), name).toBe(false);
      if (!result.stdout) continue;
      const parsed = JSON.parse(result.stdout) as { permission: string };
      expect(parsed.permission === 'deny' || parsed.permission === 'ask', name).toBe(true);
    }
  }, 30_000);

  it('denies a delete outside the project, asks for a destructive MCP tool, and blocks a secret read', () => {
    const cwd = project();
    const removed = run(['hook', 'cursor'], cwd, fill('shell-rm.json', cwd));
    expect(permission(removed.stdout)).toBe('deny');
    expect(removed.stdout).toContain('SB-RM-OUTSIDE');
    const mcp = run(['hook', 'cursor'], cwd, fill('mcp-drop.json', cwd));
    expect(permission(mcp.stdout)).toBe('ask');
    expect(mcp.stdout).toContain('SB-MCP-DESTRUCTIVE');
    const env = run(['hook', 'cursor'], cwd, fill('read-env.json', cwd));
    expect(permission(env.stdout)).toBe('deny');
    expect(env.stdout).toContain("can't ask");
    const write = run(['hook', 'cursor'], cwd, fill('pretool-write.json', cwd));
    expect(permission(write.stdout)).toBe('deny');
    expect(write.stdout).toContain('SB-TAMPER-FILE');
    const deleted = run(['hook', 'cursor'], cwd, fill('pretool-delete.json', cwd));
    expect(permission(deleted.stdout)).toBe('deny');
    expect(deleted.stdout).toContain('SB-RM-OUTSIDE');
    const quiet = run(['hook', 'cursor'], cwd, fill('beforeShellExecution.json', cwd));
    expect(quiet.stdout).toBe('');
    const log = readFileSync(path.join(cwd, '.seatbelt', 'blocked.jsonl'), 'utf8');
    expect(log).not.toContain('SUPERSECRETVALUE');
    expect(log).not.toContain('person@example.com');
  });
});

describe('cursor init and uninstall', () => {
  it('installs once, reports status, and leaves a user hook in place', () => {
    const cwd = project();
    const first = run(['init', '--cursor', '--yes'], cwd);
    expect(first.status).toBe(0);
    expect(first.stdout).toContain('Nothing leaves this computer');
    const file = path.join(cwd, '.cursor', 'hooks.json');
    const settings = JSON.parse(readFileSync(file, 'utf8')) as {
      version: number;
      hooks: { beforeShellExecution: { command: string; failClosed?: boolean }[]; preToolUse: { matcher: string }[] };
    };
    expect(settings.version).toBe(1);
    expect(settings.hooks.beforeShellExecution[0]?.command).toContain('hook cursor');
    expect(settings.hooks.beforeShellExecution[0]?.command).toContain(cli.replace(/\\/g, '/'));
    expect(settings.hooks.beforeShellExecution[0]?.failClosed).toBeUndefined();
    expect(settings.hooks.preToolUse[0]?.matcher).toBe('^(Write|Delete)$');
    if (process.platform === 'win32') expect(settings.hooks.beforeShellExecution[0]?.command.startsWith('& ')).toBe(true);
    expect(readFileSync(path.join(cwd, '.gitignore'), 'utf8')).toContain('.seatbelt/blocked.jsonl');
    const again = run(['init', '--cursor', '--yes'], cwd);
    expect(again.stdout).toContain('already installed');
    const strict = run(['init', '--cursor', '--strict', '--yes'], cwd);
    expect(strict.status).toBe(0);
    expect(readFileSync(file, 'utf8')).toContain('"failClosed": true');

    const parsed = JSON.parse(readFileSync(file, 'utf8')) as { hooks: { stop?: { command: string }[] } };
    parsed.hooks.stop = [{ command: 'echo user-hook' }];
    writeFileSync(file, `${JSON.stringify(parsed, null, 2)}\n`);
    const removed = run(['uninstall', '--cursor', '--yes'], cwd);
    expect(removed.status).toBe(0);
    const left = readFileSync(file, 'utf8');
    expect(left).toContain('echo user-hook');
    expect(left).not.toContain('hook cursor');
    expect(existsSync(path.join(packageRoot, '.cursor', 'hooks.json'))).toBe(false);
    expect(existsSync(path.join(packageRoot, '.seatbelt'))).toBe(false);
  });

  it('runs the installed Windows command through PowerShell when that is the shell', () => {
    if (process.platform !== 'win32') return;
    const cwd = project();
    expect(run(['init', '--cursor', '--yes'], cwd).status).toBe(0);
    const settings = JSON.parse(readFileSync(path.join(cwd, '.cursor', 'hooks.json'), 'utf8')) as {
      hooks: { beforeShellExecution: { command: string }[] };
    };
    const command = settings.hooks.beforeShellExecution[0]?.command ?? '';
    const payload = JSON.stringify({
      hook_event_name: 'beforeShellExecution',
      conversation_id: 's',
      cwd,
      command: 'rm -rf ../x',
    });
    const result = spawnSync('powershell.exe', ['-NoProfile', '-Command', command], {
      cwd,
      input: payload,
      encoding: 'utf8',
      windowsHide: true,
      env: envOf(cwd),
      timeout: 20_000,
    });
    expect(result.status).toBe(0);
    expect(permission(result.stdout)).toBe('deny');
    expect(result.stdout).toContain('SB-RM-OUTSIDE');
  });
});
