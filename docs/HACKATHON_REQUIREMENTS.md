# Hackathon Requirements and Judging Analysis

Purpose: the verified competition rules that QorSentinel must satisfy, and how each judging criterion will be met. All facts cite [SOURCES.md](SOURCES.md). The organiser says the rules may still change, so re-verify at milestones D, R and T.

Target: **Build Before Q-Day — QoreChain Developer Fest**, category **Post-Quantum dApp** (team 1–3).

## 1. Key dates (UTC)

| Event | Date | Source |
|---|---|---|
| Building started | 4 Nov 2026 (only commits from this date count) | S-01, S-02 |
| Workshop 4: protocol building and submission clinic | Fri 27 Nov 2026 16:30 | S-01 |
| **Hard submission deadline** | **Wed 2 Dec 2026 23:59** | S-03, S-04 |
| **Internal target submission (≥ 48 h early)** | **Mon 30 Nov 2026 23:59** | DECISION (SDLC.md) |
| Automatic and manual checks | 3–5 Dec | S-03 |
| Jury scoring (finalists may get a 48 h change request) | 6–15 Dec | S-03 |
| Winners announced | 16 Dec | S-03 |

Smart-contract functionality is frozen; essential tooling fixes, frontend development, integration, auditing and submission preparation remain permitted, and all mandatory security gates still apply (owner directive 2026-11-29, which removed the former 29 Nov feature-freeze date).

At the verification time (2026-11-25 20:15 UTC) about **172 h** remained to the hard deadline and about **124 h** to the internal target.

## 2. Mandatory requirements

IDs `HR-xx` are used in [TRACEABILITY.md](TRACEABILITY.md).

### 2.1 Eligibility and registration (owner-only; tracked separately from product completion)

| ID | Requirement | Source | Owner | Status |
|---|---|---|---|---|
| HR-01 | Entrant is 18+ | S-03, S-04 | Human | Unverified by agents |
| HR-02 | Registration complete: GitHub, X and QoreX testnet address connected | S-03, S-04 | Human | Unverified |
| HR-03 | Team of 1–3 for Post-Quantum dApp; each member registers individually | S-03 | Human | Unverified |
| HR-04 | Project created on build.qorechain.io with category Post-Quantum dApp | S-03 | Human | Unverified |
| HR-05 | Project page lists every qor1 address the project uses (Ship Weeks / Verified checks) | S-02 | Human | Not started |

### 2.2 Submission checks

| ID | Requirement | Source |
|---|---|---|
| HR-10 | Public GitHub repository | S-03, S-04 |
| HR-11 | Licence MIT or Apache-2.0, **licence file in the repository** | S-03, S-04 |
| HR-12 | README | S-03, S-04 |
| HR-13 | Featured image | S-04 |
| HR-14 | Video of up to 3 minutes | S-03, S-04 |
| HR-15 | Testnet address(es) the project uses | S-03, S-04 |
| HR-16 | Built during the event (fresh repository; no copied work) | S-02, S-04 |
| HR-17 | Open-source libraries, kits and templates credited in the README | S-02, S-03, S-04 |
| HR-18 | Submitted by 2 Dec 2026 23:59 UTC | S-03, S-04 |

### 2.3 Post-Quantum dApp category requirements

| ID | Requirement | Source | How QorSentinel meets it |
|---|---|---|---|
| HR-20 | EVM dApp whose sensitive actions receive post-quantum protection | S-03 | Proxy upgrades (the most sensitive admin action) require an ML-DSA-87 approval verified on chain. |
| HR-21 | **Scoped EVM window** | S-03 | The submitter opens a window with `allowed_targets = [UpgradeLock]`, small `max_txs` and `max_value`; the evidence includes an off-target call refused (FR-30, G0C-11). |
| HR-22 | **pqcVerify** used | S-03 | `UpgradeLock.executeUpgrade` calls `0x…0a01`; the key comes from `pqcKeyStatus` `0x…0a02`. |
| HR-23 | **Two-stage QCAI audit** | S-03, S-02 | Stage 1 → work through every finding → Stage 2 with the same EVM setting; PDFs in `docs/audit/`, mapping in `docs/AUDIT.md`, one line in README and in the project page "How it's made". |
| HR-24 | **Foundry or Hardhat tests** | S-03 | Foundry suite (TESTING_STRATEGY.md). |

### 2.4 Optional awards worth targeting

