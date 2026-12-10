import path from 'node:path';
import { readText } from './json.js';

export const GITIGNORE_LINES = ['.seatbelt/blocked.jsonl', '.seatbelt/blocked.count'];

export interface TextPlan {
  file: string;
  before: string;
  after: string;
  changed: boolean;
}

function hasLine(text: string, line: string): boolean {
  return text.split(/\r?\n/).some((item) => item.trim() === line);
}

export function planGitignore(projectRoot: string): TextPlan {
  const file = path.join(projectRoot, '.gitignore');
  const before = readText(file) ?? '';
  let after = before;
  if (after.length > 0 && !after.endsWith('\n')) after += '\n';
  for (const line of GITIGNORE_LINES) {
    if (!hasLine(after, line)) after += `${line}\n`;
  }
  return { file, before, after, changed: after !== before };
}
