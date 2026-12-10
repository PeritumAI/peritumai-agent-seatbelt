import { existsSync, readFileSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** File reads used to find a repository. Tests pass a fake. No git process. */
export interface GitLookup {
  exists(file: string): boolean;
  isDirectory(file: string): boolean;
  readFile(file: string): string;
}

export interface ExpandOptions {
  home?: string;
  env?: NodeJS.ProcessEnv;
  /** When false, a leading ~ is left alone (quoted paths). Default true. */
  tilde?: boolean;
}

function isWindowsPath(p: string): boolean {
  return p.startsWith('\\\\') || p.startsWith('//') || /^[A-Za-z]:[\\/]/.test(p) || p.includes('\\');
}

function envValue(env: NodeJS.ProcessEnv, name: string): string | undefined {
  const direct = env[name];
  if (direct) return direct;
  const found = Object.keys(env).find((key) => key.toLowerCase() === name.toLowerCase());
  const value = found ? env[found] : undefined;
  return value ? value : undefined;
}

function tidyPath(p: string): string {
  if ((/^[A-Za-z]:/.test(p) && p.includes('/')) || (p.includes('\\') && p.includes('/'))) {
    return path.win32.normalize(p);
  }
  return p;
}

/** Expand ~, $HOME, ${HOME}, %USERPROFILE% and $env:USERPROFILE. Other variables stay. */
export function expandUserPath(input: string, opts: ExpandOptions = {}): string {
  const env = opts.env ?? process.env;
  const home = opts.home ?? os.homedir();
  const homeEnv = envValue(env, 'HOME') ?? home;
  const profile = envValue(env, 'USERPROFILE') ?? home;
  let text = input;
  if (opts.tilde !== false && (text === '~' || text.startsWith('~/') || text.startsWith('~\\'))) {
    const rest = text.slice(1).replace(/^[/\\]+/, '');
    const win = isWindowsPath(home) || text.startsWith('~\\');
    const lib = win ? path.win32 : path.posix;
    text = rest === '' ? home : lib.join(home, rest);
  }
  text = text.replace(/\$\{HOME\}/g, homeEnv);
  text = text.replace(/\$HOME\b/g, homeEnv);
  text = text.replace(/\$env:USERPROFILE\b/gi, profile);
  text = text.replace(/%USERPROFILE%/gi, profile);
  return tidyPath(text);
}

function normalizeComparable(p: string, win: boolean): string {
  const lib = win ? path.win32 : path.posix;
  let normalized = lib.normalize(p);
  if (win) {
    normalized = normalized.replace(/\//g, '\\');
    normalized = normalized.replace(/^([a-z]):/, (_, letter: string) => `${letter.toUpperCase()}:`);
  }
  return normalized;
}

function absoluteOn(p: string, win: boolean): boolean {
  return (win ? path.win32 : path.posix).isAbsolute(p);
}

/**
 * True when `target` is `root` or a path inside it.
 * Uses path.relative so `/repo2` is not inside `/repo`.
 * Relative targets are resolved against `root`.
 */
export function isInside(root: string, target: string): boolean {
  const rootWin = isWindowsPath(root);
  const lib = rootWin ? path.win32 : path.posix;
  const rootN = normalizeComparable(root, rootWin);
  const targetWin = isWindowsPath(target);
  const targetAbs = path.win32.isAbsolute(target) || path.posix.isAbsolute(target);
  if (targetWin !== rootWin && targetAbs) return false;
  const targetN = absoluteOn(target, rootWin)
    ? normalizeComparable(target, rootWin)
    : normalizeComparable(lib.join(rootN, target), rootWin);
  const rel = lib.relative(rootN, targetN);
  if (rel === '') return true;
  const first = rel.split(rootWin ? '\\' : '/')[0];
  if (first === '..' || lib.isAbsolute(rel)) return false;
  return true;
}

export function seatbeltDir(projectRoot: string): string {
  return path.join(projectRoot, '.seatbelt');
}

export function projectConfigPath(projectRoot: string): string {
  return path.join(seatbeltDir(projectRoot), 'config.json');
}

export function userConfigDir(opts?: {
  platform?: NodeJS.Platform;
  env?: NodeJS.ProcessEnv;
  home?: string;
}): string {
  const platform = opts?.platform ?? process.platform;
  const env = opts?.env ?? process.env;
  const home = opts?.home ?? os.homedir();
  if (platform === 'win32') {
    const base = env.APPDATA ? env.APPDATA : path.win32.join(home, 'AppData', 'Roaming');
    return path.win32.join(base, 'peritumai-seatbelt');
  }
  return path.posix.join(home, '.config', 'peritumai-seatbelt');
}

export function userConfigPath(dir = userConfigDir()): string {
  return path.join(dir, 'config.json');
}

function realGitFs(): GitLookup {
  return {
    exists(file: string): boolean {
      try {
        return existsSync(file);
      } catch {
        return false;
      }
    },
    isDirectory(file: string): boolean {
      try {
        return statSync(file).isDirectory();
      } catch {
        return false;
      }
    },
    readFile(file: string): string {
      return readFileSync(file, 'utf8');
    },
  };
}

function gitFs(deps?: { fs?: GitLookup }): GitLookup {
  return deps?.fs ?? realGitFs();
}

/** First directory at or above `cwd` with a `.git` file or directory, otherwise `cwd`. */
export function findProjectRoot(cwd: string, deps?: { fs?: GitLookup }): string {
  const fs = gitFs(deps);
  let dir = path.resolve(cwd);
  const seen = new Set<string>();
  while (!seen.has(dir)) {
    seen.add(dir);
    try {
      if (fs.exists(path.join(dir, '.git'))) return dir;
    } catch {
      // Keep walking. A single unreadable directory is not a repository.
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return path.resolve(cwd);
}

function branchFromHead(text: string): string | undefined {
  const line = text.split(/\r?\n/, 1)[0]?.trim() ?? '';
  const match = /^ref:\s*refs\/heads\/(\S+)$/.exec(line);
  return match?.[1];
}

/** Follow `gitdir:` in a worktree or submodule `.git` file. */
function gitDirOf(gitPath: string, fs: GitLookup): string | undefined {
  if (fs.isDirectory(gitPath)) return gitPath;
  const text = fs.readFile(gitPath);
  const line = text
    .split(/\r?\n/)
    .map((item) => item.trim())
    .find((item) => item.toLowerCase().startsWith('gitdir:'));
  if (!line) return undefined;
  const target = line.slice('gitdir:'.length).trim();
  if (!target) return undefined;
  return path.normalize(path.isAbsolute(target) ? target : path.resolve(path.dirname(gitPath), target));
}

/**
 * Current branch from `.git/HEAD`, or undefined when this is not a repository,
 * HEAD is detached, or the git files cannot be read. Does not start git.
 */
export function currentBranch(cwd: string, deps?: { fs?: GitLookup }): string | undefined {
  const fs = gitFs(deps);
  try {
    const root = findProjectRoot(cwd, { fs });
    const gitPath = path.join(root, '.git');
    if (!fs.exists(gitPath)) return undefined;
    const gitDir = gitDirOf(gitPath, fs);
    if (!gitDir) return undefined;
    return branchFromHead(fs.readFile(path.join(gitDir, 'HEAD')));
  } catch {
    return undefined;
  }
}
