import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = JSON.parse(readFileSync(path.join(root, 'content', 'default-rules.json'), 'utf8'));
const cell = (value) => String(value).replaceAll('|', '\\|').replaceAll('\n', ' ');
const lines = [
  '# Seatbelt rules',
  '',
  'Generated from `content/default-rules.json` by `npm run docs:rules`. Do not edit by hand.',
  '',
  `Rules version ${source.rulesVersion}. Seatbelt alone treats a snapshot-only result as \`${source.defaults.snapshotWithoutBlackBox}\` (no decision, so the agent's normal permissions apply).`,
  '',
  '| ID | Action | What it matches | Message |',
  '|---|---|---|---|',
];
for (const rule of source.rules) {
  lines.push(`| ${rule.id} | ${rule.action} | ${cell(rule.title)} | ${cell(rule.message)} |`);
}
lines.push('');
const text = `${lines.join('\n')}`;
const target = path.join(root, 'docs', 'RULES.md');
if (process.argv.includes('--check')) {
  const current = readFileSync(target, 'utf8').replaceAll('\r\n', '\n');
  if (current !== text) {
    console.error('docs/RULES.md is out of date. Run npm run docs:rules.');
    process.exit(1);
  }
} else {
  writeFileSync(target, text);
}
