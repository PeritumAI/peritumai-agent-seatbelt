import { expandUserPath } from './paths.js';

export interface Inner {
  program: string;
  args: string[];
}

interface Runner {
  /** Short options followed by a value in the next word. */
  short?: string;
  /** Long options followed by a value in the next word. */
  long?: string[];
  /** Words between the options and the command, such as a user, a lock file or a CPU mask. */
  skip?: number;
}

/** Programs that run the rest of their arguments as a command. */
const RUNNERS: Record<string, Runner> = {
  sudo: {
    short: 'ugpCDRThU',
    long: ['user', 'group', 'prompt', 'close-from', 'chdir', 'chroot', 'command-timeout', 'host', 'other-user', 'role'],
  },
  xargs: {
    short: 'aEeIiLlnPsd',
    long: ['arg-file', 'eof', 'replace', 'max-lines', 'max-args', 'max-procs', 'max-chars', 'delimiter'],
  },
  time: { short: 'fo', long: ['format', 'output'] },
  nohup: {},
  builtin: {},
  exec: { short: 'a' },
  setsid: {},
  unshare: {},
  coproc: {},
  ionice: { short: 'cnpPu', long: ['class', 'classdata', 'pid'] },
  stdbuf: { short: 'ioe', long: ['input', 'output', 'error'] },
  busybox: {},
  toybox: {},
  winpty: {},
  chronic: {},
  unbuffer: {},
  fakeroot: {},
  caffeinate: { short: 'tw' },
  gsudo: { short: 'u', long: ['user'] },
  pkexec: { long: ['user'] },
  chroot: { skip: 1 },
  gosu: { skip: 1 },
  'su-exec': { skip: 1 },
  taskset: { skip: 1 },
  chrt: { skip: 1 },
  strace: { short: 'eopsuEaPSXIbOU' },
  ltrace: { short: 'eopsualnDFx' },
  call: {},
};

/** GNU tools carry a g in front when Homebrew installs them. */
const ALIASES: Record<string, string> = { gtimeout: 'timeout', gnice: 'nice', genv: 'env', gxargs: 'xargs', gstdbuf: 'stdbuf' };

/** Words the shell reads before a command. They are not programs. */
const KEYWORDS = new Set(['!', '{', 'if', 'elif', 'then', 'else', 'while', 'until', 'do']);

const ASSIGNMENT = /^[A-Za-z_][A-Za-z0-9_]*(?:\[[^\]]*\])?\+?=/;

const WSL_VALUE = new Set(['-d', '--distribution', '--distribution-id', '-u', '--user', '--cd', '--shell-type']);
/** These manage WSL itself, so no Linux command follows. */
const WSL_MANAGE = new Set([
  '-l', '--list', '-t', '--terminate', '-s', '--set-default', '-v', '--version', '--set-version', '--set-default-version',
  '--install', '--uninstall', '--unregister', '--export', '--import', '--import-in-place', '--mount', '--unmount',
  '--shutdown', '--status', '--update', '--manage', '--help',
]);

export function wrapperName(name: string): string {
  return ALIASES[name] ?? name;
}

export function isKeyword(word: string): boolean {
  return KEYWORDS.has(word);
}

/** Index of the first word that is not `NAME=value`. */
export function afterAssignments(words: string[]): number {
  let i = 0;
  while (i < words.length && ASSIGNMENT.test(words[i] ?? '')) i += 1;
  return i;
}

function afterFlags(args: string[], short = '', long: string[] = []): number {
  let i = 0;
  while (i < args.length) {
    const arg = args[i] ?? '';
    if (arg === '--') return i + 1;
    if (arg.startsWith('--')) i += long.includes(arg.slice(2)) ? 2 : 1;
    else if (arg.startsWith('-') && arg !== '-') i += arg.length === 2 && short.includes(arg.charAt(1)) ? 2 : 1;
    else break;
  }
  return i;
}

function take(args: string[], index: number): Inner | undefined {
  const program = args[index];
  return program === undefined ? undefined : { program, args: args.slice(index + 1) };
}

function script(text: string | undefined): Inner | undefined {
  return text === undefined ? undefined : { program: 'sh', args: ['-c', text] };
}

