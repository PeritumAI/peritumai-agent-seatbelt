import { programFamily } from '../shellparse.js';
import { classify, isProtected, locateContext, tempPath, toAbsolute } from './locate.js';
import { commandPaths, stringList, type Cmd, type Matcher, type RuleCtx } from './types.js';

const HOOKS = ['.git/hooks/**', '.git/config'];
const PROTECTED = ['.blackbox/**', '.seatbelt/**', '.claude/settings.json', '.claude/settings.local.json', '.cursor/hooks.json'];

function hookPath(raw: string, ctx: RuleCtx, globs: string[]): boolean {
  const located = locateContext(ctx.cwd, ctx.projectRoot, ctx.home);
  const absolute = toAbsolute(raw, located).replace(/\\/g, '/');
  const forms = [raw.replace(/\\/g, '/'), absolute];
  return forms.some((form) =>
    globs.some((glob) => {
      if (glob.endsWith('/**')) {
        const root = glob.slice(0, -3);
        return form === root || form.startsWith(`${root}/`) || form.includes(`/${root}/`) || form.endsWith(`/${root}`);
      }
      return form === glob || form.endsWith(`/${glob}`);
    }),
  );
}

function lastFile(cmd: Cmd): string | undefined {
  const paths = commandPaths(cmd).filter((arg) => !/^(?:0)?777$/.test(arg) && !/^\d+$/.test(arg));
  return paths[paths.length - 1];
}

export const overwriteRule: Matcher = {
  id: 'SB-OVERWRITE',
  match(subject, ctx) {
    const targets: string[] = [];
    const located = locateContext(ctx.cwd, ctx.projectRoot, ctx.home);
    for (const cmd of subject.commands) {
      for (const redirect of cmd.redirects) {
        if (!redirect.op.includes('>') || redirect.op.includes('>>') || !redirect.target) continue;
        const absolute = toAbsolute(redirect.target, located);
        if (ctx.fileExists(absolute)) targets.push(absolute);
      }
      if (cmd.program === 'sed' && cmd.args.some((arg) => arg === '-i' || arg.startsWith('-i') || arg === '--in-place' || arg.startsWith('--in-place'))) {
        const file = lastFile(cmd);
        if (file) targets.push(toAbsolute(file, located));
      }
      if (cmd.program === 'truncate') {
        const file = lastFile(cmd);
        if (file) targets.push(toAbsolute(file, located));
      }
      const family = programFamily(cmd.program);
      if (family === 'move' || family === 'copy' || family === 'write') {
        const file = lastFile(cmd);
        if (file) {
          const absolute = toAbsolute(file, located);
          if (ctx.fileExists(absolute)) targets.push(absolute);
        }
      }
    }
    return targets.length > 0 ? { targets } : null;
  },
};

export const gitHooks: Matcher = {
  id: 'SB-GIT-HOOKS',
  match(subject, ctx, params) {
    const globs = stringList(params, 'paths', HOOKS);
    if (subject.kind === 'write' && subject.filePath && hookPath(subject.filePath, ctx, globs)) {
      return { targets: [subject.filePath] };
    }
    const targets: string[] = [];
    for (const cmd of subject.commands) {
      for (const item of [...commandPaths(cmd), ...cmd.redirects.map((redirect) => redirect.target)]) {
        if (item && hookPath(item, ctx, globs)) targets.push(item);
      }
    }
    return targets.length > 0 ? { targets } : null;
  },
};

export const writeOutside: Matcher = {
  id: 'SB-WRITE-OUTSIDE',
  match(subject, ctx) {
    if (subject.kind !== 'write' || !subject.filePath) return null;
    const located = locateContext(ctx.cwd, ctx.projectRoot, ctx.home);
    const place = classify(subject.filePath, located, []).place;
    if (place !== 'outside' && place !== 'root') return null;
    const absolute = toAbsolute(subject.filePath, located);
    if (tempPath(absolute)) return null;
    return { targets: [absolute] };
  },
};

export const writeSnapshot: Matcher = {
  id: 'SB-WRITE-SNAPSHOT',
  match(subject, ctx, params) {
    if (subject.kind !== 'write' || !subject.filePath) return null;
    const located = locateContext(ctx.cwd, ctx.projectRoot, ctx.home);
    const place = classify(subject.filePath, located, []).place;
    if (place !== 'inside') return null;
    const globs = stringList(params, 'protectedPaths', PROTECTED);
    if (isProtected(subject.filePath, located, globs)) return null;
    if (hookPath(subject.filePath, ctx, HOOKS)) return null;
    const absolute = toAbsolute(subject.filePath, located);
    const editing = subject.editKind === 'edit' || subject.editKind === 'multiedit';
    if (!editing && !ctx.fileExists(absolute)) return null;
    return { targets: [absolute] };
  },
};

export const writeMatchers: Matcher[] = [overwriteRule, gitHooks, writeOutside, writeSnapshot];
