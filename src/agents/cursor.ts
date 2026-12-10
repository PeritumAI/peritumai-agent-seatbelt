import type { AgentEvent, Decision } from '../types.js';
import { kindFor } from './cursor-map.js';
import { hookConfigPaths, planCursorInstall, planCursorUninstall } from './cursor-settings.js';

/** Windows Agents Window shell commands run in PowerShell. Other platforms use a POSIX shell. */
export function cursorShell(platform: NodeJS.Platform): 'posix' | 'powershell' {
  return platform === 'win32' ? 'powershell' : 'posix';
}

/** Shown when Cursor would ignore an ask, so Seatbelt blocks instead. */
export const CURSOR_CANT_ASK =
  "Seatbelt can't ask in Cursor for this action, so it was blocked. Run it yourself, or allow it in `.seatbelt/config.json`.";

function record(value: unknown): Record<string, unknown> | undefined {
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) return value as Record<string, unknown>;
  return undefined;
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

export function hookEventName(event: AgentEvent | undefined): string {
  return text(record(event?.raw)?.hook_event_name) ?? '';
}

function cwdOf(body: Record<string, unknown>): string {
  const cwd = text(body.cwd);
  if (cwd) return cwd;
  const roots = body.workspace_roots;
  if (!Array.isArray(roots)) return '';
  return text(roots[0]) ?? '';
}

function toolOf(body: Record<string, unknown>): { tool?: string; input?: unknown; prompt?: string; shell?: 'posix' | 'powershell' } {
  const name = text(body.hook_event_name) ?? '';
  if (name === 'beforeShellExecution' || name === 'afterShellExecution') {
    return { tool: 'Shell', input: { command: text(body.command) ?? '' }, shell: cursorShell(process.platform) };
  }
  if (name === 'beforeMCPExecution' || name === 'afterMCPExecution') {
    const toolName = text(body.tool_name) ?? 'tool';
    const server = text(body.mcp_server_name) ?? 'mcp';
    return { tool: `mcp__${server}__${toolName}`, input: { tool: toolName } };
  }
  if (name === 'beforeReadFile' || name === 'beforeTabFileRead') {
    return { tool: 'Read', input: { file_path: text(body.file_path) ?? '' } };
  }
  if (name === 'preToolUse' || name === 'postToolUse' || name === 'postToolUseFailure') {
    const toolName = text(body.tool_name) ?? '';
    if (toolName.startsWith('MCP:')) {
      const tool = toolName.slice(4);
      return { tool: `mcp__cursor__${tool}`, input: { tool } };
    }
    return { tool: toolName, ...(body.tool_input !== undefined ? { input: body.tool_input } : {}) };
  }
  if (name === 'afterFileEdit' || name === 'afterTabFileEdit') {
    return { tool: 'Write', input: { file_path: text(body.file_path) ?? '' } };
  }
  if (name === 'beforeSubmitPrompt') return { prompt: text(body.prompt) ?? '' };
  return {};
}

/** Cursor stdin JSON → AgentEvent. Null when it is not a hook payload. File contents stay out of `input`. */
export function parse(stdin: string, _env: NodeJS.ProcessEnv): AgentEvent | null {
  const incoming = stdin.trim();
  if (!incoming.startsWith('{')) return null;
  let data: unknown;
  try {
    data = JSON.parse(incoming);
  } catch {
    return null;
  }
  const body = record(data);
  const name = text(body?.hook_event_name);
  if (!body || !name) return null;
  const named = toolOf(body);
  return {
    agent: 'cursor',
    sessionId: text(body.conversation_id) ?? text(body.session_id) ?? '',
    cwd: cwdOf(body),
    kind: kindFor(name),
    ...(named.tool ? { tool: named.tool } : {}),
    ...(named.input !== undefined ? { input: named.input } : {}),
    ...(named.prompt !== undefined ? { prompt: named.prompt } : {}),
    ...(named.shell ? { shell: named.shell } : {}),
    raw: body,
  };
}

export interface CursorView {
  permission: 'deny' | 'ask' | 'none';
  message: string;
  shape: 'none' | 'shell' | 'read' | 'tool';
}

function ruleMessage(decision: Decision): string {
  return decision.reasons.find((item) => item.trim().length > 0) ?? 'Seatbelt: blocked. Ask the user to run it themselves.';
}

function cantAsk(decision: Decision): string {
  const id = decision.ruleIds.find((item) => item.startsWith('SB-')) ?? 'SB';
  return `Seatbelt rule ${id}: ${CURSOR_CANT_ASK}`;
}

/**
 * Shell and MCP can ask. `beforeReadFile` and `preToolUse` cannot, so an ask becomes a deny.
 * With no event, the shell shape is used. Pass the event for a read or a Write/Delete.
 */
export function presentCursor(decision: Decision, event?: AgentEvent): CursorView {
  if (decision.decision !== 'deny' && decision.decision !== 'ask') {
    return { permission: 'none', message: '', shape: 'none' };
  }
  const name = hookEventName(event);
  const shape = name === 'beforeReadFile' || name === 'beforeTabFileRead' ? 'read' : name === 'preToolUse' ? 'tool' : 'shell';
  if (decision.decision === 'ask' && shape !== 'shell') {
    return { permission: 'deny', message: cantAsk(decision), shape };
  }
  return { permission: decision.decision, message: ruleMessage(decision), shape };
}

/** One JSON object, or silence. Silence is the pass-through. Seatbelt does not print `allow`. */
export function respond(decision: Decision, event?: AgentEvent): { stdout: string; exitCode: number } {
  const view = presentCursor(decision, event);
  if (view.permission === 'none') return { stdout: '', exitCode: 0 };
  const body: Record<string, string> = { permission: view.permission };
  if (view.shape !== 'read' || view.message) body.user_message = view.message;
  if (view.shape === 'shell' || view.shape === 'tool') body.agent_message = view.message;
  return { stdout: `${JSON.stringify(body)}\n`, exitCode: 0 };
}

/** Events Seatbelt installs. `preToolUse` is only Write and Delete; shell asks stay on `beforeShellExecution`. */
export function cursorActs(event: AgentEvent): boolean {
  const name = hookEventName(event);
  if (name === 'beforeShellExecution' || name === 'beforeMCPExecution' || name === 'beforeReadFile') return true;
  if (name !== 'preToolUse') return false;
  const tool = (event.tool ?? '').toLowerCase();
  return tool === 'write' || tool === 'delete';
}

export const cursor = {
  id: 'cursor',
  parse,
  respond,
  install: planCursorInstall,
  uninstall: planCursorUninstall,
  hookConfigPaths,
};
