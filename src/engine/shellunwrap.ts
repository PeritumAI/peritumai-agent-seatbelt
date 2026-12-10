import type { ShellKind } from './shelltoken.js';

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

const PREFIXES = new Set(['sudo', 'env', 'nohup', 'time', 'command', 'builtin', 'nice', 'timeout', 'xargs']);
const SUDO_SHORT = new Set(['u', 'g', 'p', 'C', 'D', 'R', 'T', 'h', 'U']);
const SUDO_LONG = new Set([
  'user', 'group', 'prompt', 'close-from', 'chdir', 'chroot', 'command-timeout', 'host', 'other-user', 'role',
]);
const XARGS_SHORT = new Set(['a', 'E', 'e', 'I', 'i', 'L', 'l', 'n', 'P', 's', 'd']);
const XARGS_LONG = new Set(['arg-file', 'eof', 'replace', 'max-lines', 'max-args', 'max-procs', 'max-chars', 'delimiter']);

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

function afterFlags(
  args: string[],
  takesShort: Set<string>,
  takesLong: Set<string>,
): number {
  let i = 0;
  while (i < args.length) {
    const arg = args[i] ?? '';
    if (arg === '--') return i + 1;
    if (arg.startsWith('--')) {
      const eq = arg.indexOf('=');
      const name = eq === -1 ? arg.slice(2) : arg.slice(2, eq);
      i += takesLong.has(name) && eq === -1 ? 2 : 1;
      continue;
    }
    if (arg.startsWith('-') && arg !== '-') {
      const last = arg.charAt(arg.length - 1);
      i += takesShort.has(last) && arg.length === 2 ? 2 : 1;
      continue;
    }
    break;
  }
  return i;
}

function take(args: string[], index: number): { program: string; args: string[] } | undefined {
  const program = args[index];
  if (program === undefined) return undefined;
  return { program, args: args.slice(index + 1) };
}

function consume(name: string, args: string[]): { program: string; args: string[] } | undefined {
  if (name === 'sudo') return take(args, afterFlags(args, SUDO_SHORT, SUDO_LONG));
  if (name === 'env') {
    let i = 0;
    while (i < args.length) {
      const arg = args[i] ?? '';
      if (arg === '--') {
        i += 1;
        break;
      }
      if (arg === '-u' || arg === '--unset') {
        i += 2;
        continue;
      }
      if (arg.startsWith('--unset=') || (arg.startsWith('-') && !arg.includes('='))) {
        i += 1;
        continue;
      }
      if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(arg)) {
        i += 1;
        continue;
      }
      break;
    }
    return take(args, i);
  }
  if (name === 'xargs') return take(args, afterFlags(args, XARGS_SHORT, XARGS_LONG));
  if (name === 'timeout') {
    let i = afterFlags(args, new Set(['k', 's']), new Set(['kill-after', 'signal']));
    if (!/^(\d+(\.\d+)?)([smhd])?$/.test(args[i] ?? '')) return undefined;
    i += 1;
    return take(args, i);
  }
  if (name === 'nice') {
    let i = 0;
    while (i < args.length) {
      const arg = args[i] ?? '';
      if (arg === '--') {
        i += 1;
        break;
      }
      if (arg === '-n' || arg === '--adjustment') {
        i += 2;
        continue;
      }
      if (arg.startsWith('-')) {
        i += 1;
        continue;
      }
      break;
    }
    return take(args, i);
  }
  if (name === 'command') {
    if (args.includes('-v') || args.includes('-V')) return undefined;
    return take(args, afterFlags(args, new Set(), new Set()));
  }
  if (name === 'builtin') return take(args, args[0] === '--' ? 1 : 0);
  if (name === 'time' || name === 'nohup') return take(args, afterFlags(args, new Set(), new Set()));
  return undefined;
}

export function unwrap(words: string[]): Unwrapped | undefined {
  if (words.length === 0) return undefined;
  let program = words[0] ?? '';
  let args = words.slice(1);
  const prefixes: string[] = [];
  for (;;) {
    const name = normalizeProgram(program);
    if (!PREFIXES.has(name)) break;
    const next = consume(name, args);
    if (!next) break;
    prefixes.push(name);
    program = next.program;
    args = next.args;
  }
  return { program: normalizeProgram(program), args, prefixes };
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
  if (name === 'bash' || name === 'sh' || name === 'zsh' || name === 'dash') {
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
