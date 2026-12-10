import { programFamily } from '../shellparse.js';
import { classify, locateContext } from './locate.js';
import { commandPaths, stringList, type Cmd, type Matcher } from './types.js';

const SKIP_FALLBACK = ['node_modules', '.venv', 'venv', '__pycache__', 'dist', '.next', '.turbo', 'target', '.cache', 'coverage'];

function recursive(cmd: Cmd): boolean {
  if (cmd.program === 'rd' || cmd.program === 'rmdir' || cmd.program === 'del' || cmd.program === 'erase') {
    return cmd.args.some((arg) => /^\/s$/i.test(arg));
  }
  if (cmd.program === 'remove-item' || cmd.program === 'ri') {
    return cmd.args.some((arg) => /^-recurse$/i.test(arg) || arg === '-r');
  }
  return cmd.args.some((arg) => arg === '--recursive' || /^-[a-zA-Z]*[rR][a-zA-Z]*$/.test(arg));
}

function deleteCmd(cmd: Cmd): boolean {
  return programFamily(cmd.program) === 'delete';
}

function findDelete(cmd: Cmd): boolean {
  if (cmd.prefixes.includes('xargs') && deleteCmd(cmd)) return true;
  if (cmd.program !== 'find') return false;
  if (cmd.args.includes('-delete')) return true;
  for (let i = 0; i < cmd.args.length; i += 1) {
    const arg = cmd.args[i];
    if ((arg === '-exec' || arg === '-execdir') && programFamily(cmd.args[i + 1] ?? '') === 'delete') return true;
  }
  return false;
}

export const findDeleteMatcher: Matcher = {
  id: 'SB-FIND-DELETE',
  match(subject) {
    for (const cmd of subject.commands) {
      if (findDelete(cmd)) return { targets: [cmd.raw || cmd.text] };
    }
    return null;
  },
};

function places(cmd: Cmd, ctx: Parameters<Matcher['match']>[1], skip: string[]) {
  const located = locateContext(ctx.cwd, ctx.projectRoot, ctx.home);
  return commandPaths(cmd)
    .filter((arg) => programFamily(cmd.program) === 'delete' || !arg.startsWith('-'))
    .map((arg) => classify(arg, located, skip));
}

export const deleteRoot: Matcher = {
  id: 'SB-RM-ROOT',
  match(subject, ctx) {
    const targets: string[] = [];
    for (const cmd of subject.commands) {
      if (!deleteCmd(cmd) || !recursive(cmd)) continue;
      for (const item of places(cmd, ctx, [])) {
        if (item.place === 'root') targets.push(item.absolute);
      }
    }
    return targets.length > 0 ? { targets } : null;
  },
};

export const deleteOutside: Matcher = {
  id: 'SB-RM-OUTSIDE',
  match(subject, ctx) {
    const targets: string[] = [];
    for (const cmd of subject.commands) {
      if (!deleteCmd(cmd)) continue;
      for (const item of places(cmd, ctx, [])) {
        if (item.place === 'outside') targets.push(item.absolute);
      }
    }
    return targets.length > 0 ? { targets } : null;
  },
};

export const deleteInside: Matcher = {
  id: 'SB-RM-INSIDE',
  match(subject, ctx, params) {
    const skip = stringList(params, 'snapshotSkipDirs', SKIP_FALLBACK);
    const targets: string[] = [];
    for (const cmd of subject.commands) {
      if (!deleteCmd(cmd)) continue;
      const items = places(cmd, ctx, skip);
      if (items.some((item) => item.place === 'root' || item.place === 'outside')) continue;
      const kept = items.filter((item) => item.place === 'inside');
      if (items.length > 0 && kept.length === 0) continue;
      targets.push(...kept.map((item) => item.absolute));
    }
    return targets.length > 0 ? { targets } : null;
  },
};

export const deleteMatchers: Matcher[] = [deleteRoot, deleteOutside, deleteInside, findDeleteMatcher];
