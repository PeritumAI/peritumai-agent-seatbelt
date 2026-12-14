import { existsSync } from 'node:fs';
import os from 'node:os';
import type { AgentEvent, DecideContext, Decision, SnapshotTarget } from '../types.js';
import { escapeForTerminal, truncate } from '../ui/term.js';
import type { BuiltinRule, CustomRule, RuleAction, RuleSet } from './rule-types.js';
import { matcherFor } from './rules/index.js';
import { buildSubject } from './rules/subject.js';
import type { Hit, RuleCtx, Subject, SubjectKind } from './rules/types.js';

interface Found {
  id: string;
  action: RuleAction;
  onSnapshotFail?: 'ask' | 'deny' | 'none';
  message: string;
  failMessage?: string;
  hit: Hit;
  order: number;
  level: 'deny' | 'ask' | 'snapshot' | 'none';
  failedNone: boolean;
  /** True when `snapshotFailed` produced this ask or deny. */
  fromSnapshotFail: boolean;
}

const LEVEL = { deny: 3, ask: 2, snapshot: 1, none: 0 } as const;
const DEFAULT_FAIL = 'Black Box could not save {target} to the 7-day trash first.';

function empty(): Decision {
  return { decision: 'none', ruleIds: [], reasons: [], snapshotTargets: [], targets: [] };
}

function fill(template: string, hit: Hit, tool: string): string {
  const clean = (value: string): string => truncate(escapeForTerminal(value).replace(/[{}]/g, ''), 120);
  const text = template
    .replaceAll('{target}', clean((hit.targets ?? []).join(', ')))
    .replaceAll('{branch}', clean(hit.branch ?? ''))
    .replaceAll('{tool}', clean(tool));
  return truncate(text, 240);
}

function reasonOf(item: Found, tool: string): string {
  if (!item.fromSnapshotFail || (item.level !== 'ask' && item.level !== 'deny')) return fill(item.message, item.hit, tool);
  const note = item.level === 'deny' ? ' Nothing was copied, so this is blocked.' : ' Nothing was copied. The user needs to confirm.';
  return truncate(fill(item.failMessage || DEFAULT_FAIL, item.hit, tool), 240 - note.length) + note;
}

function applies(rule: { tool: string; alsoBash?: boolean }, kind: SubjectKind): boolean {
  if (rule.tool === 'bash') return kind === 'bash';
  if (rule.tool === 'write') return kind === 'write' || (rule.alsoBash === true && kind === 'bash');
  if (rule.tool === 'read') return kind === 'read';
  if (rule.tool === 'mcp') return kind === 'mcp';
  return false;
}

function levelOf(action: RuleAction, policy: 'ask' | 'deny' | 'none', snapshotFailed: boolean): Pick<Found, 'level' | 'failedNone' | 'fromSnapshotFail'> {
  if (action === 'allow') return { level: 'none', failedNone: false, fromSnapshotFail: false };
  if ((action === 'snapshot' || action === 'snapshot+ask') && snapshotFailed) {
    if (policy === 'deny') return { level: 'deny', failedNone: false, fromSnapshotFail: true };
    if (policy === 'none' && action === 'snapshot') return { level: 'snapshot', failedNone: true, fromSnapshotFail: false };
    return { level: 'ask', failedNone: false, fromSnapshotFail: true };
  }
  if (action === 'deny') return { level: 'deny', failedNone: false, fromSnapshotFail: false };
  if (action === 'ask' || action === 'snapshot+ask') return { level: 'ask', failedNone: false, fromSnapshotFail: false };
  if (action === 'snapshot') return { level: 'snapshot', failedNone: false, fromSnapshotFail: false };
  return { level: 'none', failedNone: false, fromSnapshotFail: false };
}

function customHit(rule: CustomRule, subject: Subject): Hit | null {
  if (rule.enabled === false || rule.tool !== subject.kind) return null;
  const texts =
    rule.tool === 'bash'
      ? [subject.command, ...subject.commands.map((cmd) => cmd.text)]
      : rule.tool === 'mcp'
        ? [subject.mcpTool ?? subject.toolName]
        : [subject.filePath ?? ''];
  try {
    const expression = new RegExp(rule.regex, rule.flags ?? '');
    return texts.some((text) => text.length > 0 && expression.test(text)) ? { targets: subject.filePath ? [subject.filePath] : [] } : null;
  } catch {
    return null;
  }
}

function policyOf(items: Found[]): 'ask' | 'deny' | 'none' | undefined {
  const snaps = items.filter((item) => item.action === 'snapshot' || item.action === 'snapshot+ask');
  if (snaps.length === 0) return undefined;
  if (snaps.some((item) => (item.onSnapshotFail ?? 'ask') === 'deny')) return 'deny';
  if (snaps.some((item) => (item.onSnapshotFail ?? 'ask') === 'ask')) return 'ask';
  return 'none';
}

function snapshotTargets(items: Found[]): SnapshotTarget[] {
  const out: SnapshotTarget[] = [];
  for (const item of items) {
    if (item.action !== 'snapshot' && item.action !== 'snapshot+ask') continue;
    if (item.hit.gitPatch) {
      out.push({ path: item.hit.targets?.[0] ?? '', kind: 'git-patch', ruleId: item.id });
      continue;
    }
    const paths = item.hit.targets ?? [];
    if (paths.length === 0) out.push({ path: '', kind: 'path', ruleId: item.id });
    for (const target of paths) out.push({ path: target, kind: 'path', ruleId: item.id });
  }
  return out;
}

