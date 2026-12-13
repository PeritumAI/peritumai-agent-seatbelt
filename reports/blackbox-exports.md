# Request from Black Box: exports (2026-12-13)

Black Box's Phase 0 review (`../peritumai-agent-blackbox/reports/phase-0-answers.md`, answer 5) found helpers that Black Box needs and that Seatbelt has but doesn't export. Copying them into Black Box would fork Seatbelt's code, so Seatbelt exports them. **Seatbelt has never been published, so the version stays 1.0.0.**

## Do
1. Export from `src/index.ts`. Keep each function's behaviour exactly as it is; only make it public. Add a short doc comment where a function has none.
   - `isSeatbeltHook(hook, cliPath)`, `isBlackBoxHook(hook)`.
   - `claudeHookEntry(nodePath, cliPath, opts?: { strict?: boolean })`: the exec-form object (`type: "command"`, `command` = node path, `args` = `[cliPath, "hook", "claude"]`, `timeout: 10`, `onFailure: "block"` only with `strict`). It's a rename of today's private `desiredHook`. Seatbelt's own installer must use it, so there is one builder.
   - `cursorHookCommand(nodePath, cliPath, platform?)`.
   - `findProjectRoot(cwd, deps?)`, `currentBranch(cwd, deps?)`, and the `GitLookup` type.
   - `listedRules`, `rulesTable`, `rulesJson`, `formatRulesTest`, and the `ListedRule` type, so `blackbox rules list / rules test` print Seatbelt's exact format.
2. `agents.claude.respond(decision, event?)`: when the event's original name (`raw.hook_event_name`) is `PreSkillShellCommand`, write that as `hookEventName`; otherwise `PreToolUse`, as today. The `AgentAdapter` type already allows the second argument.
3. Tests:
   - update `tests/api-surface.test.ts` to the new runtime and type names;
   - one test per new export proving it is the same function the CLI uses (for example, `init --claude` in a temp dir writes exactly `claudeHookEntry(...)`);
   - a `respond` test for `PreSkillShellCommand` deny and ask, plus one showing that no event still gives `PreToolUse`.
4. Docs: list the new exports in `docs/02-ARCHITECTURE.md` §2 (semver-stable from 1.0.0) and add them to `CHANGELOG.md` under 1.0.0.
5. `npm run lint`, `npm test`, `npm run build`. `npm ls --omit=dev` stays empty. Commit as `feat: exports for Black Box`. Don't push, tag or publish.

## Don't
- Change any rule, decision, mask or parser behaviour.
- Add `async` to Seatbelt's own hooks. Seatbelt only installs `PreToolUse`, which must stay sync. Black Box adds `async` to its own recording entries.
- Install hooks into this repo.

## Report
Append a short section "Black Box exports" to `reports/phase-5.md`: the new export list, test count, and the commit hash.
