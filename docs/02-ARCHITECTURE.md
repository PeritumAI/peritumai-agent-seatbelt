# Architecture

## 1. One hook call
```mermaid
flowchart LR
  A[Agent fires pre-action hook] -->|JSON on stdin| B[seatbelt hook claude|cursor|…]
  B --> N[agents/x.ts: normalise → AgentEvent]
  N --> E[engine/rules.ts decide]
  E -->|deny / ask| L[mask → append line to .seatbelt/blocked.jsonl]
  L --> O[agent-specific response on stdout]
  E -->|none / snapshot-only| S[no output → agent's normal permissions]
```
- Read config once per call; no other file scanning. Target < 80 ms median.
- Internal error → exit 0, no output (fail-open), one line `{"error": …}` to `blocked.jsonl` if possible. `failClosed` rules (root delete, tamper) → deny even on partial failure.

## 2. Library API (`src/index.ts`, semver-stable — Black Box imports it)
```ts
export type Agent = 'claude-code' | 'cursor' | string;
export interface AgentEvent {           // normalised, for ALL hook events (Black Box records them)
  agent: Agent; sessionId: string; cwd: string;
  kind: 'session_start'|'session_end'|'prompt'|'pre_tool'|'post_tool'|'stop'|'subagent_stop'|'notification'|'compact';
  tool?: string; input?: unknown; output?: unknown; prompt?: string; raw: unknown;
  shell?: 'posix'|'powershell'|'cmd'; // set when the adapter knows the shell; otherwise the engine guesses
}
export interface Decision {
  decision: 'allow'|'ask'|'deny'|'none'; ruleIds: string[]; reasons: string[];
  snapshotTargets: SnapshotTarget[]; targets: string[];
  onSnapshotFail?: 'ask'|'deny'|'none'; snapshotFailed?: boolean;
}
export function loadRules(opts: { projectRoot: string; userConfigDir?: string }): RuleSet; // RuleSet.loosened lists less-strict overrides
export function decide(event: AgentEvent, rules: RuleSet, ctx: DecideContext): Decision;
export function parseShell(command: string, opts?: { shell?: 'posix'|'powershell'|'cmd' }): ParsedCommand;
export function maskDeep(value: unknown): { value: unknown; firedRuleIds: string[] };
export function isSeatbeltHook(hook: unknown, cliPath: string): boolean;
export function isBlackBoxHook(hook: unknown): boolean;
export function claudeHookEntry(nodePath: string, cliPath: string, opts?: { strict?: boolean }): Record<string, unknown>; // exec form; onFailure "block" only when strict
export function cursorHookCommand(nodePath: string, cliPath: string, platform?: string): string;
export interface GitLookup { exists(file: string): boolean; isDirectory(file: string): boolean; readFile(file: string): string; }
export function findProjectRoot(cwd: string, deps?: { fs?: GitLookup }): string; // .git walk, no git process
export function currentBranch(cwd: string, deps?: { fs?: GitLookup }): string | undefined;
export interface ListedRule { id: string; tool: string; action: string; severity: string; title: string; enabled: boolean; mark?: string; }
export function listedRules(rules: BuiltinRule[], custom: CustomRule[], loosened?: LoosenedRule[]): ListedRule[];
export function rulesTable(rules: ListedRule[], columns: number, color: boolean): string;
export function rulesJson(rules: ListedRule[]): string;
export function rulesTestEvent(input: { command: string; tool: string; cwd: string }): AgentEvent; // Bash, PowerShell, Monitor → { command }
export function formatRulesTest(decision: Decision, rules: RuleSet, projectRoot: string, color: boolean, opts?: { blackBox?: boolean }): string;
export const CLAUDE_CODE_MIN_VERSION = '2.1.139';
export function claudeCodeVersion(deps?: { platform?: string; run?: (file: string, args: readonly string[]) => Promise<{ stdout: string; stderr: string }> }): Promise<{ found: false } | { found: true; version: string; ok: boolean }>;
export const agents: { claude: AgentAdapter; cursor: AgentAdapter };   // parse(stdin) → AgentEvent; respond(decision, event?) → { stdout, exitCode }
```
`DecideContext` = project root, current git branch lookup (a string or a function; the function runs only when a git rule reads the branch), file-exists check (injected; tests fake them), optional `blackBox`, optional `snapshotFailed`. The branch lookup reads `.git/HEAD`. It does not start a git process. Cursor sets `shell` to `powershell` on Windows and `posix` elsewhere for shell events. Claude leaves `shell` unset: its `Bash` tool is Git Bash.

