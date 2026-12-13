import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import {
  claudeHookEntry as installerHook,
  isBlackBoxHook as installerBlackBox,
  isSeatbeltHook as installerSeatbelt,
} from '../../src/agents/claude-settings.js';
import { cursorHookCommand as installerCursor } from '../../src/agents/cursor-settings.js';
import { listedRules as cliListed, rulesJson as cliJson, rulesTable as cliTable } from '../../src/commands/rules.js';
import { formatRulesTest as cliFormat } from '../../src/commands/rulestest.js';
import { currentBranch as cliBranch, findProjectRoot as cliRoot } from '../../src/engine/paths.js';
import {
  claudeHookEntry,
  currentBranch,
  cursorHookCommand,
  decide,
  findProjectRoot,
  formatRulesTest,
  isBlackBoxHook,
  isSeatbeltHook,
  listedRules,
  loadRules,
  rulesJson,
  rulesTable,
} from '../../src/index.js';
import type { Decision } from '../../src/types.js';

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const cli = path.join(packageRoot, 'dist', 'cli.js');
const cliPath = path.resolve(cli);
const temps: string[] = [];

afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 40 });
});

function project(): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'seatbelt-exp-'));
  temps.push(dir);
  mkdirSync(path.join(dir, '.git'));
  writeFileSync(path.join(dir, '.git', 'HEAD'), 'ref: refs/heads/main\n');
  return dir;
}

function configDir(spawnCwd: string): string {
  if (process.platform === 'win32') return path.win32.join(spawnCwd, 'peritumai-seatbelt');
  return path.posix.join(os.homedir(), '.config', 'peritumai-seatbelt');
}

function run(args: string[], cwd: string) {
  return spawnSync(process.execPath, [cli, ...args], {
    cwd,
    encoding: 'utf8',
    windowsHide: true,
    timeout: 20_000,
    env: { ...process.env, APPDATA: cwd, HOME: cwd, USERPROFILE: cwd, NO_COLOR: '1' },
  });
}

function rowsFor(cwd: string) {
  const projectRoot = findProjectRoot(cwd);
  const loaded = loadRules({ projectRoot, userConfigDir: configDir(cwd) });
  return listedRules(loaded.rules, loaded.customRules, loaded.loosened);
}

function spawnedColumns(): number {
  const probe = spawnSync(process.execPath, ['-e', 'process.stdout.write(String(process.stdout.columns ?? 80))'], {
    encoding: 'utf8',
    windowsHide: true,
  });
  const n = Number(probe.stdout);
  return Number.isFinite(n) ? n : 80;
}

interface ClaudeSettings {
  hooks: { PreToolUse: { matcher?: string; hooks: Record<string, unknown>[] }[] };
}

function installedClaudeHook(cwd: string): Record<string, unknown> {
  const settings = JSON.parse(readFileSync(path.join(cwd, '.claude', 'settings.json'), 'utf8')) as ClaudeSettings;
  const hook = settings.hooks.PreToolUse.find((group) => group.matcher === '*')?.hooks[0];
  if (!hook) throw new Error('missing Claude hook');
  return hook;
}