function pathsOf(items: Found[]): string[] {
  const out: string[] = [];
  for (const item of items) {
    for (const target of item.hit.targets ?? []) {
      if (target && !out.includes(target)) out.push(target);
    }
  }
  return out;
}

function finish(items: Found[], rules: RuleSet, ctx: DecideContext, tool: string): Decision {
  const active = items.filter((item) => item.level !== 'none' && !item.failedNone);
  const opened = items.filter((item) => item.failedNone);
  active.sort((a, b) => LEVEL[b.level] - LEVEL[a.level] || a.order - b.order);
  const policy = policyOf(items);
  if (active.length === 0 && opened.length > 0) {
    return {
      decision: 'none',
      ruleIds: opened.map((item) => item.id),
      reasons: [],
      snapshotTargets: snapshotTargets(opened),
      targets: pathsOf(opened),
      onSnapshotFail: 'none',
      snapshotFailed: true,
    };
  }
  const best = active[0]?.level ?? 'none';
  if (best === 'none') return empty();
  const reasons = active.map((item) => reasonOf(item, tool));
  const ruleIds = active.map((item) => item.id);
  const targets = pathsOf(active);
  if (best === 'deny') return { decision: 'deny', ruleIds, reasons, snapshotTargets: [], targets };
  const snaps = snapshotTargets(active);
  if (best === 'snapshot' && !ctx.blackBox) {
    const mapped = rules.defaults.snapshotWithoutBlackBox;
    if (mapped === 'deny' || mapped === 'ask') return { decision: mapped, ruleIds, reasons, snapshotTargets: [], targets };
    return empty();
  }
  return {
    decision: best === 'ask' ? 'ask' : 'allow',
    ruleIds,
    reasons,
    snapshotTargets: snaps,
    targets,
    ...(policy ? { onSnapshotFail: policy } : {}),
    ...(ctx.snapshotFailed && policy === 'none' ? { snapshotFailed: true } : {}),
  };
}

function collect(rules: RuleSet, subject: Subject, ctx: RuleCtx, snapshotFailed: boolean): Found[] {
  const found: Found[] = [];
  rules.rules.forEach((rule, order) => considerBuiltin(rule, order, subject, ctx, snapshotFailed, found));
  rules.customRules.forEach((rule, index) => considerCustom(rule, index, subject, snapshotFailed, found));
  return found;
}

function considerBuiltin(rule: BuiltinRule, order: number, subject: Subject, ctx: RuleCtx, snapshotFailed: boolean, found: Found[]): void {
  if (!rule.enabled || !applies(rule, subject.kind)) return;
  const matcher = matcherFor(rule.id);
  if (!matcher) return;
  try {
    const hit = matcher.match(subject, ctx, rule.params);
    if (!hit) return;
    const policy = rule.onSnapshotFail ?? 'ask';
    found.push({
      id: rule.id,
      action: rule.action,
      onSnapshotFail: rule.onSnapshotFail,
      message: rule.message,
      failMessage: rule.failMessage,
      hit,
      order,
      ...levelOf(rule.action, policy, snapshotFailed),
    });
  } catch {
    if (!rule.failClosed) return;
    found.push({
      id: rule.id,
      action: 'deny',
      onSnapshotFail: rule.onSnapshotFail,
      message: rule.message,
      hit: {},
      order,
      level: 'deny',
      failedNone: false,
      fromSnapshotFail: false,
    });
  }
}

function considerCustom(rule: CustomRule, index: number, subject: Subject, snapshotFailed: boolean, found: Found[]): void {
  const hit = customHit(rule, subject);
  if (!hit) return;
  const policy = 'ask' as const;
  found.push({
    id: rule.id,
    action: rule.action,
    message: rule.message,
    failMessage: rule.failMessage,
    hit,
    order: 1000 + index,
    ...levelOf(rule.action, policy, snapshotFailed),
  });
}

function ruleContext(event: AgentEvent, ctx: DecideContext): RuleCtx {
  let known = false;
  let value: string | undefined;
  const out: RuleCtx = {
    cwd: event.cwd,
    projectRoot: ctx.projectRoot,
    home: os.homedir(),
    fileExists(file: string): boolean {
      try {
        return ctx.fileExists ? ctx.fileExists(file) : existsSync(file);
      } catch {
        return false;
      }
    },
  };
  // Git rules read this. Other commands never touch HEAD.
  Object.defineProperty(out, 'branch', {
    enumerable: true,
    configurable: true,
    get(): string | undefined {
      if (!known) {
        known = true;
        value = branchOf(ctx);
      }
      return value;
    },
  });
  return out;
}

function branchOf(ctx: DecideContext): string | undefined {
  try {
    const value = typeof ctx.branch === 'function' ? ctx.branch() : ctx.branch;
    return value || undefined;
  } catch {
    return undefined;
  }
}

/** Strictest matching rule wins. Snapshot-only results map to `snapshotWithoutBlackBox` unless `ctx.blackBox`. */
export function decide(event: AgentEvent, rules: RuleSet, ctx: DecideContext): Decision {
  try {
    const subject = buildSubject(event, rules.defaults.maxInputChars);
    const found = collect(rules, subject, ruleContext(event, ctx), ctx.snapshotFailed === true);
    return finish(found, rules, ctx, subject.mcpTool ?? subject.toolName);
  } catch {
    return empty();
  }
}
