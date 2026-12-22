import os from 'node:os';
import path from 'node:path';
import { expandUserPath, isInside } from '../paths.js';

export interface LocateCtx {
  cwd: string;
  projectRoot: string;
  home: string;
}

export type Place = 'root' | 'outside' | 'inside' | 'skip';

export interface Located {
  raw: string;
  absolute: string;
  place: Place;
}

export function locateContext(cwd: string, projectRoot: string, home = os.homedir()): LocateCtx {
  return { cwd, projectRoot, home };
}

function winAbs(p: string): boolean {
  return /^[A-Za-z]:[\\/]/.test(p) || p.startsWith('\\\\');
}

function keyOf(p: string): string {
  const win = winAbs(p) || p.includes('\\');
  const lib = win ? path.win32 : path.posix;
  return lib.normalize(p).replace(/[\\/]+$/, '').toLowerCase();
}

export function globMatch(pattern: string, text: string): boolean {
  let body = '^';
  for (const ch of pattern) {
    if (ch === '*') body += '.*';
    else if (ch === '?') body += '.';
    else body += /[.+^${}()|[\]\\]/.test(ch) ? `\\${ch}` : ch;
  }
  return new RegExp(`${body}$`, 'i').test(text);
}

function rootLiteral(p: string): boolean {
  const n = p.replace(/\\/g, '/');
  if (n === '/' || n === '/*' || n === '//' || n === '~' || n === '~/' || n === '~/*') return true;
  const trimmed = n.replace(/\/+$/, '');
  if (/^[A-Za-z]:$/.test(trimmed) || /^[A-Za-z]:\/\*$/.test(n)) return true;
  return /^\/\/[^/]+\/[^/]+$/.test(n);
}

function homePath(p: string, home: string): boolean {
  const key = keyOf(p);
  const root = keyOf(home);
  return key === root || key === `${root}/*`;
}

function globDir(p: string): string | undefined {
  if (!/[*?]/.test(p)) return undefined;
  const n = p.replace(/\\/g, '/');
  if (n === '*' || n === './*') return '.';
  if (n === '/*' || /^[A-Za-z]:\/\*$/.test(n)) return n;
  const slash = n.lastIndexOf('/');
  if (slash < 0) return '.';
  return n.slice(0, slash) || '/';
}

export function toAbsolute(raw: string, ctx: LocateCtx): string {
  const expanded = expandUserPath(raw);
  if (winAbs(expanded)) return path.win32.normalize(expanded);
  const text = expanded.replace(/\\/g, '/');
  const rootWin = winAbs(ctx.projectRoot);
  if ((text.startsWith('/') || text === '/') && !rootWin) return path.posix.normalize(text);
  // WSL shows drive C as /mnt/c.
  const mounted = rootWin && !raw.includes('\\') ? /^\/mnt\/([a-z])(\/.*)?$/i.exec(text) : null;
  if (mounted?.[1]) return path.win32.normalize(`${mounted[1].toUpperCase()}:${mounted[2] ?? '/'}`);
  const lib = rootWin ? path.win32 : path.posix;
  const cwd = rootWin ? ctx.projectRoot && winAbs(ctx.cwd) ? ctx.cwd : ctx.cwd : ctx.cwd.replace(/\\/g, '/');
  if (lib.isAbsolute(text)) return lib.normalize(text);
  return lib.normalize(lib.join(cwd, text));
}

function relativePosix(root: string, abs: string): string {
  const win = winAbs(root);
  const lib = win ? path.win32 : path.posix;
  const rootN = lib.normalize(root);
  const absN = win ? path.win32.normalize(abs) : abs;
  return lib.relative(rootN, absN).replace(/\\/g, '/');
}

export function classify(raw: string, ctx: LocateCtx, skip: readonly string[]): Located {
  const expanded = expandUserPath(raw);
  const absolute = toAbsolute(raw, ctx);
  if (
    rootLiteral(raw) ||
    rootLiteral(expanded) ||
    rootLiteral(absolute) ||
    homePath(expanded, ctx.home) ||
    homePath(absolute, ctx.home)
  ) {
    return { raw, absolute, place: 'root' };
  }
  const base = globDir(expanded);
  const probe = base === undefined ? absolute : toAbsolute(base, ctx);
  if (rootLiteral(probe) || homePath(probe, ctx.home)) return { raw, absolute, place: 'root' };
  if (!isInside(ctx.projectRoot, probe)) return { raw, absolute, place: 'outside' };
  const rel = relativePosix(ctx.projectRoot, base === undefined ? absolute : probe);
  const parts = rel.split('/').filter((part) => part !== '' && part !== '.');
  if (skip.some((name) => parts.includes(name))) return { raw, absolute, place: 'skip' };
  return { raw, absolute, place: 'inside' };
}

export function isProtected(raw: string, ctx: LocateCtx, globs: readonly string[]): boolean {
  const absolute = toAbsolute(raw, ctx);
  const forms = new Set<string>([raw, absolute, raw.replace(/\\/g, '/'), absolute.replace(/\\/g, '/')]);
  if (isInside(ctx.projectRoot, absolute) || isInside(ctx.projectRoot, raw)) {
    forms.add(relativePosix(ctx.projectRoot, absolute));
  }
  for (const form of forms) {
    if (matchesProtected(form.replace(/\\/g, '/').replace(/^\.\//, ''), globs)) return true;
  }
  return false;
}

function matchesProtected(text: string, globs: readonly string[]): boolean {
  for (const glob of globs) {
    if (glob.endsWith('/**')) {
      const root = glob.slice(0, -3);
      if (text.split('/').includes(root)) return true;
    } else if (text === glob || text.endsWith(`/${glob}`)) {
      return true;
    }
  }
  return false;
}

export function isSecretPath(raw: string, globs: readonly string[]): boolean {
  const text = raw.replace(/\\/g, '/').replace(/^@/, '').replace(/^\.\//, '');
  const base = text.split('/').pop() ?? text;
  const positives = globs.filter((item) => !item.startsWith('!'));
  const negatives = globs.filter((item) => item.startsWith('!')).map((item) => item.slice(1));
  const candidates = [text, base];
  const hit = positives.some((pattern) => candidates.some((candidate) => pathGlob(pattern, candidate)));
  if (!hit) return false;
  return !negatives.some((pattern) => candidates.some((candidate) => pathGlob(pattern, candidate)));
}

function pathGlob(pattern: string, candidate: string): boolean {
  if (globMatch(pattern, candidate)) return true;
  if (pattern.includes('/')) return candidate.endsWith(`/${pattern}`) || candidate.endsWith(pattern);
  return candidate.endsWith(`/${pattern}`);
}

export function tempPath(abs: string): boolean {
  const temp = os.tmpdir();
  if (isInside(temp, abs)) return true;
  const norm = abs.replace(/\\/g, '/');
  return norm === '/tmp' || norm.startsWith('/tmp/') || norm === '/var/tmp' || norm.startsWith('/var/tmp/');
}
