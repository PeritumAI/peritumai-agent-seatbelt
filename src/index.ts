import { claude } from './agents/claude.js';
import { cursor } from './agents/cursor.js';
import type { AgentAdapter } from './types.js';

export { loadRules } from './engine/config.js';
export { decide } from './engine/decide.js';
export { maskDeep } from './engine/mask.js';
export { parseShell } from './engine/shellparse.js';
export type { BuiltinRule, CustomRule, LoosenedRule, RuleAction, RuleSet } from './engine/rule-types.js';
export type { ParsedCommand, Redirect, ShellKind, SimpleCommand } from './engine/shellparse.js';
export type { Agent, AgentAdapter, AgentEvent, DecideContext, Decision, SnapshotTarget } from './types.js';

export const agents: { claude: AgentAdapter; cursor: AgentAdapter } = { claude, cursor };
