import type { BuiltinRule, CustomRule, LoosenedRule } from '../engine/rule-types.js';
import { escapeForTerminal, paint, truncate } from '../ui/term.js';

export interface ListedRule {
  id: string;
  tool: string;
  action: string;
  severity: string;
  title: string;
  enabled: boolean;
  /** Present when a config layer made the rule less strict, for example `ask → allow (project)`. */
  mark?: string;
}

function layerOf(file: string): string {
  return file.replace(/\\/g, '/').includes('/.seatbelt/') ? 'project' : 'user';
}

export function loosenMark(id: string, loosened: LoosenedRule[]): string | undefined {
  const hits = loosened.filter((item) => item.id === id);
  const chosen = hits.find((item) => item.to === 'disabled') ?? hits[hits.length - 1];
  if (!chosen) return undefined;
  return `${chosen.from} → ${chosen.to} (${layerOf(chosen.file)})`;
}

/** Built-in rules, then custom rules, in the order `rules list` prints. */
export function listedRules(rules: BuiltinRule[], custom: CustomRule[], loosened: LoosenedRule[] = []): ListedRule[] {
  return [
    ...rules.map((rule) => ({
      id: rule.id,
      tool: rule.tool,
      action: rule.action,
      severity: rule.severity,
      title: rule.title,
      enabled: rule.enabled,
      ...(loosenMark(rule.id, loosened) ? { mark: loosenMark(rule.id, loosened) } : {}),
    })),
    ...custom.map((rule) => ({
      id: rule.id,
      tool: rule.tool,
      action: rule.action,
      severity: 'custom',
      title: rule.message,
      enabled: rule.enabled !== false,
    })),
  ];
}

/** Pretty-printed JSON and a trailing newline, the same text as `rules list --json`. */
export function rulesJson(rules: ListedRule[]): string {
  return `${JSON.stringify(rules, null, 2)}\n`;
}

/** Width-aware table and a trailing newline, the same text as `rules list`. */
export function rulesTable(rules: ListedRule[], columns: number, color: boolean): string {
  const header = ['ID', 'TOOL', 'ACTION', 'SEVERITY', 'TITLE'];
  const body = rules.map((rule) => {
    const action = rule.mark ?? (rule.enabled ? rule.action : `${rule.action} disabled`);
    return [rule.id, rule.tool, action, rule.severity, escapeForTerminal(rule.title)];
  });
  const widths = header.map((label, index) =>
    Math.max(label.length, ...body.map((row) => row[index]?.length ?? 0)),
  );
  const gaps = 8;
  const fixed = (widths[0] ?? 0) + (widths[1] ?? 0) + (widths[2] ?? 0) + (widths[3] ?? 0) + gaps;
  widths[4] = Math.max(8, Math.min(widths[4] ?? 8, Math.max(8, columns - fixed)));
  const line = (cells: string[], paintAction: boolean): string =>
    cells
      .map((cell, index) => {
        const width = widths[index] ?? cell.length;
        const fitted = index === 4 ? truncate(cell, width).padEnd(width) : cell.padEnd(width);
        if (paintAction && index === 2) return paint(fitted, actionColor(cell), true);
        return fitted;
      })
      .join('  ');
  return [line(header, false), ...body.map((row) => line(row, color))].join('\n') + '\n';
}

function actionColor(action: string): 'red' | 'amber' | 'dim' {
  if (action.startsWith('deny')) return 'red';
  if (action.startsWith('ask') || action.startsWith('snapshot+ask')) return 'amber';
  return 'dim';
}
