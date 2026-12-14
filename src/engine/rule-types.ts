export type RuleAction = 'deny' | 'ask' | 'snapshot' | 'snapshot+ask' | 'allow';

export interface BuiltinRule {
  id: string;
  tool: string;
  action: RuleAction;
  severity: string;
  enabled: boolean;
  title: string;
  message: string;
  /** Shown instead of `message` when a failed snapshot raised this rule to ask or deny. */
  failMessage?: string;
  failClosed?: boolean;
  params?: Record<string, unknown>;
  onSnapshotFail?: 'ask' | 'deny' | 'none';
  override?: string;
  reason?: string;
  alsoBash?: boolean;
}

export interface CustomRule {
  id: string;
  tool: 'bash' | 'write' | 'read' | 'mcp';
  regex: string;
  flags?: string;
  action: RuleAction;
  message: string;
  /** Same placeholders as `message`. Used only when a failed snapshot raised this rule to ask or deny. */
  failMessage?: string;
  enabled?: boolean;
}

export interface RuleDefaults {
  maxInputChars: number;
  snapshotWithoutBlackBox: string;
  blockedLogMaxLines: number;
}

/** A user or project layer made this rule less strict than the built-in action. */
export interface LoosenedRule {
  id: string;
  from: string;
  to: string;
  file: string;
}

export interface RuleSet {
  rulesVersion: string;
  defaults: RuleDefaults;
  rules: BuiltinRule[];
  customRules: CustomRule[];
  /** Less-strict overrides. `decide` does not read this. */
  loosened: LoosenedRule[];
  /** Library callers print these. `loadRules` itself stays silent (hook fail-open). */
  warnings: string[];
}

export interface RulePatch {
  action?: RuleAction;
  enabled?: boolean;
  override?: string;
  reason?: string;
}

export function isRuleAction(value: unknown): value is RuleAction {
  return (
    value === 'deny' ||
    value === 'ask' ||
    value === 'snapshot' ||
    value === 'snapshot+ask' ||
    value === 'allow'
  );
}

export function actionRank(action: RuleAction): number {
  if (action === 'deny') return 4;
  if (action === 'ask' || action === 'snapshot+ask') return 3;
  if (action === 'snapshot') return 1;
  return 0;
}

/** Undefined means the change is allowed. Otherwise a short reason. */
export function actionRefusal(
  base: RuleAction,
  next: RuleAction,
  failClosed: boolean,
  patch: RulePatch,
): string | undefined {
  if (next === base || actionRank(next) >= actionRank(base)) return undefined;
  if (failClosed) return 'failClosed rules cannot be loosened';
  if (base === 'ask' && next === 'allow') return undefined;
  if (base === 'deny' && next === 'ask') {
    if (patch.override === 'deny-to-ask' && patch.reason?.trim()) return undefined;
    return 'deny to ask requires override "deny-to-ask" and a reason';
  }
  if (base === 'deny' && next === 'allow') return 'deny cannot change to allow';
  return 'that action change is not allowed';
}
