import { globMatch } from './locate.js';
import { stringList, type Cmd, type Matcher, type RuleCtx } from './types.js';

const BRANCHES = ['main', 'master', 'production', 'prod', 'release/*'];

interface GitCmd {
  sub: string;
  rest: string[];
}

function gitOf(cmd: Cmd): GitCmd | null {
  if (cmd.program !== 'git') return null;
  let index = 0;
  while (index < cmd.args.length) {
    const arg = cmd.args[index] ?? '';
    if (arg === '-C' || arg === '-c' || arg === '--git-dir' || arg === '--work-tree' || arg === '--namespace') {
      index += 2;
      continue;
    }
    if (arg.startsWith('--git-dir=') || arg.startsWith('--work-tree=') || arg.startsWith('--namespace=') || arg.startsWith('-')) {
      index += 1;
      continue;
    }
    return { sub: arg.toLowerCase(), rest: cmd.args.slice(index + 1) };
  }
  return null;
}

function scan(args: string[], takes: Set<string>): { flags: Set<string>; positionals: string[] } {
  const flags = new Set<string>();
  const positionals: string[] = [];
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i] ?? '';
    if (arg === '--') {
      positionals.push(...args.slice(i + 1));
      break;
    }
    if (arg.startsWith('--')) {
      const eq = arg.indexOf('=');
      const name = (eq === -1 ? arg.slice(2) : arg.slice(2, eq)).toLowerCase();
      flags.add(name);
      if (eq === -1 && takes.has(name)) i += 1;
      continue;
    }
    if (arg.startsWith('-') && arg !== '-') {
      for (const ch of arg.slice(1)) flags.add(ch);
      continue;
    }
    positionals.push(arg);
  }
  return { flags, positionals };
}

