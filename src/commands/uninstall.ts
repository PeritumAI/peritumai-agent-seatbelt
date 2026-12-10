import os from 'node:os';
import { planClaudeUninstall } from '../agents/claude-settings.js';
import { findProjectRoot } from '../engine/paths.js';
import { unifiedDiff } from '../io/diff.js';
import { rememberFile } from '../io/fingerprint.js';
import { writeText } from '../io/json.js';
import type { Stdio } from '../io/stdio.js';
import { runtimeBin } from './init.js';

function yes(line: string): boolean {
  return /^y(es)?$/i.test(line.trim());
}

export function runUninstall(flags: Record<string, string | true>, io: Stdio): number {
  const projectRoot = findProjectRoot(io.cwd);
  const bin = runtimeBin();
  const plan = planClaudeUninstall({
    projectRoot,
    user: flags.user === true,
    home: os.homedir(),
    nodePath: bin.nodePath,
    cliPath: bin.cliPath,
    strict: false,
  });
  if (plan.error) {
    io.stderr.write(`${plan.error}\n`);
    return 1;
  }
  if (!plan.changed) {
    io.stdout.write(`Seatbelt is not installed in ${plan.file}.\n`);
    return 0;
  }
  io.stdout.write(`Seatbelt will remove its hook from ${plan.file}. Other hooks stay. Review the changes below.\n`);
  io.stdout.write(unifiedDiff(plan.file, plan.before, plan.after));
  if (flags.yes !== true) {
    io.stdout.write('Apply these changes? [y/N] ');
    if (!yes(io.readLine())) {
      io.stdout.write('No changes written.\n');
      return 0;
    }
  }
  try {
    writeText(plan.file, plan.after);
    rememberFile(projectRoot, plan.file, plan.after);
  } catch (error) {
    io.stderr.write(`Seatbelt: could not update the hook settings (${error instanceof Error ? error.message : 'error'}).\n`);
    return 1;
  }
  io.stdout.write(`Removed Seatbelt's hook from ${plan.file}.\n`);
  return 0;
}
