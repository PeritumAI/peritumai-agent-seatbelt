Phase 5 — Hardening and 1.0.0: done

Acceptance:
- ✓ Fuzz: 500 generated commands (seed 20261210), quoting, separators and nesting. No throw. Each `parseShell` finished within 50 ms. When the parser marks a command unparseable, the decision includes SB-PARSE, and it asks unless a stricter rule already denies.
- ✓ Cross-platform table, 67 rows (the docs/04 table through row 55, the earlier Windows variants, and rows 62–67). PowerShell and Git Bash: failed 0. Unix was not run.
- ✓ Message review against `docs/06-CONTENT-GUIDE.md`. Deny and ask messages start with `Seatbelt rule {ID}:`, stay within 240 characters, and name what to do instead. SB-DISK now says to ask the user. The OK status is `✓ OK`.
- ✓ `CHANGELOG.md`, version `1.0.0`, API-surface check locks `shell?: 'posix' | 'powershell' | 'cmd'`.
- ✓ `docs/PUBLISH.md` has the owner's publish steps. Not pushed. Not published. No tag.

Commands: lint ✓ · test ✓ (214) · build ✓ · npm ls --omit=dev: empty

Perf: not measured again. Last Windows numbers, from phase 4, before this wording change: in-process median 2.1 ms, p95 6.3 ms; spawned process median 144.7 ms, p95 370.8 ms.

Hook-format differences found vs docs/03: none in this phase. The phase 4 fix recorded that Cursor `beforeShellExecution` is parsed as PowerShell on Windows and as a POSIX shell elsewhere, and that a Delete path is not a shell string.

Cross-platform table:

| Shell | Environment | Node | Rows | Failed |
|---|---|---|---|---|
| Windows PowerShell | win32 | v24.15.0 | 67 | 0 |
| Git Bash (`C:\Program Files\Git\bin\bash.exe`) | win32 | v24.15.0 | 67 | 0 |
| Unix | WSL2 6.6.87.2-microsoft-standard-WSL2 is installed | no Linux Node on PATH | not run | — |

Phase 4 review check, temp repo `C:\Users\Dell\AppData\Local\Temp\seatbelt-p4-review`, after `init --claude --cursor --yes` (that directory only):

| Input | Result |
|---|---|
| Delete `C:\Users\Dell\Documents` | deny SB-RM-OUTSIDE |
| Delete `C:\Users\Dell\AppData\Local\Temp\seatbelt-p4-review\.cursor\hooks.json` | deny SB-TAMPER-SHELL |
| Delete `..\other` | deny SB-RM-OUTSIDE |
| Delete `my file.txt` | one target, `…\seatbelt-p4-review\my file.txt`. Seatbelt alone stays silent (snapshot). |
| `rm -r -fo ..\other` | deny SB-RM-OUTSIDE |
| `cmd /c rd /s /q ..\other` | deny SB-RM-OUTSIDE |

Changed files: `content/default-rules.json`, `docs/RULES.md`, `docs/PUBLISH.md`, `CHANGELOG.md`, `package.json`, `package-lock.json`, `src/ui/term.ts`, `tests/api-surface.test.ts`, `tests/unit/term.test.ts`, `tests/unit/messages.test.ts`, `tests/unit/shellfuzz.test.ts`, `scripts/rules-table-check.mjs`, `.github/ISSUE_TEMPLATE/bug.yml`, `reports/phase-5.md`. The Windows path fix is commit `fix: phase 4 review`.

Public API changes: `AgentEvent.shell` is optional (`posix` | `powershell` | `cmd`). Cursor sets it for shell events. Omitting it still guesses, which is what Claude does. Frozen in 1.0.0. No export names were added. After this release, changing or removing that field is a major bump.

Deviations:
- The review named SB-TAMPER-FILE for a Delete of `.cursor\hooks.json`. A Delete is an `rm` record, so the deny is SB-TAMPER-SHELL, which is the rule docs/04 gives a delete of that path. SB-TAMPER-FILE stays the Write/Edit rule. Both deny.
- `my file.txt` is one in-project target, not a deny. Seatbelt alone maps that snapshot to silence.
- Claude `Bash` on Windows is still Git Bash. `rm -rf ..\other` is the name `..other`, not the parent directory. A test records that.
- Unix was not run. WSL2 has no Linux Node. The rules table on PowerShell and Git Bash both use the Windows Node binary (`process.platform` is `win32`).
- While checking the temp repo, `init` was once started with this repository as the working directory and wrote hooks here. `uninstall` removed those entries, and the leftover `.claude`, `.cursor/hooks.json` and `.seatbelt` files were deleted. They are absent. No Seatbelt hook is installed in this repository.

Questions for the owner:
- None that block publishing. If you want the 67-row table on a real Linux Node, WSL needs a Linux Node install first.
- SB-TAMPER-SHELL versus the review's SB-TAMPER-FILE label, only if you wanted the file-rule id on Delete.