`agents.claude.respond(decision, event?)` writes `hookEventName` `PreSkillShellCommand` when `event.raw.hook_event_name` is `PreSkillShellCommand`. Otherwise, including when `event` is omitted, it writes `PreToolUse`. Seatbelt installs only synchronous `PreToolUse`.

These names are semver-stable from 1.0.0, because the package has not been published: `CLAUDE_CODE_MIN_VERSION`, `claudeCodeVersion`, `isSeatbeltHook`, `isBlackBoxHook`, `claudeHookEntry`, `cursorHookCommand`, `findProjectRoot`, `currentBranch`, `GitLookup`, `listedRules`, `rulesTable`, `rulesJson`, `formatRulesTest`, `rulesTestEvent`, and `ListedRule`. `claudeHookEntry` is the one exec-form object `init` writes. `findProjectRoot` and `currentBranch` read `.git` and do not start git. `listedRules`, `rulesTable`, `rulesJson`, and `formatRulesTest` are the text of `rules list` and `rules test`. `rulesTestEvent` builds that dry-run event: `Bash`, `PowerShell`, and `Monitor` (any case) use `{ command }`, `mcp` stays `{ tool: command }`, and every other tool uses `{ file_path }`. `formatRulesTest(..., { blackBox: true })` leaves out the line "Seatbelt alone allows this. Snapshot runs when Black Box is installed."

`CLAUDE_CODE_MIN_VERSION` is `2.1.139`. `claudeCodeVersion` runs `claude --version` with `execFile` and a 3 s timeout, with no shell. It parses the first `x.y.z` and sets `ok` when that version is at least 2.1.139, compared numerically (`2.1.99` is older than `2.1.123`). On Windows it tries `claude.exe` first, and when that file is absent it runs `cmd.exe /d /s /c claude.cmd --version`. `init --claude` needs Claude Code 2.1.139 or later.

The entropy rule skips path and URL pieces shorter than 32 characters.

## 3. Files
```
.seatbelt/
  config.json      project rules overrides + custom rules (may be committed — init asks)
  blocked.jsonl    last N deny/ask events, masked (git-ignored)
  fingerprint      sha256 of the agent hook config at init
```
Config precedence: built-in `content/default-rules.json` → user `~/.config/peritumai-seatbelt/config.json` (`%APPDATA%` on Windows) → project `.seatbelt/config.json`. Allowed overrides: `ask → allow`, `enabled: false` for non-failClosed rules, `deny → ask` only with `"override": "deny-to-ask", "reason": "…"`. `failClosed` rules can't be loosened.

## 4. CLI
| Command | Does |
|---|---|
| `seatbelt init [--claude] [--cursor] [--user] [--yes]` | Install pre-action hooks (diff + confirm), `.seatbelt/`, `.gitignore` entry for `blocked.jsonl`, fingerprint. Detects Black Box hooks → says "Black Box already includes Seatbelt" and stops. |
| `seatbelt hook <agent>` | Called by the agent. Never interactive. |
| `seatbelt rules list` / `rules test "<cmd>" [--tool Bash] [--cwd path]` | Table of rules / dry-run. |
| `seatbelt log [--since 2h] [--json]` | Recent blocks and asks. |
| `seatbelt status` | Hooks present? fingerprint matches? rules version, last block. |
| `seatbelt uninstall [--user] [--yes]` | Remove only our entries (diff + confirm). |

## 5. Tamper checks
`SB-TAMPER-*` deny agent edits/shell commands touching `.seatbelt/`, `.blackbox/`, `.claude/settings*.json`, `.cursor/hooks.json`, and running `seatbelt uninstall` / `blackbox uninstall`. `status` compares the hook config with the fingerprint.

## 6. Agents
Adapters in `src/agents/`, contract and roadmap in `05-AGENTS-ROADMAP.md`.
