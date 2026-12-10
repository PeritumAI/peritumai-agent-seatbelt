# Task 04 — Cursor adapter, README, release prep

Read `docs/03-AGENT-HOOKS.md` §2 — **verify against the current Cursor hooks docs first**; update the doc with differences, date and link. Read `docs/07-NPM-AND-RELEASE.md`.

## Do
1. `src/agents/cursor.ts`: parse all Cursor hook events (Black Box needs them); Seatbelt acts on `beforeShellExecution` (bash rules), `beforeMCPExecution` (mcp rules), `beforeReadFile` (read rules). `respond` → `{ permission, userMessage, agentMessage }`; pass-through = explicit `allow` if Cursor requires it.
2. `seatbelt init --cursor` / `uninstall --cursor` for `.cursor/hooks.json` (merge, diff, fingerprint).
3. Integration tests with Cursor fixture JSON for each event.
4. **README** (repo-facing): tagline, 20-second GIF placeholder, install (`npx @peritumai/seatbelt init --claude`), what gets blocked/asked (table generated from rules), custom rules, limits (exact text), privacy, "Want a record and undo? → Black Box", uninstall, supported agents table (from `05-AGENTS-ROADMAP.md`), contributing (new rule = new test row; new agent = adapter + fixtures), licence, "by PeritumAI". Move starter-kit text to `docs/STARTER-KIT.md`.
5. `docs/RULES.md` generated from `content/default-rules.json` (`npm run docs:rules`).
6. GitHub Actions CI: lint/test/build on ubuntu, windows, macos × Node 22, 24 and 26 (every supported line). Don't run it; no publish workflow yet.
7. `npm pack --dry-run` — list contents (`dist/`, `content/`, README, LICENSE, NOTICE only). Fill package metadata per `07-NPM-AND-RELEASE.md`.

## Acceptance checks
- [ ] Manual test in a throwaway repo with Cursor: `rm -rf ../x` denied; destructive MCP tool asked; reading `.env` asked.
- [ ] README claims match the content guide.
- [ ] CI present; pack contents listed.
- [ ] lint/test/build pass; committed. **Do not push or publish** — owner reviews, then publishes himself.
