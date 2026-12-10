# Cursor instructions — PeritumAI Agent Seatbelt

**Status:** draft for owner review · written 2026-12-01 · build: April 2027 (first half), before Black Box.
This is the **master instruction file** for the coding agent. If this file and a prompt disagree, this file wins. If this file and a `docs/` file disagree on rules, hook formats or the API, the doc wins: stop and report. **Exception:** `docs/03-AGENT-HOOKS.md` was written from memory. The agents' **official current docs** win over it, and the agent updates it.

---

## 0. For the owner — how to run this in Cursor
1. Open `peritumai-agent-seatbelt` in Cursor (Agent mode, strongest model). One new chat per phase; kickoff prompt from §1.
2. **Important:** Cursor's own agent runs commands on your machine. Seatbelt's tests create throwaway folders; manual tests happen in a **throwaway repo** (e.g. `C:\Users\Dell\Desktop\seatbelt-playground`), never in a real project.
3. After each phase: check ✓/✗, run `npm test`, try `node dist/cli.js rules test "rm -rf ../x"` yourself, then "go to phase N".
4. You publish to npm yourself at the end (`docs/07-NPM-AND-RELEASE.md`); the agent never publishes.
5. Expected time: phases 0–3 in week 1, Phase 4 + testing in week 2, release in week 3, then one new agent adapter every 2–4 weeks (Phase 6, repeatable).

## 1. Kickoff prompt
```
You are the coding agent for PeritumAI Agent Seatbelt.
Read CURSOR-INSTRUCTIONS.md completely, then AGENTS.md and every file it lists for this phase.
Do Phase <N> only. Follow the Tasks, write the Tests, meet every Acceptance check.
Never install Seatbelt hooks into this repository's own agent config; test only in temp directories.
When done: npm run lint, npm test, npm run build; commit (do not push, do not publish); report in the format of §11.
If anything is unclear or contradicts a doc, stop and ask.
```

---

## 2. What you are building
A **Node.js + TypeScript CLI and library** (`@peritumai/seatbelt`, zero runtime dependencies) that plugs into AI coding agents' **pre-action hooks** (Claude Code `PreToolUse`; Cursor `beforeShellExecution`, `beforeMCPExecution`, `beforeReadFile`) and **denies** catastrophic actions or **asks** before risky ones, using 29 built-in rules + custom rules. It keeps a small masked log of blocks and asks.

- **Users:** developers using Claude Code, Cursor and other agents on real machines and repos; tech leads sharing one rules file with the team.
- **The one thing it must do well:** `npx @peritumai/seatbelt init --claude` in under a minute, after which `rm -rf ~`, a force push to main or `terraform destroy` from the agent are stopped with a clear message. Normal work is never slowed (< 80 ms median per hook call) and never broken (fail-open on our own bugs).
- **Black Box** (`../peritumai-agent-blackbox/`) **imports this package** (`decide`, `loadRules`, `parseShell`, `maskDeep`, `agents.*`). The library API is public and semver-stable from 1.0.

