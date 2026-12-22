import { expandUserPath } from './paths.js';
import { stripSubshells } from './shellgroup.js';
import { nestedScript, programFamily, unwrap } from './shellunwrap.js';
import { tokenize, type Segment, type ShellKind, type Token } from './shelltoken.js';

export type { ShellKind };
export { programFamily };

export interface Redirect {
  op: string;
  target: string;
}

export interface SimpleCommand {
  program: string;
  args: string[];
  redirects: Redirect[];
  raw: string;
  nested?: ParsedCommand;
  prefixes: string[];
}

export interface ParsedCommand {
  commands: SimpleCommand[];
  pipes: [number, number][];
  unparseable?: string;
}

const MAX_DEPTH = 8;

function expandSegments(segments: Segment[]): string {
  let out = '';
  for (const segment of segments) {
    if (segment.quote === 'single' || segment.quote === 'literal') out += segment.text;
    else out += expandUserPath(segment.text, { tilde: segment.quote === 'none' });
  }
  return out;
}

interface Draft {
  tokens: Token[];
  rawStart: number;
  rawEnd: number;
  pipeToNext: boolean;
}

function splitCommands(tokens: Token[]): { drafts: Draft[]; unparseable?: string } {
  const drafts: Draft[] = [];
  let current: Token[] = [];
  const push = (pipeToNext: boolean): string | undefined => {
    const first = current[0];
    const last = current[current.length - 1];
    if (!first || !last) return 'empty command';
    drafts.push({ tokens: current, rawStart: first.start, rawEnd: last.end, pipeToNext });
    current = [];
    return undefined;
  };
  for (const token of tokens) {
    if (token.type !== 'op') {
      current.push(token);
      continue;
    }
    const err = push(token.value === '|');
    if (err) return { drafts, unparseable: err };
  }
  if (current.length > 0) push(false);
  return { drafts };
}

function wordsOf(tokens: Token[]): { words: string[]; subs: string[]; redirects: Redirect[]; unparseable?: string } {
  const words: string[] = [];
  const subs: string[] = [];
  const redirects: Redirect[] = [];
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (!token || token.type === 'op') continue;
    if (token.type === 'redir') {
      if (token.op.includes('&') && /\d$/.test(token.op)) {
        redirects.push({ op: token.op, target: '' });
        continue;
      }
      const next = tokens[i + 1];
      if (!next || next.type !== 'word') {
        return { words, subs, redirects, unparseable: 'missing redirect target' };
      }
      redirects.push({ op: token.op, target: expandSegments(next.segments) });
      subs.push(...next.substitutions);
      i += 1;
      continue;
    }
    const text = expandSegments(token.segments);
    const onlySub = token.substitutions.length > 0 && token.segments.every((segment) => segment.text === '');
    if (!onlySub) words.push(text);
    subs.push(...token.substitutions);
  }
  return { words, subs, redirects };
}

function mergeParsed(parts: ParsedCommand[]): ParsedCommand {
  const commands: SimpleCommand[] = [];
  const pipes: [number, number][] = [];
  let unparseable: string | undefined;
  for (const part of parts) {
    const offset = commands.length;
    commands.push(...part.commands);
    for (const [left, right] of part.pipes) pipes.push([left + offset, right + offset]);
    if (part.unparseable) unparseable = part.unparseable;
  }
  return unparseable ? { commands, pipes, unparseable } : { commands, pipes };
}

function parseAt(command: string, shell: ShellKind, depth: number): ParsedCommand {
  if (depth > MAX_DEPTH) return { commands: [], pipes: [], unparseable: 'nested command too deep' };
  const tokenized = tokenize(command, shell);
  if (tokenized.unparseable) return { commands: [], pipes: [], unparseable: tokenized.unparseable };
  const split = splitCommands(shell === 'posix' ? stripSubshells(tokenized.tokens) : tokenized.tokens);
  const commands: SimpleCommand[] = [];
  const pipes: [number, number][] = [];
  let unparseable = split.unparseable;
  split.drafts.forEach((draft, index) => {
    if (draft.pipeToNext) pipes.push([index, index + 1]);
    const extracted = wordsOf(draft.tokens);
    if (extracted.unparseable) unparseable = extracted.unparseable;
    const unwrapped = unwrap(extracted.words);
    const program = unwrapped?.program ?? '';
    const args = unwrapped?.args ?? [];
    const nestedParts: ParsedCommand[] = [];
    const script = nestedScript(program, args);
    if (script) nestedParts.push(parseAt(script.script, script.shell, depth + 1));
    for (const sub of extracted.subs) nestedParts.push(parseAt(sub, shell, depth + 1));
    const nested = nestedParts.length === 0 ? undefined : nestedParts.length === 1 ? nestedParts[0] : mergeParsed(nestedParts);
    if (nested?.unparseable) unparseable = nested.unparseable;
    const simple: SimpleCommand = {
      program,
      args,
      redirects: extracted.redirects,
      raw: command.slice(draft.rawStart, draft.rawEnd),
      prefixes: unwrapped?.prefixes ?? [],
    };
    if (nested && (nested.commands.length > 0 || nested.unparseable)) simple.nested = nested;
    commands.push(simple);
  });
  return unparseable ? { commands, pipes, unparseable } : { commands, pipes };
}

/** POSIX, PowerShell and cmd basics. Never throws; unparseable commands set `unparseable`. */
export function parseShell(command: string, opts?: { shell?: ShellKind }): ParsedCommand {
  try {
    return parseAt(command, opts?.shell ?? 'posix', 0);
  } catch {
    return { commands: [], pipes: [], unparseable: 'internal parse error' };
  }
}
