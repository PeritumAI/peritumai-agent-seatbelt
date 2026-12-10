export type RuleAction = 'deny' | 'ask' | 'snapshot' | 'snapshot+ask' | 'allow';

export interface BuiltinRule {
  id: string;
  tool: string;
  action: RuleAction;
  severity: string;
  enabled: boolean;
  title: string;
  message: string;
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
  enabled?: boolean;
}

export interface RuleDefaults {
  maxInputChars: number;
  snapshotWithoutBlackBox: string;
  blockedLogMaxLines: number;
}

export interface RuleSet {
  rulesVersion: string;
  defaults: RuleDefaults;
  rules: BuiltinRule[];
  customRules: CustomRule[];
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

function rank(action: RuleAction): number {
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
  if (next === base || rank(next) >= rank(base)) return undefined;
  if (failClosed) return 'failClosed rules cannot be loosened';
  if (base === 'ask' && next === 'allow') return undefined;
  if (base === 'deny' && next === 'ask') {
    if (patch.override === 'deny-to-ask' && patch.reason?.trim()) return undefined;
    return 'deny to ask requires override "deny-to-ask" and a reason';
  }
  if (base === 'deny' && next === 'allow') return 'deny cannot change to allow';
  return 'that action change is not allowed';
}
