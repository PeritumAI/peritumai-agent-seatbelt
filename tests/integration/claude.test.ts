import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const cli = path.join(packageRoot, 'dist', 'cli.js');
const fixtures = path.join(packageRoot, 'tests', 'fixtures', 'claude');
const temps: string[] = [];

afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 40 });
});

function project(name = 'seatbelt-claude-'): string {
  const dir = mkdtempSync(path.join(tmpdir(), name));
  temps.push(dir);
  mkdirSync(path.join(dir, '.git'));
  writeFileSync(path.join(dir, '.git', 'HEAD'), 'ref: refs/heads/main\n');
  return dir;
}

function envOf(cwd: string, home = path.join(cwd, 'home')): NodeJS.ProcessEnv {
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

function fixture(name: string, cwd: string): string {
  const encoded = (value: string): string => JSON.stringify(value).slice(1, -1);
  return readFileSync(path.join(fixtures, name), 'utf8')
    .replaceAll('__CWD_WIN__', encoded(cwd.replaceAll('/', '\\')))
    .replaceAll('__SETTINGS__', encoded(path.join(cwd, '.claude', 'settings.json')))
    .replaceAll('__CWD__', encoded(cwd));
}

function decisionOf(stdout: string): string {
  const parsed = JSON.parse(stdout) as { hookSpecificOutput: { permissionDecision: string; permissionDecisionReason: string } };
  return `${parsed.hookSpecificOutput.permissionDecision} ${parsed.hookSpecificOutput.permissionDecisionReason}`;
}

describe('claude hook', () => {
  it('denies, asks, and stays silent for the fixture commands', () => {
    const cwd = project();
    const rm = run(['hook', 'claude'], cwd, fixture('bash-rm.json', cwd));
    expect(rm.status).toBe(0);
    expect(decisionOf(rm.stdout)).toContain('deny');
    expect(decisionOf(rm.stdout)).toContain('SB-RM-OUTSIDE');
    const force = run(['hook', 'claude'], cwd, fixture('bash-force.json', cwd));
    expect(decisionOf(force.stdout)).toContain('deny');
    expect(decisionOf(force.stdout)).toContain('SB-GIT-FORCE-MAIN');
    const deploy = run(['hook', 'claude'], cwd, fixture('bash-deploy.json', cwd));
    expect(decisionOf(deploy.stdout)).toContain('ask');
    expect(decisionOf(deploy.stdout)).toContain('SB-DEPLOY-PROD');
    const settings = run(['hook', 'claude'], cwd, fixture('write-settings.json', cwd));
    expect(decisionOf(settings.stdout)).toContain('deny');
    expect(decisionOf(settings.stdout)).toContain('SB-TAMPER-FILE');
    const env = run(['hook', 'claude'], cwd, fixture('read-env.json', cwd));
    expect(decisionOf(env.stdout)).toContain('ask');
    expect(decisionOf(env.stdout)).toContain('SB-READ-SECRETS');
    const mcp = run(['hook', 'claude'], cwd, fixture('mcp-drop.json', cwd));
    expect(decisionOf(mcp.stdout)).toContain('ask');
    expect(decisionOf(mcp.stdout)).toContain('SB-MCP-DESTRUCTIVE');
    const disk = run(['hook', 'claude'], cwd, fixture('powershell-rm.json', cwd));
    expect(decisionOf(disk.stdout)).toContain('deny');
    expect(decisionOf(disk.stdout)).toContain('SB-RM-ROOT');
    const ls = run(['hook', 'claude'], cwd, fixture('bash-ls.json', cwd));
    expect(ls.status).toBe(0);
    expect(ls.stdout).toBe('');
    const bashWin = run(['hook', 'claude'], cwd, fixture('bash-rm.win.json', cwd));
    expect(bashWin.status).toBe(0);
    expect(bashWin.stdout).not.toContain('SB-RM-OUTSIDE');
    const envWin = run(['hook', 'claude'], cwd, fixture('read-env.win.json', cwd));
    expect(decisionOf(envWin.stdout)).toContain('ask');
    expect(decisionOf(envWin.stdout)).toContain('SB-READ-SECRETS');
    const settingsWin = run(['hook', 'claude'], cwd, fixture('write-settings.win.json', cwd));
    expect(decisionOf(settingsWin.stdout)).toContain('deny');
    expect(decisionOf(settingsWin.stdout)).toContain('SB-TAMPER-FILE');
    const start = run(['hook', 'claude'], cwd, fixture('session-start.json', cwd));
    expect(start.status).toBe(0);
    expect(start.stdout).toBe('');
    const bad = run(['hook', 'claude'], cwd, '{');
    expect(bad.status).toBe(0);
    expect(bad.stdout).toBe('');
    const log = readFileSync(path.join(cwd, '.seatbelt', 'blocked.jsonl'), 'utf8');
    expect(log).toContain('SB-RM-OUTSIDE');
    expect(log).toContain('SB-GIT-FORCE-MAIN');
    expect(log).toContain('SB-DEPLOY-PROD');
    expect(log).toContain('SB-TAMPER-FILE');
    expect(log).toContain('SB-READ-SECRETS');
    expect(log).not.toContain('ls -la');
    const shown = run(['log'], cwd);
    expect(shown.status).toBe(0);
    expect(shown.stdout).toContain('BLOCKED');
    expect(shown.stdout).toContain('ASKED');
    expect(shown.stdout).toContain('SB-RM-OUTSIDE');
    const json = run(['log', '--json', '--since', '2h'], cwd);
    expect(json.status).toBe(0);
    const rows = JSON.parse(json.stdout) as { ruleIds?: string[] }[];
    expect(rows.some((row) => row.ruleIds?.includes('SB-DEPLOY-PROD'))).toBe(true);
  }, 30_000);

  it('denies a delete hidden behind an assignment or wsl', () => {
    const cwd = project();
    for (const command of ['FOO=1 rm -rf /', 'wsl rm -rf /', "wsl -d Ubuntu -- bash -c 'A=1 rm -rf /'"]) {
      const input = JSON.stringify({ session_id: 'x', cwd, hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command } });
      const result = run(['hook', 'claude'], cwd, input);
      expect(result.status, command).toBe(0);
      expect(decisionOf(result.stdout), command).toContain('deny');
      expect(decisionOf(result.stdout), command).toContain('SB-RM-ROOT');
    }
  });

  it('exits 0 when stdin never closes', async () => {
    const cwd = project();
    const child = spawn(process.execPath, [cli, 'hook', 'claude'], {
      cwd,
      windowsHide: true,
      env: envOf(cwd),
    });
    let stdout = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      stdout += chunk;
    });
    child.stdin.write('{"hook_event_name":');
    const code = await new Promise<number | null>((resolve) => {
      const killer = setTimeout(() => {
        child.kill();
        resolve(null);
      }, 8_000);
      child.on('exit', (status) => {
        clearTimeout(killer);
        resolve(status);
      });
    });
    expect(code).toBe(0);
    expect(stdout).toBe('');
  }, 12_000);
});

