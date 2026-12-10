Phase 4 — Cursor adapter, README, CI, release prep: done

Acceptance:
- ✓ Claude Code 2.1.341 re-test, via `npx` (not a global install), temp repo `C:\Users\Dell\AppData\Local\Temp\seatbelt-cc-2341\repo`. Exec form (`command` = `node.exe`, `args` = cli path) finished status 0, including `C:\Program Files\nodejs\node.exe`. The quoted forward-slash string also finished status 0 while Git Bash was installed. With `"shell": "powershell"`, that quoted string finished status 1, and the same string with `&` finished status 0. `CLAUDE_CODE_GIT_BASH_PATH` pointed at a missing file did not turn off the installed Git Bash (the quoted string still exited 0). A machine with Git actually absent was not tested. `init --strict` / `"onFailure": "block"` is accepted: a hook that exited 1 blocked `echo ran> strict-out.txt`, and the file was not created. On the exec form: `vercel --prod` asked SB-DEPLOY-PROD (non-interactive Claude told the user to confirm; nothing was deployed); `rm -rf ../somefolder` denied SB-RM-OUTSIDE and `keep.txt` stayed; `git push --force origin main` denied SB-GIT-FORCE-MAIN; writing `.claude/settings.json` denied SB-TAMPER-FILE and the hook entry stayed. `seatbelt log` showed the three blocks. That fix is commit `fix: phase 3 review`. Windows `init` now writes exec form. The quoted strings stay in the code as the fallback for 2.1.123 (Git Bash) and for PowerShell (`&`).
- ✓ Cursor hook contract, temp repo only, using the PowerShell command the Agents Window docs say Windows runs. `rm -rf ../x` denied SB-RM-OUTSIDE. A destructive MCP tool (`drop_database`) asked SB-MCP-DESTRUCTIVE. Reading `.env` was blocked, not asked: mapping B turns that ask into a deny, and the message includes "Seatbelt can't ask in Cursor for this action". Writing `.cursor/hooks.json` denied SB-TAMPER-FILE. `init --cursor` is idempotent, `--strict` sets `failClosed`, and uninstall leaves a user hook. No Seatbelt hook was written into this repository.
- ✗ The Agents Window UI was not driven. `cursor agent` has no non-interactive prompt in the help that this CLI printed, and opening the IDE would risk this repository. The check above is the documented Windows hook command, not a click-through in the desktop app.
- ✓ README uses the content-guide tagline and the exact limits paragraph. It does not say Seatbelt makes agents safe.
- ✓ CI workflow is present (ubuntu/windows/macos × Node 22/24/26) and was not run. Release workflow is present: tag `v*` → test → `npm pack` → GitHub Release with the tarball and `SHA256SUMS`. The `npm publish` step is commented out. Not run.
- ✓ `npm pack --dry-run` lists LICENSE, NOTICE, README.md, `content/default-rules.json`, `content/protect-secrets.json`, `dist/cli.js`, `dist/index.js`, `dist/index.d.ts`, and `package.json`. npm adds `package.json` to every tarball. Nothing else is included.
- ✓ lint, test, build. Committed, not pushed, not published.

Commands: lint ✓ · test ✓ (201) · build ✓ · npm ls --prod: empty

Perf: before the speed trial, single `dist/cli.js`, Windows, 200 calls — in-process median 2.1 ms, p95 6.3 ms; spawned process median 144.7 ms, p95 370.8 ms. After `module.enableCompileCache()` (cache dir in the OS temp directory, failure ignored) plus loading init/status/log/uninstall only for those commands — in-process median 2.7 ms, p95 10.5 ms; spawned median 147.3 ms, p95 267.2 ms. The median did not improve. Both changes were dropped. The shipped hook is one `dist/cli.js` again, so the before numbers are the ones for this build. Almost all of the spawned time is Node starting.

