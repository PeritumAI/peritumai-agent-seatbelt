import type { AgentEvent } from '../../types.js';
import { parseShell, type ParsedCommand, type SimpleCommand } from '../shellparse.js';
import type { ShellKind } from '../shelltoken.js';
import { normalizeProgram } from '../shellunwrap.js';
import type { Cmd, Subject, SubjectKind } from './types.js';

export function detectShell(command: string, tool?: string): ShellKind {
  const name = (tool ?? '').toLowerCase();
  if (name === 'powershell' || name === 'pwsh') return 'powershell';
  if (name === 'cmd') return 'cmd';
  if (/\b(Remove-Item|Set-Content|Out-File|Format-Volume|Invoke-WebRequest|Invoke-RestMethod|Get-ChildItem)\b/.test(command)) {
    return 'powershell';
  }
  if (/\$env:/i.test(command) || /\b(iwr|irm|iex)\b/.test(command)) return 'powershell';
  if (/[A-Za-z]:\\/.test(command)) return 'powershell';
  return 'posix';
}

function kindOf(tool: string): SubjectKind {
  const name = tool.toLowerCase();
  if (['bash', 'shell', 'powershell', 'pwsh', 'cmd', 'terminal', 'exec', 'command', 'delete', 'monitor'].includes(name)) return 'bash';
  if (['write', 'edit', 'multiedit', 'strreplace', 'notebookedit'].includes(name)) return 'write';
  if (name === 'read') return 'read';
  if (name === 'mcp' || name.startsWith('mcp__') || name.startsWith('mcp_')) return 'mcp';
  return 'other';
}

function textOf(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function field(input: unknown, keys: string[]): string | undefined {
  if (!input || typeof input !== 'object') return undefined;
  const record = input as Record<string, unknown>;
  for (const key of keys) {
    const value = textOf(record[key]);
    if (value) return value;
  }
  return undefined;
}

function commandOf(input: unknown): string {
  if (typeof input === 'string') return input;
  return field(input, ['command', 'cmd']) ?? '';
}

function fileOf(input: unknown): string | undefined {
  if (typeof input === 'string') return input;
  return field(input, ['file_path', 'filePath', 'path', 'target_file', 'targetFile', 'notebook_path']);
}

function groupsOf(parsed: ParsedCommand): SimpleCommand[][] {
  const parent = parsed.commands.map((_, index) => index);
  const find = (index: number): number => {
    let at = index;
    while (parent[at] !== at) at = parent[at] ?? at;
    return at;
  };
  for (const [left, right] of parsed.pipes) {
    if (left < 0 || right < 0 || left >= parent.length || right >= parent.length) continue;
    const a = find(left);
    const b = find(right);
    if (a !== b) parent[b] = a;
  }
  const grouped = new Map<number, SimpleCommand[]>();
  parsed.commands.forEach((cmd, index) => {
    const id = find(index);
    const list = grouped.get(id);
    if (list) list.push(cmd);
    else grouped.set(id, [cmd]);
  });
  return [...grouped.values()];
}

function fromSimple(cmd: SimpleCommand, pipeline: Cmd[]): Cmd {
  const view: Cmd = {
    program: cmd.program,
    args: cmd.args,
    prefixes: [...cmd.prefixes],
    redirects: cmd.redirects.map((item) => ({ op: item.op, target: item.target })),
    raw: cmd.raw,
    text: [cmd.program, ...cmd.args].join(' '),
    pipeline,
  };
  return view;
}

/** Delete carries a path, not a shell string. Backslashes and spaces stay one argument. */
function removeRecord(file: string): Cmd {
  const args = ['-r', '-f', file];
  const cmd: Cmd = {
    program: 'rm',
    args,
    prefixes: [],
    redirects: [],
    raw: file,
    text: ['rm', ...args].join(' '),
    pipeline: [],
  };
  cmd.pipeline = [cmd];
  return cmd;
}

function tailAfter(program: string, args: string[]): string[] {
  if (program === 'runas') {
    let index = 0;
    while (index < args.length && (args[index] ?? '').startsWith('/')) index += 1;
    return args.slice(index);
  }
  let index = 0;
  while (index < args.length) {
    const arg = args[index] ?? '';
    if (arg === '--') return args.slice(index + 1);
    if (arg === '-u' || arg === '--user') {
      index += 2;
      continue;
    }
    if (arg.startsWith('-')) {
      index += 1;
      continue;
    }
    break;
  }
  return args.slice(index);
}

function unwrapRunner(cmd: Cmd): Cmd {
  if (cmd.program !== 'npx' && cmd.program !== 'bunx') return cmd;
  let index = 0;
  while (index < cmd.args.length && (cmd.args[index] ?? '').startsWith('-')) index += 1;
  const program = cmd.args[index];
  if (!program) return cmd;
  const args = cmd.args.slice(index + 1);
  const name = normalizeProgram(program);
  return {
    ...cmd,
    program: name,
    args,
    prefixes: [...cmd.prefixes, cmd.program],
    text: [name, ...args].join(' '),
  };
}

function flatten(parsed: ParsedCommand, shell: ShellKind, depth: number, inherited: string[]): Cmd[] {
  if (depth > 8) return [];
  const out: Cmd[] = [];
  for (const group of groupsOf(parsed)) {
    const pipeline: Cmd[] = [];
    for (const simple of group) {
      const cmd = unwrapRunner(fromSimple(simple, pipeline));
      cmd.prefixes = [...inherited, ...cmd.prefixes];
      pipeline.push(cmd);
      out.push(cmd);
      if (simple.nested) out.push(...flatten(simple.nested, shell, depth + 1, cmd.prefixes));
      if (cmd.program === 'doas' || cmd.program === 'runas' || cmd.program === 'sudo') {
        const tail = tailAfter(cmd.program, cmd.args);
        if (tail.length > 0) out.push(...flatten(parseShell(tail.join(' '), { shell }), shell, depth + 1, [...cmd.prefixes, cmd.program]));
      }
    }
  }
  return out;
}

function editKind(tool: string): Subject['editKind'] {
  const name = tool.toLowerCase();
  if (name === 'edit' || name === 'strreplace') return 'edit';
  if (name === 'multiedit') return 'multiedit';
  if (name === 'write' || name === 'notebookedit') return 'write';
  return undefined;
}

/** Normalise one event into the command / path / tool view the matchers share. */
export function buildSubject(event: AgentEvent, maxInputChars: number): Subject {
  const toolName = event.tool ?? '';
  const kind = kindOf(toolName);
  const commandText = commandOf(event.input);
  const shell = event.shell ?? detectShell(commandText, toolName);
  if (kind !== 'bash') {
    const mcpTool = kind === 'mcp' ? field(event.input, ['tool', 'name', 'tool_name']) ?? toolName : undefined;
    return {
      kind,
      editKind: editKind(toolName),
      toolName,
      command: '',
      commands: [],
      filePath: fileOf(event.input),
      mcpTool,
      shell,
    };
  }
  if (toolName.toLowerCase() === 'delete') {
    const file = fileOf(event.input);
    if (file) {
      return { kind, toolName, command: file, commands: [removeRecord(file)], shell };
    }
  }
  const command = commandText;
  const limited = command.length > 100_000 ? command.slice(0, 100_000) : command;
  const parsed = parseShell(limited, { shell });
  const unparseable =
    parsed.unparseable ??
    (command.length > maxInputChars ? 'command longer than maxInputChars' : undefined) ??
    (command.length > 100_000 ? 'command truncated' : undefined);
  return {
    kind,
    toolName,
    command,
    commands: flatten(parsed, shell, 0, []),
    unparseable,
    shell,
  };
}
