import { isInside } from '../engine/paths.js';
import type { RuleSet } from '../engine/rule-types.js';
import type { Decision } from '../types.js';
import { escapeForTerminal, formatStatus, paint } from '../ui/term.js';

function titleOf(id: string, rules: RuleSet): string {
  const builtin = rules.rules.find((rule) => rule.id === id);
  if (builtin) return builtin.title;
  return rules.customRules.find((rule) => rule.id === id)?.message ?? '';
}

/** Dry-run text. Icon plus word, then the rule, the target and the agent message. */
export function formatRulesTest(decision: Decision, rules: RuleSet, projectRoot: string, color: boolean): string {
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
  if (decision.reasons[0]) lines.push(`  message  ${decision.reasons[0]}`);
  if (decision.snapshotTargets.length > 0 && decision.decision === 'allow') {
    lines.push('  note     Seatbelt alone allows this. Snapshot runs when Black Box is installed.');
  }
  return `${lines.join('\n')}\n`;
}