/** One word for the second shell. A word such as `&&` or `ls;` still works as an operator there. */
function reword(word: string): string {
  if (/[;&|]/.test(word) && !/[\s'"]/.test(word)) return word;
  return `'${word.replaceAll("'", "'\\''")}'`;
}

/** For wrappers that hand their words to another shell: `wsl "a && b"`, `wsl a "&&" b`, `watch "a b"`. */
function throughShell(inner: Inner | undefined): Inner | undefined {
  if (!inner) return undefined;
  const whole = /\s/.test(inner.program);
  if (!whole && ![inner.program, ...inner.args].some((word) => reword(word) === word)) return inner;
  return script([whole ? inner.program : reword(inner.program), ...inner.args.map(reword)].join(' '));
}

function wsl(args: string[]): Inner | undefined {
  let i = args[0] === '~' || args[0] === expandUserPath('~') ? 1 : 0;
  while (i < args.length) {
    const arg = args[i] ?? '';
    if (WSL_MANAGE.has(arg)) return undefined;
    if (arg === '-e' || arg === '--exec') return take(args, i + 1);
    if (arg === '--') return throughShell(take(args, i + 1));
    if (!arg.startsWith('-')) break;
    i += WSL_VALUE.has(arg) ? 2 : 1;
  }
  return throughShell(take(args, i));
}

function env(args: string[]): Inner | undefined {
  let i = 0;
  while (i < args.length) {
    const arg = args[i] ?? '';
    if (arg === '--') {
      i += 1;
      break;
    }
    const split = /^(?:-[A-Za-z0]*S|--split-string=)([\s\S]*)$/.exec(arg);
    if (split || arg === '--split-string') {
      const own = split?.[1] ? [split[1]] : [];
      return script([...own, ...args.slice(i + 1).map((word, at) => (own.length === 0 && at === 0 ? word : reword(word)))].join(' '));
    }
    if (arg === '-u' || arg === '--unset' || arg === '-C' || arg === '--chdir') i += 2;
    else if (arg.startsWith('-') || ASSIGNMENT.test(arg)) i += 1;
    else break;
  }
  return take(args, i);
}

/** `su user -c "…"` and `runuser -u user -- command`. */
function su(name: string, args: string[]): Inner | undefined {
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i] ?? '';
    if (/^-[A-Za-z]*c$/.test(arg) || arg === '--command' || arg === '--session-command') return script(args[i + 1]);
    const long = /^--(?:session-)?command=([\s\S]*)$/.exec(arg);
    if (long) return script(long[1]);
  }
  const user = args.findIndex((arg) => arg === '-u' || arg === '--user');
  if (name !== 'runuser' || user === -1) return undefined;
  return take(args, user + 2 + (args[user + 2] === '--' ? 1 : 0));
}

function flock(args: string[]): Inner | undefined {
  const rest = args.slice(afterFlags(args, 'wE', ['timeout', 'wait', 'conflict-exit-code']) + 1);
  return rest[0] === '-c' || rest[0] === '--command' ? script(rest[1]) : take(rest, 0);
}

function timeout(args: string[]): Inner | undefined {
  const i = afterFlags(args, 'ks', ['kill-after', 'signal']);
  return /^(\d+(\.\d+)?)([smhd])?$/.test(args[i] ?? '') ? take(args, i + 1) : undefined;
}

/** `start ["title"] [/options] program` in cmd. */
function start(args: string[]): Inner | undefined {
  let i = args[0] === '' || /\s/.test(args[0] ?? '') ? 1 : 0;
  while (/^\/[a-z]+$/i.test(args[i] ?? '')) i += /^\/(?:d|node|affinity|machine)$/i.test(args[i] ?? '') ? 2 : 1;
  return take(args, i);
}

/** The command a wrapper passes on. `undefined` when `name` is not a wrapper or runs nothing. */
export function innerCommand(name: string, args: string[]): Inner | undefined {
  if (name === 'wsl') return wsl(args);
  if (name === 'env') return env(args);
  if (name === 'su' || name === 'runuser') return su(name, args);
  if (name === 'flock') return flock(args);
  if (name === 'timeout') return timeout(args);
  if (name === 'start') return start(args);
  if (name === 'watch') return throughShell(take(args, afterFlags(args, 'nq', ['interval', 'equexit'])));
  if (name === 'nice') return take(args, afterFlags(args, 'n', ['adjustment']));
  if (name === 'command') return args.includes('-v') || args.includes('-V') ? undefined : take(args, afterFlags(args));
  if (!Object.hasOwn(RUNNERS, name)) return undefined;
  const runner = RUNNERS[name] ?? {};
  return take(args, afterFlags(args, runner.short, runner.long) + (runner.skip ?? 0));
}
