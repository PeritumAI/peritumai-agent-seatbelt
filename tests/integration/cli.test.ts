import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const cli = path.join(root, 'dist', 'cli.js');
const temps: string[] = [];

afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function fresh(): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'seatbelt-cli-'));
  temps.push(dir);
  execFileSync('git', ['init'], { cwd: dir, stdio: 'ignore', windowsHide: true });
  return dir;
}

function run(args: string[], cwd: string, env: NodeJS.ProcessEnv = {}) {
  return spawnSync(process.execPath, [cli, ...args], {
    cwd,
    env: { ...process.env, APPDATA: cwd, HOME: cwd, USERPROFILE: cwd, ...env },
    encoding: 'utf8',
    windowsHide: true,
  });
}

const LIMITS =
  "Seatbelt checks the commands and file actions an agent reports through its hooks. It catches common dangerous patterns, not every possible one, and it can't stop actions the agent takes outside its hooks. For a record of everything the agent did and a 7-day trash, use PeritumAI Agent Black Box.";

describe('seatbelt cli', () => {
  it('prints help, including the limits text, and the version', () => {
    const cwd = fresh();
    const help = run(['--help'], cwd);
    expect(help.status).toBe(0);
    expect(help.stdout).toContain(LIMITS);
    expect(help.stdout).toContain('blocks common dangerous commands');
    const version = run(['--version'], cwd);
    const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')) as { version: string };
    expect(version.status).toBe(0);
    expect(version.stdout.trim()).toBe(pkg.version);
  });

  it('lists built-in rules as a table and as JSON', () => {
    const cwd = fresh();
    const table = run(['rules', 'list'], cwd);
    expect(table.status).toBe(0);
    expect(table.stdout).toContain('SB-RM-ROOT');
    expect(table.stdout).toContain('Delete outside the project');
    const json = run(['rules', 'list', '--json'], cwd);
    const rows = JSON.parse(json.stdout) as { id: string; action: string }[];
    expect(rows).toHaveLength(29);
    expect(rows[0]).toMatchObject({ id: 'SB-RM-ROOT', tool: 'bash', action: 'deny' });
  });

  it('dry-runs a delete outside the project as BLOCKED', () => {
    const cwd = fresh();
    const result = run(['rules', 'test', 'rm -rf ../x'], cwd, { NO_COLOR: '1' });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('BLOCKED');
    expect(result.stdout).toContain('SB-RM-OUTSIDE');
    expect(result.stdout).toContain('Seatbelt rule SB-RM-OUTSIDE');
    expect(result.stdout).not.toContain('\u001b');
  });

  it('marks a project rule that was loosened to allow', () => {
    const cwd = fresh();
    mkdirSync(path.join(cwd, '.seatbelt'));
    writeFileSync(
      path.join(cwd, '.seatbelt', 'config.json'),
      JSON.stringify({ rules: { 'SB-SECRET-EXFIL': { action: 'allow' } } }),
    );
    const result = run(['rules', 'list'], cwd, { NO_COLOR: '1' });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('ask → allow (project)');
    const json = run(['rules', 'list', '--json'], cwd);
    const rows = JSON.parse(json.stdout) as { id: string; action: string; mark?: string }[];
    expect(rows.find((row) => row.id === 'SB-SECRET-EXFIL')).toMatchObject({
      action: 'allow',
      mark: 'ask → allow (project)',
    });
  });

  it('prints no ANSI codes when NO_COLOR=1', () => {
    const cwd = fresh();
    const result = run(['rules', 'list'], cwd, { NO_COLOR: '1', FORCE_COLOR: '1' });
    expect(result.stdout).not.toContain('\u001b');
  });

  it('warns on stderr for an invalid project config and still lists rules', () => {
    const cwd = fresh();
    mkdirSync(path.join(cwd, '.seatbelt'));
    writeFileSync(path.join(cwd, '.seatbelt', 'config.json'), '{');
    const result = run(['rules', 'list'], cwd);
    expect(result.status).toBe(0);
    expect(result.stderr).toContain('ignoring');
    expect(result.stderr).toContain('invalid JSON');
    expect(result.stdout).toContain('SB-RM-ROOT');
  });

  it('suggests a correction for an unknown flag', () => {
    const result = run(['rules', 'list', '--hepl'], fresh());
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('--help');
  });

  it('exits 0 with no stdout for the hook stub and does not install hooks', () => {
    const cwd = fresh();
    const hook = run(['hook', 'claude'], cwd);
    expect(hook.status).toBe(0);
    expect(hook.stdout).toBe('');
    const init = run(['init', '--claude', '--yes'], cwd);
    expect(init.status).not.toBe(0);
    expect(existsSync(path.join(cwd, '.claude'))).toBe(false);
    expect(existsSync(path.join(cwd, '.cursor'))).toBe(false);
    expect(existsSync(path.join(cwd, '.seatbelt'))).toBe(false);
    expect(existsSync(path.join(root, '.claude'))).toBe(false);
    expect(existsSync(path.join(root, '.cursor', 'hooks.json'))).toBe(false);
  });

  it('ships content JSON beside the bundle instead of inlining it', () => {
    const bundled = readFileSync(path.join(root, 'dist', 'index.js'), 'utf8');
    expect(bundled).not.toContain('Recursive delete of a root or home folder');
    expect(readFileSync(cli, 'utf8').startsWith('#!/usr/bin/env node')).toBe(true);
  });
});
