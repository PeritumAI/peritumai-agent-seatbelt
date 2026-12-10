# Phase 1: review and answers (2026-12-10)

**Result: accepted.** The reviewer re-ran:
- lint (eslint 10.16.0 + `tsc --noEmit`);
- tests (57);
- build;
- `npm ls --prod` (empty);
- `--help`;
- the hook stub, fed `rm -rf /` (exit 0, no output, which is the right stub behaviour).

There are no hook files in this repo. All deviations are accepted, including reading `content/` at runtime, keeping `rd` as `rd` with `programFamily()`, and checking each config layer against the built-in action.

## Your question
**`parseShell` and relative paths:** keep it as you have it. `parseShell` stays cwd-free and matches `docs/02`. The rules engine resolves targets against `event.cwd` with `expandUserPath` / `isInside`.

## One addition for Phase 2 (a project config can loosen rules)
`.seatbelt/config.json` is meant to be committed for teams, so a cloned repo can arrive with a file that loosens rules. Examples: `"SB-SECRET-EXFIL": { "action": "allow" }`, or `"SB-GIT-FORCE-MAIN": { "enabled": false }`. The second is allowed because `enabled: false` is accepted for every deny rule that isn't `failClosed`. The tamper rules stop the *agent* from writing that file. They do not stop a repo that already has it.

Seatbelt's scope excludes malicious agents. A loosening that the user never sees is still a surprise, so make it visible. This is not a block:
- `loadRules` returns a `loosened` list: `{ id, from, to, file }` for every rule a user or project layer made less strict, including `enabled: false`.
- `seatbelt rules list` marks those rows, for example `ask → allow (project)`.
- Phase 3 `status` prints one line per loosened rule, naming the file.
- `decide` does not change.

Add tests:
- a project file loosening `ask → allow` appears in `loosened`;
- a tightening does not.

If this changes the public `RuleSet` type, include it in the API-surface snapshot.

## Go
Phase 2 is unblocked. Commit this file first as `docs: owner answers phase 1`.
- Answers 6 and 7 from `phase-0-answers.md` apply now:
  - `SB-PERMS` rows 54 (`chmod -R 777 /tmp/x` → `ask SB-PERMS`) and 55 (`chmod 644 file.txt` → no decision);
  - fix the `decide(event, rules, ctx)` header in `docs/04`.
- Answer 8 (`onSnapshotFail: "none"`) applies to `decide.ts`. Write the `snapshot-failed` log line in Phase 3, where `blocked.jsonl` is written. In Phase 2, return it as a flag on the decision.
