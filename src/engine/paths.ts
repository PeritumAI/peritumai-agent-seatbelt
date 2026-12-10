import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';

export const GIT_ROOT_TIMEOUT_MS = 300;

export interface GitExecOptions {
  cwd: string;
  timeout: number;
  encoding: 'utf8';
  windowsHide: boolean;
  shell: false;
  stdio: ['ignore', 'pipe', 'ignore'];
}

export type GitExec = (file: string, args: readonly string[], opts: GitExecOptions) => string;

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

function defaultGit(file: string, args: readonly string[], opts: GitExecOptions): string {
  return execFileSync(file, args, opts);
}

/** Current branch, or undefined when git is missing, detached, slow, or this is not a repository. */
export function currentBranch(cwd: string, deps?: { execFile?: GitExec }): string | undefined {
  const execFile = deps?.execFile ?? defaultGit;
  try {
    const out = execFile('git', ['rev-parse', '--abbrev-ref', 'HEAD'], {
      cwd,
      timeout: GIT_ROOT_TIMEOUT_MS,
      encoding: 'utf8',
      windowsHide: true,
      shell: false,
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    if (!out || out === 'HEAD') return undefined;
    return out;
  } catch {
    return undefined;
  }
}

/** Git top-level of `cwd`, or `cwd` when git is missing, slow, or this is not a repository. */
export function findProjectRoot(cwd: string, deps?: { execFile?: GitExec }): string {
  const execFile = deps?.execFile ?? defaultGit;
  try {
    const out = execFile('git', ['rev-parse', '--show-toplevel'], {
      cwd,
      timeout: GIT_ROOT_TIMEOUT_MS,
      encoding: 'utf8',
      windowsHide: true,
      shell: false,
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    return out ? path.normalize(out) : path.resolve(cwd);
  } catch {
    return path.resolve(cwd);
  }
}
