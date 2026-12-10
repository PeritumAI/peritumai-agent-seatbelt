# AGENTS.md — instructions for the coding agent (Cursor)

> **Start here:** `CURSOR-INSTRUCTIONS.md` is the master instruction file (phases, kickoff prompt, acceptance checks, report format). It wins over `prompts/` when they differ; `docs/` win on wording, logic and data.

You are building **PeritumAI Agent Seatbelt**: a Node.js + TypeScript CLI and library that plugs into AI coding agents' pre-action hooks (Claude Code first, then Cursor, then more) and blocks or asks on dangerous commands, file edits, reads and MCP calls. **PeritumAI Agent Black Box** (separate repo) imports this package's engine, so the engine API is public and stable. Read before any task:

1. `docs/01-PRODUCT-SPEC.md`
2. `docs/02-ARCHITECTURE.md`
3. `docs/03-AGENT-HOOKS.md` — **verify against the official docs before relying on it**; if they differ, follow the official docs and update the file.
4. `docs/04-RULES-ENGINE.md` — implement exactly; data-driven tests.
5. `docs/05-AGENTS-ROADMAP.md` (adapter contract)
6. `docs/06-CONTENT-GUIDE.md`
7. The current task file in `prompts/`.

**While developing:** you may yourself be running under hooks. Never install Seatbelt hooks into *this* repository's own agent config. Test in temp directories created by the tests.

## Stack (do not change without asking)
- Node ≥ 22 (develop on the current Active LTS, 24 or newer; Node 20 reached end of life on 2026-04-30), TypeScript strict, ESM. **Zero runtime dependencies** (Node built-ins only).
- Build: `tsup` → `dist/cli.js` (shebang, the CLI) **and** `dist/index.js` + `.d.ts` (the library: `decide`, `parseShell`, `loadRules`, `maskDeep`, `agents.claude`, `agents.cursor`, types). Dev deps: typescript, tsup, vitest, @types/node, eslint.
- Tests: Vitest; integration tests spawn `node dist/cli.js` with fixture JSON on stdin in `fs.mkdtemp` directories.
- Cross-platform: Windows (PowerShell, Git Bash), macOS, Linux.

## Commands
`npm run build` · `npm test` · `npm run lint` (eslint + `tsc --noEmit`)

## Project layout (target)
```
content/            default-rules.json, protect-secrets.json
src/
  index.ts          public library API (semver-stable)
  cli.ts            small own argument parser, command dispatch
  commands/         init, hook, rules, status, log, uninstall
  agents/           claude.ts, cursor.ts (normalise ALL hook events → AgentEvent; format decisions back)
  engine/           shellparse.ts, rules/ (one file per rule family), decide.ts, config.ts, paths.ts, mask.ts
  ui/               term.ts
tests/
```

## Hard rules
- A hook call never crashes the agent's session: internal error → exit 0, no decision (fail-open) — except `failClosed` rules → deny. Document every fail-open path.
- Hook calls finish in < 1 s worst case; target < 80 ms median.
- No network, no telemetry. Secrets masked before anything is written (`.seatbelt/blocked.jsonl`).
- Never modify files outside `.seatbelt/` and the agent config files that `init`/`uninstall` manage (show diff, ask, unless `--yes`).
- Public API changes = semver; Black Box depends on it.
- Files ≤ ~250 lines; commit after each task; **do not push or publish**.

## Definition of done
lint/test/build pass · acceptance checks ✓/✗ · tested on Windows and one Unix · summary + deviations + open questions.
