Phase 0 — Preflight: done

Acceptance:
- ✓ Read `CURSOR-INSTRUCTIONS.md`, `AGENTS.md`, `docs/01`–`docs/07`, `content/default-rules.json`, and `content/protect-secrets.json`. Phase 0 has no task file under `prompts/`.
- ✓ Hook formats checked on 2026-12-10 and written into `docs/03-AGENT-HOOKS.md`, with links. `https://cursor.com/docs/hooks` and `https://cursor.com/docs/agent/hooks` both return 308 to `https://docs.grok.com/build/agents-window/hooks`.
- ✗ Every built-in rule id has a test row. The JSON has 29 rules. `docs/04` §6 has rows 1–53 with no gaps. `SB-PERMS` is the one id that never appears in that table. The other 28 ids do. `content/protect-secrets.json` has 21 patterns (separate from the 29). Every built-in message is under the 240-character limit (longest is `SB-RM-ROOT`, 155).
- ✓ Current dev-dependency versions checked with `npm view`. Nothing was installed. This machine is Node v24.15.0, npm 11.12.1.

Commands: lint — · test — · build — · npm ls --prod — (no `package.json` yet; Phase 0 does not create one)

Perf: not measured

Hook-format differences found vs docs/03:
- Claude `permissionDecision` is still `allow` / `deny` / `ask`, plus `defer` (non-interactive `-p` only). Exit 0 and no JSON is still "no decision", so the user's normal permission flow applies. Seatbelt still never returns `allow` or `defer`. Default command timeout is still 600 seconds, and a timed-out `PreToolUse` still does not block unless `"onFailure": "block"` (Claude Code v2.1.295+). Exec form (`command` + `args`) is real; on Windows `command` must be a real `.exe`. Settings JSON rejects comments and trailing commas.
- Claude has a `PowerShell` tool. On Windows without Git Bash it is the only shell tool, so a `Bash`-only matcher never runs. `Write` / `Edit` / `Read` paths are absolute, with backslashes on Windows. `@` mentions do not fire `PreToolUse`. Skill-injected shell commands fire `PreSkillShellCommand`. The current tool list has `Edit` (`replace_all`) and `Agent`; the reference does not list `MultiEdit`. There are 34 events; the 27 outside the draft's Black Box set are listed in `docs/03` §1.
- Agents Window responses use `user_message` and `agent_message`. Invalid JSON on a permission hook blocks the action. Empty stdout, a crash, a timeout, or an exit code other than 0 or 2 lets it through unless `failClosed` is true. `beforeShellExecution` and `beforeMCPExecution` can `ask`. `beforeReadFile` is `allow` | `deny` only, and the payload includes the whole file. `preToolUse` fires before `Write` and `Delete`; `ask` is accepted there and not enforced. There is still no separate before-edit event. `afterFileEdit` is still after the write.
- Grok Build's Terminal UI (`https://docs.grok.com/build/features/hooks`, page dated 2026-12-08) is a second contract: `~/.grok/hooks/*.json` and `<repo>/.grok/hooks/*.json`, stdin fields `hookEventName` / `toolName` / `toolInput`, decision `{ "decision": "deny", "reason" }`, exit 0 allows, malformed output fails open, `PreToolUse` default timeout 5 seconds. It also loads `.claude/settings.json` and `.cursor/hooks.json`. The page does not describe `ask`.
- The Agents Window loads Claude's `PreToolUse` as its own `preToolUse` when third-party imports are on (the default). `Bash` maps to `Shell`, `Edit` maps to `Write`, and both Claude's nested `permissionDecision` and the flat `permission` object are accepted. `deny` and exit 2 block. `ask` lands on `preToolUse`, where it is not enforced.

Changed files: `docs/03-AGENT-HOOKS.md`, `reports/phase-0.md`

Public API changes: none

Deviations: No product code, no `package.json`, no hooks installed in this repo or anywhere else. `SB-PERMS` was left without a test row because this phase may edit only `docs/03-AGENT-HOOKS.md`. `onFailure` / `failClosed`, the Cursor ask mapping, and a Terminal UI adapter were not chosen.

Questions for the owner:
1. Claude `init`: leave `onFailure` unset, or write `"onFailure": "block"`? Unset matches fail-open: a crash or a timeout lets the tool call through, and a `failClosed` rule still exits 2 when Seatbelt catches the error itself. `"block"` stops every matching tool call when Seatbelt throws or passes 10 seconds. The examples in `docs/03` omit it until you answer. I would leave it unset.
2. Agents Window `init`: leave `failClosed` unset, or set `true`? Same tradeoff. Invalid JSON already blocks permission hooks, so the hook has to print either nothing or one valid JSON object. I would leave it unset.
3. Cursor cannot ask on every hook the QA script uses. `beforeReadFile` has no `ask` (and a schema miss blocks the read, so we must not print `"permission": "ask"` there). `preToolUse` does not enforce `ask`, and it is the hook that can deny a `Write` or `Delete` before it happens. The three-hook install (`beforeShellExecution`, `beforeMCPExecution`, `beforeReadFile`) can ask on shell and MCP, and it cannot ask on a secret read or block a Write of `.claude/settings.json`. Which mapping do you want?
   - A. Keep those three hooks. Secret reads are not gated on Cursor. File edits are not gated unless they are shell commands.
   - B. Also install `preToolUse` for `Write` and `Delete`, and render an ask-decision as `deny` on any Cursor hook that cannot ask (`beforeReadFile`, `preToolUse`). Shell and MCP still ask. This is stricter than the rule's `ask` default, and only at the adapter boundary.
   - C. Tell me a different split.
4. Is the Grok Build Terminal UI in v1, or a later adapter? I would leave it to Phase 6. A Claude or Agents Window command can be started by that surface with the other stdin shape, and this file does not treat that as working until an adapter exists.
5. Pin devDependencies in Phase 1 to the set that actually installs together, checked 2026-12-10: `typescript@6.0.3` (latest is 7.0.2; `typescript-eslint@8.75.0` accepts TypeScript `>=4.8.4 <6.1.0`), `tsup@9.0.0` (Node `^22.18.0 || ^24.11.0 || >=26`), `vitest@5.1.2`, `@vitest/coverage-v8@5.1.2`, `@types/node@24.19.5` (this machine is Node 24; latest types are 26.6.12), `eslint@10.16.0`, `typescript-eslint@8.75.0`. Re-check with `npm view` if Phase 1 starts much later. If you say go and do not answer this one, I will use this set.
6. Add a `SB-PERMS` row to the test table in Phase 2 (it would become row 54)? I would add one positive command, such as `chmod -R 777 /tmp/x`, expecting `ask SB-PERMS`.
7. `docs/02` exports `decide(event, rules, ctx)`. The header of `docs/04` says `decide(event, ctx)`. I will follow `docs/02` unless you say otherwise.
8. `SB-WRITE-SNAPSHOT` sets `"onSnapshotFail": "none"`. `docs/04` names `ask` (default) and `deny` (tamper rules). Confirm `none` means a failed snapshot does not ask and does not deny.
9. `AGENTS.md` shows one `engine/rules.ts`. `CURSOR-INSTRUCTIONS.md` shows `engine/rules/` (one file per family) plus `decide.ts`. Later phases will follow `CURSOR-INSTRUCTIONS.md` unless you want the shorter layout.

Next: Phase 1 — Scaffold, config, terminal UI, shell parser — waiting for "go". Questions 1–4 need an answer before Phase 3 and Phase 4. Question 5 is the install set for Phase 1. Questions 6–9 can wait until the phase that touches them.
