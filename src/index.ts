import { claude } from './agents/claude.js';
import { cursor } from './agents/cursor.js';
import type { AgentAdapter } from './types.js';

export { CLAUDE_CODE_MIN_VERSION, claudeCodeVersion } from './agents/claude-version.js';
export { isBlackBoxHook, isSeatbeltHook, claudeHookEntry } from './agents/claude-settings.js';
export { cursorHookCommand } from './agents/cursor-settings.js';
export { formatRulesTest, rulesTestEvent } from './commands/rulestest.js';
export { listedRules, rulesJson, rulesTable } from './commands/rules.js';
export type { ListedRule } from './commands/rules.js';
export { loadRules } from './engine/config.js';
export { decide } from './engine/decide.js';
export { maskDeep } from './engine/mask.js';
export { currentBranch, findProjectRoot } from './engine/paths.js';
export type { GitLookup } from './engine/paths.js';
export { parseShell } from './engine/shellparse.js';
export type { BuiltinRule, CustomRule, LoosenedRule, RuleAction, RuleSet } from './engine/rule-types.js';
export type { ParsedCommand, Redirect, ShellKind, SimpleCommand } from './engine/shellparse.js';
export type { Agent, AgentAdapter, AgentEvent, DecideContext, Decision, SnapshotTarget } from './types.js';

export const agents: { claude: AgentAdapter; cursor: AgentAdapter } = { claude, cursor };
