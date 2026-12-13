import { readContentText } from '../bundled.js';
import { assignmentValueSpans, entropyMatchSpans } from './mask-scan.js';

interface SecretRule {
  id: string;
  placeholder: string;
  kind: string;
  pattern?: string;
  patterns?: string[];
  minLength?: number;
  entropyBits?: number;
  enabled?: boolean;
}

interface Span {
  start: number;
  end: number;
  id: string;
  placeholder: string;
}

const warnings: string[] = [];
let loaded = false;
let rules: SecretRule[] = [];

const EXTRAS: SecretRule[] = [
  { id: 'secret.bearer', placeholder: 'BEARER', kind: 'regex', pattern: 'Bearer\\s+([A-Za-z0-9._~+/=-]{8,})' },
  { id: 'secret.db_password', placeholder: 'DB_PASSWORD', kind: 'regex', pattern: '(?:--password|--pwd)(?:=|\\s+)(\\S+)' },
  {
    id: 'secret.env_assignment',
    placeholder: 'SECRET',
    kind: 'regex',
    pattern: '(?i)(?:^|[\\s;])(?:export\\s+)?[A-Za-z0-9_.-]*(?:SECRET|PASSWORD|PASSWD|TOKEN|API_KEY|PRIVATE_KEY|PWD)[A-Za-z0-9_.-]*\\s*[=:]\\s*([^\\s;"\']+)',
  },
];

export function secretCompileWarnings(): readonly string[] {
  ensure();
  return warnings;
}

/** Compiles one pattern. A leading `(?i)` becomes the `i` flag. Invalid patterns are skipped. */
export function compilePattern(source: string): RegExp | undefined {
  let body = source;
  let flags = 'g';
  if (body.startsWith('(?i)')) {
    body = body.slice(4);
    flags += 'i';
  }
  try {
    return new RegExp(body, `${flags}d`);
  } catch (error) {
    warnings.push(`Seatbelt: skipped secret pattern (${error instanceof Error ? error.message : 'invalid'})`);
    return undefined;
  }
}

function ensure(): void {
  if (loaded) return;
  loaded = true;
  try {
    const parsed: unknown = JSON.parse(readContentText('protect-secrets.json'));
    if (!parsed || typeof parsed !== 'object' || !Array.isArray((parsed as { rules?: unknown }).rules)) return;
    rules = (parsed as { rules: SecretRule[] }).rules.filter((rule) => rule.enabled !== false);
  } catch {
    warnings.push('Seatbelt: skipped secret patterns: unreadable file');
  }
}