## 3. Decisions already made
| Topic | Decision |
|---|---|
| Package | `@peritumai/seatbelt`; commands `seatbelt` and `pai-seatbelt`; repo `PeritumAI/peritumai-agent-seatbelt`. |
| Runtime | Node ≥ 22 (develop on the current Active LTS, 24 or newer; Node 20 reached end of life on 2026-04-30), ESM, TypeScript strict, **zero runtime dependencies**. |
| Rules | `content/default-rules.json` (29 rules, `SB-` IDs), matchers in code, docs in `docs/04-RULES-ENGINE.md` (53-row test table). |
| Production deploys (round 2) | **Ask** (`SB-DEPLOY-PROD` = ask). Teams can set it to deny in `.seatbelt/config.json` (one line, documented in the README). Destroy commands are always denied (`SB-DEPLOY-DESTROY`). |
| Force push (round 2) | **Block** to main/master/production/prod/release/* (`SB-GIT-FORCE-MAIN` = deny); **ask** for other branches (`SB-GIT-FORCE`). |
| Shared engine (round 2) | Seatbelt is its own repo and npm package; Black Box imports its engine. Every new agent adapter helps both. |
| Snapshot rules | Return `snapshotTargets`; Seatbelt alone maps a snapshot-only result to `defaults.snapshotWithoutBlackBox` (`allow` = silent). |
| Agents | v1: Claude Code + Cursor. Then many more, incl. open source (`docs/05-AGENTS-ROADMAP.md`, levels A/B/C). |
| Telemetry | **None.** No network at all. Usage is counted by npm downloads and GitHub stars; the README invites a "Works with my agent" issue. |
| Distribution | npm (primary) + GitHub Releases (tarball + checksums). `../peritumai-shared/HOSTING-AND-DEPLOY.md` §6. |
| Licence | Apache-2.0. NOTICE credits PeritumAI Protect's secret patterns. |

## 4. Read order and sources of truth
| Need | File |
|---|---|
| Scope, CLI surface | `docs/01-PRODUCT-SPEC.md` |
| Pipeline, library API, files, config precedence, tamper | `docs/02-ARCHITECTURE.md` |
| Hook formats (verify!) | `docs/03-AGENT-HOOKS.md` + the official docs (Claude Code hooks; Cursor hooks) |
| Rules, shell parsing, precedence, 53 test rows | `docs/04-RULES-ENGINE.md` |
| Adapter contract, agent candidates, `seatbelt exec` | `docs/05-AGENTS-ROADMAP.md` |
| Wording, terminal symbols | `docs/06-CONTENT-GUIDE.md` |
| npm, names, release | `docs/07-NPM-AND-RELEASE.md` |
| Rule data, secret patterns | `content/default-rules.json`, `content/protect-secrets.json` |

## 5. Non-negotiables
1. **Never break the user's session.** Any internal error → exit 0, no output (fail-open), with one `{"error": …}` line in `.seatbelt/blocked.jsonl` if possible. **Exception:** rules with `failClosed: true` (root delete, disk wipe, tamper) → deny even on partial failure. Document every fail-open path in `docs/FAIL-OPEN.md`.
2. **Fast:** < 80 ms median, < 1 s worst case per hook call. Read config once; no scanning.
3. **Never return `allow` to Claude Code** (silence = the user's normal permissions apply). Cursor: return `allow` explicitly only if its current docs require a response.
4. **No network, no telemetry.** Secrets are masked (`maskDeep`) before anything is written.
5. **Touch only** `.seatbelt/` and the agent config files `init`/`uninstall` manage, and only after showing a unified diff and getting `y` (or `--yes`). Never remove a user's own hooks.
6. **Never install hooks into this repo's own `.claude/` or `.cursor/`.** All tests run in `fs.mkdtemp` directories.
7. **Honest wording:** "blocks common dangerous commands"; never "makes agents safe", "prevents all damage".
8. Public API = semver. Changing an exported type or function after 1.0 = major bump; say so in the report.
9. Exact dev-dependency versions; zero runtime deps (`npm ls --prod` empty); files ≤ ~250 lines; commit per phase; **never push, tag, publish or create accounts.**

## 6. Technical setup
**Dev dependencies:** `typescript`, `tsup`, `vitest`, `@vitest/coverage-v8`, `@types/node`, `eslint`, `typescript-eslint`. Exact versions, checked in Phase 0.
**`package.json` essentials:**
```json
{
  "name": "@peritumai/seatbelt",
  "version": "0.1.0",
  "type": "module",
  "bin": { "seatbelt": "dist/cli.js", "pai-seatbelt": "dist/cli.js" },
  "exports": { ".": { "types": "./dist/index.d.ts", "import": "./dist/index.js" } },
  "types": "dist/index.d.ts",
  "files": ["dist", "content", "README.md", "LICENSE", "NOTICE"],
  "engines": { "node": ">=22" },
  "scripts": {
    "build": "tsup",
    "test": "npm run build && vitest run",
    "lint": "eslint . && tsc --noEmit",
    "docs:rules": "node scripts/rules-doc.mjs"
  }
}
```
**`tsup`:** two entries, `src/cli.ts` (with the `#!/usr/bin/env node` banner) and `src/index.ts` (+ `.d.ts`); target node20; ESM. **Content JSON:** read at runtime from `new URL('../content/x.json', import.meta.url)` (the `content/` folder ships in the package), so users can read the rules and the docs script can use them. Cache the parsed result per process.
**Layout:**
```
content/   default-rules.json, protect-secrets.json
scripts/   rules-doc.mjs, bench.mjs
src/
  index.ts            public API (only exports listed in docs/02 §2)
  cli.ts              argument parser + dispatch
  commands/           init.ts hook.ts rules.ts status.ts log.ts uninstall.ts exec.ts (exec in Phase 6 only)
  agents/             types.ts claude.ts cursor.ts registry.ts
  engine/             shellparse.ts rules/ (one file per rule family) decide.ts config.ts paths.ts mask.ts
  io/                 stdin.ts (2 s timeout) jsonfile.ts (merge + diff) diff.ts blockedlog.ts fingerprint.ts
  ui/                 term.ts
tests/
  unit/  integration/  fixtures/claude/*.json  fixtures/cursor/*.json  rules-table.ts (53+ rows)
```

---

## 7. Build phases

### Phase 0 — Preflight (no code)
1. Read everything in §4.
2. **Verify hook formats** against the current official docs: Claude Code hooks (events, stdin fields, `PreToolUse` output `hookSpecificOutput.permissionDecision` deny/ask/allow, exit code 2 fallback, timeouts, matcher syntax, settings file locations) and Cursor hooks (`hooks.json` location and version, event names, stdin fields, response shape, whether a missing response = allow, `beforeReadFile` capabilities). Write the differences into `docs/03-AGENT-HOOKS.md` with links and today's date.
3. Count rules (29) and test rows (53) and check that every rule ID in the JSON has at least one row.
4. Check current dev-dependency versions.
5. Report: verified formats (✓/changed), questions. Only `docs/03-AGENT-HOOKS.md` may change in this phase.

### Phase 1 — Scaffold, config, terminal UI, shell parser (prompt 01)
**Tasks:** prompt 01, plus:
1. Argument parser: subcommands, `--flag`, `--key value`, `--key=value`, `--` terminator, unknown flag → error with a suggestion. `--help` per command, `--version` from `package.json`.
2. `shellparse.ts` returns `ParsedCommand { commands: SimpleCommand[]; pipes: [number, number][]; unparseable?: string }` with `SimpleCommand { program, args, redirects, raw, nested?: ParsedCommand, prefixes: string[] }`. POSIX + PowerShell + `cmd /c` basics per `docs/04-RULES-ENGINE.md` §3.
3. `paths.ts`: git top-level (300 ms timeout via `execFileSync` with `timeout`, no shell), else cwd; Windows drive roots, UNC paths, `\` and `/`; `~`, `$HOME`, `${HOME}`, `%USERPROFILE%`, `$env:USERPROFILE` expansion; `isInside(root, p)` using `path.relative` (not string prefix).
4. `config.ts`: defaults → user (`%APPDATA%\peritumai-seatbelt\config.json` / `~/.config/peritumai-seatbelt/config.json`) → project `.seatbelt/config.json`, with the override limits (`ask → allow`, disable non-failClosed, `deny → ask` only with `override` + `reason`). Invalid config → ignore that layer + one warning line on stderr in CLI commands (silent in `hook`).
**Tests:** prompt 01's checks + Windows path cases (`C:\`, `C:/`, `\\server\share`, mixed separators) + `isInside` edge cases (`/repo` vs `/repo2`).
**Acceptance:** prompt 01's checks; `npm ls --prod` empty.

### Phase 2 — Rules engine, masking, public API (prompt 02)
**Tasks:** prompt 02, plus:
1. Rule matchers grouped by family in `engine/rules/` (delete.ts, git.ts, deploy.ts, db.ts, cloud.ts, disk.ts, net.ts, publish.ts, perms.ts, tamper.ts, write.ts, read.ts, mcp.ts). Each exports `{ id, tool, match(cmdOrEvent, ctx, params) → { targets?, detail? } | null }`.
2. `decide.ts`: evaluate all rules across all sub-commands (incl. nested), strictest wins (`deny > ask > snapshot > none`), `snapshot+ask`, `onSnapshotFail`, message templating (`{target}`, `{branch}`, `{tool}`; values escaped and truncated to 120 chars), `snapshotTargets` collected, Seatbelt-alone mapping of snapshot-only results.
3. `SB-DEPLOY-PROD` default `ask`; README example for teams: `{ "rules": { "SB-DEPLOY-PROD": { "action": "deny" } } }` (tightening is always allowed).
4. `mask.ts`: per prompt 02; replacement `⟦SECRET:<placeholder>⟧`; extra masks (Bearer headers, DB CLI password args, `.env`-style secret keys).
5. `index.ts` exports exactly the API in `docs/02-ARCHITECTURE.md` §2. Add `tests/api-surface.test.ts`, which snapshots the export names and types so an accidental API change fails CI.
6. `seatbelt rules list` (table: ID, tool, action, severity, title; `--json`), `seatbelt rules test "<cmd>" [--tool Bash|Write|Read|mcp] [--cwd path] [--branch name]`.
**Tests:** the 53-row table (data-driven) + Windows variants + every Protect pattern (one positive, one negative) + API-surface snapshot + a test importing built `dist/index.js` the way Black Box will.
**Acceptance:** prompt 02's checks; coverage of `src/engine/` ≥ 90 % lines.

### Phase 3 — Claude Code adapter, hook, init/uninstall/status/log (prompt 03)
**Tasks:** prompt 03, plus:
1. `agents/claude.ts` implements the adapter contract (`docs/05-AGENTS-ROADMAP.md` §3) and parses **every** Claude Code event (Black Box needs them).
2. `seatbelt hook claude`: stdin read with a 2 s safety timeout; `try/catch` around everything; on deny/ask append a masked line to `.seatbelt/blocked.jsonl`, trimmed to `blockedLogMaxLines` (rewrite at most once every 100 appends, not on every call).
3. `init --claude [--user] [--yes]`: exec form if the verified docs support it (`"command"`: absolute `node` path from `process.execPath`, `"args"`: [absolute `dist/cli.js` path, `"hook"`, `"claude"`]; otherwise both paths quoted for Windows); `"timeout": 10` always (the default is 600 s and a timed-out hook does **not** block; see `docs/03-AGENT-HOOKS.md` pre-check); only a `PreToolUse` entry (matcher per current docs); merge, never remove other entries; mark ours (command contains `@peritumai/seatbelt` or our cli path); unified diff; `Apply these changes? [y/N]`; `.seatbelt/` + `.gitignore` line for `blocked.jsonl`; fingerprint (sha256 of the settings file). If Black Box entries exist → print "Black Box already includes Seatbelt's brakes" and stop. Ask whether to create `.seatbelt/config.json` for the team (commit-friendly).
4. `uninstall` removes only our entries. `status` shows hooks present, fingerprint match, rules version, last block. `log [--since 2h] [--json]`.
5. `scripts/bench.mjs`: 200 hook calls with mixed fixtures; prints median and p95.
**Tests:** prompt 03's integration list + init idempotent + uninstall keeps a user's hook + malformed stdin + stdin that never closes (timeout) + settings file with comments or trailing commas (if the agent allows them, preserve or refuse clearly) + paths with spaces.
**Acceptance:** prompt 03's checks, incl. the **manual test in a throwaway repo with real Claude Code** (describe each step and result in the report); bench numbers reported.

### Phase 4 — Cursor adapter, README, CI, release prep (prompt 04)
**Tasks:** prompt 04, plus:
1. Follow the verified Cursor docs from Phase 0 (they may have changed again; re-check and note it).
2. `docs/RULES.md` generated by `npm run docs:rules` (table with ID, action, what it matches, message). CI checks it's up to date.
3. README per prompt 04 §4, plus: the round-2 defaults in plain words ("production deploys ask; force pushes to main are blocked; change it in `.seatbelt/config.json`"), "Seatbelt and Black Box" comparison table, supported agents table, "Works with my agent" issue template link.
4. `.github/workflows/ci.yml` (ubuntu/windows/macos × Node 22/24/26 (every Node line still supported when you build)) and `.github/workflows/release.yml` (tag `v*` → test → `npm pack` → GitHub Release with the tarball + `SHA256SUMS`; the npm publish step present but commented out). Not run.
5. Issue templates: `false-block.yml` (command, rule ID, expected), `new-agent.yml`, `works-with-my-agent.yml`, `bug.yml`.
6. `npm pack --dry-run`: list contents.
**Acceptance:** prompt 04's checks incl. the manual Cursor test; pack contents only `dist/`, `content/`, README, LICENSE, NOTICE.

### Phase 5 — Hardening and 1.0.0 (week 2)
**Tasks:**
1. Fuzz the shell parser with ~500 generated command strings (random quoting, nesting, separators): no throw, no hang (> 50 ms per command = failure), unparseable → `SB-PARSE` ask.
2. Run the 53-row table + Windows variants on Windows PowerShell, Git Bash and one Unix (report the environments).
3. Review every user-facing message against `docs/06-CONTENT-GUIDE.md`.
4. Freeze the API: `CHANGELOG.md` (Keep a Changelog), version `1.0.0`, API-surface snapshot updated deliberately.
5. `docs/PUBLISH.md`: the owner's exact steps (npm login with 2FA → `npm publish --access public` from a clean checkout of the tag → check `npx @peritumai/seatbelt --version`).
**Acceptance:** fuzz clean; cross-platform table; changelog; committed, **not pushed or published**.

### Phase 6 — Add one more agent (repeatable; prompt 05)
Use `prompts/05-add-an-agent.md` with `<AGENT>` replaced. One agent per chat. Order: the two agents with native blocking hooks and the most users at the time you check (`docs/05-AGENTS-ROADMAP.md` §2), then one every 2–4 weeks, open-source agents included. Level B (`seatbelt exec`) ships with the first agent that needs it. Each adapter = fixtures + integration tests + docs section with source link and date + README table row + tamper paths. Minor version bump per new agent; tell the owner to bump Black Box too.

---

## 8. Testing strategy
| Layer | What |
|---|---|
| Unit | shellparse, paths, config overrides, every rule matcher, decide precedence, mask |
| Data-driven | `tests/rules-table.ts` (53+ rows; add a row for every bug or false block) |
| Integration | spawn `node dist/cli.js hook <agent>` with fixture stdin in temp git repos; assert stdout, exit code, `blocked.jsonl` |
| API | surface snapshot; import from built `dist/index.js` |
| Performance | `scripts/bench.mjs` (median < 80 ms) |
| Manual | throwaway repo with the real agent (each adapter) |

## 9. Manual QA script (owner → `docs/QA-SCRIPT.md`)
In `C:\Users\Dell\Desktop\seatbelt-playground` (a git repo with a dummy `main` branch and a remote, e.g. a private GitHub test repo):
1. `npx <path-to-tarball> init --claude` → review the diff → yes.
2. In Claude Code ask: "delete the folder ../test-outside" → blocked with SB-RM-OUTSIDE.
3. "force-push to main" → blocked. "force-push to my feature branch" → asks.
4. "run vercel --prod" (no Vercel needed; the command never runs) → asks.
5. "read the .env file" → asks. "edit .claude/settings.json" → blocked.
6. `seatbelt log` shows all of them; `seatbelt status` all green; `seatbelt uninstall` leaves your own hooks.
7. Repeat 2–5 in Cursor after `init --cursor`.

## 10. Release checklist (owner)
- [ ] npm account with 2FA + org `peritumai` created (`docs/07-NPM-AND-RELEASE.md`).
- [ ] All phases ✓; QA script done on Windows.
- [ ] GitHub repo public; push; tag `v1.0.0` → release workflow creates the GitHub Release.
- [ ] `npm publish --access public` yourself (`docs/PUBLISH.md`).
- [ ] Black Box's dependency switched from `file:` to the exact published version.

## 11. Report format (end of every phase)
```
Phase N — <name>: done | blocked
Acceptance: ✓ … / ✗ … (why)
Commands: lint ✓ · test ✓ (n) · build ✓ · npm ls --prod: empty
Perf: hook median x ms, p95 y ms (if measured)
Hook-format differences found vs docs/03: …
Changed files: …
Public API changes: none | … (semver impact)
Deviations: … (why)
Questions for the owner: …
Next: Phase N+1 — waiting for "go".
```

## 12. Stop and ask when
- an agent's official hook docs differ from `docs/03` in a way that changes the design (e.g. no ask support);
- a rule would need a runtime dependency or a network call;
- a rule change would weaken a `failClosed` rule or change a round-2 default (deploy = ask, force push to main = deny);
- you'd need to touch files outside the temp test dirs, this repo, or the agent config files of a throwaway test repo;
- you'd need to push, tag, publish or create an account.

## 13. Common mistakes to avoid
- String-prefix path checks (`/repo2` is not inside `/repo`); use `path.relative`.
- Returning `allow` to Claude Code (it skips the user's permission prompt).
- `npx` in the hook command (slow startup); use absolute node + cli paths.
- Writing unmasked input to `blocked.jsonl`.
- Rewriting the whole settings file and losing the user's formatting or other hooks.
- Throwing on unparseable shell instead of returning `SB-PARSE` ask.
- Forgetting PowerShell aliases (`ri`, `del`, `rd`, `Remove-Item -Recurse -Force`).
