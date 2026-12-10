import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadRules } from '../../src/engine/config.js';

const temps: string[] = [];

afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function freshDir(): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'seatbelt-cfg-'));
  temps.push(dir);
  return dir;
}

function writeJson(file: string, value: unknown): void {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(value));
}

function rule(projectRoot: string, id: string, userConfigDir?: string) {
  const set = loadRules({ projectRoot, userConfigDir });
  const found = set.rules.find((item) => item.id === id);
  if (!found) throw new Error(`missing ${id}`);
  return { set, found };
}

describe('loadRules', () => {
  it('returns the 29 built-in rules when no config files exist', () => {
    const set = loadRules({ projectRoot: freshDir(), userConfigDir: freshDir() });
    expect(set.rules).toHaveLength(29);
    expect(set.rulesVersion).toBe('1.0.0');
    expect(set.rules.find((item) => item.id === 'SB-DEPLOY-PROD')?.action).toBe('ask');
    expect(set.rules.find((item) => item.id === 'SB-GIT-FORCE-MAIN')?.action).toBe('deny');
    expect(set.warnings).toEqual([]);
    expect(set.loosened).toEqual([]);
  });

  it('lets a project file tighten an ask to deny', () => {
    const root = freshDir();
    writeJson(path.join(root, '.seatbelt', 'config.json'), {
      rules: { 'SB-DEPLOY-PROD': { action: 'deny' } },
    });
    expect(rule(root, 'SB-DEPLOY-PROD', freshDir()).found.action).toBe('deny');
  });

  it('allows ask to allow and refuses snapshot to allow', () => {
    const root = freshDir();
    writeJson(path.join(root, '.seatbelt', 'config.json'), {
      rules: {
        'SB-PUBLISH': { action: 'allow' },
        'SB-RM-INSIDE': { action: 'allow' },
      },
    });
    const { set, found } = rule(root, 'SB-PUBLISH', freshDir());
    expect(found.action).toBe('allow');
    expect(set.rules.find((item) => item.id === 'SB-RM-INSIDE')?.action).toBe('snapshot');
    expect(set.warnings.some((line) => line.includes('SB-RM-INSIDE') && line.includes('refused'))).toBe(
      true,
    );
  });

  it('refuses deny to allow', () => {
    const root = freshDir();
    writeJson(path.join(root, '.seatbelt', 'config.json'), {
      rules: { 'SB-RM-OUTSIDE': { action: 'allow' } },
    });
    const { set, found } = rule(root, 'SB-RM-OUTSIDE', freshDir());
    expect(found.action).toBe('deny');
    expect(set.warnings.some((line) => line.includes('refused') && line.includes('SB-RM-OUTSIDE'))).toBe(
      true,
    );
  });

  it('allows deny to ask only with override and a reason', () => {
    const root = freshDir();
    writeJson(path.join(root, '.seatbelt', 'config.json'), {
      rules: {
        'SB-RM-OUTSIDE': { action: 'ask', override: 'deny-to-ask', reason: 'team policy' },
        'SB-DB-DROP': { action: 'ask', override: 'deny-to-ask' },
      },
    });
    const { set } = rule(root, 'SB-RM-OUTSIDE', freshDir());
    expect(set.rules.find((item) => item.id === 'SB-RM-OUTSIDE')?.action).toBe('ask');
    expect(set.rules.find((item) => item.id === 'SB-DB-DROP')?.action).toBe('deny');
    expect(set.warnings.some((line) => line.includes('SB-DB-DROP'))).toBe(true);
  });

  it('refuses to loosen a failClosed rule', () => {
    const root = freshDir();
    writeJson(path.join(root, '.seatbelt', 'config.json'), {
      rules: {
        'SB-RM-ROOT': { action: 'ask', override: 'deny-to-ask', reason: 'no' },
        'SB-DISK': { enabled: false },
        'SB-TAMPER-SHELL': { action: 'allow' },
        'SB-TAMPER-FILE': { enabled: false },
      },
    });
    const { set } = rule(root, 'SB-RM-ROOT', freshDir());
    expect(set.rules.find((item) => item.id === 'SB-RM-ROOT')).toMatchObject({
      action: 'deny',
      enabled: true,
    });
    expect(set.rules.find((item) => item.id === 'SB-DISK')?.enabled).toBe(true);
    expect(set.rules.find((item) => item.id === 'SB-TAMPER-SHELL')?.action).toBe('deny');
    expect(set.rules.find((item) => item.id === 'SB-TAMPER-FILE')?.enabled).toBe(true);
    expect(set.warnings.filter((line) => line.includes('failClosed')).length).toBeGreaterThanOrEqual(4);
  });

  it('allows enabled false for a non-failClosed rule', () => {
    const root = freshDir();
    writeJson(path.join(root, '.seatbelt', 'config.json'), {
      rules: { 'SB-PUBLISH': { enabled: false }, 'SB-RM-OUTSIDE': { enabled: false } },
    });
    const { set } = rule(root, 'SB-PUBLISH', freshDir());
    expect(set.rules.find((item) => item.id === 'SB-PUBLISH')?.enabled).toBe(false);
    expect(set.rules.find((item) => item.id === 'SB-RM-OUTSIDE')?.enabled).toBe(false);
  });

  it('applies user config then project config, checked against the built-in action', () => {
    const root = freshDir();
    const user = freshDir();
    writeJson(path.join(user, 'config.json'), {
      rules: { 'SB-RM-OUTSIDE': { action: 'ask', override: 'deny-to-ask', reason: 'lab' } },
    });
    writeJson(path.join(root, '.seatbelt', 'config.json'), {
      rules: { 'SB-RM-OUTSIDE': { action: 'allow' }, 'SB-PUBLISH': { action: 'allow' } },
    });
    const userOnly = freshDir();
    writeJson(path.join(user, 'config.json'), {
      rules: {
        'SB-RM-OUTSIDE': { action: 'ask', override: 'deny-to-ask', reason: 'lab' },
        'SB-PUBLISH': { action: 'deny' },
      },
    });
    const { set } = rule(root, 'SB-RM-OUTSIDE', user);
    expect(set.rules.find((item) => item.id === 'SB-RM-OUTSIDE')?.action).toBe('ask');
    expect(set.rules.find((item) => item.id === 'SB-PUBLISH')?.action).toBe('allow');
    expect(rule(userOnly, 'SB-PUBLISH', user).found.action).toBe('deny');
  });

  it('ignores an invalid layer and still applies the other one', () => {
    const root = freshDir();
    const user = freshDir();
    writeFileSync(path.join(user, 'config.json'), '{');
    writeJson(path.join(root, '.seatbelt', 'config.json'), {
      rules: { 'SB-PUBLISH': { action: 'deny' } },
    });
    const { set, found } = rule(root, 'SB-PUBLISH', user);
    expect(found.action).toBe('deny');
    expect(set.warnings.some((line) => line.includes('ignoring') && line.includes('invalid JSON'))).toBe(
      true,
    );
  });

  it('keeps a legal override when another rule in the same file is refused', () => {
    const root = freshDir();
    writeJson(path.join(root, '.seatbelt', 'config.json'), {
      rules: {
        'SB-RM-ROOT': { action: 'allow' },
        'SB-PUBLISH': { action: 'deny' },
      },
    });
    const { set } = rule(root, 'SB-PUBLISH', freshDir());
    expect(set.rules.find((item) => item.id === 'SB-PUBLISH')?.action).toBe('deny');
    expect(set.rules.find((item) => item.id === 'SB-RM-ROOT')?.action).toBe('deny');
  });

  it('adds custom rules and skips an invalid one', () => {
    const root = freshDir();
    writeJson(path.join(root, '.seatbelt', 'config.json'), {
      customRules: [
        {
          id: 'X-NO-DOCKER',
          tool: 'bash',
          regex: '^docker\\b',
          action: 'ask',
          message: 'no docker',
        },
        { id: 'SB-RM-ROOT', tool: 'bash', regex: '.*', action: 'allow', message: 'no' },
        { id: 'X-BAD', tool: 'bash', regex: '(', action: 'ask', message: 'bad' },
      ],
    });
    const set = loadRules({ projectRoot: root, userConfigDir: freshDir() });
    expect(set.customRules.map((item) => item.id)).toEqual(['X-NO-DOCKER']);
    expect(set.warnings.length).toBeGreaterThanOrEqual(2);
  });

  it('lists a project ask to allow in loosened and ignores a tightening', () => {
    const root = freshDir();
    const user = freshDir();
    const projectFile = path.join(root, '.seatbelt', 'config.json');
    writeJson(projectFile, {
      rules: {
        'SB-SECRET-EXFIL': { action: 'allow' },
        'SB-DEPLOY-PROD': { action: 'deny' },
      },
    });
    const set = loadRules({ projectRoot: root, userConfigDir: user });
    expect(set.rules.find((item) => item.id === 'SB-SECRET-EXFIL')?.action).toBe('allow');
    expect(set.loosened).toEqual([
      { id: 'SB-SECRET-EXFIL', from: 'ask', to: 'allow', file: projectFile },
    ]);
  });

  it('lists enabled false as a loosening and keeps deny to ask', () => {
    const root = freshDir();
    const user = freshDir();
    const userFile = path.join(user, 'config.json');
    writeJson(userFile, {
      rules: { 'SB-GIT-FORCE-MAIN': { enabled: false } },
    });
    writeJson(path.join(root, '.seatbelt', 'config.json'), {
      rules: { 'SB-RM-OUTSIDE': { action: 'ask', override: 'deny-to-ask', reason: 'lab' } },
    });
    const set = loadRules({ projectRoot: root, userConfigDir: user });
    expect(set.loosened).toEqual([
      {
        id: 'SB-RM-OUTSIDE',
        from: 'deny',
        to: 'ask',
        file: path.join(root, '.seatbelt', 'config.json'),
      },
      { id: 'SB-GIT-FORCE-MAIN', from: 'deny', to: 'disabled', file: userFile },
    ]);
  });

  it('does not write warnings itself', () => {
    const root = freshDir();
    mkdirSync(path.join(root, '.seatbelt'), { recursive: true });
    writeFileSync(path.join(root, '.seatbelt', 'config.json'), '{');
    const spy = vi.spyOn(process.stderr, 'write');
    loadRules({ projectRoot: root, userConfigDir: freshDir() });
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});