function escapeReg(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function spanOf(match: RegExpExecArray, id: string, placeholder: string): Span | undefined {
  if (match.index === undefined) return undefined;
  const indexed = match as RegExpExecArray & {
    indices?: { groups?: { value?: [number, number] }; 1?: [number, number] };
  };
  const named = indexed.indices?.groups?.value;
  if (named) return { start: named[0], end: named[1], id, placeholder };
  const group = indexed.indices?.[1];
  if (group && match[1] && match[1] !== match[0]) return { start: group[0], end: group[1], id, placeholder };
  return { start: match.index, end: match.index + match[0].length, id, placeholder };
}

function stamp(rule: SecretRule, spans: { start: number; end: number }[]): Span[] {
  return spans.map((span) => ({ start: span.start, end: span.end, id: rule.id, placeholder: rule.placeholder }));
}

function regexSpans(text: string, rule: SecretRule): Span[] {
  if (!rule.pattern) return [];
  const expression = compilePattern(rule.pattern);
  if (!expression) return [];
  // Running the pattern itself retries from inside a long keyword. The scan matches the same values.
  if (rule.id === 'secret.password_assignment' || rule.id === 'secret.env_assignment') {
    const mode = rule.id === 'secret.env_assignment' ? 'env' : 'name';
    return stamp(rule, assignmentValueSpans(text, mode));
  }
  const spans: Span[] = [];
  for (const match of text.matchAll(expression)) {
    const span = spanOf(match, rule.id, rule.placeholder);
    if (span) spans.push(span);
  }
  return spans;
}

function prefixSpans(text: string, rule: SecretRule): Span[] {
  const spans: Span[] = [];
  const min = rule.minLength ?? 1;
  for (const prefix of rule.patterns ?? []) {
    const expression = new RegExp(`${escapeReg(prefix)}[A-Za-z0-9_]+`, 'g');
    for (const match of text.matchAll(expression)) {
      if (match.index === undefined || match[0].length < min) continue;
      spans.push({ start: match.index, end: match.index + match[0].length, id: rule.id, placeholder: rule.placeholder });
    }
  }
  return spans;
}

function pemSpans(text: string, rule: SecretRule): Span[] {
  const spans: Span[] = [];
  for (const phrase of rule.patterns ?? []) {
    const end = phrase.replaceAll('BEGIN', 'END');
    const expression = new RegExp(`-----${escapeReg(phrase)}-----[\\s\\S]*?-----${escapeReg(end)}-----`, 'g');
    for (const match of text.matchAll(expression)) {
      if (match.index === undefined) continue;
      spans.push({ start: match.index, end: match.index + match[0].length, id: rule.id, placeholder: rule.placeholder });
    }
  }
  return spans;
}

function entropySpans(text: string, rule: SecretRule): Span[] {
  return stamp(rule, entropyMatchSpans(text, rule.minLength ?? 32, rule.entropyBits ?? 4));
}

function spansFor(text: string, rule: SecretRule): Span[] {
  if (rule.kind === 'regex') return regexSpans(text, rule);
  if (rule.kind === 'prefix') return prefixSpans(text, rule);
  if (rule.kind === 'pem-block') return pemSpans(text, rule);
  if (rule.kind === 'entropy') return entropySpans(text, rule);
  return [];
}

function applySpans(text: string, spans: Span[]): { text: string; ids: string[] } {
  const ordered = spans.filter((span) => span.end > span.start).sort((a, b) => a.start - b.start || b.end - a.end);
  const clusters: { start: number; end: number; ids: string[]; placeholder: string }[] = [];
  for (const span of ordered) {
    const last = clusters[clusters.length - 1];
    if (last && span.start < last.end) {
      last.end = Math.max(last.end, span.end);
      if (!last.ids.includes(span.id)) last.ids.push(span.id);
      continue;
    }
    clusters.push({ start: span.start, end: span.end, ids: [span.id], placeholder: span.placeholder });
  }
  let out = '';
  let cursor = 0;
  const ids: string[] = [];
  for (const cluster of clusters) {
    out += text.slice(cursor, cluster.start);
    out += `⟦SECRET:${cluster.placeholder}⟧`;
    cursor = cluster.end;
    for (const id of cluster.ids) if (!ids.includes(id)) ids.push(id);
  }
  return { text: out + text.slice(cursor), ids };
}

function maskString(text: string, ids: string[]): string {
  ensure();
  const spans = [...rules, ...EXTRAS].flatMap((rule) => spansFor(text, rule));
  const applied = applySpans(text, spans);
  for (const id of applied.ids) if (!ids.includes(id)) ids.push(id);
  return applied.text;
}

function walk(value: unknown, ids: string[]): unknown {
  if (typeof value === 'string') return maskString(value, ids);
  if (Array.isArray(value)) return value.map((item) => walk(item, ids));
  if (!value || typeof value !== 'object') return value;
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) out[key] = walk(item, ids);
  return out;
}

export function secretRuleIds(): string[] {
  ensure();
  return [...rules, ...EXTRAS].map((rule) => rule.id);
}

export function secretRulePattern(id: string): string | undefined {
  ensure();
  return [...rules, ...EXTRAS].find((rule) => rule.id === id)?.pattern;
}

/** One rule, the same path `maskDeep` uses. Timing tests call this on its own. */
export function applySecretRule(text: string, id: string): string {
  ensure();
  const rule = [...rules, ...EXTRAS].find((item) => item.id === id);
  if (!rule) return text;
  return applySpans(text, spansFor(text, rule)).text;
}

/** Replace secret-shaped text with `⟦SECRET:<placeholder>⟧`. Does not mutate `value`. */
export function maskDeep(value: unknown): { value: unknown; firedRuleIds: string[] } {
  const ids: string[] = [];
  try {
    return { value: walk(value, ids), firedRuleIds: ids };
  } catch {
    return { value, firedRuleIds: [] };
  }
}
