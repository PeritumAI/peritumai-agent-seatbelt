import type { Segment, Token, WordToken } from './shelltoken.js';
import { isKeyword } from './shellwrap.js';

function withSegment(token: WordToken, index: number, text: string): WordToken {
  const segments: Segment[] = token.segments.map((segment, at) => (at === index ? { ...segment, text } : segment));
  return { ...token, segments: segments.filter((segment) => segment.quote !== 'none' || segment.text !== '') };
}

function isEmpty(token: WordToken): boolean {
  return token.segments.length === 0 && token.substitutions.length === 0;
}

/**
 * Remove the parentheses of a POSIX subshell: `(cd x && rm y)` reads as `cd x && rm y`.
 * Only a `(` where a command starts opens one, so names such as `"a (1).txt"` keep theirs.
 * A subshell that opens and closes with nothing left keeps its operators.
 */
export function stripSubshells(tokens: Token[]): Token[] {
  const out: Token[] = [];
  let open = 0;
  let atCommand = true;
  let afterRedirect = false;
  for (const token of tokens) {
    if (token.type !== 'word') {
      afterRedirect = token.type === 'redir';
      if (token.type === 'op') atCommand = true;
      out.push(token);
      continue;
    }
    let word = token;
    if (atCommand && !afterRedirect) {
      const first = word.segments[0];
      const parens = first?.quote === 'none' ? (/^\(+/.exec(first.text)?.[0].length ?? 0) : 0;
      if (first && parens > 0) {
        open += parens;
        word = withSegment(word, 0, first.text.slice(parens));
      }
      const only = word.segments.length === 1 && word.substitutions.length === 0 ? word.segments[0]?.text : undefined;
      if (!isEmpty(word) && !(only !== undefined && isKeyword(only))) atCommand = false;
    }
    afterRedirect = false;
    const last = word.segments[word.segments.length - 1];
    if (open > 0 && last?.quote === 'none') {
      const parens = Math.min(open, /\)*$/.exec(last.text)?.[0].length ?? 0);
      if (parens > 0) {
        open -= parens;
        word = withSegment(word, word.segments.length - 1, last.text.slice(0, last.text.length - parens));
      }
    }
    if (!isEmpty(word) || isEmpty(token)) out.push(word);
  }
  return out;
}
