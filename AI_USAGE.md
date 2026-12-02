# AI usage (Best AI-Native Build, D-08)

Status: **skeleton created at milestone G (2026-11-26); kept current at every milestone.** Claims below are limited to what the repository history, PROGRESS.md and `docs/evidence/` can show. Anything not yet done is marked as such.

## 1. How the project is built

QorSentinel UpgradeLock is developed by one human owner with AI agents working under written rules and **human approval gates** after every milestone. The repository is the only shared memory between agents.

| Role | Tool | Used for | Not allowed to |
|---|---|---|---|
| Owner (human) | — | Decisions, approvals, accounts and funding, wallet and sign-in steps, submission | — |
| Implementation agent | Claude Code (Sonnet by default; Opus for architecture, cryptography and hard security reasoning, per `docs/AGENT_GOVERNANCE.md`) | Research, documentation, contracts, tests, tooling, evidence capture | Push, deploy, spend funds, generate keys, install dependencies, accept ADRs or change invariants without explicit owner authorisation |
| Independent reviewer | Codex (SG-2 run 2026-11-27: [review record](docs/reviews/README.md); later changes, including the website, not independently reviewed) | Security review against `docs/INVARIANTS.md` and `docs/THREAT_MODEL.md` | Fix findings unless authorised |
| Planning / challenge | ChatGPT | Independent challenge of requirements and architecture; the 2026-11-26 foundation review (QS-F01…F07) | — |
| AI auditor | QoreChain Contract Auditor (QCAI), two stages: **Stage 1 complete** (2026-12-02, owner-run, [report](docs/audit/2026-12-02-stage1.pdf)); **Stage 2 attempted and incomplete** (no report). Findings review: [docs/AUDIT.md](docs/AUDIT.md) | Hackathon-mandated audit | — |

## 2. Governance that constrains the agents

- `AGENTS.md` (canonical) and `CLAUDE.md`: hard rules (no secrets in the repo, testnet only, never invent addresses, hashes or results, stop after two failed attempts, stop at the approval gate).
- `.claude/settings.json`: deny and ask backstops (no `git push`, no global git config, `.env` unreadable, commits and installs require confirmation).
- Ten project skills in `.agents/skills/` (canonical) with Claude Code stubs in `.claude/skills/`.
- Evidence rules: every claim carries a tier (T1 mocked, T2 genuine offline, T3 live) or is labelled "not run" (INV-18).

## 3. Human contribution (to be completed by the owner)

The owner decided the product direction and positioning (D-01), licence (D-03), scope deferrals (D-05), the key-hash pin (D-10) and the single-page MVP (D-11), funded the testnet accounts, approved each funded transaction, and approved or amended every milestone. Further entries are added as they happen; the owner should review this section before submission.

## 4. What the agents did and where it can be verified

| Milestone | Agent work | Verification |
|---|---|---|
| 0A/0B | Environment checks, workshop reference review, offline ML-DSA-87 sign/verify | `docs/SOURCES.md` E-01…E-06 |
| B | Documentation foundation, governance, skills | `docs/INDEX.md`, `PROGRESS.md` |
| C | Live feasibility gates on diana testnet (owner-approved transactions) | `docs/evidence/0C/` |
| D/E/F | Review remediation (QS-F01…F07) | `PROGRESS.md` 2026-11-26, `docs/evidence/0D/` |
| G | Repository scaffold (no product code) | `PROGRESS.md` 2026-11-26 milestone G |
| H, I, J | Contracts and tests; approval tooling; scoped-window tooling (one owner-approved live window check) | `PROGRESS.md`, `docs/evidence/{I,J}/` |
| K, SG-2, SG-2R | Integrated verification; independent review; remediation; external AI challenge of the remediation | `docs/evidence/{K1,K1R,SG2R,SG2R-ChatGPT}/`, `docs/reviews/` |
| K2 | Deployment gates and orchestration, local tests only (**not independently reviewed**) | `docs/evidence/K2/` |
| L onward | Disposable demonstration stack deployed and nine live scenarios run on diana (owner-approved, 2026-11-30); website (landing page and five-section console); QCAI Stage 1 findings review with eight regression tests; onboarding feasibility study (read-only) | `docs/evidence/DEMO/`, `PROGRESS.md`, `docs/AUDIT.md`, `docs/ONBOARDING_FEASIBILITY.md` |

## 5. Limits and honesty statement

AI agents wrote the documentation, the code and the tests; they can be wrong. Mitigations: written invariants, tiered tests, an independent AI reviewer (Codex) and the QCAI automated auditor (Stage 1 complete, Stage 2 incomplete), and owner review of every gate. Nothing here claims an independent human audit.

## 6. Third-party material

QoreChain Workshop 2 `01-qday-vault` (Apache-2.0) is a read-only technical reference. Dependencies and licences are listed in `docs/TECH_STACK.md`; OpenZeppelin Contracts 5.6.1 (MIT) and forge-std 1.17.0 are vendored as pinned git submodules.
