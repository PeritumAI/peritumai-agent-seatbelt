# PeritumAI Agent Seatbelt — starter kit (v1, April 2027)

This is the original starter-kit note. The repository README is the user-facing page. The build instructions below are kept here so that page can stay short.

> A free, open-source **seatbelt for AI coding agents**: one command installs hooks that **block the most dangerous commands** (`rm -rf` outside the project, force push to main, `terraform destroy`, `DROP DATABASE`, `curl | sh`, edits to the agent's own hook settings) and **ask you first** for risky ones (production deploys, `git reset --hard` style rewrites, destructive migrations). Claude Code and Cursor first, more agents after.
>
> Decided 2026-12-01: its own product, repo and npm package — separate from **PeritumAI Agent Black Box** (`../peritumai-agent-blackbox/`), which adds recording, a 7-day trash and incident reports **and uses Seatbelt's engine** as a library.

Pitch: *"Your agent can't `rm -rf` your home folder or force-push to main. One command to install."*

## What's in here

| Path | What it is |
|---|---|
| `AGENTS.md`, `.cursor/rules/` | Instructions and rules for Cursor. |
| `docs/01-PRODUCT-SPEC.md` | What Seatbelt is, free vs Pro, how it relates to Black Box. |
| `docs/02-ARCHITECTURE.md` | Package layout, the exported engine API, CLI commands, config, blocked-actions log. |
| `docs/03-AGENT-HOOKS.md` | Claude Code and Cursor hook formats (verify against official docs on day 1). |
| `docs/04-RULES-ENGINE.md` | Shell parsing + the 29 brake rules + the test table (rows 1–55). |
| `docs/05-AGENTS-ROADMAP.md` | Which agents next (incl. open-source ones) and how to add one. |
| `docs/06-CONTENT-GUIDE.md` | Wording, terminal style, agent messages. |
| `docs/07-NPM-AND-RELEASE.md` | What an npm org is, package names, publishing steps. |
| `content/default-rules.json` | **The brake rules** (ids `SB-…`). |
| `content/protect-secrets.json` | PeritumAI Protect's 21 secret patterns (masking in the blocked-actions log). |
| `prompts/01…05` | Build prompts in order. |

## How to start in Cursor

**Start with `CURSOR-INSTRUCTIONS.md`**: it has the kickoff prompt to paste into Cursor, the phases (one chat per phase), the acceptance checks, the QA script and the release checklist. The steps below are the short version.
1. Open `peritumai-agent-seatbelt` in Cursor.
2. Read `docs/04-RULES-ENGINE.md` §4 and `content/default-rules.json`: decide what is blocked vs asked (see open questions on prod deploys and force push).
3. Run prompts 01 → 04 one at a time: *"Read AGENTS.md and prompts/01-scaffold-shellparse.md, then do the task. Stop when the acceptance checks pass."* Prompt 05 is the template for each further agent.
4. **Test on a throwaway repo**, never on real work, until prompt 03 passes.

## The month (April 2027, shared with Black Box)
- **Week 1:** Seatbelt prompts 01–03 (Claude Code), verify hook formats on day 1. Publish `@peritumai/seatbelt` 0.x at the end of the week.
- **Week 2:** Seatbelt prompt 04 (Cursor); Black Box prompts 01–02 on top of Seatbelt; use both on your own work, count false blocks.
- **Week 3:** Black Box prompts 03–05; Seatbelt 1.0 + Black Box 1.0 on npm and GitHub.
- **Week 4:** two launches — Seatbelt (short demo GIF: agent tries `rm -rf ~`, blocked) and Black Box a few days later (incident report demo). Show HN, AI-coding communities.

## Tighten production deploys

`SB-DEPLOY-PROD` asks by default. A team can deny production deploys in `.seatbelt/config.json`. Tightening is always allowed:

```json
{ "rules": { "SB-DEPLOY-PROD": { "action": "deny" } } }
```

## Decisions already made
- Node ≥ 22 + TypeScript, **zero runtime dependencies**, one bundled file; hook call < 80 ms median.
- Fail open on our own bugs, except rules marked `failClosed`.
- Only deny what's catastrophic; ask for the rest; never return `allow` to Claude Code (silence = normal permissions).
- npm: `@peritumai/seatbelt`, CLI `seatbelt` (+ alias `pai-seatbelt`). Licence Apache-2.0.
- GitHub: `PeritumAI/peritumai-agent-seatbelt`.

## Open decisions
Decided 2026-12-01: production deploys **ask**, force push to main **blocked**, Seatbelt shared with Black Box. Nothing open for this kit.
