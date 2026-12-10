# Phase 0: review and answers (2026-12-10)

**Result: accepted.** A careful preflight. The hook-format findings in `docs/03-AGENT-HOOKS.md` are exactly what this phase was for:
- Claude's PowerShell tool on Windows;
- `defer`;
- Cursor's `ask` not enforced on `preToolUse`;
- invalid JSON blocking;
- the Agents Window importing Claude hooks;
- the Grok Build contract.

From now on, `docs/03` is the source of truth for hook formats.

## Your questions
1. **Claude `onFailure`:** leave it **unset** by default (fail-open: a Seatbelt crash or timeout never stops the user's agent). Add `seatbelt init --strict`, which writes `"onFailure": "block"` and a 10 s timeout. `failClosed` rules still exit 2 when Seatbelt catches its own error. This is the reviewer's pick from the owner's open question 6 (`../peritumai-12x12/OPEN-QUESTIONS.md`). The owner may override it before Phase 3.
2. **Agents Window `failClosed`:** same rule. Unset by default; `--strict` sets it to `true`. Because invalid JSON blocks, the Cursor adapter must print either nothing or exactly one valid JSON object. Add a test that fuzzes the adapter's output path (any thrown error → empty stdout, exit 0).
3. **Cursor mapping: B.**
   - Also install `preToolUse` for `Write` and `Delete`.
   - On any Cursor hook that cannot ask (`beforeReadFile`, `preToolUse`), render an `ask` decision as **deny**, with a message saying why ("Seatbelt can't ask in Cursor for this action, so it was blocked. Run it yourself, or allow it in `.seatbelt/config.json`.").
   - Shell and MCP still ask.
   - Seatbelt exists to stop things, so where the agent can't ask, stricter is right. Document the difference in the README's Cursor section.
4. **Grok Build Terminal UI:** a later adapter (Phase 6 or v1.1), not v1. Until then, say in `docs/03` and the README that it isn't supported.
5. **Dev-dependency pins:** accepted as listed (`typescript@6.0.3`, `tsup@9.0.0`, `vitest@5.1.2`, `@vitest/coverage-v8@5.1.2`, `@types/node@24.19.5`, `eslint@10.16.0`, `typescript-eslint@8.75.0`). In Phase 1, confirm `npm install` reports no peer conflict, especially ESLint 10 with typescript-eslint 8.75. If there is one, use `eslint@9.39.5` + `@eslint/js@9.39.5` as the Stress Test did, and say so.
6. **`SB-PERMS` test row:** yes, add row 54 in Phase 2 (`chmod -R 777 /tmp/x` → `ask SB-PERMS`), plus one negative row (`chmod 644 file.txt` → no decision) as row 55.
7. **`decide` signature:** follow `docs/02`: `decide(event, rules, ctx)`. Fix the `docs/04` header in Phase 2.
8. **`onSnapshotFail: "none"`:** confirmed. A failed snapshot neither asks nor denies, but Seatbelt writes one warning line to `.seatbelt/blocked.jsonl` (kind `snapshot-failed`, masked path) so the failure isn't silent.
9. **Layout:** follow `CURSOR-INSTRUCTIONS.md` (`engine/rules/` + `decide.ts`). The owner has updated `AGENTS.md` to match (an uncommitted owner edit).

## Go
Phase 1 is unblocked. The repo has no git yet: initialise it, then commit the starter kit, your Phase 0 report, `docs/03`, this file and the `AGENTS.md` edit as `docs: phase 0 and owner answers` before any code. Never install Seatbelt hooks into this repository's own agent config.
