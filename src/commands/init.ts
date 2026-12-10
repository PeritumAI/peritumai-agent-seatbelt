import { mkdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { planClaudeInstall } from '../agents/claude-settings.js';
import { findProjectRoot } from '../engine/paths.js';
import { unifiedDiff } from '../io/diff.js';
import { rememberFile } from '../io/fingerprint.js';
import { planGitignore } from '../io/gitignore.js';
import { readText, writeText } from '../io/json.js';
import type { Stdio } from '../io/stdio.js';

const INTRO =
  'Seatbelt will add a hook to {file} so it can stop the most dangerous commands before the agent runs them. Nothing leaves this computer. Review the changes below.';

export function runtimeBin(): { nodePath: string; cliPath: string } {
  const entry = process.argv[1];
  return { nodePath: process.execPath, cliPath: entry ? path.resolve(entry) : path.resolve('dist/cli.js') };
}

function yes(line: string): boolean {
  return /^y(es)?$/i.test(line.trim());
}

function flagsOf(flags: Record<string, string | true>) {
  return {
    claude: flags.claude === true,
    cursor: flags.cursor === true,
    user: flags.user === true,
    yes: flags.yes === true,
    strict: flags.strict === true,
  };
}

export function runInit(flags: Record<string, string | true>, io: Stdio): number {
  const chosen = flagsOf(flags);
  if (!chosen.claude && !chosen.cursor) {
    io.stderr.write('Seatbelt: pass --claude to install the Claude Code hook.\n');
    return 1;
  }
  if (chosen.cursor && !chosen.claude) {
    io.stderr.write('seatbelt init --cursor is not available yet.\n');
    return 1;
  }
  if (chosen.cursor) io.stderr.write('seatbelt init --cursor is not available yet.\n');
  const projectRoot = findProjectRoot(io.cwd);
  const bin = runtimeBin();
  const plan = planClaudeInstall({
    projectRoot,
    user: chosen.user,
    home: os.homedir(),
    nodePath: bin.nodePath,
    cliPath: bin.cliPath,
    strict: chosen.strict,
  });
  if (plan.error) {
    io.stderr.write(`${plan.error}\n`);
    return 1;
  }
  if (plan.blackBox) {
    io.stdout.write('Black Box already includes Seatbelt. No hooks were changed.\n');
    return 0;
  }
  const ignore = planGitignore(projectRoot);
  if (!plan.changed && !ignore.changed) {
    mkdirSync(path.join(projectRoot, '.seatbelt'), { recursive: true });
    const current = readText(plan.file) ?? '';
    rememberFile(projectRoot, plan.file, current);
    io.stdout.write(`Seatbelt is already installed in ${plan.file}.\n`);
    return 0;
  }
  io.stdout.write(`${INTRO.replace('{file}', plan.file)}\n`);
  if (plan.changed) io.stdout.write(unifiedDiff(plan.file, plan.before, plan.after));
  if (ignore.changed) {
    const owned = new Set(ignore.before.split(/\r?\n/).map((item) => item.trim()));
    const added = ignore.after
      .split(/\r?\n/)
      .map((item) => item.trim())
      .filter((item) => item.startsWith('.seatbelt/') && !owned.has(item));
    io.stdout.write(`\n.gitignore will gain: ${added.join(', ')}\n`);
  }
  if (!chosen.yes) {
    io.stdout.write('Apply these changes? [y/N] ');
    if (!yes(io.readLine())) {
      io.stdout.write('No changes written.\n');
      return 0;
    }
  }
  try {
    if (plan.changed) writeText(plan.file, plan.after);
    if (ignore.changed) writeText(ignore.file, ignore.after);
    mkdirSync(path.join(projectRoot, '.seatbelt'), { recursive: true });
    rememberFile(projectRoot, plan.file, plan.changed ? plan.after : (readText(plan.file) ?? ''));
  } catch (error) {
    io.stderr.write(`Seatbelt: could not write the hook settings (${error instanceof Error ? error.message : 'error'}).\n`);
    return 1;
  }
  if (!chosen.yes) askForTeamConfig(projectRoot, io);
  io.stdout.write(`Seatbelt hook installed in ${plan.file}.\n`);
  return 0;
}

function askForTeamConfig(projectRoot: string, io: Stdio): void {
  const file = path.join(projectRoot, '.seatbelt', 'config.json');
  if (readText(file) !== undefined) return;
  io.stdout.write('Create .seatbelt/config.json for the team? It is safe to commit. [y/N] ');
  if (!yes(io.readLine())) return;
  writeText(file, `${JSON.stringify({ rules: {} }, null, 2)}\n`);
  io.stdout.write(`Created ${file}. Commit it to share rule changes with the team.\n`);
}