| ID | Award | Requirement | Decision |
|---|---|---|---|
| HR-30 | Best AI-Native Build ($500) | Tick the AI-native option; `AI_USAGE.md` documenting workflow, generated work and human contribution | **Target.** Low cost, since the project is built AI-first with a documented multi-agent workflow. |
| HR-31 | People's Choice | QoreX mainnet vote, 6–15 Dec | Passive; no work planned. |
| HR-32 | Top-Quality Awards | ≥ 70/100 jury score, no other prize | Automatic if quality is high. |
| HR-33 | Regional Awards | Country chosen on the project form | Human picks a country on the form. |
| HR-34 | Q-Day Survivor | Drill on 18 Nov | **Unavailable.** The drill is over. |

## 3. Judging rubric (same five criteria for every category, S-02)

The internal readiness scores below measure our own preparation. They are **not** a prediction of winning; about 53 Post-Quantum dApp projects compete (S-24).

| Criterion | Weight | What jurors likely check (from S-02/S-03 wording) | How QorSentinel addresses it | Required evidence | Remaining weaknesses |
|---|---|---|---|---|---|
| Works as described | 25% | Live behaviour matches the README. | Narrow, honest claims; every claim maps to a tx hash or a reproducible command. | Diana tx hashes for: legitimate upgrade, classical-key attack refused, modified implementation refused, replay refused, off-target window call refused. Hosted demo with live reads. | Depends on Phase 0C live gates. |
| QoreChain tech usage, verified in repo and on chain | 25% | pqcVerify / pqcKeyStatus in deployed bytecode (checked automatically), scoped window txs, SDK/kits in dependency files, QoreX. | pqcVerify + pqcKeyStatus + PoP check + scoped window + QoreX `signArbitrary` + `@qorechain/sdk` + QoreSign envelope. | Deployment receipts; window read-back; `package.json` with official packages; project page "Verified" items. | QoreX signing compatibility unproven (G0C-17). |
| Post-quantum correctness and security | 20% | Correct binding, domain separation, PoP check, fail-closed precompile handling, threat model, QCAI remediation. | Action-exact approvals (INV-01…INV-12), QoreSign domain separation, genuine ML-DSA-87 tests, threat model, two-stage QCAI. | THREAT_MODEL.md, INVARIANTS.md, test report, `docs/AUDIT.md`. | Self-reviewed only, no independent human audit (see SECURITY.md). |
| Originality | 15% | Distinctness from the workshop QDayVault and other entries. | Reusable upgrade-authority controller for existing proxies; binds code hash and init calldata; upgrade preflight for bypass hazards. | Comparison in README; MARKET_AND_COMPETITION.md. | **Main risk:** close to the workshop "guardian signs withdrawal" pattern and to Conclave's PQ-governed proxy (D-01). |
| Clarity, UX and documentation | 15% | Understandable demo; clean docs; honest limitations. | Judge-first demo flow with a no-wallet live simulation; 3-minute video script. | Hosted frontend, video, README. | Frontend time is the most compressible item. |

## 4. Disqualification and score-loss risks

| ID | Risk | Prevention |
|---|---|---|
| DQ-01 | Missing licence file or wrong licence | Decide D-03 at milestone G; add the LICENSE file in the first commit. |
| DQ-02 | Uncredited dependencies or templates (OZ, forge-std, create-qorechain-dapp, SDK) | README "Credits" section, kept current by the submission skill. |
| DQ-03 | Perceived copying of the workshop vault | Fresh code; credit the workshop as reference; document the deviations (SOURCES.md X-01…X-04). |
| DQ-04 | Late submission or network outage near the deadline | Internal target 30 Nov; buffer of 1 Dec–2 Dec. |
| DQ-05 | Video longer than 3 minutes | Script timed at ≤ 2:45. |
| DQ-06 | Testnet addresses missing from submission or project page | Submission checklist items HR-05, HR-15. |
| DQ-07 | Claims not backed by on-chain evidence (Works as described) | Evidence log in `docs/evidence/` with tx hashes; claims policy in AGENTS.md. |
| DQ-08 | Secrets committed (keys, mnemonics) | `.gitignore`, secret scanning, `.claude/settings.json` deny rules. |

## 5. Submission checklist

The operational checklist lives in [SUBMISSION_PLAN.md](SUBMISSION_PLAN.md) §4. It is re-verified against the live rules at milestone T.
