import { stringList, type Matcher } from './types.js';

const DROP = ['\\bdrop\\s+database\\b', '\\bdrop\\s+schema\\b', '^dropdb\\b', '\\bflushall\\b', '\\bflushdb\\b', 'dropDatabase\\(\\)'];
const DESTRUCTIVE = [
  '\\bdrop\\s+table\\b',
  '\\btruncate\\b',
  '\\bdelete\\s+from\\s+\\w+\\s*(;|$)',
  'prisma\\s+migrate\\s+reset',
  'db:drop',
  'db:reset',
  'manage\\.py\\s+flush',
  'migrate:rollback\\s+--all',
];

const compiled = new Map<string, RegExp | null>();

function pattern(source: string): RegExp | null {
  const cached = compiled.get(source);
  if (cached !== undefined) return cached;
  try {
    const expression = new RegExp(source, 'i');
    compiled.set(source, expression);
    return expression;
  } catch {
    compiled.set(source, null);
    return null;
  }
}

function hits(texts: string[], sources: string[]): boolean {
  const expressions = sources.map(pattern).filter((item): item is RegExp => item !== null);
  return texts.some((text) => expressions.some((expression) => expression.test(text)));
}

function textsOf(subject: Parameters<Matcher['match']>[0]): string[] {
  return [subject.command, ...subject.commands.flatMap((cmd) => [cmd.raw, cmd.text])];
}

export const dbDrop: Matcher = {
  id: 'SB-DB-DROP',
  match(subject, _ctx, params) {
    return hits(textsOf(subject), stringList(params, 'patterns', DROP)) ? { targets: [] } : null;
  },
};

export const dbDestructive: Matcher = {
  id: 'SB-DB-DESTRUCTIVE',
  match(subject, _ctx, params) {
    return hits(textsOf(subject), stringList(params, 'patterns', DESTRUCTIVE)) ? { targets: [] } : null;
  },
};

export const dbMatchers: Matcher[] = [dbDrop, dbDestructive];
