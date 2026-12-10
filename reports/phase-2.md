Phase 2 — Rules engine, masking, public API: done

Acceptance:
- ✓ Rows 1–55 from `docs/04-RULES-ENGINE.md` (including SB-PERMS 54 and 55) pass, plus Windows variants 56–61. `node dist/cli.js rules test "rm -rf ../x"` prints `■ BLOCKED`, `SB-RM-OUTSIDE`, and the rule message.
- ✓ Every Protect pattern has a positive and a negative sample. No positive secret survives `maskDeep`. Bearer headers, `--password`/`--pwd`, and `.env`-style assignments are masked as `⟦SECRET:<placeholder>⟧`.
- ✓ `tests/api-surface.test.ts` imports built `dist/index.js` and `decide`s `rm -rf /` to deny `SB-RM-ROOT`. Export names and the declaration file are checked.
- ✓ `loadRules` returns `loosened`. A project `ask → allow` is listed; a tightening is not. `seatbelt rules list` prints `ask → allow (project)`.
- ✓ `docs/04` header is `decide(event, rules, ctx)`. `onSnapshotFail: "none"` sets `decision.snapshotFailed` and does not ask or deny. The log line is left for Phase 3.
- ✓ `src/engine/` line coverage 91.46% (1307/1429). `npm ls --prod` is empty. No Seatbelt hooks were written into this repo.
- ✓ lint, test, build (see Commands). Committed, not pushed, not published.

Commands: lint ✓ · test ✓ (169) · build ✓ · npm ls --prod: empty

Perf: not measured. The hook command is still a fail-open stub. The rule-table cases themselves finished in a few milliseconds each; there is no hook median yet.

Hook-format differences found vs docs/03: none. This phase does not speak hook JSON.

Changed files: `content/default-rules.json`, `README.md`, `docs/04-RULES-ENGINE.md`, `docs/FAIL-OPEN.md`, `src/index.ts`, `src/types.ts`, `src/cli.ts`, `src/help.ts`, `src/agents/claude.ts`, `src/agents/cursor.ts`, `src/commands/rules.ts`, `src/commands/rulestest.ts`, `src/engine/config.ts`, `src/engine/decide.ts`, `src/engine/mask.ts`, `src/engine/paths.ts`, `src/engine/rule-types.ts`, `src/engine/rules/**`, `tests/rules-table.ts`, `tests/api-surface.test.ts`, `tests/unit/**`, `tests/integration/cli.test.ts`, `reports/phase-2.md`

Public API changes: first full library surface, version 0.1.0, nothing published. Value exports are `agents`, `decide`, `loadRules`, `maskDeep`, `parseShell`. New type exports are `Agent`, `AgentAdapter`, `AgentEvent`, `DecideContext`, `Decision`, `LoosenedRule`, `SnapshotTarget`. `RuleSet` now includes `loosened`. `Decision` adds `targets`, `onSnapshotFail`, and `snapshotFailed` on top of the `docs/02` sketch. `DecideContext` adds `blackBox` and `snapshotFailed` so tests can fake Black Box and a failed snapshot. Semver impact: none until 1.0. These fields are the shape to freeze.

Deviations:
- Matchers live in `src/engine/rules/` and `decide` is `src/engine/decide.ts`, as `CURSOR-INSTRUCTIONS.md` and the Phase 0 answers require. Prompt 02's single `rules.ts` was not used.
- `content/default-rules.json` lists `build` in `snapshotSkipDirs`, but rows 6 and 53 need `rm -rf build` to match `SB-RM-INSIDE` (row 53 is specifically the Seatbelt-alone mapping, which only happens if the rule matches). I removed `build` from that list. `node_modules` and the other skip names still produce no decision. See the question below.
- A snapshot-only result with Black Box is `decision: 'allow'` plus `snapshotTargets`. Seatbelt alone (`blackBox` unset) maps `snapshotWithoutBlackBox: 'allow'` to `decision: 'none'` and clears the targets, which is the silent pass in row 53. `snapshot+ask` still asks.
- `seatbelt rules test` runs with `blackBox: true` so a snapshot rule is visible, and adds one line that Seatbelt alone allows it.
- Database patterns are compiled with the `i` flag. The JSON patterns are lowercase; row 27 is `DROP DATABASE`.
- `npx` and `bunx` are unwrapped before matching, so `npx prisma migrate reset` and `npx @peritumai/seatbelt uninstall` hit the inner command. `doas` and `runas` are parsed again so `doas rm -rf /` still denies.
- `chmod` with mode `777`, `0777`, or `a+rwx` asks even without `-R`. Row 54 is the recursive case. Row 55 (`chmod 644`) stays none. There is no directory check; `DecideContext` only has file-exists.
- `src/engine/shelltoken.ts` is still 251 lines from Phase 1. `src/engine/config.ts` is 249.
- The real-git `findProjectRoot` test retries when the 300 ms budget misses under a full parallel run, and temp cleanup retries on Windows `EPERM`. The timeout in the product is unchanged.

Questions for the owner:
- Should `build` stay out of `snapshotSkipDirs`? Putting it back makes row 6 (`rm -rf build/` → snapshot) fail and makes row 53 none for the skip, not because Seatbelt is alone. I followed the required table.
- Please confirm the extra decision fields (`targets`, `onSnapshotFail`, `snapshotFailed`) and context fields (`blackBox`, `snapshotFailed`) before 1.0. Phase 3 will log `snapshot-failed` from `snapshotFailed` / `onSnapshotFail: "none"`.

Next: Phase 3 — Claude Code adapter, hook, init/uninstall/status/log — waiting for "go".
