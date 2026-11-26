---
name: milestone-execution
description: Use at the start and end of every QorSentinel work session, when resuming after compaction or a model switch, or when asked to start, continue, hand off or close a milestone. Enforces the session-start/end workflow, scope control and approval gates. Not for the technical content of a milestone.
---

# Milestone execution and handoff

**Purpose / boundaries:** keep every session inside the owner-approved scope and leave the repository resumable by any agent. It does not decide technical design.

**Activation:** session start; "continue", "resume", "next step", "hand off", "close milestone"; any time you are unsure what is authorised.

**Required inputs:** `AGENTS.md`, `PROGRESS.md` (active milestone + authorised scope), `docs/SDLC.md` §6 entry for that milestone.

**Sources:** docs/AGENT_GOVERNANCE.md §2–§6, docs/SDLC.md, docs/RISK_REGISTER.md.

## Workflow
1. Read AGENTS.md → PROGRESS.md. Find "Authorised scope". If it says none or is ambiguous → ask the owner; do nothing else.
2. Open the milestone entry in SDLC.md §6: objective, deliverables, DoD, mandatory tests, security gate.
3. Load only the docs and skills that the milestone names (docs/INDEX.md "Load when").
4. Confirm state: `git status` (if initialised), and re-run the cheapest check that proves the recorded state (for example `forge test --match-contract X`).
5. Write a one-paragraph plan: scope, files you will touch, stop condition.
6. Execute in small units. After each unit: run its tests and note the results.
7. Schedule check against SDLC §3 calendar. If the critical path is more than 4 h behind → propose the next scope-ladder step (SDLC §5) to the owner; do not cut security items.
8. Session end: update PROGRESS.md (done, tiered results with output excerpts, decisions as *Proposed*, issues, risks, next proposed action). If a skill's `description` changed, update the matching `.claude/skills/<name>/SKILL.md` stub. Run the self-review checklist (AGENT_GOVERNANCE §6) for doc-heavy work.
9. **Stop at the approval gate.**

## Constraints
No work outside the authorised scope, even when it is "obviously next". No subagents, MCP installs, pushes, deployments or funded transactions without explicit authorisation. Two failed attempts at a blocker → stop and report.

## Verification
PROGRESS.md reflects reality: every "passed" has an output excerpt; every "not run" is labelled.

## Failure handling
Context lost → restart at step 1 (the docs are the memory). Conflicting instructions → AGENTS.md wins; record the conflict.

## Expected outputs
Updated PROGRESS.md; changed files listed; next proposed action.

## Stop conditions
Scope complete; blocker after two attempts; any action requiring approval; schedule trigger reached.

## Security
Never paste secrets into PROGRESS.md. Never mark ADRs Accepted yourself.
