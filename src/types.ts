export type Agent = 'claude-code' | 'cursor' | string;

export interface AgentEvent {
  agent: Agent;
  sessionId: string;
  cwd: string;
  kind:
    | 'session_start'
    | 'session_end'
    | 'prompt'
    | 'pre_tool'
    | 'post_tool'
    | 'stop'
    | 'subagent_stop'
    | 'notification'
    | 'compact';
  tool?: string;
  input?: unknown;
  output?: unknown;
  prompt?: string;
  /**
   * Shell that will run a command, when the adapter knows it.
   * Omit it and the engine guesses. Cursor sets this for shell events.
   */
  shell?: 'posix' | 'powershell' | 'cmd';
  raw: unknown;
}

export interface SnapshotTarget {
  path: string;
  kind: 'path' | 'git-patch';
  ruleId: string;
}

export interface Decision {
  decision: 'allow' | 'ask' | 'deny' | 'none';
  ruleIds: string[];
  reasons: string[];
  snapshotTargets: SnapshotTarget[];
  /** Paths named by the matched rules. Empty when a rule names none. */
  targets: string[];
  /**
   * Strictest `onSnapshotFail` among snapshot rules that matched.
   * `none` means a failed snapshot does not ask and does not deny.
   */
  onSnapshotFail?: 'ask' | 'deny' | 'none';
  /**
   * Set when `ctx.snapshotFailed` is true and the applied policy is `none`.
   * The hook writes a `snapshot-failed` line to `.seatbelt/blocked.jsonl`.
   */
  snapshotFailed?: boolean;
}

export interface DecideContext {
  projectRoot: string;
  /** Current git branch, or a lookup. Tests fake this. A throw is an unknown branch. */
  branch?: string | (() => string | undefined);
  /** Tests fake this. A throw is treated as "file not found". */
  fileExists?: (path: string) => boolean;
  /** Black Box will honour snapshot targets. Omit it for Seatbelt alone. */
  blackBox?: boolean;
  /** A snapshot of the matched targets could not be saved. */
  snapshotFailed?: boolean;
}

export interface AgentAdapter {
  id: string;
  parse(stdin: string, env: NodeJS.ProcessEnv): AgentEvent | null;
  /**
   * Claude writes `PreSkillShellCommand` when that is the event's original name, and `PreToolUse` otherwise.
   * Cursor uses the event to choose its response shape. Omit it and Cursor uses the shell shape.
   */
  respond(decision: Decision, event?: AgentEvent): { stdout: string; exitCode: number };
}
