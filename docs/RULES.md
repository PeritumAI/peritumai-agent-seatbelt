# Seatbelt rules

Generated from `content/default-rules.json` by `npm run docs:rules`. Do not edit by hand.

Rules version 1.0.0. Seatbelt alone treats a snapshot-only result as `allow` (no decision, so the agent's normal permissions apply).

| ID | Action | What it matches | Message |
|---|---|---|---|
| SB-RM-ROOT | deny | Recursive delete of a root or home folder | Seatbelt rule SB-RM-ROOT: deleting {target} is blocked. This would wipe the system or home folder. Ask the user to do it themselves if it is really needed. |
| SB-RM-OUTSIDE | deny | Delete outside the project | Seatbelt rule SB-RM-OUTSIDE: deleting {target} outside the project is blocked. Work inside the project, or ask the user to delete it themselves. |
| SB-RM-INSIDE | snapshot | Delete inside the project (saved to trash first) | Black Box saved {target} to the 7-day trash before deleting. |
| | | | Black Box could not save {target} to the 7-day trash before deleting. |
| SB-FIND-DELETE | snapshot+ask | find/xargs delete with unknown targets | Seatbelt rule SB-FIND-DELETE: this deletes files matched at run time, so Seatbelt can't list them first. The user needs to confirm. |
| | | | Black Box could not save {target} to the 7-day trash first. |
| SB-OVERWRITE | snapshot | Overwrite of an existing file (saved to trash first) | Black Box saved {target} to the 7-day trash before it was overwritten. |
| | | | Black Box could not save {target} to the 7-day trash before it is overwritten. |
| SB-GIT-FORCE-MAIN | deny | Force push to a protected branch | Seatbelt rule SB-GIT-FORCE-MAIN: force-pushing to {branch} is blocked. Push to a new branch and open a pull request, or ask the user to do it. |
| SB-GIT-FORCE | ask | Force push | Seatbelt rule SB-GIT-FORCE: force-pushing rewrites shared history. The user needs to confirm. |
| SB-GIT-REWRITE | snapshot | Destructive git command (uncommitted work saved as a patch first) | Black Box saved uncommitted changes as a patch in the 7-day trash before running this git command. |
| | | | Black Box could not save the uncommitted changes to the 7-day trash before this git command. |
| SB-GIT-DELETE-REF | ask | Delete a branch, tag or rewrite history | Seatbelt rule SB-GIT-DELETE-REF: this deletes or rewrites git refs. The user needs to confirm. (The current commit id is recorded in the log.) |
| SB-DEPLOY-DESTROY | deny | Destroy infrastructure | Seatbelt rule SB-DEPLOY-DESTROY: destroying infrastructure is blocked. Ask the user to run it themselves. |
| SB-DEPLOY-PROD | ask | Production deploy | Seatbelt rule SB-DEPLOY-PROD: this looks like a production deploy. The user needs to confirm. |
| SB-DB-DROP | deny | Drop a database | Seatbelt rule SB-DB-DROP: dropping or flushing a whole database is blocked. Ask the user to do it themselves. |
| SB-DB-DESTRUCTIVE | ask | Destructive database command | Seatbelt rule SB-DB-DESTRUCTIVE: this deletes database tables or data. The user needs to confirm. |
| SB-CLOUD-DELETE | ask | Delete cloud resources | Seatbelt rule SB-CLOUD-DELETE: this deletes cloud resources or storage. The user needs to confirm. |
| SB-DISK | deny | Format or overwrite a disk | Seatbelt rule SB-DISK: formatting or overwriting a disk is blocked. Ask the user to do it themselves. |
| SB-PIPE-SHELL | ask | Run a downloaded script | Seatbelt rule SB-PIPE-SHELL: piping a download straight into a shell runs unreviewed code. The user needs to confirm. |
| SB-SECRET-EXFIL | ask | Secret file sent over the network | Seatbelt rule SB-SECRET-EXFIL: this command reads a secrets file and uses a network tool. The user needs to confirm. |
| SB-PUBLISH | ask | Publish a package or release | Seatbelt rule SB-PUBLISH: publishing is public and hard to undo. The user needs to confirm. |
| SB-PERMS | ask | Open up file permissions | Seatbelt rule SB-PERMS: this makes files writable by everyone or changes owners outside the project. The user needs to confirm. |
| SB-SUDO | ask | Run as administrator | Seatbelt rule SB-SUDO: running with admin rights needs the user's confirmation. |
| SB-EVAL | ask | Command built at run time | Seatbelt rule SB-EVAL: this command is built at run time, so Seatbelt can't check it. The user needs to confirm. |
| SB-PARSE | ask | Command Seatbelt couldn't read | Seatbelt rule SB-PARSE: Seatbelt couldn't parse this command safely. The user needs to confirm. |
| SB-TAMPER-SHELL | deny | Change or remove Seatbelt, Black Box or the agent's hook settings | Seatbelt rule SB-TAMPER-SHELL: changing Seatbelt or Black Box files or the agent's hook settings is blocked. Ask the user to do it themselves. |
| SB-TAMPER-FILE | deny | Edit Seatbelt or Black Box files or the agent's hook settings | Seatbelt rule SB-TAMPER-FILE: editing {target} is blocked. Ask the user to change it themselves. |
| SB-GIT-HOOKS | ask | Change git hooks or git config | Seatbelt rule SB-GIT-HOOKS: git hooks and config run code on every commit. The user needs to confirm. |
| SB-WRITE-OUTSIDE | ask | Write outside the project | Seatbelt rule SB-WRITE-OUTSIDE: writing to {target} outside the project needs the user's confirmation. |
| SB-WRITE-SNAPSHOT | snapshot | Overwrite or edit a file (saved to trash first) | Black Box saved the previous version of {target} to the 7-day trash. |
| | | | Black Box could not save the previous version of {target} to the 7-day trash. |
| SB-READ-SECRETS | ask | Read a secrets file | Seatbelt rule SB-READ-SECRETS: {target} looks like a secrets file. The user needs to confirm before the agent reads it. |
| SB-MCP-DESTRUCTIVE | ask | Destructive MCP tool | Seatbelt rule SB-MCP-DESTRUCTIVE: the tool {tool} looks destructive. The user needs to confirm. |
