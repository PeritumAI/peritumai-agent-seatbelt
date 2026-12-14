import os from 'node:os';
import { claudeSettingsPath, seatbeltInstalled } from '../agents/claude-settings.js';
import { claudeCodeVersion, claudeStatusText } from '../agents/claude-version.js';
import { cursorHooksPath, cursorInstalled } from '../agents/cursor-settings.js';
import { loadRules } from '../engine/config.js';
import { findProjectRoot } from '../engine/paths.js';
import { readBlocked } from '../io/blockedlog.js';
import { fingerprintPath, readFingerprint, sha256Text, type Fingerprint } from '../io/fingerprint.js';
import { readText } from '../io/json.js';
import type { Stdio } from '../io/stdio.js';
import { paint, shouldColor } from '../ui/term.js';
import { runtimeBin } from './init.js';

function line(io: Stdio, color: boolean, symbol: string, tone: 'green' | 'red' | 'dim', text: string): void {
  io.stdout.write(`${paint(symbol, tone, color)}  ${text}\n`);
}

function lastBlock(projectRoot: string): string {
  const rows = readBlocked(projectRoot);
  for (let i = rows.length - 1; i >= 0; i -= 1) {
    const row = rows[i];
    if (!row || (row.decision !== 'deny' && row.decision !== 'ask')) continue;
    const ids = Array.isArray(row.ruleIds) ? row.ruleIds.join(', ') : '';
    const word = row.decision === 'deny' ? 'BLOCKED' : 'ASKED';
    const ts = typeof row.ts === 'string' ? row.ts : '';
    return `${ts}  ${word}  ${ids}`.trim();
  }
  return 'none';
}

function showFile(
  io: Stdio,
  color: boolean,
  label: string,
  file: string,
  present: boolean,
  fingerprint: Fingerprint | undefined,
): void {
  if (present) line(io, color, '✓', 'green', `hooks  ${label}  ${file}`);
  else line(io, color, '·', 'dim', `hooks  ${label} not installed  ${file}`);
  const stored = fingerprint?.files[file];
  const current = readText(file);
  if (!stored) {
    line(io, color, '·', 'dim', `fingerprint  not recorded for ${file}`);
    return;
  }
  if (current !== undefined && sha256Text(current) === stored) {
    line(io, color, '✓', 'green', `fingerprint  matches  ${file}`);
    return;
  }
  io.stdout.write(
    `Seatbelt: the agent's hook settings changed since \`seatbelt init\` (${file}). If you didn't change them, run \`seatbelt init\` again.\n`,
  );
}

export async function runStatus(io: Stdio, deps?: Parameters<typeof claudeCodeVersion>[0]): Promise<number> {
  const color = shouldColor({ isTTY: io.isTTY, env: io.env });
  const projectRoot = findProjectRoot(io.cwd);
  const loaded = loadRules({ projectRoot });
  for (const warning of loaded.warnings) io.stderr.write(`${warning}\n`);
  const cliPath = runtimeBin().cliPath;
  const home = os.homedir();
  const fingerprint = readFingerprint(projectRoot);
  const targets = [
    { label: 'Claude Code', file: claudeSettingsPath(projectRoot, false, home), present: seatbeltInstalled(projectRoot, false, cliPath, home) },
    { label: 'Cursor', file: cursorHooksPath(projectRoot, false, home), present: cursorInstalled(projectRoot, false, cliPath, home) },
  ];
  const claudeUser = claudeSettingsPath(projectRoot, true, home);
  const cursorUser = cursorHooksPath(projectRoot, true, home);
  if (seatbeltInstalled(projectRoot, true, cliPath, home) || readText(claudeUser) !== undefined) {
    targets.push({ label: 'Claude Code user settings', file: claudeUser, present: seatbeltInstalled(projectRoot, true, cliPath, home) });
  }
  if (cursorInstalled(projectRoot, true, cliPath, home) || readText(cursorUser) !== undefined) {
    targets.push({ label: 'Cursor user settings', file: cursorUser, present: cursorInstalled(projectRoot, true, cliPath, home) });
  }
  for (const target of targets) showFile(io, color, target.label, target.file, target.present, fingerprint);
  if (readText(fingerprintPath(projectRoot)) !== undefined && !fingerprint) {
    line(io, color, '■', 'red', 'fingerprint  unreadable. Run seatbelt init again.');
  }
  const version = await claudeCodeVersion(deps);
  if (!version.found) line(io, color, '·', 'dim', claudeStatusText(version));
  else if (version.ok) line(io, color, '✓', 'green', claudeStatusText(version));
  else line(io, color, '■', 'red', claudeStatusText(version));
  line(io, color, '·', 'dim', `rules  ${loaded.rulesVersion}`);
  line(io, color, '·', 'dim', `last block  ${lastBlock(projectRoot)}`);
  for (const item of loaded.loosened) {
    line(io, color, '·', 'dim', `loosened  ${item.id} ${item.from} → ${item.to} (${item.file})`);
  }
  return 0;
}
