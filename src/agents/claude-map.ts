import type { AgentEvent } from '../types.js';

/**
 * Every Claude Code hook event from the docs checked on 2026-12-10.
 * Only PreToolUse and PreSkillShellCommand become `pre_tool` (those can deny).
 * Anything else is recorded under the closest AgentEvent kind. Unknown names
 * still parse: Black Box keeps `hook_event_name` on `raw`.
 */
export const CLAUDE_EVENT_KINDS: Record<string, AgentEvent['kind']> = {
  SessionStart: 'session_start',
  Setup: 'session_start',
  SessionEnd: 'session_end',
  UserPromptSubmit: 'prompt',
  UserPromptExpansion: 'prompt',
  PreToolUse: 'pre_tool',
  PreSkillShellCommand: 'pre_tool',
  PostToolUse: 'post_tool',
  PostToolUseFailure: 'post_tool',
  PostToolBatch: 'post_tool',
  Stop: 'stop',
  StopFailure: 'stop',
  SubagentStop: 'subagent_stop',
  Notification: 'notification',
  PreCompact: 'compact',
  PostCompact: 'compact',
  InstructionsLoaded: 'notification',
  MessageDisplay: 'notification',
  PermissionRequest: 'notification',
  PermissionDenied: 'notification',
  SubagentStart: 'notification',
  TaskCreated: 'notification',
  TaskCompleted: 'notification',
  TeammateIdle: 'notification',
  ConfigChange: 'notification',
  CwdChanged: 'notification',
  DirectoryAdded: 'notification',
  FileChanged: 'notification',
  WorktreeCreate: 'notification',
  WorktreeRemove: 'notification',
  PreModelSwitch: 'notification',
  PostModelSwitch: 'notification',
  Elicitation: 'notification',
  ElicitationResult: 'notification',
  Interrupt: 'notification',
};

export const CLAUDE_EVENTS = Object.keys(CLAUDE_EVENT_KINDS);

export function kindFor(name: string): AgentEvent['kind'] {
  return CLAUDE_EVENT_KINDS[name] ?? 'notification';
}
