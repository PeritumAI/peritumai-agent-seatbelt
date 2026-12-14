import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import {
  currentBranch,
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

  it('treats macOS /var and /private/var as the same project', () => {
    const realpath = (file: string): string => {
      const norm = path.posix.normalize(file);
      if (norm.endsWith('/..somefolder') || norm.endsWith('/my file.txt')) throw new Error('ENOENT');
      if (norm === '/var' || norm.startsWith('/var/')) return `/private${norm}`;
      if (norm === '/' || norm.startsWith('/private/')) return norm;
      throw new Error(`ENOENT ${norm}`);
    };
    expect(
      isInside('/private/var/folders/ab/seatbelt-claude-1', '/var/folders/ab/seatbelt-claude-1/..somefolder', {
        realpath,
      }),
    ).toBe(true);
    expect(
      isInside('/private/var/folders/ab/seatbelt-cursor-1', '/var/folders/ab/seatbelt-cursor-1/my file.txt', {
        realpath,
      }),
    ).toBe(true);
  });

  it('keeps the lexical answer when realpath fails', () => {
    const realpath = (): string => {
      throw new Error('EACCES');
    };
    expect(isInside('/private/var/proj', '/var/proj/file', { realpath })).toBe(false);
    expect(isInside('/proj', '/proj/src', { realpath })).toBe(true);
  });

  it('does not resolve Windows-style paths', () => {
    let calls = 0;
    const realpath = (): string => {
      calls += 1;
      return '/repo';
    };
    expect(isInside('C:\\repo', 'C:\\repo\\src', { realpath })).toBe(true);
    expect(isInside('C:\\repo', 'C:\\repo2', { realpath })).toBe(false);
    expect(isInside('\\\\server\\share', '\\\\server\\share\\a', { realpath })).toBe(true);
    expect(calls).toBe(0);
  });

  it('counts a symlink that points outside as outside, and a missing inside file as inside', () => {
    const realpath = (file: string): string => {
      const norm = path.posix.normalize(file);
      if (norm === '/proj/link') return '/tmp/elsewhere';
      if (norm === '/proj' || norm === '/proj/src') return norm;
      throw new Error('ENOENT');
    };
    expect(isInside('/proj', '/proj/link/x', { realpath })).toBe(false);
    expect(isInside('/proj', '/proj/src/new.ts', { realpath })).toBe(true);
  });

  it('follows the target symlink, not only the project root', () => {
    const realpath = (file: string): string => {
      const norm = path.posix.normalize(file);
      if (norm === '/var/folders/proj/link/x') throw new Error('ENOENT');
      if (norm === '/var/folders/proj/link') return '/tmp/elsewhere';
      if (norm === '/var' || norm.startsWith('/var/')) return `/private${norm}`;
      if (norm === '/' || norm.startsWith('/private/')) return norm;
      throw new Error('ENOENT');
    };
    expect(isInside('/private/var/folders/proj', '/var/folders/proj/link/x', { realpath })).toBe(false);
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

function writeGit(dir: string, head: string): void {
  mkdirSync(path.join(dir, '.git'));
  writeFileSync(path.join(dir, '.git', 'HEAD'), head);
}

describe('findProjectRoot and currentBranch', () => {
  it('reads a hand-built .git directory and does not start git', () => {
    const source = readFileSync(fileURLToPath(new URL('../../src/engine/paths.ts', import.meta.url)), 'utf8');
    expect(source).not.toContain('execFile');
    expect(source).not.toContain('child_process');
    const repo = mkdtempSync(path.join(tmpdir(), 'seatbelt-git-'));
    temps.push(repo);
    writeGit(repo, 'ref: refs/heads/main\n');
    const sub = path.join(repo, 'sub');
    mkdirSync(sub);
    expect(path.resolve(findProjectRoot(sub))).toBe(path.resolve(repo));
    expect(currentBranch(sub)).toBe('main');
  });

  it('follows a worktree .git file', () => {
    const repo = mkdtempSync(path.join(tmpdir(), 'seatbelt-wt-'));
    temps.push(repo);
    const gitdir = path.join(repo, 'gitdir');
    mkdirSync(gitdir);
    writeFileSync(path.join(gitdir, 'HEAD'), 'ref: refs/heads/feature/x\n');
    const wt = path.join(repo, 'wt');
    mkdirSync(wt);
    const pointer = path.relative(wt, gitdir).split(path.sep).join('/');
    writeFileSync(path.join(wt, '.git'), `gitdir: ${pointer}\n`);
    const nested = path.join(wt, 'src');
    mkdirSync(nested);
    expect(path.resolve(findProjectRoot(nested))).toBe(path.resolve(wt));
    expect(currentBranch(nested)).toBe('feature/x');
  });

  it('treats a detached HEAD as an unknown branch', () => {
    const repo = mkdtempSync(path.join(tmpdir(), 'seatbelt-detach-'));
    temps.push(repo);
    writeGit(repo, '0123456789abcdef0123456789abcdef01234567\n');
    expect(path.resolve(findProjectRoot(repo))).toBe(path.resolve(repo));
    expect(currentBranch(repo)).toBeUndefined();
  });

  it('uses cwd when there is no .git entry', () => {
    const plain = mkdtempSync(path.join(tmpdir(), 'seatbelt-plain-'));
    temps.push(plain);
    expect(path.resolve(findProjectRoot(plain))).toBe(path.resolve(plain));
    expect(currentBranch(plain)).toBeUndefined();
  });

  it('uses an injected lookup when git files are unreadable', () => {
    const fs = {
      exists: () => true,
      isDirectory: () => true,
      readFile: () => {
        throw new Error('unreadable');
      },
    };
    expect(path.resolve(findProjectRoot('C:\\work', { fs }))).toBe(path.resolve('C:\\work'));
    expect(currentBranch('C:\\work', { fs })).toBeUndefined();
  });
});
