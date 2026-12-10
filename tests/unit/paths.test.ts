import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  GIT_ROOT_TIMEOUT_MS,
  expandUserPath,
  findProjectRoot,
  isInside,
  projectConfigPath,
  seatbeltDir,
  userConfigDir,
} from '../../src/engine/paths.js';

const temps: string[] = [];

afterEach(() => {
  for (const dir of temps.splice(0)) {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 40 });
  }
});

describe('expandUserPath', () => {
  const home = '/home/tester';
  const profile = 'C:\\Users\\tester';
  const env = { HOME: home, USERPROFILE: profile };

  it('expands ~, $HOME, ${HOME}, %USERPROFILE% and $env:USERPROFILE', () => {
    expect(expandUserPath('~', { home, env })).toBe(home);
    expect(expandUserPath('~/bin', { home, env })).toBe('/home/tester/bin');
    expect(expandUserPath('~\\docs', { home: profile, env })).toBe('C:\\Users\\tester\\docs');
    expect(expandUserPath('$HOME/bin', { home, env })).toBe('/home/tester/bin');
    expect(expandUserPath('${HOME}/bin', { home, env })).toBe('/home/tester/bin');
    expect(expandUserPath('%USERPROFILE%\\Documents', { home: profile, env })).toBe(
      'C:\\Users\\tester\\Documents',
    );
    expect(expandUserPath('$env:USERPROFILE', { home: profile, env })).toBe(profile);
    expect(expandUserPath('$HOME/bin', { home: profile, env: { HOME: profile } })).toBe(
      'C:\\Users\\tester\\bin',
    );
  });
});

describe('isInside', () => {
  it('does not treat a sibling directory as inside', () => {
    expect(isInside('/repo', '/repo/src')).toBe(true);
    expect(isInside('/repo', '/repo')).toBe(true);
    expect(isInside('/repo', '/repo2')).toBe(false);
    expect(isInside('/repo', '/repo/../other')).toBe(false);
    expect(isInside('/repo', 'src')).toBe(true);
    expect(isInside('/repo', '../other')).toBe(false);
    expect(isInside('/repo', '/repo/..hidden')).toBe(true);
  });

  it('accepts Windows drive roots, UNC paths and mixed separators', () => {
    expect(isInside('C:/repo', 'C:\\repo\\src')).toBe(true);
    expect(isInside('C:\\repo', 'C:/repo2')).toBe(false);
    expect(isInside('C:\\', 'C:/Windows')).toBe(true);
    expect(isInside('C:/', 'D:\\Windows')).toBe(false);
    expect(isInside('\\\\server\\share', '\\\\server\\share\\a')).toBe(true);
    expect(isInside('\\\\server\\share', '\\\\server\\share2')).toBe(false);
    expect(isInside('//server/share', '//server/share/a')).toBe(true);
    expect(isInside('C:\\repo', 'src')).toBe(true);
  });
});

describe('project and user locations', () => {
  it('joins .seatbelt and the project config under the root', () => {
    expect(seatbeltDir('/repo')).toBe(path.join('/repo', '.seatbelt'));
    expect(projectConfigPath('/repo')).toBe(path.join('/repo', '.seatbelt', 'config.json'));
  });

  it('uses APPDATA on Windows and ~/.config elsewhere', () => {
    expect(userConfigDir({ platform: 'win32', env: { APPDATA: 'C:\\App' }, home: 'C:\\Users\\x' })).toBe(
      path.win32.join('C:\\App', 'peritumai-seatbelt'),
    );
    expect(userConfigDir({ platform: 'win32', env: {}, home: 'C:\\Users\\x' })).toBe(
      path.win32.join('C:\\Users\\x', 'AppData', 'Roaming', 'peritumai-seatbelt'),
    );
    expect(userConfigDir({ platform: 'linux', env: {}, home: '/home/x' })).toBe(
      '/home/x/.config/peritumai-seatbelt',
    );
  });
});

describe('findProjectRoot', () => {
  it('calls git rev-parse with a 300ms timeout and no shell', () => {
    const execFile = vi.fn(() => 'C:\\repo\n');
    expect(findProjectRoot('C:\\work', { execFile })).toBe(path.normalize('C:\\repo'));
    expect(GIT_ROOT_TIMEOUT_MS).toBe(300);
    expect(execFile).toHaveBeenCalledWith(
      'git',
      ['rev-parse', '--show-toplevel'],
      expect.objectContaining({ cwd: 'C:\\work', timeout: 300, shell: false }),
    );
  });

  it('falls back to cwd when git fails', () => {
    const execFile = vi.fn(() => {
      throw new Error('timeout');
    });
    expect(findProjectRoot('C:\\work', { execFile })).toBe(path.resolve('C:\\work'));
  });

  it('uses the git top-level of a real repository and cwd otherwise', () => {
    const repo = mkdtempSync(path.join(tmpdir(), 'seatbelt-git-'));
    temps.push(repo);
    execFileSync('git', ['init'], { cwd: repo, stdio: 'ignore', windowsHide: true });
    const sub = path.join(repo, 'sub');
    mkdirSync(sub);
    let found = findProjectRoot(sub);
    // Git shares the machine with the rest of the suite. The 300 ms budget can miss once.
    for (let attempt = 0; attempt < 2 && path.resolve(found) !== path.resolve(repo); attempt += 1) {
      found = findProjectRoot(sub);
    }
    expect(path.resolve(found)).toBe(path.resolve(repo));

    const plain = mkdtempSync(path.join(tmpdir(), 'seatbelt-plain-'));
    temps.push(plain);
    expect(path.resolve(findProjectRoot(plain))).toBe(path.resolve(plain));
  });
});
