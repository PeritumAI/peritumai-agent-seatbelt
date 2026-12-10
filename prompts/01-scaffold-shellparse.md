# Task 01 — Scaffold, config, terminal UI, shell parser

Read `AGENTS.md`, `docs/01-PRODUCT-SPEC.md`, `docs/02-ARCHITECTURE.md`, `docs/04-RULES-ENGINE.md` §1–§3, `docs/06-CONTENT-GUIDE.md`.

## Do
1. `git init` (if needed). `package.json`: name `@peritumai/seatbelt`, `type: module`, `bin: { "seatbelt": "dist/cli.js", "pai-seatbelt": "dist/cli.js" }`, `exports` (`.` → `dist/index.js` + types), `files`, `engines.node >= 22`, **no runtime dependencies**. Dev: typescript, tsup, vitest, @types/node, eslint (+ typescript-eslint). Exact versions.
2. `tsconfig.json` strict, ES2022, NodeNext. `tsup` → `dist/cli.js` (shebang) and `dist/index.js` + `.d.ts`; `content/*.json` bundled (document how).
3. `src/cli.ts`: tiny argument parser (subcommands, `--flag`, `--key value`, `--`), `--help`, `--version`. Stubs: init, hook, rules, log, status, uninstall.
4. `src/engine/paths.ts` (project root via `git rev-parse --show-toplevel` with 300 ms timeout, else cwd; `.seatbelt/`; user config dir) and `src/engine/config.ts` (defaults → user → project; override limits per `02-ARCHITECTURE.md` §3). Unit tests.
5. `src/engine/shellparse.ts` per `04-RULES-ENGINE.md` §3: tokenise (POSIX + PowerShell basics), split on `; && || | &` and newlines keeping pipes, unwrap prefixes, recurse into `bash -c` / `pwsh -Command` / `cmd /c` / `$( )` / backticks, normalise program names and paths. Unit tests incl. Windows forms.
6. `src/ui/term.ts`: symbols/colors per content guide, `NO_COLOR`/`FORCE_COLOR`/TTY, `escapeForTerminal`.
7. `seatbelt rules list` working.
8. `LICENSE` (Apache-2.0 unmodified), `NOTICE` ("PeritumAI Agent Seatbelt\nCopyright 2026 Danilo Stojković\nIncludes secret patterns from PeritumAI Protect (Apache-2.0)."), `.gitignore`.

## Acceptance checks
- [ ] `node dist/cli.js --help` and `rules list` work in PowerShell and Git Bash.
- [ ] Shell parser tests: quoting, chains, pipes, `bash -c`, `pwsh -Command`, `$( )`, `sudo`/`env`/`xargs` unwrap, `~`/`$HOME`/`%USERPROFILE%` expansion.
- [ ] Config override tests pass. `NO_COLOR=1` → no ANSI codes.
- [ ] `npm ls --prod` empty. lint/test/build pass; committed (not pushed).
