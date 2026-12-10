import os from 'node:os';
import { planClaudeUninstall, type HookPlan } from '../agents/claude-settings.js';
import { planCursorUninstall } from '../agents/cursor-settings.js';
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
  const opts = {
    projectRoot,
    user: flags.user === true,
    home: os.homedir(),
    nodePath: bin.nodePath,
    cliPath: bin.cliPath,
    strict: false,
  };
  const claude = flags.claude === true;
  const cursor = flags.cursor === true;
  const plans: HookPlan[] = [];
  if (claude || !cursor) plans.push(planClaudeUninstall(opts));
  if (cursor || !claude) plans.push(planCursorUninstall(opts));
  const failed = plans.find((plan) => plan.error);
  if (failed?.error) {
    io.stderr.write(`${failed.error}\n`);
    return 1;
  }
  const changed = plans.filter((plan) => plan.changed);
  if (changed.length === 0) {
    io.stdout.write(`Seatbelt is not installed in ${plans.map((plan) => plan.file).join(', ')}.\n`);
    return 0;
  }
  for (const plan of changed) {
    io.stdout.write(`Seatbelt will remove its hook from ${plan.file}. Other hooks stay. Review the changes below.\n`);
    io.stdout.write(unifiedDiff(plan.file, plan.before, plan.after));
  }
  if (flags.yes !== true) {
    io.stdout.write('Apply these changes? [y/N] ');
    if (!yes(io.readLine())) {
      io.stdout.write('No changes written.\n');
      return 0;
    }
  }
  try {
    for (const plan of changed) {
      writeText(plan.file, plan.after);
      rememberFile(projectRoot, plan.file, plan.after);
    }
  } catch (error) {
    io.stderr.write(`Seatbelt: could not update the hook settings (${error instanceof Error ? error.message : 'error'}).\n`);
    return 1;
  }
  io.stdout.write(`Removed Seatbelt's hook from ${changed.map((plan) => plan.file).join(', ')}.\n`);
  return 0;
}