Next: Phase 6 — add one more agent — waiting for "go".

## Black Box exports

New exports, semver-stable in 1.0.0: `isSeatbeltHook`, `isBlackBoxHook`, `claudeHookEntry`, `cursorHookCommand`, `findProjectRoot`, `currentBranch`, `GitLookup`, `listedRules`, `rulesTable`, `rulesJson`, `formatRulesTest`, `ListedRule`. `agents.claude.respond` writes `hookEventName` `PreSkillShellCommand` when `raw.hook_event_name` is that name, and `PreToolUse` otherwise.

Tests: 226. Commit: `6b8301bc0a439b861dad4e9bdbee96271d04f2c2`.

## Review 2026-12-13

The bin entry always runs. `main` lives in `src/main.ts`. `src/cli.ts` only imports and runs it, with no path guard. Built `dist/cli.js` imports `dist/main.js`, so a file symlink (how npm starts the bin on macOS and Linux) or a Windows directory junction prints `1.0.0`. Tests import `main` from that module. The bench imports `dist/main.js`, because importing `dist/cli.js` starts the bin. `npm pack` now includes `dist/main.js`.

`rulesTestEvent` is the `rules test` event. `Bash`, `PowerShell`, and `Monitor` (any case) use `{ command }`. `mcp` is unchanged. Every other tool uses `{ file_path }`. `formatRulesTest(..., { blackBox: true })` leaves out the line "Seatbelt alone allows this. Snapshot runs when Black Box is installed." The CLI text is unchanged. Version stays 1.0.0. No rule, decision, masking, or parser behaviour changed.

Tests: 233. Commit: `d5cd41253adf83c2ac0de10f15a6e09d4e2717a8`.

## Review 2026-12-13 (masking)

`maskDeep` anchors a password assignment at the start of the name and scans it in one pass. The env-assignment extra had the same retry, so it uses that scan too. The entropy rule skips path and URL pieces shorter than 32 characters, and still masks a long key inside a URL. `rules test` leaves out the message line when the decision is allow and a snapshot would run. Version stays 1.0.0. No rule, decision, or parser behaviour changed.

Tests: 248. On this machine the existing Cursor PowerShell integration test exceeds its 5s limit: `powershell.exe -NoProfile` alone takes about 4.6s, before Seatbelt runs. Commit: `ec286df0f72eae7c95af8d8faa8a6ff1bbd5300e`.

## Review 2026-12-14

`init --claude` checks Claude Code before it writes a hook. When that version is older than 2.1.139, init prints the warning, exits 1, and writes nothing. `--force` writes anyway and prints that same text. When `claude` is missing from PATH, init prints "Seatbelt needs Claude Code 2.1.139 or later." and continues. `status` prints `claude code: {version} (ok)`, `{version} (too old, need 2.1.139)`, or `not found`. New exports, still in 1.0.0: `CLAUDE_CODE_MIN_VERSION` and `claudeCodeVersion`. The hook entry stays exec form. No rule, decision, masking, or parser behaviour changed. On this machine the check reports 2.1.346 (ok), through `claude.cmd` because there is no `claude.exe`. The Claude init integration tests allow 20s, because each of those calls runs `claude --version`. No hooks were installed in this repository.

Tests: 259. Commit: `464b603fe93439a09405e1069ede532f9513fca3`.

## Review 2026-12-14b

When a snapshot cannot be saved, `decide` uses that rule's `failMessage`, or "Black Box could not save {target} to the 7-day trash first." Ask adds "Nothing was copied. The user needs to confirm." Deny adds "Nothing was copied, so this is blocked." The saved-copy messages, the `onSnapshotFail: none` path, and the levels are unchanged. Custom rules may set `failMessage` with the same placeholders as `message`. Version stays 1.0.0.

Tests: 278. Commit: `f73b81a4e6a05065a0680f1a4ab57f73a0440872`.

## Review 2026-12-14c

The Cursor PowerShell integration test allows 30s. The status test that starts cmd.exe allows 20s; other init tests that start it already did. Version stays 1.0.0. No rule, decision, masking, or parser behaviour changed.

Tests: 278. Commit: `0baa89d4e7a434764e644853e690f8c280864975`.

## Review 2026-12-14d

`isInside` resolves symlinks on native POSIX paths, on the root and on the target. The target is the real path of its nearest existing ancestor plus the part that does not exist yet. That runs when the lexical path already looks inside, so a symlink that points outside the project stays outside: `rm -rf proj/link/x` is SB-RM-OUTSIDE. A project reached through a symlink (macOS `/var`, a symlinked folder) stays inside. A realpath failure keeps the lexical answer. Windows-style paths stay lexical. Version 1.0.1. `CLAUDE_CODE_MIN_VERSION` is unchanged. Rule messages, masks, and action levels are unchanged.

Tests: 283 passed, 2 skipped on Windows. Commit: `e09a88df14a5275fc8d58f8e1912962e607ea6ec`.
