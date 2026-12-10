# Task 02 — Rules engine, masking, public library API

Read `docs/04-RULES-ENGINE.md` (all), `content/default-rules.json`, `docs/02-ARCHITECTURE.md` §2.

## Do
1. `src/engine/rules.ts`: one matcher per built-in rule id, custom regex rules, precedence (`deny > ask > snapshot > none`), `onSnapshotFail`, message templating, `snapshotTargets`. `decide(event, rules, ctx)` pure apart from injected `ctx`.
2. Seatbelt-alone behaviour: a result that is only `snapshot` maps to `defaults.snapshotWithoutBlackBox` (`allow` → no output).
3. **Data-driven test of all 53 rows** in `04-RULES-ENGINE.md` §6, plus Windows variants.
4. `src/engine/mask.ts`: load `content/protect-secrets.json`, convert a leading `(?i)` to the `i` flag, compile once (skip + warn on failure), `maskDeep(value) → { value, firedRuleIds }`. One positive + one negative sample per Protect rule (realistic fake values).
5. `src/index.ts`: export the API exactly as in `02-ARCHITECTURE.md` §2 (`loadRules`, `decide`, `parseShell`, `maskDeep`, `agents`, types). `agents` may be stubs until prompt 03.
6. `seatbelt rules test "<cmd>" [--tool Bash] [--cwd path]` printing the result in the content-guide format.

## Acceptance checks
- [ ] All 53 rows pass; `rules test "rm -rf ../x"` prints BLOCKED + SB-RM-OUTSIDE + message.
- [ ] No Protect sample secret survives `maskDeep` (test).
- [ ] A test imports the built `dist/index.js` and calls `decide` on a fixture (how Black Box will use it).
- [ ] lint/test/build pass; committed.