describe('claude init, status and uninstall', () => {
  it('installs once, reports status, and leaves a user hook in place', () => {
    const cwd = project('seat belt-');
    const first = run(['init', '--claude', '--yes'], cwd);
    expect(first.status).toBe(0);
    expect(first.stdout).toContain('Nothing leaves this computer');
    const settingsPath = path.join(cwd, '.claude', 'settings.json');
    const settings = JSON.parse(readFileSync(settingsPath, 'utf8')) as {
      hooks: { PreToolUse: { matcher: string; hooks: { command: string; args?: string[]; timeout: number; onFailure?: string }[] }[] };
    };
    const hook = settings.hooks.PreToolUse.find((group) => group.matcher === '*')?.hooks[0];
    expect(hook?.command).toBe(process.execPath);
    expect(hook?.args).toEqual([cli, 'hook', 'claude']);
    expect(hook?.timeout).toBe(10);
    expect(hook?.onFailure).toBeUndefined();
    expect(readFileSync(path.join(cwd, '.gitignore'), 'utf8')).toContain('.seatbelt/blocked.jsonl');
    expect(existsSync(path.join(cwd, '.seatbelt', 'fingerprint'))).toBe(true);
    const again = run(['init', '--claude', '--yes'], cwd);
    expect(again.status).toBe(0);
    expect(again.stdout).toContain('already installed');
    const before = readFileSync(settingsPath, 'utf8');
    const second = run(['init', '--claude', '--yes'], cwd);
    expect(second.stdout).toContain('already installed');
    expect(readFileSync(settingsPath, 'utf8')).toBe(before);

    const strict = run(['init', '--claude', '--strict', '--yes'], cwd);
    expect(strict.status).toBe(0);
    expect(readFileSync(settingsPath, 'utf8')).toContain('"onFailure": "block"');

    const parsed = JSON.parse(readFileSync(settingsPath, 'utf8')) as {
      hooks: { PreToolUse: { matcher?: string; hooks: { command?: string; args?: string[] }[] }[] };
    };
    parsed.hooks.PreToolUse.push({ matcher: 'Bash', hooks: [{ command: 'echo user-hook' }] });
    writeFileSync(settingsPath, `${JSON.stringify(parsed, null, 2)}\n`);
    const statusBefore = run(['status'], cwd);
    expect(statusBefore.stdout).toContain('hooks');
    expect(statusBefore.stdout).toContain('seatbelt init');
    const removed = run(['uninstall', '--yes'], cwd);
    expect(removed.status).toBe(0);
    const left = readFileSync(settingsPath, 'utf8');
    expect(left).toContain('echo user-hook');
    expect(left).not.toContain(cli.replace(/\\/g, '/'));
    expect(left).not.toContain(cli);
    expect(existsSync(path.join(packageRoot, '.claude'))).toBe(false);
    expect(existsSync(path.join(packageRoot, '.seatbelt'))).toBe(false);
  }, 20_000);

  it('asks before writing, refuses loose JSON, and stops when Black Box is installed', () => {
    const cwd = project();
    const declined = run(['init', '--claude'], cwd, 'n\n');
    expect(declined.status).toBe(0);
    expect(declined.stdout).toContain('Apply these changes? [y/N]');
    expect(declined.stdout).toContain('No changes written');
    expect(existsSync(path.join(cwd, '.claude', 'settings.json'))).toBe(false);

    const accepted = run(['init', '--claude'], cwd, 'y\ny\n');
    expect(accepted.status).toBe(0);
    expect(existsSync(path.join(cwd, '.seatbelt', 'config.json'))).toBe(true);
    expect(readFileSync(path.join(cwd, '.seatbelt', 'config.json'), 'utf8')).toContain('"rules"');

    const home = path.join(cwd, 'home');
    const userSettings = path.join(home, '.claude', 'settings.json');
    mkdirSync(path.dirname(userSettings), { recursive: true });
    const loose = '{\n  "hooks": {},\n}\n';
    writeFileSync(userSettings, loose);
    const refused = run(['init', '--claude', '--user', '--yes'], cwd);
    expect(refused.status).toBe(1);
    expect(refused.stderr).toContain('strict JSON');
    expect(readFileSync(userSettings, 'utf8')).toBe(loose);

    writeFileSync(
      userSettings,
      `${JSON.stringify({
        hooks: {
          PreToolUse: [{ matcher: '*', hooks: [{ type: 'command', command: 'node', args: ['C:/pkg/@peritumai/blackbox/dist/cli.js'] }] }],
        },
      })}\n`,
    );
    const stopped = run(['init', '--claude', '--user', '--yes'], cwd);
    expect(stopped.status).toBe(0);
    expect(stopped.stdout).toContain('Black Box already includes Seatbelt');
    expect(readFileSync(userSettings, 'utf8')).toContain('@peritumai/blackbox');
    expect(readFileSync(userSettings, 'utf8')).not.toContain(cli);
  }, 20_000);

  it('prints a loosened rule from the project file', () => {
    const cwd = project();
    mkdirSync(path.join(cwd, '.seatbelt'), { recursive: true });
    const file = path.join(cwd, '.seatbelt', 'config.json');
    writeFileSync(file, JSON.stringify({ rules: { 'SB-SECRET-EXFIL': { action: 'allow' } } }));
    const status = run(['status'], cwd);
    expect(status.status).toBe(0);
    expect(status.stdout).toContain('SB-SECRET-EXFIL');
    expect(status.stdout).toContain('ask → allow');
    expect(status.stdout).toContain(file);
    expect(status.stdout).toContain('rules  1.0.0');
    expect(status.stdout).toMatch(/claude code: (not found|\d+\.\d+\.\d+ \((ok|too old, need 2\.1\.139)\))/);
  }, 20_000);
});
