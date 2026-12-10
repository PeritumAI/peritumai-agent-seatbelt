# Agents roadmap — "add lots of agents, including open source"

Your answer (2026-12-01): to be useful, Seatbelt and Black Box need many agents, open-source ones too. This is the plan. **Hook support changes fast — every "status" below is unverified and must be checked against each project's current docs before building its adapter.**

## 1. Three ways to plug in

| Level | How | Can block? | Used for |
|---|---|---|---|
| **A. Native hooks** | The agent calls our command before a tool runs and obeys allow/ask/deny | Yes | Claude Code, Cursor, and any agent with a pre-tool hook |
| **B. Shell wrapper** | The agent lets you set the shell or command runner it uses → point it at `seatbelt exec -- <command>`, which decides first, then runs or refuses | Shell commands only | Agents with a configurable shell/terminal command but no hooks |
| **C. Plugin / extension** | A small plugin in the agent's own plugin system calls the Seatbelt library | Depends on the plugin API | Open-source agents with plugin APIs |

Black Box can also record agents with no blocking at all (level D: watch file changes + git, later).

## 2. Candidates (check each in April; order = guess at value)

| Agent | Open source? | Likely level | Notes |
|---|---|---|---|
| Claude Code | No | A | v1 |
| Cursor | No | A | v1 |
| OpenAI Codex CLI | Yes | A/B (check) | Large user base |
| Google Gemini CLI | Yes | A/B (check) | Large user base |
| GitHub Copilot (agent mode / CLI) | Partly | A/C (check) | Biggest reach in companies |
| Windsurf | No | A (check) | |
| Cline | Yes | A/C (check) | VS Code extension, popular |
| Roo Code / Kilo Code | Yes | A/C (check) | Cline forks |
| OpenCode | Yes | C (plugins, check) | |
| Goose | Yes | C/B (check) | |
| Aider | Yes | B (check) | |
| OpenHands | Yes | B/C (check) | Runs in a sandbox already |
| Continue | Yes | C (check) | |
| Amp, Kiro, others | No | check | |

**April target:** Claude Code + Cursor in v1.0, then **two more by the end of April** (pick the two with native hooks and the most users when you check), then one new agent every 2–4 weeks as a small release — each is a cheap "now works with X" announcement.

## 3. Adapter contract (`src/agents/<name>.ts`)
```ts
interface AgentAdapter {
  id: string;                                   // 'codex-cli'
  parse(stdin: string, env: NodeJS.ProcessEnv): AgentEvent | null;   // null = not ours / ignore
  respond(d: Decision): { stdout: string; exitCode: number };        // agent-specific format
  install(opts): ConfigChange;                  // what init writes (diff-able)
  uninstall(opts): ConfigChange;
  hookConfigPaths(projectRoot, user: boolean): string[];             // for fingerprint + tamper rules
}
```
Every adapter ships with: fixture stdin JSON for each event, expected stdout/exit code, an entry in `docs/03-AGENT-HOOKS.md` with the source link and the date it was checked, and its config paths added to `SB-TAMPER-*`.

## 4. Level B — `seatbelt exec`
`seatbelt exec [--agent name] -- <command …>`: parse → decide → deny prints the message to stderr and exits 126; ask prompts on the TTY if there is one, otherwise denies with "needs confirmation"; allow `exec`s the command with inherited stdio. Ship it with the first agent that needs it, not before.
