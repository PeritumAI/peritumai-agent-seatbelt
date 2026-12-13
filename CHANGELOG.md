# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] - 2026-12-10

First stable release. The public library API is frozen. Black Box can import this version.

### Added

- Claude Code and Cursor pre-action hooks. `seatbelt init`, `uninstall`, `status`, `log`, and `rules`.
- Library exports: `decide`, `loadRules`, `parseShell`, `maskDeep`, and `agents`.
- Exports Black Box needs, still in 1.0.0 because this package has not been published: `isSeatbeltHook`, `isBlackBoxHook`, `claudeHookEntry`, `cursorHookCommand`, `findProjectRoot`, `currentBranch`, `GitLookup`, `listedRules`, `rulesTable`, `rulesJson`, `formatRulesTest`, and `ListedRule`. `agents.claude.respond` sets `hookEventName` to `PreSkillShellCommand` when `raw.hook_event_name` is that event, and to `PreToolUse` otherwise.
- Optional `AgentEvent.shell` (`posix`, `powershell`, or `cmd`). Cursor sets it. Other callers can omit it.

### Fixed

- Cursor on Windows no longer loses backslash paths. A Delete is one `rm` argument, not a POSIX shell string. `beforeShellExecution` is parsed as PowerShell on Windows and as a POSIX shell elsewhere.

### Changed

- The OK status prints `✓ OK`, so the icon is not the only signal.
- The disk rule message tells the agent to ask the user.
