/**
 * Assignment patterns like `[A-Za-z0-9_.-]*PASSWORD[A-Za-z0-9_.-]*` retry until
 * they reach `=`. A long run of the keyword with no assignment is quadratic.
 * These scans match the same values in one pass.
 * Path and URL tokens are split before the entropy test, on `/ \ . ? & = #`.
 */

export function isJsSpace(char: string): boolean {
  const code = char.charCodeAt(0);
  return code === 32 || code === 9 || code === 10 || code === 13 || code === 12 || code === 11 || (code > 127 && /\s/.test(char));
}

function isNameChar(char: string): boolean {
  const code = char.charCodeAt(0);
  return (code >= 48 && code <= 57) || (code >= 65 && code <= 90) || (code >= 97 && code <= 122) || code === 95 || code === 46 || code === 45;
}

function isValueChar(char: string): boolean {
  return char !== ';' && char !== '"' && char !== "'" && !isJsSpace(char);
}

const KEYWORD = /SECRET|PASSWORD|PASSWD|TOKEN|API_KEY|PRIVATE_KEY|PWD/i;

function readNameEnd(text: string, index: number): number {
  let cursor = index;
  while (cursor < text.length && isNameChar(text.charAt(cursor))) cursor += 1;
  return cursor;
}

function readValue(text: string, index: number): { start: number; end: number } | undefined {
  let cursor = index;
  while (cursor < text.length && isJsSpace(text.charAt(cursor))) cursor += 1;
  const mark = text.charAt(cursor);
  if (mark !== '=' && mark !== ':') return undefined;
  cursor += 1;
  while (cursor < text.length && isJsSpace(text.charAt(cursor))) cursor += 1;
  const start = cursor;
  while (cursor < text.length && isValueChar(text.charAt(cursor))) cursor += 1;
  if (cursor === start) return undefined;
  return { start, end: cursor };
}

function tryAssignment(text: string, index: number): { start: number; end: number } | undefined {
  const nameEnd = readNameEnd(text, index);
  if (nameEnd === index || !KEYWORD.test(text.slice(index, nameEnd))) return undefined;
  return readValue(text, nameEnd);
}

function exportPrefixEnd(text: string, index: number): number | undefined {
  if (index + 6 > text.length || !/^export$/i.test(text.slice(index, index + 6))) return undefined;
  if (!isJsSpace(text.charAt(index + 6))) return undefined;
  let cursor = index + 6;
  while (cursor < text.length && isJsSpace(text.charAt(cursor))) cursor += 1;
  return cursor;
}

function tryEnv(text: string, index: number): { start: number; end: number } | undefined {
  const prefixed = exportPrefixEnd(text, index);
  if (prefixed !== undefined) {
    const withExport = tryAssignment(text, prefixed);
    if (withExport) return withExport;
  }
  return tryAssignment(text, index);
}

function assignmentAt(text: string, index: number, mode: 'name' | 'env'): { start: number; end: number } | undefined {
  if (mode === 'name') {
    if (index > 0 && isNameChar(text.charAt(index - 1))) return undefined;
    return tryAssignment(text, index);
  }
  if (index === 0) {
    const atStart = tryEnv(text, 0);
    if (atStart) return atStart;
  }
  const mark = text.charAt(index);
  if (mark === ';' || isJsSpace(mark)) return tryEnv(text, index + 1);
  return undefined;
}

/** Value spans for `secret.password_assignment` (`name`) and `secret.env_assignment` (`env`). */
export function assignmentValueSpans(text: string, mode: 'name' | 'env'): { start: number; end: number }[] {
  const spans: { start: number; end: number }[] = [];
  let index = 0;
  while (index < text.length) {
    const found = assignmentAt(text, index, mode);
    if (!found || found.end <= index) {
      index += 1;
      continue;
    }
    spans.push(found);
    index = found.end;
  }
  return spans;
}

function addEntropy(entropy: number, count: number, total: number): number {
  const p = count / total;
  return entropy - p * Math.log2(p);
}

/** True when Shannon entropy is under `bits`. A run with too few distinct characters cannot reach it. */
function underBits(text: string, bits: number): boolean {
  const counts = new Uint32Array(128);
  const extra = new Map<number, number>();
  let used = 0;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    if (code < 128) {
      if (counts[code] === 0) used += 1;
      counts[code] += 1;
    } else {
      const count = extra.get(code) ?? 0;
      if (count === 0) used += 1;
      extra.set(code, count + 1);
    }
  }
  if (text.length === 0 || Math.log2(used) < bits) return true;
  let entropy = 0;
  for (let code = 0; code < 128; code += 1) if (counts[code] !== 0) entropy = addEntropy(entropy, counts[code] ?? 0, text.length);
  for (const count of extra.values()) entropy = addEntropy(entropy, count, text.length);
  return entropy < bits;
}

function isTokenBreak(char: string): boolean {
  const code = char.charCodeAt(0);
  return code === 34 || code === 39 || code === 32 || code === 9 || code === 10 || code === 13 || code === 12 || code === 11 || (code > 127 && isJsSpace(char));
}

function isPathOrUrl(token: string): boolean {
  if (token.startsWith('/') || token.startsWith('~/') || token.startsWith('./') || token.startsWith('../')) return true;
  if (/^[A-Za-z]:[\\/]/.test(token)) return true;
  return token.includes('://');
}

function isPieceBreak(char: string): boolean {
  return char === '/' || char === '\\' || char === '.' || char === '?' || char === '&' || char === '=' || char === '#';
}

function pushRuns(chunk: string, base: number, minLength: number, bits: number, spans: { start: number; end: number }[]): void {
  if (chunk.length < minLength) return;
  for (const match of chunk.matchAll(/[A-Za-z0-9+/=_-]{32,}/g)) {
    if (match.index === undefined || match[0].length < minLength || underBits(match[0], bits)) continue;
    spans.push({ start: base + match.index, end: base + match.index + match[0].length });
  }
}

function pushPieces(token: string, base: number, minLength: number, bits: number, spans: { start: number; end: number }[]): void {
  let start = 0;
  for (let index = 0; index <= token.length; index += 1) {
    if (index !== token.length && !isPieceBreak(token.charAt(index))) continue;
    if (index > start) pushRuns(token.slice(start, index), base + start, minLength, bits, spans);
    start = index + 1;
  }
}

/** Entropy spans. Path and URL tokens are tested per piece, never as one run. */
export function entropyMatchSpans(text: string, minLength: number, bits: number): { start: number; end: number }[] {
  const spans: { start: number; end: number }[] = [];
  let start = 0;
  for (let index = 0; index <= text.length; index += 1) {
    if (index !== text.length && !isTokenBreak(text.charAt(index))) continue;
    if (index > start) {
      const token = text.slice(start, index);
      if (isPathOrUrl(token)) pushPieces(token, start, minLength, bits, spans);
      else pushRuns(token, start, minLength, bits, spans);
    }
    start = index + 1;
  }
  return spans;
}
