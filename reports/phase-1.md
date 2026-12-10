Phase 1 — Scaffold, config, terminal UI, shell parser: done

Acceptance:
- ✓ `node dist/cli.js --help` and `rules list` in Windows PowerShell (Node v24.15.0). Help includes the limits paragraph from `docs/06-CONTENT-GUIDE.md`. The table lists all 29 rules.
- ✓ The same two commands in Git Bash (`C:\Program Files\Git\bin\bash.exe`). Both printed this package's help text and the rules table.
- ✓ Shell parser tests: quoting, `&&` / `||` / `;` / `&` / newlines, pipes, `bash -c`, `sh -c`, `pwsh -NoProfile -Command`, `cmd /c`, `$( )`, backticks, `sudo` / `env` / `xargs` / `nohup` / `time` / `command` / `builtin` / `nice` / `timeout`, `~` / `$HOME` / `${HOME}` / `%USERPROFILE%` / `$env:USERPROFILE`. An unterminated quote sets `unparseable` and does not throw.
- ✓ Config override tests: `ask → allow`, `ask → deny` (tightening), `deny → allow` refused, `deny → ask` only with `override` and `reason`, `failClosed` rules refused (SB-RM-ROOT, SB-DISK, SB-TAMPER-SHELL, SB-TAMPER-FILE), `enabled: false` for non-failClosed rules, invalid JSON ignores that layer, user then project. `NO_COLOR=1` produces no ANSI codes (unit test, and `rules list` with `NO_COLOR=1`).
- ✓ Windows paths: `C:\`, `C:/`, `\\server\share`, mixed separators. `isInside('/repo', '/repo2')` is false. `isInside` uses `path.relative`.
- ✓ `npm ls --prod` is empty. No Seatbelt hooks were written into this repo (`.claude` and `.cursor/hooks.json` are absent). Hook stub: exit 0, empty stdout. `init --claude --yes` writes nothing.
- ✓ lint, test, build (see Commands). Committed, not pushed, not published.

Commands: lint ✓ · test ✓ (57) · build ✓ · npm ls --prod: empty

Perf: not measured (the hook command is still a fail-open stub; no bench yet)

Hook-format differences found vs docs/03: none. This phase does not install or speak hook JSON.

Changed files: `.gitignore`, `LICENSE`, `NOTICE`, `package.json`, `package-lock.json`, `tsconfig.json`, `tsup.config.ts`, `vitest.config.ts`, `eslint.config.js`, `scripts/rules-doc.mjs`, `src/**`, `tests/**`, `reports/phase-1.md`

Public API changes: first library surface, version 0.1.0, nothing published. Value exports are `loadRules` and `parseShell`. Type exports are `BuiltinRule`, `CustomRule`, `ParsedCommand`, `Redirect`, `RuleAction`, `RuleSet`, `ShellKind`, `SimpleCommand`. `loadRules(opts)` matches `docs/02` (`projectRoot`, optional `userConfigDir`). `parseShell(command, opts?)` matches `docs/02` (`shell?: 'posix' | 'powershell' | 'cmd'`). Semver impact: none until 1.0. Phase 2 will add `decide`, `maskDeep` and `agents` and should update the export snapshot.

Deviations:
- Content JSON is not inlined. `CURSOR-INSTRUCTIONS.md` §6 wins over prompt 01's "bundled": `src/bundled.ts` reads `../content/<name>` at runtime, which is correct both for `src/bundled.ts` under Vitest and for `dist/index.js` / `dist/cli.js`. Parsed built-in rules are cached per process. A test checks the rule title is absent from `dist/index.js`.
- `parseShell` expands `~`, `$HOME`, `${HOME}`, `%USERPROFILE%` and `$env:USERPROFILE`. It does not resolve other relative paths against the event cwd, because the `docs/02` signature has no cwd. `expandUserPath` and `isInside` are in `paths.ts` for the Phase 2 rules engine to call with the event cwd.
- Program text is normalised to basename, lower case, `.exe` removed. Aliases are not renamed to `rm` / `mv` / `cp`, so `rd /s` stays `rd`. `programFamily()` in `shellunwrap.ts` maps the delete, move, copy and write names from `docs/04` §3. It is not a package export.
- `xargs` is stored in `prefixes`. Arguments written on the command line are kept. Stdin targets are unknown because that prefix is present.
- Each config layer is checked against the built-in action, so a user `deny → ask` cannot be followed by a project `ask → allow`. Tightening is allowed. `ask` and `snapshot+ask` share a blocking rank. Any other loosening is refused. `enabled: false` is allowed for every non-failClosed rule, including a non-failClosed deny, as `docs/02` §3 says. `loadRules` returns `warnings` and does not print. CLI commands print those lines on stderr. The hook path stays silent.
- `rules list --json` is implemented now. Phase 2 also names it.
- `scripts/rules-doc.mjs` only prints that `docs/RULES.md` is generated in Phase 4, then exits 1. The `docs:rules` script from the master `package.json` therefore does not point at a missing file.
- Dev dependencies are the accepted pins. `npm ls` shows `eslint@10.16.0` with `typescript-eslint@8.75.0` and no peer conflict, so the ESLint 9 fallback was not used. tsup target is `node20`; `engines.node` is `>=22`. The shebang is the first line of `src/cli.ts` and is preserved only on `dist/cli.js`.
- `init` accepts `--strict` as a known flag. The command is still a stub and does not write hook settings.
- `src/engine/shelltoken.ts` is 251 lines.

Questions for the owner:
- None that block Phase 2. If you want `parseShell` to resolve relative paths itself, that needs a cwd argument `docs/02` does not list. I will keep resolution in the rules engine unless you say otherwise.

Next: Phase 2 — Rules engine, masking, public API — waiting for "go".
