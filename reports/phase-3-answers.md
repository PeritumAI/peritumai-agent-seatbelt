# Phase 3: review and answers (2026-12-10)

**Result: accepted, with one re-test.** The reviewer re-ran lint, build, `npm ls --prod` (empty) and the tests (187). Also checked:
- no `.claude/` or `.seatbelt/` exists in this repo;
- the hook's fail-open and fail-closed paths in `src/commands/hook.ts`.

The manual test is well documented: deny, ask, tamper and log all work end to end. The git-lookup fix is in. The hook body's median of 2 ms meets the target.

## The re-test: your manual test ran on an old Claude Code
The global `claude` on this machine is **2.1.123**. The current release is **2.1.341** (`npm view @anthropic-ai/claude-code version`, 2026-12-10). `docs/03` relies on newer features:
- `onFailure` needs 2.1.295 or later;
- the `Monitor` tool needs 2.1.314 or later.

The exec-form failure may be a bug in the old build only.

At the start of Phase 4, commit as `fix: phase 3 review`:
1. Repeat the manual test with the current version, **without installing it globally**: `npx -y @anthropic-ai/claude-code@2.1.341 -p …`, run in the same kind of throwaway repo under `%TEMP%`. Don't change the owner's global install; he updates it himself.
2. On that version, test **both** Windows forms: exec form (`command` = `node.exe` path, `args` = cli path) and the quoted forward-slash string. Use exec form where it works, since it involves no shell and no quoting. Keep the quoted string as the fallback, and note in `docs/03` which version showed what.
3. **Windows without Git Bash:** find out from the current docs which shell runs a command hook when Git Bash is absent. If it's PowerShell, `"C:/…/node.exe" "…/cli.js" hook claude` is a PowerShell parse error, because a quoted path needs the `&` call operator. `init` must write a command that works in the shell that will actually run it. That is a further reason to prefer exec form. Test it if you can (for example with `CLAUDE_CODE_GIT_BASH_PATH` pointing at nothing, if the docs support that). If you can't, say so.
4. `init --strict` on 2.1.341: confirm that `"onFailure": "block"` is accepted. Force a hook crash in the temp repo and confirm the tool call is blocked.
5. Re-run steps 3–7 of your manual test on 2.1.341, and give the version in the report.

## Your question
**Exec form vs quoted command on Windows:** decide by the re-test above. Use exec form if Claude Code 2.1.341 runs it correctly on Windows; otherwise keep the quoted form and handle the shell (step 3).

## Speed (not blocking)
The full hook process takes a median of 130 ms (p95 244 ms) on Windows. That is under the 1 s hard limit, and nearly all of it is Node starting up. Two cheap things to try in Phase 4, reporting before and after with `scripts/bench.mjs`:
- `module.enableCompileCache()` (from `node:module`, Node 22.1+) at the top of `dist/cli.js`, with its cache dir inside the OS temp dir. It must fail silently.
- Load the `init` / `status` / `log` / `uninstall` code only when that command runs (dynamic `import()`), so the hook path loads the least code.

Keep whichever helps; drop whichever doesn't.

## Go
Phase 4 is unblocked. Commit this file first as `docs: owner answers phase 3`. Then do the re-test and fixes above, then Phase 4. `phase-0-answers.md` answer 3 applies to the Cursor adapter:
- install `preToolUse` for `Write` and `Delete`;
- turn an ask into a deny, with the message, where Cursor can't ask;
- shell and MCP still ask.

Re-check the Cursor and Grok hook docs first, since they move fast. Never install hooks into this repo.
