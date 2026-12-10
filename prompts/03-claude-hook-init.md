# Task 03 — Claude Code adapter, hook command, init / uninstall / status / log

Read `docs/03-AGENT-HOOKS.md` §1 — **first verify it against the current official Claude Code hooks documentation**; note differences in your summary and update the doc (with the date and link).

## Do
1. `src/agents/claude.ts` implementing the adapter contract (`05-AGENTS-ROADMAP.md` §3): `parse` for **every** Claude Code hook event (Black Box needs them) → `AgentEvent`; `respond(decision)` → PreToolUse JSON with `permissionDecision` `deny`/`ask` + reason, or empty output for none.
2. `seatbelt hook claude`: read stdin (2 s safety timeout) → parse → `decide` → on deny/ask append a masked line to `.seatbelt/blocked.jsonl` (keep last `blockedLogMaxLines`) → respond. Fail-open wrapper (except `failClosed`).
3. `seatbelt init --claude [--user] [--yes]`: resolve absolute node + cli paths; add **only a `PreToolUse` hook** (matcher `*`); merge into existing settings (keep everything else, 2-space formatting); unified diff; confirm; write; create `.seatbelt/` (+ `.gitignore` line for `blocked.jsonl`); store fingerprint. If Black Box hooks are present → explain and stop.
4. `seatbelt uninstall [--user] [--yes]`: remove only our entries (diff + confirm).
5. `seatbelt status` and `seatbelt log [--since] [--json]`.
6. Integration tests: spawn `node dist/cli.js hook claude` with fixture JSON (Bash rm outside project, Write to `.claude/settings.json`, Read `.env`, MCP drop tool, harmless `ls`, malformed JSON) in temp projects (with a temp git repo for branch rules).

## Acceptance checks
- [ ] Manual test in a **throwaway repo** with real Claude Code: `rm -rf ../somefolder` blocked with the rule message; `git push --force origin main` blocked; prod deploy asks; editing `.claude/settings.json` blocked; `seatbelt log` shows them.
- [ ] `init` twice is idempotent; `uninstall` leaves a user's own hook untouched (test).
- [ ] Malformed stdin → exit 0, no output, session continues.
- [ ] Hook call median < 80 ms (report).
- [ ] lint/test/build pass; committed.
