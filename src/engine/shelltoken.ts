export type ShellKind = 'posix' | 'powershell' | 'cmd';

export interface Segment {
  text: string;
  quote: 'none' | 'single' | 'double' | 'literal';
}

export interface WordToken {
  type: 'word';
  segments: Segment[];
  substitutions: string[];
  start: number;
  end: number;
}

export interface OpToken {
  type: 'op';
  value: '&&' | '||' | '|' | ';' | '&' | '\n';
  start: number;
  end: number;
}

export interface RedirToken {
  type: 'redir';
  op: string;
  start: number;
  end: number;
}

export type Token = WordToken | OpToken | RedirToken;

export interface TokenizeResult {
  tokens: Token[];
  unparseable?: string;
}

function readRedir(input: string, i: number): { op: string; end: number } | undefined {
  const match = /^(?:&>>|&>|\d*>>|\d*>&|\d*>|<)/.exec(input.slice(i));
  if (!match) return undefined;
  let op = match[0];
  let end = i + op.length;
  if (op.endsWith('&') && end < input.length && /\d/.test(input.charAt(end))) {
    const digits = /^(\d+)/.exec(input.slice(end));
    if (digits?.[1]) {
      op += digits[1];
      end += digits[1].length;
    }
  }
  return { op, end };
}

function readBalanced(input: string, start: number): { text: string; end: number; unparseable?: string } {
  let depth = 1;
  let i = start;
  let quote: '"' | "'" | undefined;
  while (i < input.length) {
    const c = input.charAt(i);
    if (quote) {
      if (c === '\\' && quote === '"') {
        i += 2;
        continue;
      }
      if (c === quote) quote = undefined;
      i += 1;
      continue;
    }
    if (c === '"' || c === "'") {
      quote = c;
      i += 1;
      continue;
    }
    if (c === '(') depth += 1;
    else if (c === ')') {
      depth -= 1;
      if (depth === 0) return { text: input.slice(start, i), end: i + 1 };
    }
    i += 1;
  }
  return { text: '', end: i, unparseable: 'unbalanced $(' };
}

interface WordRead {
  token?: WordToken;
  next: number;
  unparseable?: string;
}

function readWord(input: string, start: number, shell: ShellKind): WordRead {
  const segments: Segment[] = [];
  const substitutions: string[] = [];
  let buf = '';
  let quote: 'none' | 'single' | 'double' = 'none';
  let i = start;

  const flush = (kind: Segment['quote']): void => {
    if (buf.length === 0 && kind === 'none') return;
    segments.push({ text: buf, quote: kind });
    buf = '';
  };

  while (i < input.length) {
    const c = input.charAt(i);
    if (quote === 'single') {
      if (c === "'") {
        flush('single');
        quote = 'none';
        i += 1;
        continue;
      }
      buf += c;
      i += 1;
      continue;
    }
    if (quote === 'double') {
      if (shell === 'powershell' && c === '`') {
        if (i + 1 >= input.length) return { next: i, unparseable: 'unterminated escape' };
        flush('double');
        const next = input.charAt(i + 1);
        if (next !== '\n') segments.push({ text: next, quote: 'literal' });
        i += 2;
        continue;
      }
      if (shell === 'posix' && c === '\\') {
        if (i + 1 >= input.length) {
          buf += '\\';
          break;
        }
        const next = input.charAt(i + 1);
        if (next !== '\n') buf += next;
        i += 2;
        continue;
      }
      if (c === '"') {
        flush('double');
        quote = 'none';
        i += 1;
        continue;
      }
      buf += c;
      i += 1;
      continue;
    }
    if (shell === 'powershell' && c === '`') {
      if (i + 1 >= input.length) return { next: i, unparseable: 'unterminated escape' };
      flush('none');
      const next = input.charAt(i + 1);
      if (next !== '\n') segments.push({ text: next, quote: 'literal' });
      i += 2;
      continue;
    }
    if (shell === 'posix' && c === '\\') {
      if (i + 1 >= input.length) {
        buf += '\\';
        i += 1;
        break;
      }
      const next = input.charAt(i + 1);
      if (next !== '\n') buf += next;
      i += 2;
      continue;
    }
    if (shell === 'cmd' && c === '^') {
      if (i + 1 >= input.length) break;
      const next = input.charAt(i + 1);
      if (next !== '\n' && next !== '\r') buf += next;
      i += 2;
      continue;
    }
    if (shell !== 'cmd' && c === "'") {
      flush('none');
      quote = 'single';
      i += 1;
      continue;
    }
    if (c === '"') {
      flush('none');
      quote = 'double';
      i += 1;
      continue;
    }
    if (c === '$' && input.charAt(i + 1) === '(') {
      flush('none');
      const inner = readBalanced(input, i + 2);
      if (inner.unparseable) return { next: i, unparseable: inner.unparseable };
      substitutions.push(inner.text);
      i = inner.end;
      continue;
    }
    if (shell !== 'powershell' && c === '`') {
      const end = input.indexOf('`', i + 1);
      if (end < 0) return { next: i, unparseable: 'unterminated backtick' };
      flush('none');
      substitutions.push(input.slice(i + 1, end));
      i = end + 1;
      continue;
    }
    if (c === ' ' || c === '\t' || c === '\r' || c === '\n' || c === ';' || c === '|' || c === '&' || c === '<' || c === '>') {
      break;
    }
    buf += c;
    i += 1;
  }
  if (quote !== 'none') return { next: i, unparseable: 'unterminated quote' };
  flush('none');
  if (segments.length === 0 && substitutions.length === 0) return { next: i };
  return { token: { type: 'word', segments, substitutions, start, end: i }, next: i };
}

export function tokenize(input: string, shell: ShellKind): TokenizeResult {
  const tokens: Token[] = [];
  let i = 0;
  while (i < input.length) {
    const c = input.charAt(i);
    if (c === ' ' || c === '\t' || c === '\r') {
      i += 1;
      continue;
    }
    if (c === '\n') {
      tokens.push({ type: 'op', value: '\n', start: i, end: i + 1 });
      i += 1;
      continue;
    }
    if (shell !== 'cmd' && c === '#') {
      while (i < input.length && input.charAt(i) !== '\n') i += 1;
      continue;
    }
    if (input.startsWith('&&', i) || input.startsWith('||', i)) {
      const value = input.startsWith('&&', i) ? '&&' : '||';
      tokens.push({ type: 'op', value, start: i, end: i + 2 });
      i += 2;
      continue;
    }
    const redir = readRedir(input, i);
    if (redir) {
      tokens.push({ type: 'redir', op: redir.op, start: i, end: redir.end });
      i = redir.end;
      continue;
    }
    if (c === '|' || c === ';' || c === '&') {
      tokens.push({ type: 'op', value: c, start: i, end: i + 1 });
      i += 1;
      continue;
    }
    const word = readWord(input, i, shell);
    if (word.unparseable) return { tokens, unparseable: word.unparseable };
    if (!word.token || word.next === i) return { tokens, unparseable: 'unreadable token' };
    tokens.push(word.token);
    i = word.next;
  }
  return { tokens };
}
