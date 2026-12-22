import type { ShellKind } from './shelltoken.js';
import { afterAssignments, innerCommand, isKeyword, wrapperName } from './shellwrap.js';

const FAMILIES: Record<string, 'delete' | 'move' | 'copy' | 'write'> = {
  rm: 'delete',
  ri: 'delete',
  del: 'delete',
  erase: 'delete',
  rd: 'delete',
  rmdir: 'delete',
  'remove-item': 'delete',
  mv: 'move',
  move: 'move',
  ren: 'move',
  'move-item': 'move',
  cp: 'copy',
  copy: 'copy',
  'copy-item': 'copy',
  'set-content': 'write',
  'out-file': 'write',
};

const POSIX_SHELLS = new Set(['bash', 'sh', 'zsh', 'dash', 'ksh', 'mksh', 'ash', 'fish']);

export type ProgramFamily = 'delete' | 'move' | 'copy' | 'write';

export function normalizeProgram(program: string): string {
  const base = program.split(/[/\\]/).pop() ?? program;
  return base.replace(/\.exe$/i, '').toLowerCase();
}

export function programFamily(program: string): ProgramFamily | undefined {
  return FAMILIES[normalizeProgram(program)];
}

export interface Unwrapped {
  program: string;
  args: string[];
  prefixes: string[];
}

/**
 * Strip what stands in front of a command: `NAME=value`, shell keywords and wrapper programs.
 * Only wrapper programs are reported in `prefixes`.
 */
export function unwrap(words: string[]): Unwrapped | undefined {
  if (words.length === 0) return undefined;
  let rest = words;
  let grouped = false;
  const prefixes: string[] = [];
  for (;;) {
    const at = afterAssignments(rest);
    if (at > 0 && at < rest.length) rest = rest.slice(at);
    const word = rest[0] ?? '';
    if (isKeyword(word) && rest.length > 1) {
      grouped ||= word === '{';
      rest = rest.slice(1);
      continue;
    }
    // cmd: `@del` runs `del` without echoing it.
    const name = wrapperName(normalizeProgram(word.replace(/^@(?=\w)/, '')));
    const inner = innerCommand(name, rest.slice(1));
    if (!inner) {
      const args = rest.slice(1);
      if (grouped && args.at(-1) === '}') args.pop();
      return { program: name, args, prefixes };
    }
    prefixes.push(name);
    rest = [inner.program, ...inner.args];
  }
}

function scriptAfter(args: string[], names: Set<string>): string | undefined {
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i] ?? '';
    if (!names.has(arg.toLowerCase())) continue;
    const rest = args.slice(i + 1);
    if (rest.length === 0) return undefined;
    return rest.length === 1 ? rest[0] : rest.join(' ');
  }
  return undefined;
}

export function nestedScript(program: string, args: string[]): { script: string; shell: ShellKind } | undefined {
  const name = normalizeProgram(program);
  if (POSIX_SHELLS.has(name)) {
    for (let i = 0; i < args.length; i += 1) {
      const arg = args[i] ?? '';
      if (arg === '-c' || /^-[a-zA-Z]*c[a-zA-Z]*$/.test(arg)) {
        const script = args[i + 1];
        return script === undefined ? undefined : { script, shell: 'posix' };
      }
    }
    return undefined;
  }
  if (name === 'pwsh' || name === 'powershell') {
    const script = scriptAfter(args, new Set(['-command', '-c', '/command', '/c']));
    return script === undefined ? undefined : { script, shell: 'powershell' };
  }
  if (name === 'cmd') {
    const script = scriptAfter(args, new Set(['/c', '-c']));
    return script === undefined ? undefined : { script, shell: 'cmd' };
  }
  return undefined;
}
