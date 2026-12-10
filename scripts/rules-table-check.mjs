// Run with `node --experimental-strip-types` so the TypeScript rules table can be imported.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { decide, loadRules } from '../dist/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));

const root = mkdtempSync(path.join(tmpdir(), 'seatbelt-table-'));
const user = mkdtempSync(path.join(tmpdir(), 'seatbelt-table-user-'));
const rules = loadRules({ projectRoot: root, userConfigDir: user });
const tableUrl = pathToFileURL(path.join(here, '../tests/rules-table.ts')).href;
const { ruleCases } = await import(tableUrl);

function outcome(decision) {
  if (decision.decision === 'deny') return 'deny';
  if (decision.decision === 'ask' && decision.snapshotTargets.length > 0) return 'snapshot+ask';
  if (decision.decision === 'ask') return 'ask';
  if (decision.snapshotTargets.length > 0) return 'snapshot';
  return 'none';
}

function rulesFor(row) {
  if (!row.custom) return rules;
  const copy = structuredClone(rules);
  copy.customRules.push({
    id: 'X-NO-DOCKER',
    tool: 'bash',
    regex: '^docker\\b',
    action: 'ask',
    message: 'Seatbelt rule X-NO-DOCKER: docker needs the user to confirm.',
  });
  return copy;
}

let failed = 0;
for (const row of ruleCases) {
  const tool = row.tool ?? 'Bash';
  const name = tool.toLowerCase();
  const file = name === 'write' || name === 'edit' || name === 'read' || name === 'multiedit' || name === 'delete';
  const cwd = row.projectRoot ?? '/p';
  const decision = decide(
    {
      agent: 'claude-code',
      sessionId: 'table',
      cwd,
      kind: 'pre_tool',
      tool,
      ...(row.shell ? { shell: row.shell } : {}),
      input: file ? { file_path: row.command } : name.startsWith('mcp') ? { tool } : { command: row.command },
      raw: {},
    },
    rulesFor(row),
    { projectRoot: cwd, branch: row.branch, fileExists: () => row.exists === true, blackBox: row.blackBox ?? true },
  );
  const got = outcome(decision);
  const id = decision.ruleIds[0] ?? '';
  const missing = row.ids.filter((item) => !decision.ruleIds.includes(item));
  const targetOk = !row.oneTarget || (decision.targets.length === 1 && String(decision.targets[0]).includes(row.command));
  if (got !== row.expect || missing.length > 0 || (row.ids[0] && id !== row.ids[0]) || !targetOk) {
    failed += 1;
    console.error(`row ${row.n}: got ${got} ${decision.ruleIds.join(',')} expected ${row.expect} ${row.ids.join(',')}`);
  }
}

rmSync(root, { recursive: true, force: true });
rmSync(user, { recursive: true, force: true });
console.log(`rules ${ruleCases.length} failed ${failed} platform ${process.platform} node ${process.version}`);
if (failed > 0) process.exit(1);
