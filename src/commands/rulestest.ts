import { isInside } from '../engine/paths.js';
import type { RuleSet } from '../engine/rule-types.js';
import type { AgentEvent, Decision } from '../types.js';
import { escapeForTerminal, formatStatus, paint } from '../ui/term.js';

const SHELL_TOOLS = new Set(['bash', 'powershell', 'monitor']);

function titleOf(id: string, rules: RuleSet): string {
  const builtin = rules.rules.find((rule) => rule.id === id);
  if (builtin) return builtin.title;
  return rules.customRules.find((rule) => rule.id === id)?.message ?? '';
}

function inputOf(command: string, tool: string): { command: string } | { tool: string } | { file_path: string } {
  if (tool === 'mcp') return { tool: command };
  if (SHELL_TOOLS.has(tool)) return { command };
  return { file_path: command };
}

/** Event `rules test` decides. Shell tools carry `{ command }`. `mcp` stays `{ tool }`. */
export function rulesTestEvent(input: { command: string; tool: string; cwd: string }): AgentEvent {
  const lower = input.tool.toLowerCase();
  const tool = lower === 'mcp' ? input.command : input.tool;
  return {
    agent: 'claude-code',
    sessionId: 'rules-test',
    cwd: input.cwd,
    kind: 'pre_tool',
    tool,
    input: inputOf(input.command, lower),
    raw: { command: input.command, tool },
  };
}

/**
 * Dry-run text. Icon plus word, then the rule and the target.
 * Allow with snapshot targets leaves out the message line. A dry run saves nothing.
 * `{ blackBox: true }` also leaves out the note that Seatbelt alone allows a snapshot.
 */
export function formatRulesTest(
  decision: Decision,
  rules: RuleSet,
  projectRoot: string,
  color: boolean,
  opts?: { blackBox?: boolean },
): string {
  const quiet = decision.decision === 'none' && decision.ruleIds.length === 0 && decision.snapshotTargets.length === 0;
  if (quiet) return `${formatStatus('ok', color)}  no matching rule\n`;
  const id = decision.ruleIds[0] ?? '';
  const head =
    decision.decision === 'deny'
      ? formatStatus('blocked', color)
      : decision.decision === 'ask'
        ? formatStatus('asked', color)
        : decision.snapshotTargets.length > 0
          ? paint('· SNAPSHOT', 'dim', color)
          : formatStatus('ok', color);
  const lines = [`${head}  ${id}  ${escapeForTerminal(titleOf(id, rules))}`.trimEnd()];
  const also = decision.ruleIds.slice(1);
  if (also.length > 0) lines.push(`  also     ${also.join(', ')}`);
  const target = decision.targets[0] ?? decision.snapshotTargets[0]?.path;
  if (target) {
    const note = isInside(projectRoot, target) ? '' : `  (outside ${projectRoot})`;
    lines.push(`  target   ${escapeForTerminal(target)}${note}`);
  }
  const snapshotAllow = decision.decision === 'allow' && decision.snapshotTargets.length > 0;
  if (decision.reasons[0] && !snapshotAllow) lines.push(`  message  ${decision.reasons[0]}`);
  if (decision.snapshotTargets.length > 0 && decision.decision === 'allow' && opts?.blackBox !== true) {
    lines.push('  note     Seatbelt alone allows this. Snapshot runs when Black Box is installed.');
  }
  return `${lines.join('\n')}\n`;
}
