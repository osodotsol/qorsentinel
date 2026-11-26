# Agent Governance and Orchestration

Purpose: how the human owner, ChatGPT, Claude Code and Codex work on this repository without sharing conversations. **The repository is the only shared memory.** No agent can see another agent's chat. Anything not written here, in PROGRESS.md or in the docs did not happen.

Entry files: [AGENTS.md](../AGENTS.md) (all agents; Codex reads it natively, S-18) and [CLAUDE.md](../CLAUDE.md) (Claude Code; imports AGENTS.md). These two must never conflict: CLAUDE.md adds only Claude-specific mechanics. If a skill and AGENTS.md disagree, **AGENTS.md wins**, and the agent records the conflict in PROGRESS.md.

## 1. Roles

| Actor | Responsibilities | Never does |
|---|---|---|
| **Human owner** | Approves milestones, ADR status changes, invariant changes, dependency additions, network/funded actions, commits/pushes, deployment and submission. Controls credentials, wallets, faucet, QCAI sign-in, GitHub, X, project page. | — |
| **ChatGPT** (external) | Project management, prioritisation, milestone evaluation, prompt preparation, independent reasoning and challenge of decisions. Works from files the owner pastes or uploads. | Edits the repo directly; holds credentials |
| **Claude Code** | Executes approved milestones: implementation, tests, debugging, documentation maintenance, evidence capture. | Self-approves; starts unapproved milestones; spawns subagents/MCP without authorisation; handles secrets in output |
| **Codex** | Independent code and security review; verification of implementation and evidence claims; targeted fixes **only when the owner authorises them**. Reports findings in `docs/reviews/<date>-<scope>.md`. | Reviews its own fixes as independent; changes scope |

Model policy (credit efficiency): Claude **Sonnet** by default; **Opus** for cryptographic byte-exactness, precompile/return-data analysis, security-critical contract code (milestones H2–H4) and threat-model changes; **Codex** for SG-2, SG-3 and SG-5 verification. No duplicate research: check SOURCES.md before fetching anything.

## 2. Mandatory session-start workflow

1. Read `AGENTS.md` (and `CLAUDE.md` for Claude Code).
2. Read `PROGRESS.md`: active milestone, authorised scope, blockers, next action.
3. Load only the relevant docs and skill(s) for the authorised scope (`docs/INDEX.md` tells you which).
4. Confirm repository state: `git status` (once initialised), branch, and that the last recorded test results match reality if code exists (re-run the cheapest check).
5. State back, in one short paragraph, the scope you will execute and the stop condition. Then execute **only** that scope.

## 3. Mandatory session-end workflow

1. Record completed work in PROGRESS.md (what, files, IDs).
2. Record **actual** test/command results with tier labels (T1/T2/T3) and paste or link the output. Write "not run" when a test was not run.
3. Record changes and decisions (new ADR/D entries as *Proposed*).
4. List unresolved issues and new risks (update RISK_REGISTER.md if the P score changes).
5. Update "Next proposed action" in PROGRESS.md.
6. **Stop at the approval gate.** Do not begin the next milestone.

This makes work resumable after context compaction, interruptions or model changes: a new session only needs steps 2.1–2.4.

## 4. Permission policy

| Action | Claude Code | Codex | Requires owner approval |
|---|---|---|---|
| Read repo files | ✓ | ✓ | — |
| Edit files within the authorised milestone scope | ✓ | only if a fix is authorised | Scope approval at milestone start |
| Edit invariants, ADR status, licence, CI security jobs | propose only | propose only | **Yes** |
| Run local builds/tests (`forge build/test`, `npm test`) | ✓ | ✓ | — |
| Install dependencies | only those listed in TECH_STACK.md for the current milestone | ✗ | **Yes** for anything new |
| Network reads (docs, npm metadata, RPC `eth_call`, REST GETs) | ✓, bounded, no secrets in URLs | ✓ | — |
| Network writes (txs, faucet, window open, deployments) | only scripted, per step | ✗ | **Yes, each funded step** |
| Generate keys/wallets | only in milestone C/L, outside the repo | ✗ | **Yes** |
| Read key files | via scripts only; never print them | ✗ | **Yes** |
| `git init`, commit | after D-07 approval; commit only when asked | ✗ | **Yes** |
| `git push`, force-push, global git config | ✗ | ✗ | Owner does it |
| Deploy, submit, publish artifacts externally | ✗ (prepare only) | ✗ | Owner |
| Spawn subagents, install MCP servers, auto-approve, disable safeguards | ✗ | ✗ | **Explicit authorisation only** |
| QCAI runs | prepare inputs | review outputs | Owner runs (sign-in) |

Technical backstop: `.claude/settings.json` contains **deny/ask** rules (no allow rules) for `.env` reads, `git push`, global git config, broadcasts and installs. These rules are a backstop, not a guarantee: commands wrapped in `wsl -e bash script.sh` are not matched. The policy above is binding regardless.

Proposed (not installed; needs owner approval because hooks execute code): a `PreToolUse` hook that blocks `Write`/`Edit` when the content matches private-key or mnemonic patterns, and a pre-commit gitleaks hook at milestone G.

## 5. Claims and evidence policy (all agents)

- Report only what was observed in this session or recorded in evidence files. Quote command output for pass/fail claims.
- Label tiers: "mocked" (T1), "genuine offline" (T2), "live diana" (T3).
- Never invent addresses, tx hashes, test results, audit findings, prices, customer quotes or source contents. A missing source is reported as missing.
- Do not describe self-review as an audit. Do not claim a skill was auto-discovered unless it was observed in the agent's skill list.

## 6. Self-review checklist (run at the end of every documentation-heavy milestone)

Missing requirements · unsupported claims · contradictions between AGENTS/CLAUDE/skills/docs · duplicates · broken links/IDs · skill activation criteria present · ownership clear · invariants defined and tested · attack paths covered · assumptions gated · milestone dependencies clear · schedule realistic · no unnecessary features/infrastructure · hackathon requirements traced · approval gates present · failure strategies present.

## 7. Skill system

- Canonical skills: `.agents/skills/<name>/SKILL.md` (Codex discovery, S-18).
- Claude Code stubs: `.claude/skills/<name>/SKILL.md` with the **same `name` and `description`** and a body that says to read the canonical file (Claude discovery, S-17). Symlinks are avoided because Windows Git symlink support is not configured (ADR-13).
- When a skill changes, update the canonical file and, if the description changed, the stub. The milestone skill's session-end step checks this.
- Discovery status: **Claude Code: to be confirmed in the next session's skill list. Codex: not installed on this machine, unverified.**

| Skill | Covers (brief items) |
|---|---|
| `qorechain-integration` | 1 QoreChain integration, 10 wallet/chain integration (chain side), 12 testnet deployment |
| `pq-authorization` | 2 PQ cryptography, approval message, signing paths |
| `solidity-upgrades` | 3 Solidity, 4 upgradeable contracts |
| `security-review` | 5 threat modelling and security review (also Codex's review prompt) |
| `contract-testing` | 6 automated, 7 adversarial and invariant testing |
| `frontend-ux` | 8 frontend, 9 UI/UX, 10 wallet integration (UI side) |
| `qcai-audit` | 11 QCAI execution and remediation |
| `testnet-deployment` | 12 deployment procedure and evidence |
| `evidence-and-submission` | 13 documentation/evidence, 14 hackathon compliance and submission |
| `milestone-execution` | 15 milestone execution and handoff |
