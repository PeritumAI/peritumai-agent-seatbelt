import os from 'node:os';
import { seatbeltInstalled, claudeSettingsPath } from '../agents/claude-settings.js';
import { loadRules } from '../engine/config.js';
import { findProjectRoot } from '../engine/paths.js';
import { readBlocked } from '../io/blockedlog.js';
import { fingerprintPath, readFingerprint, sha256Text } from '../io/fingerprint.js';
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

export function runStatus(io: Stdio): number {
  const color = shouldColor({ isTTY: io.isTTY, env: io.env });
  const projectRoot = findProjectRoot(io.cwd);
  const loaded = loadRules({ projectRoot });
  for (const warning of loaded.warnings) io.stderr.write(`${warning}\n`);
  const cliPath = runtimeBin().cliPath;
  const home = os.homedir();
  const projectFile = claudeSettingsPath(projectRoot, false, home);
  const userFile = claudeSettingsPath(projectRoot, true, home);
  const targets: { file: string; user: boolean }[] = [{ file: projectFile, user: false }];
  if (userFile !== projectFile && (seatbeltInstalled(projectRoot, true, cliPath, home) || readText(userFile) !== undefined)) {
    targets.push({ file: userFile, user: true });
  }
  const fingerprint = readFingerprint(projectRoot);
  for (const target of targets) {
    const file = target.file;
    const present = seatbeltInstalled(projectRoot, target.user, cliPath, home);
    const label = target.user ? 'Claude Code user settings' : 'Claude Code';
    if (present) line(io, color, '✓', 'green', `hooks  ${label}  ${file}`);
    else line(io, color, '·', 'dim', `hooks  ${label} not installed  ${file}`);
    const stored = fingerprint?.files[file];
    const current = readText(file);
    if (!stored) {
      line(io, color, '·', 'dim', `fingerprint  not recorded for ${file}`);
      continue;
    }
    if (current !== undefined && sha256Text(current) === stored) {
      line(io, color, '✓', 'green', `fingerprint  matches  ${file}`);
    } else {
      io.stdout.write(
        `Seatbelt: the agent's hook settings changed since \`seatbelt init\` (${file}). If you didn't change them, run \`seatbelt init\` again.\n`,
      );
    }
  }
  if (readText(fingerprintPath(projectRoot)) !== undefined && !fingerprint) {
    line(io, color, '■', 'red', 'fingerprint  unreadable. Run seatbelt init again.');
  }
  line(io, color, '·', 'dim', `rules  ${loaded.rulesVersion}`);
  line(io, color, '·', 'dim', `last block  ${lastBlock(projectRoot)}`);
  for (const item of loaded.loosened) {
    line(io, color, '·', 'dim', `loosened  ${item.id} ${item.from} → ${item.to} (${item.file})`);
  }
  return 0;
}
