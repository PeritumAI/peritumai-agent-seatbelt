# Phase 2: review and answers (2026-12-10)

**Result: accepted.** The reviewer re-ran lint, build, `npm ls --prod` (empty) and the tests (169), and tried `rules test` by hand:
- `rm -rf ../x` → blocked, SB-RM-OUTSIDE;
- `git push --force origin main` → blocked, SB-GIT-FORCE-MAIN;
- `curl … | bash` → asked, SB-PIPE-SHELL;
- `Remove-Item -Recurse -Force C:\` → blocked, SB-RM-ROOT;
- `rm -rf node_modules` and `echo hi` → no decision.

The `loosened` list works. All deviations are accepted.

**One finding:** in 1 of 3 full test runs, `findProjectRoot … real repository` failed (168/169). The test's retry loop doesn't fully hide the problem, and the cause is in the product (see below).

## Your questions
1. **`build` in `snapshotSkipDirs`:** keep it out. The test table wins. A `build/` folder is sometimes hand-written source, so snapshotting it is the safer default.
2. **Extra `Decision` / `DecideContext` fields:** accepted (`targets`, `onSnapshotFail`, `snapshotFailed`; `blackBox`, `snapshotFailed`). Write them into `docs/02` §2 so the doc matches the API-surface snapshot. They freeze at 1.0.

## Fix at the start of Phase 3 (commit as `fix: phase 2 review`): no git process on the hook path
`findProjectRoot` and `currentBranch` each start `git` with a 300 ms timeout. On Windows a process start alone often costs 50–150 ms. Two per hook call breaks the < 80 ms median target. When git is slow, the project root silently becomes `cwd`, so the result depends on machine load. That is what the flaky test shows.

Replace both with file reads:
- **Project root:** walk up from `cwd` to the first folder that has a `.git` entry, either a directory or a file (worktrees and submodules use a `.git` file). With none, use `cwd`.
- **Branch:** read `HEAD` in that git folder. For a `.git` file, follow `gitdir:` to the real folder. `ref: refs/heads/<name>` gives `<name>`; anything else (detached HEAD) gives `undefined`.
- Read the branch lazily: only when a rule that uses `{branch}` or branch params runs (the git rules). Most commands then read no git file at all.
- Keep the injectable `deps` for tests. Make the real-repo test deterministic: build the `.git` folder or file by hand in a temp dir, and add one case each for a worktree `.git` file and a detached HEAD. Remove the retry loop.
- Phase 3's `scripts/bench.mjs` must show the median on Windows with these changes.

## Go
Phase 3 is unblocked. Commit this file first as `docs: owner answers phase 2`. Then make the fix above, then do Phase 3.

Rules from `phase-0-answers.md` that apply to Phase 3:
- **Answer 1:** leave `onFailure` unset; `init --strict` writes `"onFailure": "block"`; `"timeout": 10` always.
- **Answer 8:** write a `snapshot-failed` line to `blocked.jsonl`.
- **Never install hooks into this repo.** The manual Claude Code test runs in a throwaway repo under `%TEMP%`, and the report describes each step.
