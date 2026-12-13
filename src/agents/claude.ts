import type { AgentEvent, Decision } from '../types.js';
import { kindFor } from './claude-map.js';
import { hookConfigPaths, planClaudeInstall, planClaudeUninstall } from './claude-settings.js';

function record(value: unknown): Record<string, unknown> | undefined {
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) return value as Record<string, unknown>;
  return undefined;
}

/** Claude Code stdin JSON → AgentEvent. Null when it is not a hook payload. */
export function parse(stdin: string, _env: NodeJS.ProcessEnv): AgentEvent | null {
  const text = stdin.trim();
  if (!text.startsWith('{')) return null;
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  const body = record(data);
  if (!body || typeof body.hook_event_name !== 'string' || body.hook_event_name.length === 0) return null;
  const tool = typeof body.tool_name === 'string' ? body.tool_name : undefined;
  const prompt = typeof body.prompt === 'string' ? body.prompt : undefined;
  return {
    agent: 'claude-code',
    sessionId: typeof body.session_id === 'string' ? body.session_id : '',
    cwd: typeof body.cwd === 'string' ? body.cwd : '',
    kind: kindFor(body.hook_event_name),
    ...(tool ? { tool } : {}),
    ...(body.tool_input !== undefined ? { input: body.tool_input } : {}),
    ...(body.tool_response !== undefined ? { output: body.tool_response } : {}),
    ...(prompt !== undefined ? { prompt } : {}),
    raw: body,
  };
}

/**
 * Decision JSON, or silence.
 * `hookEventName` is `PreSkillShellCommand` when that is the event's original name, and `PreToolUse` otherwise.
 * Seatbelt never returns `allow` or `defer`: silence keeps the user's normal permissions.
 */
export function respond(decision: Decision, event?: AgentEvent): { stdout: string; exitCode: number } {
  if (decision.decision !== 'deny' && decision.decision !== 'ask') return { stdout: '', exitCode: 0 };
  const reason =
    decision.reasons.find((item) => item.trim().length > 0) ?? 'Seatbelt: blocked. Ask the user to run it themselves.';
  const rawName = record(event?.raw)?.hook_event_name;
  const body = {
    hookSpecificOutput: {
      hookEventName: rawName === 'PreSkillShellCommand' ? 'PreSkillShellCommand' : 'PreToolUse',
      permissionDecision: decision.decision,
      permissionDecisionReason: reason,
    },
  };
  return { stdout: `${JSON.stringify(body)}\n`, exitCode: 0 };
}

export const claude = {
  id: 'claude-code',
  parse,
  respond,
  install: planClaudeInstall,
  uninstall: planClaudeUninstall,
  hookConfigPaths,
};
