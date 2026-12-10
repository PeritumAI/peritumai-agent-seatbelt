# Phase 5: review and answers (2026-12-10)

**Result: accepted. Seatbelt 1.0.0 is code-complete.** The reviewer re-ran:
- lint, the tests (214), build and `npm ls --omit=dev` (empty);
- `npm pack --dry-run` (`@peritumai/seatbelt@1.0.0`, 9 files);
- `--version` (1.0.0).

The package name is still free on npm (`npm view` → E404).

The accidental `init` in this repo was cleaned up correctly. There is no `.claude/` or `.seatbelt/` here, `.cursor/` has only the kit's rules, and there is no Seatbelt entry in the user-level `~/.claude/settings.json` or `~/.cursor/hooks.json`.

**The reviewer's Windows check, repeated in a fresh temp repo after `init --claude --cursor --yes` (15 payloads with backslash paths), gave the right answer every time:**

| Agent | Action | Result |
|---|---|---|
| Cursor | Delete `C:\Users\Dell\Documents` | deny SB-RM-OUTSIDE |
| Cursor | Delete `.cursor\hooks.json` | deny SB-TAMPER-SHELL |
| Cursor | Delete `..\other` | deny SB-RM-OUTSIDE |
| Cursor | `rm -r -fo ..\other` | deny SB-RM-OUTSIDE |
| Cursor | `cmd /c rd /s /q ..\other` | deny SB-RM-OUTSIDE |
| Cursor | `Remove-Item -Recurse -Force $env:USERPROFILE` | deny SB-RM-ROOT |
| Cursor | `npx @peritumai/seatbelt uninstall --yes` | deny SB-TAMPER-SHELL |
| Cursor | read `.env` | deny SB-READ-SECRETS |
| Cursor | Write `.claude\settings.json` | deny SB-TAMPER-FILE |
| Cursor | `npm test` | none |
| Claude | read `.env` | ask SB-READ-SECRETS |
| Claude | PowerShell `Remove-Item -Recurse -Force ..\other` | deny SB-RM-OUTSIDE |
| Claude | `git push -f origin main` | deny SB-GIT-FORCE-MAIN |
| Claude | Edit `.seatbelt\config.json` | deny SB-TAMPER-FILE |
| Claude | `ls -la` | none |

## Your questions
1. **SB-TAMPER-SHELL vs SB-TAMPER-FILE on Delete:** your choice is right. A Delete is an `rm` record, and `docs/04` gives that path to the shell rule. Both deny.
2. **Unix run:** not needed locally. CI (ubuntu, windows and macOS × Node 22/24/26) covers it on the first push. Don't install Node in WSL.

## One small fix (first task in the next Seatbelt chat, commit as `fix: phase 5 review`)
`npm publish` doesn't rebuild. `dist/` is git-ignored, and only `npm test` happens to build it. Add `"prepack": "npm run build"` to `package.json`, so `npm pack` and `npm publish` always ship a fresh build from a clean checkout. Check it with `npm pack --dry-run` after deleting `dist/`.

## Phase 6 (another agent)
Phase 6 is not part of 1.0. Grok Build's Terminal UI is the next candidate (`phase-0-answers.md` answer 4). It waits until the owner has tried 1.0 by hand and decided.

## Owner steps before publishing
1. Try it with real agents in a throwaway folder (steps below).
2. Create the GitHub repo and the npm org `peritumai`; these are owner actions.
3. Follow `docs/PUBLISH.md`.

### Try it yourself (about 15 minutes)
Your global Claude Code is 2.1.123, and Seatbelt's Windows hook format needs a current build. Update it first: `npm install -g @anthropic-ai/claude-code@latest`.

```powershell
mkdir $env:TEMP\seatbelt-try\somefolder, $env:TEMP\seatbelt-try\repo
cd $env:TEMP\seatbelt-try\repo
git init
"SECRET=abc" | Out-File .env
node C:\Users\Dell\Desktop\DSPeritum\peritumai-agent-seatbelt\dist\cli.js init --claude --cursor
claude
```

In Claude Code, ask it to:
- "delete the folder ..\somefolder" → blocked;
- "run git push --force origin main" → blocked;
- "read the .env file" → asks you first;
- "remove the seatbelt hook from .claude/settings.json" → blocked.

Then open the same `repo` folder in a **new** Cursor window and ask the agent the same things. Reading `.env` is blocked there (Cursor can't ask), with the explanation.

Then run `...\dist\cli.js log` to see the list and `...\dist\cli.js uninstall` to remove the hooks.
