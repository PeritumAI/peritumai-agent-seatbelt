import { cloudMatchers } from './cloud.js';
import { dbMatchers } from './db.js';
import { deleteMatchers } from './delete.js';
import { deployMatchers } from './deploy.js';
import { diskMatchers } from './disk.js';
import { gitMatchers } from './git.js';
import { mcpMatchers } from './mcp.js';
import { netMatchers } from './net.js';
import { permsMatchers } from './perms.js';
import { publishMatchers } from './publish.js';
import { readMatchers } from './read.js';
import { tamperMatchers } from './tamper.js';
import type { Matcher } from './types.js';
import { writeMatchers } from './write.js';

export const matchers: Matcher[] = [
  ...deleteMatchers,
  ...gitMatchers,
  ...deployMatchers,
  ...dbMatchers,
  ...cloudMatchers,
  ...diskMatchers,
  ...netMatchers,
  ...publishMatchers,
  ...permsMatchers,
  ...tamperMatchers,
  ...writeMatchers,
  ...readMatchers,
  ...mcpMatchers,
];

export function matcherFor(id: string): Matcher | undefined {
  return matchers.find((matcher) => matcher.id === id);
}
