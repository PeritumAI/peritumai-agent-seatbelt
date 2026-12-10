import { decide } from '../engine/decide.js';
import { loadRules } from '../engine/config.js';
import { currentBranch, findProjectRoot } from '../engine/paths.js';
import { claude } from '../agents/claude.js';
import { logDecision, logHookError } from '../io/blockedlog.js';
import type { Stdio } from '../io/stdio.js';

const FAIL_CLOSED_STDERR = 'Seatbelt: blocked this action after an internal error.\n';

function looksFailClosed(text: string): boolean {
  const lower = text.toLowerCase();
  if (/\b(mkfs|diskpart|format-volume|wipefs)\b/.test(lower)) return true;
  if (/\bdd\b/.test(lower) && lower.includes('of=/dev/')) return true;
  if (/(\.claude\/settings|\.seatbelt\/|\.blackbox\/|\.cursor\/hooks\.json)/.test(lower)) return true;
  const deleter = /\b(rm|del|erase|rd|rmdir|remove-item|ri)\b/.test(lower);
  const recursive = /(-[a-z]*r[a-z]*f|--recursive|\/s\b)/.test(lower);
  const rootish = /(^|[\s"'])(~|\/\*?|\$home|%userprofile%|[a-z]:\\)/.test(lower);
  return deleter && recursive && rootish;
}

function safeLog(projectRoot: string, write: () => void): void {
  try {
    write();
  } catch {
    // A log failure must not change the decision or crash the agent.
  }
}

/**
 * One Claude hook payload. Exit 0 and no stdout means "no decision".
 * Exit 2 is only the fail-closed fallback when we already know the action is catastrophic
 * and we could not print a decision.
 */
export function handleClaudeText(
  text: string,
  io: Pick<Stdio, 'stdout' | 'stderr' | 'cwd' | 'env'>,
  deps?: { decide?: typeof decide },
): number {
  const projectOf = (cwd: string): string => {
    try {
      return findProjectRoot(cwd);
    } catch {
      return cwd;
    }
  };
  try {
    const trimmed = text.trim();
    if (!trimmed) return 0;
    const event = claude.parse(trimmed, io.env);
    if (!event) {
      safeLog(projectOf(io.cwd), () => logHookError(projectOf(io.cwd), 'invalid hook input', 1000));
      return 0;
    }
    if (event.kind !== 'pre_tool') return 0;
    const cwd = event.cwd || io.cwd;
    const projectRoot = projectOf(cwd);
    const loaded = loadRules({ projectRoot });
    const choose = deps?.decide ?? decide;
    const decision = choose(event, loaded, {
      projectRoot,
      branch: () => currentBranch(cwd),
      blackBox: false,
    });
    safeLog(projectRoot, () => logDecision(projectRoot, decision, event, loaded.defaults.blockedLogMaxLines));
    const response = claude.respond(decision);
    if (response.stdout) io.stdout.write(response.stdout);
    return response.exitCode;
  } catch (error) {
    const projectRoot = projectOf(io.cwd);
    const message = error instanceof Error ? error.message : 'internal error';
    safeLog(projectRoot, () => logHookError(projectRoot, message, 1000));
    if (looksFailClosed(text)) {
      io.stderr.write(FAIL_CLOSED_STDERR);
      return 2;
    }
    return 0;
  }
}
