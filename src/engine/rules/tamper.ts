import { programFamily } from '../shellparse.js';
import { isProtected, locateContext } from './locate.js';
import { commandPaths, stringList, type Cmd, type Matcher, type RuleCtx } from './types.js';

const PROTECTED = ['.blackbox/**', '.seatbelt/**', '.claude/settings.json', '.claude/settings.local.json', '.cursor/hooks.json'];

function protectedHits(paths: string[], ctx: RuleCtx, globs: string[]): string[] {
  const located = locateContext(ctx.cwd, ctx.projectRoot, ctx.home);
  return paths.filter((item) => isProtected(item, located, globs));
}

function gitPaths(cmd: Cmd): string[] {
  if (cmd.program !== 'git') return [];
  const sub = (cmd.args.find((arg) => !arg.startsWith('-')) ?? '').toLowerCase();
  if (sub !== 'checkout' && sub !== 'rm' && sub !== 'restore') return [];
  const marker = cmd.args.indexOf('--');
  const rest = marker >= 0 ? cmd.args.slice(marker + 1) : cmd.args.filter((arg) => !arg.startsWith('-') && arg !== sub);
  return rest;
}

function touched(cmd: Cmd): string[] {
  const family = programFamily(cmd.program);
  const paths: string[] = [];
  if (family === 'delete' || family === 'move' || family === 'copy' || family === 'write') paths.push(...commandPaths(cmd));
  if (cmd.program === 'chmod' || cmd.program === 'chown' || cmd.program === 'icacls') paths.push(...commandPaths(cmd));
  if (cmd.program === 'sed' && cmd.args.some((arg) => arg === '-i' || arg.startsWith('-i') || arg === '--in-place')) {
    const files = cmd.args.filter((arg) => !arg.startsWith('-'));
    const file = files[files.length - 1];
    if (file) paths.push(file);
  }
  paths.push(...gitPaths(cmd));
  for (const redirect of cmd.redirects) {
    if (redirect.op.includes('>') && redirect.target) paths.push(redirect.target);
  }
  return paths;
}

function uninstall(cmd: Cmd): boolean {
  const args = cmd.args.map((arg) => arg.toLowerCase());
  if ((cmd.program === 'seatbelt' || cmd.program === 'pai-seatbelt' || cmd.program === 'blackbox') && args.includes('uninstall')) {
    return true;
  }
  const raw = `${cmd.raw} ${cmd.text}`.toLowerCase();
  return ['npx', 'npm', 'pnpm', 'yarn', 'bunx', 'node'].includes(cmd.program) && raw.includes('uninstall') && /(seatbelt|blackbox)/.test(raw);
}

export const tamperShell: Matcher = {
  id: 'SB-TAMPER-SHELL',
  match(subject, ctx, params) {
    const globs = stringList(params, 'protectedPaths', PROTECTED);
    const targets: string[] = [];
    for (const cmd of subject.commands) {
      if (uninstall(cmd)) targets.push(cmd.text);
      targets.push(...protectedHits(touched(cmd), ctx, globs));
    }
    return targets.length > 0 ? { targets } : null;
  },
};

export const tamperFile: Matcher = {
  id: 'SB-TAMPER-FILE',
  match(subject, ctx, params) {
    if (subject.kind !== 'write' || !subject.filePath) return null;
    const globs = stringList(params, 'protectedPaths', PROTECTED);
    const hits = protectedHits([subject.filePath], ctx, globs);
    return hits.length > 0 ? { targets: hits } : null;
  },
};

export const tamperMatchers: Matcher[] = [tamperShell, tamperFile];