describe('exports are the functions the CLI uses', () => {
  it('isSeatbeltHook removes only the hook init wrote', () => {
    expect(isSeatbeltHook).toBe(installerSeatbelt);
    const cwd = project();
    expect(run(['init', '--claude', '--yes'], cwd).status).toBe(0);
    const hook = installedClaudeHook(cwd);
    expect(isSeatbeltHook(hook, cliPath)).toBe(true);
    const user = { type: 'command', command: 'echo user-hook' };
    expect(isSeatbeltHook(user, cliPath)).toBe(false);
    const settings = JSON.parse(readFileSync(path.join(cwd, '.claude', 'settings.json'), 'utf8')) as ClaudeSettings;
    settings.hooks.PreToolUse.find((group) => group.matcher === '*')?.hooks.push(user);
    writeFileSync(path.join(cwd, '.claude', 'settings.json'), `${JSON.stringify(settings, null, 2)}\n`);
    const removed = run(['uninstall', '--claude', '--yes'], cwd);
    expect(removed.status, removed.stderr).toBe(0);
    const after = readFileSync(path.join(cwd, '.claude', 'settings.json'), 'utf8');
    expect(after).toContain('echo user-hook');
    const left = JSON.parse(after) as ClaudeSettings;
    const hooks = left.hooks.PreToolUse.flatMap((group) => group.hooks);
    expect(hooks).toEqual([user]);
    expect(hooks.every((item) => !isSeatbeltHook(item, cliPath))).toBe(true);
  }, 20_000);

  it('isBlackBoxHook is why init leaves a Black Box hook untouched', () => {
    expect(isBlackBoxHook).toBe(installerBlackBox);
    const cwd = project();
    const hook = { type: 'command', command: 'node', args: ['/opt/peritumai-agent-blackbox/dist/cli.js', 'hook', 'claude'] };
    expect(isBlackBoxHook(hook)).toBe(true);
    const file = path.join(cwd, '.claude', 'settings.json');
    mkdirSync(path.dirname(file), { recursive: true });
    const body = `${JSON.stringify({ hooks: { PreToolUse: [{ matcher: '*', hooks: [hook] }] } })}\n`;
    writeFileSync(file, body);
    const result = run(['init', '--claude', '--yes'], cwd);
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain('Black Box already includes Seatbelt');
    expect(readFileSync(file, 'utf8')).toBe(body);
  }, 20_000);

  it('claudeHookEntry is the object init --claude writes', () => {
    expect(claudeHookEntry).toBe(installerHook);
    const cwd = project();
    expect(run(['init', '--claude', '--yes'], cwd).status).toBe(0);
    expect(installedClaudeHook(cwd)).toEqual(claudeHookEntry(process.execPath, cliPath));
    expect(run(['init', '--claude', '--strict', '--yes'], cwd).status).toBe(0);
    expect(installedClaudeHook(cwd)).toEqual(claudeHookEntry(process.execPath, cliPath, { strict: true }));
  }, 20_000);

  it('cursorHookCommand is the command init --cursor writes', () => {
    expect(cursorHookCommand).toBe(installerCursor);
    const cwd = project();
    const result = run(['init', '--cursor', '--yes'], cwd);
    expect(result.status, result.stderr).toBe(0);
    const settings = JSON.parse(readFileSync(path.join(cwd, '.cursor', 'hooks.json'), 'utf8')) as {
      hooks: Record<string, { command?: string }[]>;
    };
    const commands = Object.values(settings.hooks).flatMap((list) => list.map((hook) => hook.command));
    const expected = cursorHookCommand(process.execPath, cliPath);
    expect(commands.length).toBeGreaterThan(0);
    expect(commands.every((command) => command === expected)).toBe(true);
  }, 20_000);

  it('findProjectRoot is the root rules list uses', () => {
    expect(findProjectRoot).toBe(cliRoot);
    const root = project();
    mkdirSync(path.join(root, '.seatbelt'));
    writeFileSync(
      path.join(root, '.seatbelt', 'config.json'),
      `${JSON.stringify({
        customRules: [{ id: 'X-ROOT-MARKER', tool: 'bash', regex: 'marker-only', action: 'ask', message: 'seen from the project root' }],
      })}\n`,
    );
    const sub = path.join(root, 'nested', 'dir');
    mkdirSync(sub, { recursive: true });
    expect(path.resolve(findProjectRoot(sub))).toBe(path.resolve(root));
    const listed = run(['rules', 'list', '--json'], sub);
    expect(listed.status, listed.stderr).toBe(0);
    const rows = JSON.parse(listed.stdout) as { id: string }[];
    expect(rows.some((row) => row.id === 'X-ROOT-MARKER')).toBe(true);
    expect(rows).toEqual(rowsFor(sub));
  }, 20_000);

  it('currentBranch is the branch rules test uses', () => {
    expect(currentBranch).toBe(cliBranch);
    const cwd = project();
    const command = 'git push --force origin HEAD';
    const head = path.join(cwd, '.git', 'HEAD');
    const dry = (label: string): string[] => {
      const result = run(['rules', 'test', command, '--cwd', cwd, '--json'], cwd);
      expect(result.status, result.stderr).toBe(0);
      const projectRoot = findProjectRoot(cwd);
      const rules = loadRules({ projectRoot, userConfigDir: configDir(cwd) });
      const expected = decide(
        {
          agent: 'claude-code',
          sessionId: 'rules-test',
          cwd,
          kind: 'pre_tool',
          tool: 'Bash',
          input: { command },
          raw: { command, tool: 'Bash' },
        },
        rules,
        { projectRoot, branch: () => currentBranch(cwd), blackBox: true },
      );
      const body = JSON.parse(result.stdout) as { ruleIds: string[] };
      expect(body.ruleIds, label).toEqual(expected.ruleIds);
      return body.ruleIds;
    };
    writeFileSync(head, 'ref: refs/heads/main\n');
    expect(currentBranch(cwd)).toBe('main');
    expect(dry('main')).toContain('SB-GIT-FORCE-MAIN');
    writeFileSync(head, 'ref: refs/heads/feature\n');
    expect(currentBranch(cwd)).toBe('feature');
    const feature = dry('feature');
    expect(feature).toContain('SB-GIT-FORCE');
    expect(feature).not.toContain('SB-GIT-FORCE-MAIN');
  }, 20_000);

  it('listedRules is the rows rules list --json prints', () => {
    expect(listedRules).toBe(cliListed);
    const cwd = project();
    const listed = run(['rules', 'list', '--json'], cwd);
    expect(listed.status, listed.stderr).toBe(0);
    expect(JSON.parse(listed.stdout)).toEqual(rowsFor(cwd));
  }, 20_000);

  it('rulesTable is the text rules list prints', () => {
    expect(rulesTable).toBe(cliTable);
    const cwd = project();
    const listed = run(['rules', 'list'], cwd);
    expect(listed.status, listed.stderr).toBe(0);
    expect(listed.stdout).toBe(rulesTable(rowsFor(cwd), spawnedColumns(), false));
  }, 20_000);

  it('rulesJson is the text rules list --json prints', () => {
    expect(rulesJson).toBe(cliJson);
    const cwd = project();
    const listed = run(['rules', 'list', '--json'], cwd);
    expect(listed.status, listed.stderr).toBe(0);
    expect(listed.stdout).toBe(rulesJson(rowsFor(cwd)));
  }, 20_000);

  it('formatRulesTest is the text rules test prints', () => {
    expect(formatRulesTest).toBe(cliFormat);
    const cwd = project();
    const command = 'rm -rf ../x';
    const json = run(['rules', 'test', command, '--cwd', cwd, '--json'], cwd);
    const text = run(['rules', 'test', command, '--cwd', cwd], cwd);
    expect(json.status, json.stderr).toBe(0);
    expect(text.status, text.stderr).toBe(0);
    const projectRoot = findProjectRoot(cwd);
    const loaded = loadRules({ projectRoot, userConfigDir: configDir(cwd) });
    expect(text.stdout).toBe(formatRulesTest(JSON.parse(json.stdout) as Decision, loaded, projectRoot, false));
  }, 20_000);
});
