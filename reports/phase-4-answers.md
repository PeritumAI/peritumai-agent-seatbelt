# Phase 4: review and answers (2026-12-10)

**Result: accepted, with one real bug to fix first.** The reviewer re-ran:
- lint, the tests (201), build and `npm ls --omit=dev` (empty);
- `npm pack --dry-run` (9 files, as listed).

This repo has only the starter kit's `.cursor/rules`, with no hooks. The 2.1.341 re-test and the exec-form choice are good work, and dropping the speed trial after measuring it was the right call.

The reviewer then ran `init --claude --cursor --yes` in a temp repo and fed real-shaped payloads, with **Windows backslash paths** (what the agents send on Windows). Claude Code is correct for every case tried:

| Agent | Action | Result |
|---|---|---|
| Claude | Read `.env` | ask |
| Claude | PowerShell `Remove-Item -Recurse -Force ..\other` | deny |
| Claude | Write `.claude\settings.json` | deny |
| Cursor | `beforeReadFile` `.env` | deny, with the mapping-B message |
| Cursor | `preToolUse` Write `.claude\settings.json` | deny |
| Cursor | `vercel --prod` | ask |
| Cursor | garbage stdin | exit 0, no output |

## The bug: Cursor on Windows loses backslash paths
Cursor cases that returned **no decision**:

| Event | Input | Should be |
|---|---|---|
| `preToolUse` Delete | `C:\Users\Dell\Documents` | deny SB-RM-OUTSIDE |
| `preToolUse` Delete | `C:\…\repo\.cursor\hooks.json` | deny SB-TAMPER-FILE |
| `preToolUse` Delete | `..\other` | deny SB-RM-OUTSIDE |
| `preToolUse` Delete | `my file.txt` | one target, not two |
| `beforeShellExecution` | `rm -r -fo ..\other` (valid PowerShell) | deny SB-RM-OUTSIDE |
| `beforeShellExecution` | `cmd /c rd /s /q ..\other` | deny SB-RM-OUTSIDE |

The same Delete with forward slashes (`C:/Users/Dell/Documents`) is denied correctly.

Two causes:
1. `subject.ts` turns a Cursor Delete into the string `rm -rf ${file}` and parses it as POSIX shell. A backslash is an escape there, so `C:\Users\Dell\Documents` becomes `C:UsersDellDocuments`, a harmless relative path. A path with a space splits into two arguments. This is the same mistake as the `C:Program` bug in Phase 3.
2. Cursor's `beforeShellExecution` on Windows runs in **PowerShell** (`docs/03`), but `detectShell` guesses POSIX unless the command contains a drive letter or a PowerShell word. So `..\other` is parsed as `..other`.

The tests missed it because every fixture joins paths with `/` (`__CWD__/.env`).

## Fix at the start of Phase 5 (commit as `fix: phase 4 review`)
1. **Delete:** don't build a shell string. Build the command record directly: program `rm`, flags `-r -f`, and the raw path as one argument, never parsed. Spaces and backslashes stay intact.
2. **Shell for Cursor:** the adapter sets the shell from the platform. On Windows, `beforeShellExecution` is `powershell`; elsewhere it's `posix`. Nested `cmd /c …` and `bash -c …` are still unwrapped with their own shell. Keep `detectShell` only for adapters that don't know their shell.
3. **Claude `Bash` on Windows is correct as it is.** It really runs in Git Bash, where `..\other` *is* `..other`. Don't change it; add a test that documents it.
4. **Tests:**
   - add the six rows above to the table as Windows variants;
   - add backslash-path versions of every Cursor and Claude fixture that carries a path (`__CWD_WIN__`, joined with `\`);
   - rows that need Windows path semantics may `skipIf(process.platform !== 'win32')`, but the Delete-record and shell-choice unit tests run everywhere.
5. Re-run the reviewer's quick check in a temp repo: all six rows now deny.

## Your question / the ✗
The desktop Agents Window click-through is not needed from Cursor. The owner will do it from the QA script after 1.0 in a throwaway repo, along with a real Claude Code session. Leave the acceptance row as ✗ with that note.

## Go
Phase 5 (hardening and 1.0.0) is unblocked. Commit this file first as `docs: owner answers phase 4`. Then do the fix above, then Phase 5. In Phase 5's cross-platform table run, include the new Windows-path rows on Windows PowerShell and Git Bash. Don't push or publish; `docs/PUBLISH.md` is for the owner.
