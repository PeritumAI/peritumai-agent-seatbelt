import type { AgentEvent } from '../types.js';

/**
 * Agents Window events from the docs checked on 2026-12-10.
 * Permission hooks that can still block are `pre_tool`. Seatbelt only decides
 * for the four it installs; the other names stay parseable for Black Box.
 */
export const CURSOR_EVENT_KINDS: Record<string, AgentEvent['kind']> = {
  sessionStart: 'session_start',
  sessionEnd: 'session_end',
  beforeSubmitPrompt: 'prompt',
  preToolUse: 'pre_tool',
  beforeShellExecution: 'pre_tool',
  beforeMCPExecution: 'pre_tool',
  beforeReadFile: 'pre_tool',
  beforeTabFileRead: 'pre_tool',
  postToolUse: 'post_tool',
  postToolUseFailure: 'post_tool',
  afterShellExecution: 'post_tool',
  afterMCPExecution: 'post_tool',
  afterFileEdit: 'post_tool',
  afterTabFileEdit: 'post_tool',
  subagentStop: 'subagent_stop',
  stop: 'stop',
  preCompact: 'compact',
  subagentStart: 'notification',
  afterAgentResponse: 'notification',
  afterAgentThought: 'notification',
  workspaceOpen: 'notification',
};

export const CURSOR_EVENTS = Object.keys(CURSOR_EVENT_KINDS);

export function kindFor(name: string): AgentEvent['kind'] {
  return CURSOR_EVENT_KINDS[name] ?? 'notification';
}
