@AGENTS.md

# Claude Code specifics

These notes add to AGENTS.md and never override it. If you see a conflict, follow AGENTS.md and record the conflict in PROGRESS.md.

- **Skills:** Claude Code discovers `.claude/skills/<name>/SKILL.md`. Those files are stubs; the canonical instructions are in `.agents/skills/<name>/SKILL.md`, so read the canonical file before acting.
- **Running WSL commands from Windows:** the PowerShell tool is the primary shell. Multi-line bash quoting through `wsl -e bash -c '…'` is fragile. Write a script to the session scratchpad and run `wsl -e bash /mnt/c/…/script.sh`. Use the PowerShell tool for `wsl` calls; Git Bash mangles `/mnt/...` paths.
- **Windows npm leaks into WSL PATH** (`/mnt/c/Program Files/nodejs`), so always put `$HOME/node/bin` first.
- **Models:** Sonnet by default; switch to Opus only for the tasks listed in docs/AGENT_GOVERNANCE.md §1.
- **Subagents:** not authorised unless the owner explicitly asks.
- **Permissions:** `.claude/settings.json` holds deny/ask backstops. Do not add `allow` rules or hooks without owner approval.
- **Commits:** only when the owner asks; use the attribution trailer the harness provides.
