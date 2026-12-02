# AI usage (Best AI-Native Build, D-08)

Status: **completed against the repository records on 2026-12-02** (created at milestone G, 2026-11-26). Every claim below is limited to what the repository history, `PROGRESS.md`, `docs/DECISIONS.md` and `docs/evidence/` can show; where the record is silent, this file says so rather than guessing. It was written by an AI agent (Claude Code) from those records and should be reviewed and, if the owner wishes, extended by the owner.

**In short.** QorSentinel was built with AI agents doing the research, architecture proposals, implementation, testing and documentation, under written rules and a human approval gate after every milestone. The human owner set the direction, decided and accepted the design choices, funded and approved every testnet transaction, ran the QCAI dashboard stages, and decided what to publish. As of commit `ad99d93` all 30 commits are authored under the owner's git identity and carry an AI co-author trailer (23 Claude Sonnet 5.5, 7 Claude Opus 5.5). **No independent human audit has been carried out.**

## 1. How the project is built

QorSentinel UpgradeLock is developed by one human owner with AI agents working under written rules and **human approval gates** after every milestone. The repository is the only shared memory between agents.

| Role | Tool | Used for | Not allowed to |
|---|---|---|---|
| Owner (human) | none | Decisions and approvals, accounts and funding, wallet and sign-in steps, running the QCAI dashboard, publication | none |
| Implementation agent | Claude Code (Sonnet 5.5 by default; Opus 5.5 for architecture, cryptography and hard security reasoning, per `docs/AGENT_GOVERNANCE.md`) | Research, architecture proposals, contracts, tools, website, tests, documentation, evidence capture | Push, deploy, spend funds, generate keys, install dependencies, accept ADRs or change invariants without explicit owner authorisation |
| Independent reviewer | Codex (a different agent from the implementer; SG-2 run 2026-11-27 with a written report in [the review record](docs/reviews/README.md); round-4 review of the demonstration sender relayed by the owner; the website was not independently reviewed) | Security review against `docs/INVARIANTS.md` and `docs/THREAT_MODEL.md` | Fix findings unless authorised |
| Planning / challenge | ChatGPT | Independent challenge of requirements and architecture (the 2026-11-26 foundation review QS-F01…F07); static review of the SG-2 remediation (SG-2R) | none |
| AI auditor | QoreChain Contract Auditor (QCAI), two stages, both run by the owner on 2026-12-02: [Stage 1](docs/audit/2026-12-02-stage1.pdf) and [Stage 2](docs/audit/2026-12-02-stage2.pdf) (85/100 each). Findings review: [docs/AUDIT.md](docs/AUDIT.md) | Hackathon-mandated automated audit (not a formal audit) | none |