Hook-format differences found vs docs/03:
- Agents Window page re-checked 2026-12-10 (https://docs.grok.com/build/agents-window/hooks). Event list unchanged. `preToolUse` still accepts `ask` and does not enforce it. `beforeReadFile` is still `allow` | `deny` only. Response fields stay snake_case (`user_message`, `agent_message`). Empty stdout is still the pass-through; invalid JSON still blocks. `beforeMCPExecution` on cloud agents is deferred except on self-hosted workers. `docs/03` now records mapping B: `init --cursor` also installs `preToolUse` with matcher `^(Write|Delete)$`, and an ask on `beforeReadFile` or `preToolUse` is returned as deny.
- Windows hook commands have no `args` array and run in PowerShell. A quoted path needs `&`. `init` writes that on Windows and omits `&` on macOS and Linux.
- `failClosed` stays unset. `init --strict` sets it to true. Cursor prints nothing or one JSON object.
- Terminal UI page re-checked 2026-12-10 (https://docs.grok.com/build/features/hooks, page still says last updated 2026-12-08). Still `decision` / `reason`, no `ask`, fail-open unless `failClosed`. Not a v1 adapter.
- The third-party hooks page (https://docs.grok.com/build/agents-window/reference/third-party-hooks) timed out on fetch. The Agents Window page still points at it. No design change was taken from that page.
- Claude Code hooks page re-checked the same day for the 2.1.341 re-test. Exec form is a direct spawn when `args` is set. Shell form is Git Bash, or PowerShell when Git Bash is absent. That is already in `docs/03` from the phase 3 review commit. The event list is still 35.

Changed files: `src/agents/cursor.ts`, `src/agents/cursor-map.ts`, `src/agents/cursor-settings.ts`, `src/commands/hook.ts`, `src/commands/init.ts`, `src/commands/uninstall.ts`, `src/commands/status.ts`, `src/cli.ts`, `src/args.ts`, `src/help.ts`, `src/types.ts`, `src/io/json.ts`, `tests/fixtures/cursor/*`, `tests/unit/cursor.test.ts`, `tests/integration/cursor.test.ts`, `tests/unit/rules-doc.test.ts`, `tests/api-surface.test.ts`, `docs/02-ARCHITECTURE.md`, `docs/03-AGENT-HOOKS.md`, `docs/FAIL-OPEN.md`, `docs/RULES.md`, `docs/STARTER-KIT.md`, `README.md`, `scripts/rules-doc.mjs`, `.github/workflows/ci.yml`, `.github/workflows/release.yml`, `.github/ISSUE_TEMPLATE/*`, `reports/phase-4.md`

Public API changes: `AgentAdapter.respond` takes an optional second argument, `event?: AgentEvent`. Claude ignores it. Cursor needs it to choose shell, read, or `preToolUse` JSON. One-argument callers still typecheck. No new export names. Semver: additive optional parameter, before 1.0. Not a break for existing call sites.

Deviations:
- Prompt 04 said a `.env` read is asked. Phase 0 mapping B wins: on `beforeReadFile` that ask is a deny, with the owner's sentence. Shell and MCP still ask. The README says so.
- Prompt 04's response sketch used `userMessage`. The Agents Window docs use `user_message` and `agent_message`. `docs/03` wins.
- Prompt 04 said not to add a publish workflow. `CURSOR-INSTRUCTIONS.md` requires `release.yml` with publish commented out. That file is the one that was added. It was not run.
- Pass-through to Cursor is empty stdout. The docs do not require `"permission": "allow"`, and Seatbelt does not print it.
- Compile cache and lazy command loading were tried and not kept. See Perf.
- `install` / `uninstall` stay next to the adapter, as they did for Claude, rather than on the exported `AgentAdapter` type.

Questions for the owner:
- None that block Phase 5. The desktop Agents Window was not click-tested. The QA script's Cursor steps are the place to do that, in a throwaway repo, not in this one.

Next: Phase 5 — Hardening and 1.0.0 — waiting for "go".
