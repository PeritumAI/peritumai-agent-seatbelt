export interface ParsedArgv {
  ok: true;
  command: string[];
  flags: Record<string, string | true>;
  positionals: string[];
}

export interface ArgvError {
  ok: false;
  error: string;
}

interface FlagDef {
  name: string;
  takesValue: boolean;
}

interface CommandDef {
  name: string;
  flags: FlagDef[];
  requiredPositionals: number;
  maxPositionals: number;
  children?: CommandDef[];
}

const helpFlag: FlagDef = { name: 'help', takesValue: false };
const versionFlag: FlagDef = { name: 'version', takesValue: false };

function flags(...items: FlagDef[]): FlagDef[] {
  return [helpFlag, versionFlag, ...items];
}

const bool = (name: string): FlagDef => ({ name, takesValue: false });
const value = (name: string): FlagDef => ({ name, takesValue: true });

const tree: CommandDef[] = [
  {
    name: 'init',
    flags: flags(bool('claude'), bool('cursor'), bool('user'), bool('yes'), bool('strict'), bool('force')),
    requiredPositionals: 0,
    maxPositionals: 0,
  },
  { name: 'hook', flags: flags(), requiredPositionals: 1, maxPositionals: 1 },
  {
    name: 'rules',
    flags: flags(),
    requiredPositionals: 0,
    maxPositionals: 0,
    children: [
      { name: 'list', flags: flags(bool('json')), requiredPositionals: 0, maxPositionals: 0 },
      {
        name: 'test',
        flags: flags(value('tool'), value('cwd'), value('branch'), bool('json')),
        requiredPositionals: 1,
        maxPositionals: 1,
      },
    ],
  },
  { name: 'log', flags: flags(value('since'), bool('json')), requiredPositionals: 0, maxPositionals: 0 },
  { name: 'status', flags: flags(), requiredPositionals: 0, maxPositionals: 0 },
  {
    name: 'uninstall',
    flags: flags(bool('claude'), bool('cursor'), bool('user'), bool('yes')),
    requiredPositionals: 0,
    maxPositionals: 0,
  },
];

function allFlags(): Map<string, FlagDef> {
  const map = new Map<string, FlagDef>();
  const walk = (commands: CommandDef[]): void => {
    for (const command of commands) {
      for (const flag of command.flags) map.set(flag.name, flag);
      if (command.children) walk(command.children);
    }
  };
  walk(tree);
  return map;
}

function levenshtein(a: string, b: string): number {
  const prev = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    let diagonal = prev[0] ?? 0;
    prev[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const above = prev[j] ?? 0;
      const cost = a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1;
      const next = Math.min(above + 1, (prev[j - 1] ?? 0) + 1, diagonal + cost);
      diagonal = above;
      prev[j] = next;
    }
  }
  return prev[b.length] ?? 0;
}

function closest(name: string, options: string[]): string {
  let best = options[0] ?? 'help';
  let score = Number.POSITIVE_INFINITY;
  for (const option of options) {
    const next = levenshtein(name, option);
    if (next < score) {
      score = next;
      best = option;
    }
  }
  return best;
}

function commandNames(commands: CommandDef[]): string[] {
  return commands.map((command) => command.name);
}

export function parseArgv(argv: string[]): ParsedArgv | ArgvError {
  const known = allFlags();
  const flags: Record<string, string | true> = {};
  const words: string[] = [];
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i] ?? '';
    if (token === '--') {
      words.push(...argv.slice(i + 1));
      break;
    }
    if (token.startsWith('--')) {
      const body = token.slice(2);
      const eq = body.indexOf('=');
      const name = eq === -1 ? body : body.slice(0, eq);
      const spec = known.get(name);
      if (!spec) {
        return { ok: false, error: `Unknown flag --${name}. Did you mean --${closest(name, [...known.keys()])}?` };
      }
      if (eq !== -1) {
        if (!spec.takesValue) return { ok: false, error: `Option --${name} does not take a value.` };
        flags[name] = body.slice(eq + 1);
        continue;
      }
      if (spec.takesValue) {
        const next = argv[i + 1];
        if (next === undefined || next === '--' || next.startsWith('-')) {
          return { ok: false, error: `Option --${name} requires a value.` };
        }
        flags[name] = next;
        i += 1;
        continue;
      }
      flags[name] = true;
      continue;
    }
    if (token.startsWith('-') && token.length > 1) {
      return { ok: false, error: `Unknown flag ${token}. Did you mean --help?` };
    }
    words.push(token);
  }

  let command: string[] = [];
  let spec: CommandDef | undefined;
  let positionals = words;
  if (words.length > 0) {
    const top = tree.find((item) => item.name === words[0]);
    if (!top) {
      return { ok: false, error: `Unknown command ${words[0]}. Did you mean ${closest(words[0] ?? '', commandNames(tree))}?` };
    }
    command = [top.name];
    spec = top;
    positionals = words.slice(1);
    if (top.children) {
      const childName = positionals[0];
      if (!childName) {
        if (!flags.help && !flags.version) {
          const names = commandNames(top.children);
          return { ok: false, error: `Missing subcommand for ${top.name}. Did you mean ${closest('list', names)}?` };
        }
      } else {
        const child = top.children.find((item) => item.name === childName);
        if (!child) {
          return {
            ok: false,
            error: `Unknown command ${top.name} ${childName}. Did you mean ${closest(childName, commandNames(top.children))}?`,
          };
        }
        command = [top.name, child.name];
        spec = child;
        positionals = positionals.slice(1);
      }
    }
  }

  if (spec) {
    const allowed = new Set(spec.flags.map((flag) => flag.name));
    for (const name of Object.keys(flags)) {
      if (!allowed.has(name)) {
        return {
          ok: false,
          error: `Unknown flag --${name} for ${command.join(' ')}. Did you mean --${closest(name, [...allowed])}?`,
        };
      }
    }
    const relaxed = flags.help === true || flags.version === true;
    if (!relaxed && positionals.length < spec.requiredPositionals) {
      return { ok: false, error: `Missing argument for ${command.join(' ')}.` };
    }
    if (positionals.length > spec.maxPositionals) {
      return { ok: false, error: `Unexpected argument ${positionals[spec.maxPositionals] ?? ''}.` };
    }
  }

  return { ok: true, command, flags, positionals };
}