function refspec(spec: string, branch: string | undefined): { dest: string; force: boolean; del: boolean } {
  let body = spec;
  const force = body.startsWith('+');
  if (force) body = body.slice(1);
  if (body.startsWith(':')) return { dest: body.slice(1).replace(/^refs\/heads\//, ''), force, del: true };
  const colon = body.lastIndexOf(':');
  let dest = (colon >= 0 ? body.slice(colon + 1) : body).replace(/^refs\/heads\//, '');
  if (dest === 'HEAD') dest = branch ?? '';
  return { dest, force, del: false };
}

function protectedName(name: string, patterns: string[]): boolean {
  return patterns.some((pattern) => globMatch(pattern, name));
}

interface ForceHit {
  dest: string;
  protected: boolean;
}

function forcePush(cmd: Cmd, ctx: RuleCtx, patterns: string[]): ForceHit | null {
  const git = gitOf(cmd);
  if (!git || git.sub !== 'push') return null;
  const { flags, positionals } = scan(git.rest, new Set(['repo', 'receive-pack', 'exec', 'push-option']));
  if (flags.has('delete')) return null;
  const specs = positionals[0] && (positionals[0].includes(':') || positionals[0].startsWith('+') || positionals[0].startsWith('refs/'))
    ? positionals
    : positionals.slice(1);
  const forced =
    flags.has('f') ||
    flags.has('force') ||
    flags.has('force-with-lease') ||
    flags.has('mirror') ||
    specs.some((spec) => spec.startsWith('+'));
  if (!forced) return null;
  const parsed = specs.map((spec) => refspec(spec, ctx.branch));
  if (parsed.some((item) => item.del)) return null;
  if (flags.has('mirror') || flags.has('all')) return { dest: ctx.branch || 'all', protected: true };
  const dests = parsed.map((item) => item.dest).filter((dest) => dest.length > 0);
  const dest = dests[dests.length - 1] ?? ctx.branch ?? '';
  if (!dest) return { dest: '', protected: false };
  return { dest, protected: protectedName(dest, patterns) };
}

export const gitForceMain: Matcher = {
  id: 'SB-GIT-FORCE-MAIN',
  match(subject, ctx, params) {
    const patterns = stringList(params, 'protectedBranches', BRANCHES);
    for (const cmd of subject.commands) {
      const hit = forcePush(cmd, ctx, patterns);
      if (hit?.protected) return { targets: [hit.dest], branch: hit.dest };
    }
    return null;
  },
};

export const gitForce: Matcher = {
  id: 'SB-GIT-FORCE',
  match(subject, ctx, params) {
    const patterns = stringList(params, 'protectedBranches', BRANCHES);
    for (const cmd of subject.commands) {
      const hit = forcePush(cmd, ctx, patterns);
      if (hit && !hit.protected) return { targets: hit.dest ? [hit.dest] : [], branch: hit.dest || ctx.branch };
    }
    return null;
  },
};

function checkoutPaths(rest: string[]): string[] | null {
  const marker = rest.indexOf('--');
  if (marker >= 0) return rest.slice(marker + 1);
  if (rest.includes('.') || rest.includes('./')) return rest.filter((arg) => arg === '.' || arg === './' || !arg.startsWith('-'));
  return null;
}

export const gitRewrite: Matcher = {
  id: 'SB-GIT-REWRITE',
  match(subject, ctx) {
    for (const cmd of subject.commands) {
      const git = gitOf(cmd);
      if (!git) continue;
      if (git.sub === 'reset' && git.rest.includes('--hard')) return { gitPatch: true, targets: [ctx.cwd] };
      if (git.sub === 'clean' && git.rest.some((arg) => arg === '--force' || /^-[A-Za-z]*f[A-Za-z]*$/.test(arg))) {
        return { gitPatch: true, targets: [ctx.cwd] };
      }
      if (git.sub === 'stash' && git.rest.some((arg) => arg === 'drop' || arg === 'clear')) {
        return { gitPatch: true, targets: [ctx.cwd] };
      }
      if (git.sub === 'checkout') {
        const paths = checkoutPaths(git.rest);
        if (paths && paths.length > 0) return { gitPatch: true, targets: paths };
      }
      if (git.sub === 'restore') {
        const staged = git.rest.includes('--staged') || git.rest.includes('-S');
        const worktree = git.rest.includes('--worktree') || git.rest.includes('-W') || !staged;
        if (worktree) {
          const paths = git.rest.filter((arg) => !arg.startsWith('-'));
          return { gitPatch: true, targets: paths.length > 0 ? paths : [ctx.cwd] };
        }
      }
    }
    return null;
  },
};

export const gitDeleteRef: Matcher = {
  id: 'SB-GIT-DELETE-REF',
  match(subject) {
    for (const cmd of subject.commands) {
      const git = gitOf(cmd);
      if (!git) continue;
      if (git.sub === 'branch' && git.rest.some((arg) => arg === '-D' || arg === '-d' || arg === '--delete')) return { targets: git.rest.filter((arg) => !arg.startsWith('-')) };
      if (git.sub === 'tag' && git.rest.some((arg) => arg === '-d' || arg === '--delete')) return { targets: git.rest.filter((arg) => !arg.startsWith('-')) };
      if (git.sub === 'filter-branch' || git.sub === 'filter-repo') return { targets: [git.sub] };
      if (git.sub === 'update-ref' && git.rest.some((arg) => arg === '-d' || arg === '--delete')) return { targets: [cmd.text] };
      if (git.sub === 'push') {
        const { flags, positionals } = scan(git.rest, new Set(['repo']));
        const specs = positionals[0]?.includes(':') || positionals[0]?.startsWith(':') ? positionals : positionals.slice(1);
        if (flags.has('delete') || specs.some((spec) => spec.startsWith(':') || spec.startsWith('+:'))) {
          return { targets: [cmd.text] };
        }
      }
    }
    return null;
  },
};

export const gitMatchers: Matcher[] = [gitForceMain, gitForce, gitRewrite, gitDeleteRef];
