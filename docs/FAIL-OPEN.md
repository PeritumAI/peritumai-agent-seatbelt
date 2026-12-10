# Fail-open paths

A hook must not take down the agent's session. These paths fail open (exit 0, no decision) unless a `failClosed` rule says otherwise. Phase 3 writes the `{"error": …}` line; this file lists the engine behaviour those hooks rely on.

- A matcher that throws is skipped when the rule is not `failClosed`. `SB-RM-ROOT`, `SB-DISK`, `SB-TAMPER-SHELL` and `SB-TAMPER-FILE` deny instead.
- If `decide` itself throws, it returns no decision.
- `ctx.branch` throwing means the branch is unknown. A force push with no destination then asks (`SB-GIT-FORCE`) instead of guessing a protected branch.
- The project root and the current branch come from `.git` files, not from a git process. A missing or unreadable `HEAD`, or a detached `HEAD`, is an unknown branch. The branch file is read only when a git rule asks for it.
- `ctx.fileExists` throwing is treated as "not found", so an overwrite snapshot may not fire.
- `loadRules` ignores an unreadable or invalid config layer, records a warning, and does not throw. The hook stays silent. CLI commands print the warning.
- `maskDeep` returns the original value and no rule ids if masking throws. A secret pattern that fails to compile is skipped and remembered in the in-process warning list. It is not printed during a hook.
- Commands longer than `defaults.maxInputChars` are still parsed (up to 100,000 characters) and also match `SB-PARSE`, so the extra text is not silently ignored.

`onSnapshotFail: "none"` does not ask and does not deny. When `ctx.snapshotFailed` is set and that policy applies, `decide` returns `snapshotFailed: true`. The Claude hook then appends one masked `snapshot-failed` line to `.seatbelt/blocked.jsonl`.

Hook command (`seatbelt hook claude`):

- Empty stdin, or a hook event that is not `pre_tool`: exit 0, no stdout, no log line.
- Malformed or unrecognised JSON: exit 0, no stdout, one masked `{"error":…}` line in `.seatbelt/blocked.jsonl` when the project directory can be written.
- Stdin still open after 2 seconds: exit 0, no decision. The partial input is discarded.
- Config warnings are not printed. An invalid config layer is ignored, as in `loadRules`.
- A failure while appending the log does not change the decision.
- Any other thrown error: exit 0, no stdout, one error line when possible. If the raw input looks like a fail-closed case (root delete, disk wipe, or a protected settings path), exit 2 and print a short reason on stderr, with no stdout. That is the only hook exit code other than 0.
- `init` refuses a settings file that is not strict JSON and leaves it unchanged.

Hook command (`seatbelt hook cursor`):

- The same empty-stdin, malformed-JSON, stdin-timeout, log-failure and thrown-error rules as Claude. A thrown error prints nothing. Invalid JSON on stdout would block the action, so the only stdout is empty or one JSON object.
- Exit 2, with empty stdout and a short line on stderr, is only the fail-closed fallback.
- An ask on `beforeReadFile` or `preToolUse` is returned as deny. That is a decision, not a fail-open path. Shell and MCP asks stay asks.
- Pass-through is empty stdout. Seatbelt does not print `"permission": "allow"`.
- `user_email` and the body of a file read are not written to `.seatbelt/blocked.jsonl`. The read log keeps the path.
