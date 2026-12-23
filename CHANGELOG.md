# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.3]

### Fixed

- A dangerous command was not recognised with a variable assignment in front of it (`FOO=1 rm -rf /`) or when it ran through `wsl` (`wsl rm -rf /`). Both are now checked like the plain command, for every shell rule, including `wsl` options, several assignments in a row, and combinations with `sudo`, `env`, and `bash -c`.
- The same gap is closed for other programs that run a command for you (`exec`, `setsid`, `busybox`, `chroot`, `flock`, `stdbuf`, `ionice`, `strace`, `watch`, `su -c`, `runuser`, `env -S`, `env -C`, and in cmd `call`, `start`, and `@`), for `ksh`, `mksh`, `ash`, and `fish` with `-c`, for subshells `( … )` and groups `{ … }`, and after `!`, `if`, `then`, `else`, `while`, `until`, and `do`.
- On Windows, a path such as `/mnt/c/project` is read as drive `C:`, so a delete inside the project through `wsl` is not blocked as outside it.

### Changed

- The README says what is asked about secrets files: the agent's file-reading tool opening one. A shell command that reads one, such as `cat .env`, is not caught.

### Added

- `SECURITY.md` says how to report a security problem. The README says who decides.

The public API stays the same.

## [1.0.2] - 2026-12-15

### Changed – README: removed the placeholder demo line.

Product code is unchanged. The public API stays the same.

## [1.0.1] - 2026-12-14

### Fixed

- Paths reached through a symlink (macOS `/var`, symlinked project folders) were judged outside the project.

## [1.0.0] - 2026-12-10

First stable release. The public library API is frozen. Black Box can import this version.

### Added

- Claude Code and Cursor pre-action hooks. `seatbelt init`, `uninstall`, `status`, `log`, and `rules`.
- Library exports: `decide`, `loadRules`, `parseShell`, `maskDeep`, and `agents`.
- Exports Black Box needs, still in 1.0.0 because this package has not been published: `isSeatbeltHook`, `isBlackBoxHook`, `claudeHookEntry`, `cursorHookCommand`, `findProjectRoot`, `currentBranch`, `GitLookup`, `listedRules`, `rulesTable`, `rulesJson`, `formatRulesTest`, `rulesTestEvent`, and `ListedRule`. `formatRulesTest` omits the Seatbelt-alone snapshot note when called with `{ blackBox: true }`. `agents.claude.respond` sets `hookEventName` to `PreSkillShellCommand` when `raw.hook_event_name` is that event, and to `PreToolUse` otherwise.
- Optional `AgentEvent.shell` (`posix`, `powershell`, or `cmd`). Cursor sets it. Other callers can omit it.

### Fixed

- `init --claude` requires Claude Code 2.1.139 or later, and `status` prints that version. Exports `CLAUDE_CODE_MIN_VERSION` and `claudeCodeVersion`.
- The CLI runs when Node starts it through a symlink or a Windows directory junction. npm starts the bin that way on macOS and Linux.
- `rules test` treats `Bash`, `PowerShell`, and `Monitor` as shell commands, compared case-insensitively. Other tools still use a file path, and `mcp` is unchanged.
- Cursor on Windows no longer loses backslash paths. A Delete is one `rm` argument, not a POSIX shell string. `beforeShellExecution` is parsed as PowerShell on Windows and as a POSIX shell elsewhere.
- Password assignment masking is anchored at the start of a name, so a long line of text no longer stalls `maskDeep`.
- The entropy rule skips path and URL pieces shorter than 32 characters, so forward-slash paths stay in the log.
- `rules test` leaves out the message line when the result is allow and a snapshot would run.
- When a snapshot fails, the reason says Black Box could not save the target and that nothing was copied.

### Changed

- The OK status prints `✓ OK`, so the icon is not the only signal.
- The disk rule message tells the agent to ask the user.
