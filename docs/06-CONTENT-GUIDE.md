# Content, wording and terminal style

## Voice
Developer to developer: short, concrete, a little dry. No fear marketing.

## Never / use instead
| Never | Use instead |
|---|---|
| makes agents safe, prevents all damage, unbreakable | "blocks common dangerous commands" |
| guaranteed, certified, compliant | — |
| "AI firewall", "zero-trust" buzzwords | plain description of what is blocked |

## Standard texts (exact)
- **README tagline:** "A seatbelt for AI coding agents: blocks the commands you'd never want an agent to run."
- **`init` intro:** "Seatbelt will add a hook to {file} so it can stop the most dangerous commands before the agent runs them. Nothing leaves this computer. Review the changes below."
- **Limits (README + `seatbelt --help`):** "Seatbelt checks the commands and file actions an agent reports through its hooks. It catches common dangerous patterns, not every possible one, and it can't stop actions the agent takes outside its hooks. For a record of everything the agent did and a 7-day trash, use PeritumAI Agent Black Box."
- **Tamper warning (`status`):** "Seatbelt: the agent's hook settings changed since `seatbelt init` ({file}). If you didn't change them, run `seatbelt init` again."

## Agent messages (deny / ask)
- Start with "Seatbelt rule {ID}:"; say what was stopped; give the alternative ("Ask the user to run it themselves", "Delete inside the project instead", "Push to a branch and open a pull request").
- ≤ 240 characters, factual, never scolding. Messages live in `content/default-rules.json`.
- Never include secrets or file contents.

## Terminal style (`src/ui/term.ts`)
Same as Black Box: `■ BLOCKED` red, `◐ ASKED` amber, `✓` green, `·` dim for metadata; icon + word, never color alone; respect `NO_COLOR`, `FORCE_COLOR`, non-TTY; strip control characters from untrusted text; width-aware truncation.

Example `seatbelt rules test "rm -rf ~/projects"`:
```
■ BLOCKED  SB-RM-OUTSIDE  Delete outside the project
  target   /home/dev/projects  (outside /home/dev/projects/app)
  message  Seatbelt rule SB-RM-OUTSIDE: deleting files outside the project is blocked. Ask the user to do it themselves if it's really needed.
```


## No status, dates or promises in public text (owner rule, 2026-12-15)
README, app screens, store and website copy describe the product **as it is when someone reads it**. Never write "not on npm yet", "coming soon", "coming in <month>", "GIF coming before launch", "beta until …" or any release date or promise. Text like that goes stale on launch day and costs a release to fix. Unreleased status lives only in the internal tracker (`peritumai-12x12/STARTER-KITS.md`) and in `reports/`. A CHANGELOG entry with a date is fine, because it is history.