**How this appears on GitHub.** Every commit is authored and committed by the repository owner (`osodotsol`; the configured Git identity is the owner's GitHub no-reply address), and the GitHub contributors list shows only that account. Each commit message also ends with a `Co-Authored-By: Claude … <noreply@anthropic.com>` trailer, which is how Claude Code discloses its contribution. GitHub renders such trailers as co-authors on the commit, which is why Claude can appear next to commits. This is intended disclosure, not a mistake in the configured identity, and the trailers are kept.

## 2. Governance that constrains the agents

- `AGENTS.md` (canonical) and `CLAUDE.md`: hard rules (no secrets in the repo, testnet only, never invent addresses, hashes or results, stop after two failed attempts, stop at the approval gate).
- `.claude/settings.json`: deny and ask backstops (no `git push`, no global git config, `.env` unreadable, commits and installs require confirmation).
- Ten project skills in `.agents/skills/` (canonical) with Claude Code stubs in `.claude/skills/`.
- Evidence rules: every claim carries a tier (T1 mocked, T2 genuine offline, T3 live) or is labelled "not run" (INV-18).
- `PROGRESS.md` is the session log: each session records the owner's authorisation, what was and was not done, actual results by tier, and stops at the gate.

## 3. What AI did, by activity

| Activity | AI contribution | Where to verify |
|---|---|---|
| **Research** | Claude Code read the hackathon rules, FAQ and prizes pages, the QoreChain documentation (precompiles, EVM windows, key registration, QoreX dApp integration), the workshop reference and package metadata, and ran read-only probes of the diana endpoints; findings recorded with dates and source IDs. The 2026-12-02 onboarding study read five official pages and the QoreSign source | `docs/SOURCES.md`, `docs/evidence/0C/`, `docs/FEASIBILITY.md`, `docs/ONBOARDING_FEASIBILITY.md` |
| **Architecture and design** | Claude Code drafted the requirements, architecture, threat model, invariants and ADRs as *Proposed*; ChatGPT challenged the foundation (QS-F01…F07); the owner accepted, amended or deferred each decision (section 5). Agents may not accept ADRs or change invariants | `docs/ARCHITECTURE.md`, `docs/THREAT_MODEL.md`, `docs/INVARIANTS.md`, `docs/DECISIONS.md` |
| **Implementation** | Claude Code wrote the contracts (`UpgradeLock`, libraries, demo vaults), the command-line tools (approval, fingerprint, window, arming checks, deployment gate, demonstration sender) and the website (landing page and five-section console). The commit history (as of `ad99d93`) shows no commit without an AI co-author trailer, and this file does not claim any hand-written code | `contracts/`, `tools/`, `frontend/`, `git log` |
| **Testing** | Claude Code wrote and ran the unit, fuzz, invariant and genuine-signature (T2) tests, the mutation campaigns, regression tests for review and audit findings, the website's unit tests and a scripted headless-browser pass; the live scenarios were run through the agent-written demonstration sender under the owner's approvals. Counts and tiers are in the README | `contracts/test/`, `tools/test/`, `frontend/test/`, `docs/evidence/`, `README.md#testing-and-evaluation` |
| **Security review** | Codex (SG-2 and later), ChatGPT (foundation challenge and SG-2R) and Claude Code self-reviews (the K2 gate code, the demonstration sender, the QCAI findings review). All are AI reviews: scoped, not audits | `docs/reviews/README.md`, `docs/evidence/K2-review/` |
| **Audit** | The owner ran QCAI Stage 1 and Stage 2; Claude Code prepared the flattened input, analysed the findings of both stages independently, wrote eight regression tests and the audit record | `docs/AUDIT.md`, `docs/audit/` |
| **Documentation and evidence** | Claude Code wrote the documentation, the evidence records and this file | `docs/`, `README.md` |

## 4. Milestone record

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
| L onward | Disposable demonstration stack deployed and nine live scenarios run on diana (owner-approved, 2026-11-30); website (landing page and five-section console); QCAI Stage 1 and Stage 2 findings review with eight regression tests; onboarding feasibility study (read-only); publication readiness | `docs/evidence/DEMO/`, `PROGRESS.md`, `docs/AUDIT.md`, `docs/ONBOARDING_FEASIBILITY.md`, `docs/PUBLISHING.md` |

## 5. Human contribution (as documented)

Each item names the record that shows it.

- **Direction and positioning.** The owner proposed the product positioning (reusable upgrade-security infrastructure, not DAO governance; D-01), the licence (Apache-2.0; D-03), deferring optional cancellation and guardian replacement (D-05), targeting Best AI-Native Build (D-08) and separate guardian and deployer accounts (D-09) on 2026-11-25 (`docs/DECISIONS.md`, "Open decisions").
- **Design decisions.** The owner directed or accepted the key-hash pin and INV-19 (D-10), the one-page console with optional browser signing (D-11, ADR-20), deferring the exit mechanism with disclosure of the permanent key-loss limit (D-12), a mandatory expected code hash when signing (D-13), ADR-17 to ADR-19 (2026-11-26) and the ADR-19 amendment (2026-11-27), INV-20 (2026-11-26), the disposable demonstration stack (ADR-22, 2026-11-27) and the deferral of ADR-21; the owner also removed the 29 Nov feature-freeze deadline (directive 2026-11-29). Sources: `docs/DECISIONS.md`, `docs/INVARIANTS.md`, `PROGRESS.md`.
- **Accounts and funds.** The owner approved key generation and the listed broadcasts for the Phase 0C gates and made the faucet claim (100 QOR); the demonstration stack was funded and run within budgets the owner set (4 QOR cumulative, at most two separately authorised attempts). Sources: `docs/evidence/0C/G0C-09-16-accounts-and-transactions.md`, `docs/evidence/DEMO/live-prep-2026-11-28.md`.
- **The live demonstration.** The owner authorised each funded phase separately, accepted the documented timing and self-review limitations for the disposable stack only, and gave the ADR-16 guardian attestation (recorded verbatim). The live-preparation record assigns the funded commands to the owner in an interactive terminal, and the sender requires a typed confirmation phrase. Source: `docs/evidence/DEMO/live-prep-2026-11-28.md`.
- **Reviews.** The owner directed a redaction of a synthetic scanner canary in the SG-2 report, relayed the round-4 Codex verdict for the demonstration sender and the follow-up to the external SG-2R review (the written reports for those are not in the repository), and set the closure scope. Sources: `docs/reviews/README.md`, `PROGRESS.md`.
- **Audit and publication.** The owner ran QCAI Stage 1 and Stage 2 on 2026-12-02 (an earlier Stage 2 attempt produced no report), deferred the QoreX `signArbitrary` check and the QCAI access gate earlier, and approved the two Gitleaks exceptions on 2026-12-02 after independent confirmation. Sources: `docs/AUDIT.md`, `.gitleaksignore`, `PROGRESS.md`.
- **Approval gates.** Every session in `PROGRESS.md` records the owner's authorisation and stops at a gate for the owner's decision; the agents were not allowed to start the next milestone themselves.

**What the record does not show.** It does not show any code, test or document text written by hand by the owner, the owner's working time, or conversations outside the repository. This section therefore claims decisions, approvals, funding, attestations, dashboard runs and publication choices only, and it makes no claim that the owner wrote or hand-reviewed any particular line of code.

## 6. Limits and honesty statement

AI agents wrote the documentation, the code and the tests; they can be wrong. Mitigations: written invariants, tiered tests, an independent AI reviewer (Codex), the QCAI automated auditor (both stages complete, 85/100 each), and owner review of every gate. All reviews of this project are by AI agents or automated tools; **no independent human audit has been carried out or is claimed**, and the website and the K2 deployment-gate code have had no independent review.

## 7. Third-party material

QoreChain Workshop 2 `01-qday-vault` (Apache-2.0) is a read-only technical reference. Dependencies and licences are listed in `docs/TECH_STACK.md` and the README credits; OpenZeppelin Contracts 5.6.1 (MIT) and forge-std 1.17.0 are vendored as pinned git submodules.
