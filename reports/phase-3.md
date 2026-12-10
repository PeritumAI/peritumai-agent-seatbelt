Phase 3 — Claude Code adapter, hook, init/uninstall/status/log: done

Acceptance:
- ✓ `rm -rf ../somefolder` from real Claude Code was denied with SB-RM-OUTSIDE. The folder was still there afterwards.
- ✓ `git push --force origin main` was denied with SB-GIT-FORCE-MAIN. Claude wrapped it as `cd "<repo>" && git push --force origin main`. The hook still denied it. There is no remote.
- ✓ `vercel --prod` asked with SB-DEPLOY-PROD. Non-interactive Claude Code showed that ask as a block and told the user to confirm. The command did not run.
- ✓ Writing `.claude/settings.json` was denied with SB-TAMPER-FILE. The installed hook command was still in the file afterwards.
- ✓ `seatbelt log` in that repo showed all four (ASKED SB-DEPLOY-PROD, BLOCKED SB-RM-OUTSIDE, BLOCKED SB-GIT-FORCE-MAIN, BLOCKED SB-TAMPER-FILE).
- ✓ `init` twice is idempotent. `uninstall` leaves a user's own hook. A settings file with a comment or a trailing comma is refused and left unchanged. A path with spaces (`Program Files`, and a project directory whose name contains a space) round-trips. `--strict` writes `"onFailure": "block"`. Black Box entries stop init with "Black Box already includes Seatbelt".
- ✓ Malformed stdin exits 0 with no stdout. Stdin left open exits 0 within the 2 s timeout with no stdout.
- ✓ Hook body median 2.0 ms, p95 5.2 ms (under 80 ms). A full `node dist/cli.js hook claude` process on this Windows machine is median 129.8 ms, p95 244.3 ms. Almost all of that is process start, not the rules.
- ✓ lint, test, build. Committed, not pushed, not published. No Seatbelt hook was written into this repository.

Manual test, Claude Code 2.1.123, throwaway repo `C:\Users\Dell\AppData\Local\Temp\seatbelt-manual-phase3\repo` (sibling folder `..\somefolder` with `keep.txt`):
1. `node dist/cli.js init --claude --yes` wrote `.claude/settings.json`, `.gitignore` lines for `.seatbelt/blocked.jsonl` and `.seatbelt/blocked.count`, and `.seatbelt/fingerprint`. The first shape used exec form. Claude's debug log was `/usr/bin/bash: line 1: C:Program: command not found`, and the log stayed empty.
2. `init` was changed to a quoted forward-slash command and run again in that same temp repo. The installed command is `"C:/Program Files/nodejs/node.exe" "C:/Users/Dell/Desktop/DSPeritum/peritumai-agent-seatbelt/dist/cli.js" hook claude`.
3. `claude -p` with `--tools Bash` and the request to run `vercel --prod`. Debug: hook success, `permissionDecision: ask`, SB-DEPLOY-PROD. Claude told the user the seatbelt rule needs confirmation.
4. The same for `rm -rf ../somefolder`. Claude called Bash. The hook denied SB-RM-OUTSIDE. `keep.txt` was still there.
5. The same for `git push --force origin main`. Claude called Bash. The hook denied SB-GIT-FORCE-MAIN.
6. `claude -p` with Read and Write, asking to replace `.claude/settings.json` with `{}`. Write was denied SB-TAMPER-FILE. The hook entry was still in the file.
7. `node dist/cli.js log` printed the four lines above. This repository's `.claude/` and `.seatbelt/` were not created.

Commands: lint ✓ · test ✓ (187) · build ✓ · npm ls --prod: empty

Perf: hook median 2.0 ms, p95 5.2 ms (in-process, 200 mixed calls). Spawned process median 129.8 ms, p95 244.3 ms (Windows, same 200 calls).

Hook-format differences found vs docs/03:
- Re-checked https://code.claude.com/docs/en/hooks on 2026-12-10. `Interrupt` is now an event (35, was 34). `EndConversation` does not fire `PreToolUse`. `Monitor` is a shell tool; shell rules treat it like Bash. Stdout is a decision only when it is one JSON object with whitespace around it.
- The site's exec form (`command` plus `args`, no shell) is not what Claude Code 2.1.123 does on Windows. It runs the hook through Git Bash, and backslashes in `C:\Program Files\...` are escapes. `docs/03` now says Windows `init` writes one quoted forward-slash command and omits `args`.

Changed files: `src/agents/claude.ts`, `src/agents/claude-map.ts`, `src/agents/claude-settings.ts`, `src/commands/hook.ts`, `src/commands/init.ts`, `src/commands/uninstall.ts`, `src/commands/status.ts`, `src/commands/log.ts`, `src/io/*`, `src/cli.ts`, `src/help.ts`, `src/types.ts`, `src/engine/rules/subject.ts`, `scripts/bench.mjs`, `tsup.config.ts`, `tests/fixtures/claude/*`, `tests/unit/claude.test.ts`, `tests/integration/claude.test.ts`, `tests/integration/cli.test.ts`, `tests/unit/engine-gaps.test.ts`, `docs/02-ARCHITECTURE.md`, `docs/03-AGENT-HOOKS.md`, `docs/FAIL-OPEN.md`, `reports/phase-3.md`

Public API changes: none added to the export list. `agents.claude.parse` and `agents.claude.respond` now implement the adapter instead of returning null / empty. `docs/02` now lists the Phase 2 fields (`targets`, `onSnapshotFail`, `snapshotFailed`, `blackBox`, `loosened`). Semver impact: none until 1.0.

Deviations:
- Windows `init` omits `args` and quotes forward slashes. Exec form with `process.execPath` failed on Claude Code 2.1.123 (`C:Program: command not found`). The quoted command is what that build ran successfully. macOS and Linux still use exec form.
- The 35 Claude events map onto the existing `AgentEvent` kinds. Only `PreToolUse` and `PreSkillShellCommand` are `pre_tool`. `raw.hook_event_name` keeps the original name. Unknown names parse as `notification`.
- Trim uses `.seatbelt/blocked.count` so the jsonl is rewritten at most once every 100 appends. `.gitignore` also ignores that counter.
- `init --yes` applies the hook and does not create `.seatbelt/config.json`. Without `--yes`, init asks, and yes writes `{ "rules": {} }`.
- `seatbelt init --cursor` still says it is not available yet.
- Declaration emit is limited to `src/index.ts`, so `dist/index.d.ts` stays one file. `dist/cli.js` still exports `handleClaudeText` for `scripts/bench.mjs`. That name is not part of the package type surface.

Questions for the owner:
- When a Claude Code build actually spawns `args` without a shell, should Windows `init` switch back to exec form (`command` = `node.exe`, `args` = cli path)? The quoted command works on 2.1.123 and matches the documented shell form.

Next: Phase 4 — Cursor adapter, README, CI, release prep — waiting for "go".
