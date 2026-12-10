# Task 05 — Add one more agent (reuse this prompt per agent)

Replace `<AGENT>` with the agent's name (e.g. "OpenAI Codex CLI").

Read `docs/05-AGENTS-ROADMAP.md` and `docs/03-AGENT-HOOKS.md`.

## Do
1. Research `<AGENT>`'s **current official docs** (and source code if open source): does it have a pre-tool / pre-command hook that can block? Plugin API? Configurable shell? Write the findings into `docs/03-AGENT-HOOKS.md` as a new section (config file paths, input JSON, output format, links, date checked). Pick level A, B or C (roadmap §1) and say why. If none is possible, stop and report.
2. Implement `src/agents/<id>.ts` per the adapter contract; for level B also `seatbelt exec` (roadmap §4) if it doesn't exist yet.
3. `init --<id>` / `uninstall --<id>`; add its config paths to `SB-TAMPER-*` params.
4. Fixtures + integration tests for every event the adapter handles; README "supported agents" table updated.

## Acceptance checks
- [ ] Manual test in a throwaway repo with the real `<AGENT>`: `rm -rf ../x` blocked (or refused by `seatbelt exec`), a harmless command passes.
- [ ] Docs updated with links and the date checked.
- [ ] lint/test/build pass; committed (not pushed).
