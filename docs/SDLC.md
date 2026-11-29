# Software Development Lifecycle and Milestone Plan

Purpose: the dependency-ordered plan from foundation to submission and beyond. Every milestone ends at a **human approval gate**. Agents never start the next milestone without explicit approval (AGENTS.md).

## 1. Time budget (verified 2026-11-25 20:15 UTC; S-03)

| Point | UTC | Hours from verification |
|---|---|---|
| Hard deadline | Wed 2 Dec 23:59 | ≈ 172 h |
| **Target submission (≥ 48 h early)** | **Mon 30 Nov 23:59** | ≈ 124 h |
| Buffer (no planned work; only fixes for submission-check failures) | 1–2 Dec | — |

Realistic build capacity: Thu 26 – Sun 29 Nov (4 days) plus Mon 30 Nov for docs, video and submission. With roughly 10–12 focused hours/day across the owner and agents, that is about **45–55 working hours** (estimate of 2026-11-25).

**Scope rule (owner directive 2026-11-29; replaces the former 29 Nov feature-freeze date):** Smart-contract functionality is frozen; essential tooling fixes, frontend development, integration, auditing and submission preparation remain permitted; all mandatory security gates still apply (§5 "Never cut", §7). Any change to `contracts/src` needs a separate owner decision.

## 2. Effort estimate (hours; agent + owner time)

| Milestone | Optimistic | Realistic | Pessimistic |
|---|---|---|---|
| C Phase 0C live feasibility | 3 | 5 | 10 |
| D/E/F approvals (owner reading + decisions) | 1 | 2 | 4 |
| G Repository scaffold | 1 | 2 | 3 |
| H Core contracts + T1 tests | 5 | 8 | 12 |
| I PQ integration (T2 fixtures, approve CLI) | 3 | 5 | 8 |
| J Scoped window integration | 1 | 2 | 4 |
| K Comprehensive testing + Codex review | 3 | 5 | 9 |
| L Testnet deployment + adversarial demos | 2 | 4 | 7 |
| M Frontend | 5 | 8 | 12 |
| N Wallet + contract integration | 2 | 3 | 7 |
| O End-to-end tests | 1 | 2 | 3 |
| P QCAI Stage 1 + 2 (excluding waiting) | 1.5 | 3 | 5 |
| Q Remediation + regression | 1 | 3 | 8 |
| R Release prep + deployment verification | 1 | 2 | 4 |
| S Docs, AI_USAGE, video, image | 3 | 5 | 7 |
| T Submission + final verification | 1 | 1.5 | 3 |
| **Total (original plan, 2026-11-25)** | **≈ 35** | **≈ 60** | **≈ 106** |

### 2a. Recalculated remaining effort (2026-11-26, after the review remediation)

Basis: C is done (≈ 3.5 h used, including the account gates); B, C, D/E/F documentation work is done; QS-F01…F07 add contract, test, script and doc work; ADR-20 shrinks the frontend. Hours remaining, agent + owner:

| Milestone | Opt. | Real. | Pess. | Change vs original and why |
|---|---|---|---|---|
| D/E/F owner decisions (INV-19/20, ADR-17…20, D-12, SG-1) | 0.5 | 1 | 2 | Reading plus decisions; documents are now written |
| G Scaffold | 1 | 2 | 3 | unchanged |
| H Core contracts + T1 tests | 7 | 11 | 16 | **+3**: key pin and constructor checks (+0.5), bounded canonical decoder + fuzz round-trip (+1.5), `onlyProxyAdmin` reinit and TC-I05…I10 (+0.5), status() sharing the decoder (+0.5) |
| I PQ integration + CLI | 4 | 6 | 9 | **+1**: `fingerprint` tool (FR-29) and `submit` |
| J Window integration | 1 | 2 | 4 | unchanged |
| K Testing + Codex review | 3.5 | 6 | 10 | **+1**: TC-X01, TC-P05/N12, mutation set for the decoder and arming |
| L Deployment + demos | 3 | 5.5 | 9 | **+1.5**: arming script `arm` with TC-D01…D05, mutation tests on local anvil, ARM-1…10 live record, LV-02b and LV-10 |
| M Frontend (**one page**, ADR-20) | 3 | 5 | 8 | **−3**: no router, no Prepare/Sign/Submit screens |
| N Wallet integration (**optional add-on**) | 0 | 0 | 3 | **−3**: moved to Could; only if time remains |
| O End-to-end tests | 0.5 | 1 | 2 | −1: one page |
| P QCAI Stage 1 + 2 | 1.5 | 3 | 5 | unchanged (owner action) |
| Q Remediation + regression | 1 | 3 | 8 | unchanged |
| R Release verification | 1 | 2 | 4 | unchanged |
| S Docs, AI_USAGE, video, image | 3 | 5 | 7 | unchanged (video uses the page + CLI) |
| T Submission | 1 | 1.5 | 3 | unchanged |
| **Total remaining** | **≈ 32** | **≈ 54** | **≈ 93** | sums of the rows above |

Capacity: from Thu 26 Nov midday to Sun 29 Nov 23:59 is about 3.5 days; at 10–12 focused hours per day that is **≈ 36–44 h** of build time, plus Mon 30 Nov (≈ 8–10 h) for R, S, T and overflow, i.e. **≈ 44–54 h in total**. Items D…Q are **≈ 45 h realistic**; R, S, T add ≈ 8.5 h.

**Assessment: tight, not comfortable.** The realistic total (≈ 54 h) is at the top of the capacity range, and items D…Q (≈ 45 h) exceed the low end (≈ 36 h) by up to 9 h. The review remediation added about 6.5 h of security work (H +3, I +1, K +1, L +1.5) and the one-page decision removed about 7 h (M −3, N −3, O −1), so the net total is roughly **6 h lower than the original plan (≈ 60 h)** but still not slack. Mitigations, in order: (1) approve D/E/F in one sitting so G/H start today; (2) run QCAI and Codex review in parallel with other work (waiting time is not counted); (3) ladder steps 1–2 (history, then preflight as a manual checklist; note the preflight also serves ARM-5b, so keep PF-06 as a script even if the polish is cut); (4) the optional browser add-on (N) is already out of the plan. The pessimistic case (≈ 93 h) cannot fit and would trigger a re-plan with the owner. The ladder step "reduce the console to one page" is now the baseline (ADR-20), not a reserve. Security work (INV-01…INV-14, 19, 20 tests; QCAI; scoped window evidence) is never cut.

## 3. Calendar (proposed)

| Day (UTC) | Work | Gate at end of day |
|---|---|---|
| Wed 25 Nov | B Foundation (this milestone) | Owner approves B |
| Thu 26 Nov | C read-only gates → account/window gates; D/E/F owner approvals in parallel; G scaffold; start H | C exit; E approved |
| Fri 27 Nov | H finish; I; J | H, I, J tests green |
| Sat 28 Nov | K + Codex review (SG-2); **QCAI Stage 1** (free UTC-day run); Q remediation; **L** deploy remediated contracts + live demos; M starts | K, L evidence |
| Sun 29 Nov | **QCAI Stage 2** (free UTC-day run); Q (if needed: redeploy + rerun scripted LV); M/N/O | — |
| Mon 30 Nov | R verification; S docs/video/image; **T submit** | Submitted |
| Tue 1 – Wed 2 Dec | Buffer: fix submission-check failures only; re-verify rules | — |

QCAI fallback: if a stage slips, run the extra audit the same UTC day, paid in test QOR (S-08).

## 4. Critical path

```mermaid
flowchart LR
  B[B Foundation] --> C[C Phase 0C]
  B --> E[E Security approval]
  C --> D[D MVP approval]
  D --> G[G Scaffold]
  E --> H
  G --> H[H Core contracts]
  H --> I[I PQ integration]
  I --> K[K Testing + Codex SG-2]
  C --> J[J Window integration]
  J --> L
  K --> P1[P QCAI Stage 1]
  P1 --> Q[Q Remediation]
  Q --> L[L Testnet deploy + demos]
  L --> P2[P QCAI Stage 2]
  P2 --> R[R Release verification]
  R --> S[S Docs + video]
  S --> T[T Submit]
  F[F UX approval] --> M[M Frontend]
  H -.ABI stable.-> M
  M --> N[N Wallet integration]
  L -.addresses.-> N
  N --> O[O E2E]
  O --> R
```

**Critical path:** C → D → G → H → I → K → P(S1) → Q → L → P(S2) → R → S → T. The frontend (F → M → N → O) runs in parallel once the ABI is stable after H, and joins at R.

## 5. Scope-reduction ladder (pre-agreed; apply in order, never skip ahead)

| Step | Trigger | Cut |
|---|---|---|
| 1 | Any milestone on the critical path more than 4 h late | FR-34 history, then FR-26 preflight polish (FR-13 cancel and FR-14 rotation are already deferred by D-05) |
| 2 | End of Sat 28 Nov without L evidence | FR-26 preflight becomes a documented manual checklist |
| 3 | Sun 29 Nov 12:00 without a working console | FR-33 browser add-on dropped (already optional); CLI only |
| 4 | *(now the baseline, ADR-20)* | Console is one page: Overview + Attack lab + Evidence. Step 4 would now mean dropping the live simulations in favour of recorded evidence only |
| 5 | Last resort | Static evidence page + CLI demo in the video |

**Never cut:** INV-01…INV-14 tests, live evidence SM-1/SM-2, scoped window evidence, QCAI Stage 1 + 2, README credits, licence, video ≤ 3 min, AI_USAGE.md (cheap).

## 6. Milestones

**Effort figures in the milestone entries below are the original ones unless marked "recalculated"; §2a supersedes them.** Recommended agent and model: **Opus** = architecture, cryptography, hard security reasoning; **Sonnet** = routine implementation; **Codex** = independent review and verification; **Owner** = approvals, wallets, accounts, sign-ins, submission.

### A — Research and feasibility · DONE (0A/0B)
Evidence E-01…E-06. Remaining live items moved to C.

### B — Project foundation and agent governance · THIS MILESTONE
- **Objective:** knowledge base, governance, skills, plans. **Deliverables:** this repository's docs and skills. **Acceptance:** the self-review in PROGRESS.md passes; a fresh agent can answer the 11 orientation questions from the docs. **Agent:** Claude Code (Opus). **Approval:** owner approves B, then decides on C.

### C — Remaining live QoreChain feasibility (Phase 0C)
- **Dependencies:** B approved. **Inputs:** FEASIBILITY.md. **Scope:** G0C-00…G0C-20 only; no product code.
- **Tasks:** read-only gates first; then account, PoP, window and tx gates; QoreX check; QCAI access (owner).
- **Deliverables:** `docs/evidence/0C/*.md`; updates to SOURCES.md, FEASIBILITY.md, DECISIONS.md (ADR-03/05/08 → Provisional → candidate Accepted).
- **Acceptance / DoD:** FEASIBILITY §4 exit criteria. **Mandatory tests:** gate checks. **Security gate:** keys outside the repo; INV-16 scan of the evidence.
- **Risks:** faucet, wallet friction, CLI binary availability. **Fallbacks:** per gate. **Effort:** 3/5/10 h. **Agent:** Sonnet for scripts; Opus for interpreting G0C-07/17/18. **Approval:** owner approves the 0C results and the final architecture.

### D — Requirements validation and MVP approval
- **Inputs:** PRODUCT_REQUIREMENTS.md, open decisions D-01, D-05, D-08. **Deliverable:** requirements marked Approved and the decisions recorded. **DoD:** owner sign-off in PROGRESS.md. **Effort:** under 1 h owner. **Agent:** ChatGPT for independent challenge (optional).

### E — Security architecture and threat-model approval (SG-1)
- **Inputs:** THREAT_MODEL.md, INVARIANTS.md, ARCHITECTURE.md, 0C results. **Deliverable:** approved invariants; ADR statuses. **DoD:** SG-1 passed. **Agent:** owner + ChatGPT; Codex optional. **Must precede H.**

### F — Product design and UX approval
- **Inputs:** UX_DESIGN.md. **Deliverable:** approved screen inventory and MVP cut. **DoD:** owner sign-off. Can run in parallel with G/H.

### G — Repository and engineering scaffold
- **Dependencies:** D. **Tasks:** `git init` (owner-approved, D-07); LICENSE (D-03); `contracts/` Foundry project pinned (solc 0.8.28, `evm_version` per G0C-19); `forge install` forge-std + OZ at pinned tags; `tools/` package with lockfile; `.env.example`; CI workflow (ENGINEERING_STANDARDS §7); AI_USAGE.md skeleton.
- **Acceptance:** `forge build` and `npm ci && npm test` (empty) succeed in WSL; CI file lints. **Security gate:** secret-scan config present; `.gitignore` verified. **Effort:** 1/2/3 h. **Agent:** Sonnet. **Approval:** owner approves the first commit and the GitHub remote.

### H — Core smart-contract implementation
- **Dependencies:** E, G. **Scope:** FR-01…FR-12, FR-20…FR-22; libraries PqcPrecompiles, ApprovalMessage; mocks; T1 tests (TESTING_STRATEGY §5 row H).
- **Units:** H1 interfaces + errors; H2 PqcPrecompiles (bounded canonical decoder) + TC-F01…F14 incl. fuzz round trip; H3 ApprovalMessage + TC-E01/02 + FX-1; H4 UpgradeLock (key pin, constructor checks, shared decoder in `status()`) + TC-P/N/B/G; H5 demo contracts (`onlyProxyAdmin` reinit) + TC-I01…I10, TC-X01; H6 fuzz + invariants. **Effort (recalculated):** 7/11/16 h.
- **DoD:** all H tests green; no compiler warnings; lock ≤ 200 lines (NFR-04). **Security gate:** self-check against INVARIANTS.md; no new dependency. **Effort:** 5/8/12 h. **Agent:** Opus for H2–H4, Sonnet for H1/H5/H6. **Approval:** owner reviews the diff summary.

### I — PQ signature and authorisation integration
- **Scope:** FX-2 generator (`tools/fixtures`), fixture-verifying mock, T2 tests (TC-P04, N02, N10, E03), `approve` CLI (FR-23) with self-verification; FR-27.
- **DoD:** T2 tests green; CLI produces a signature that the SDK verifies and the contract accepts under the fixture mock. **Effort:** 3/5/8 h. **Agent:** Opus (byte-exactness), Sonnet (CLI).

### J — Scoped EVM window integration
- **Scope:** `window` script (FR-24): open (scoped), read, close; `classifyEvmWindowRejection` handling. **DoD:** LV-08 dry run against a scratch target. **Effort:** 1/2/4 h. **Agent:** Sonnet.

### K — Comprehensive contract testing + independent review (SG-2)
- **Scope:** coverage target, mutation table, gas report, Codex review using `.agents/skills/security-review`. **DoD:** TESTING_STRATEGY §5 row K; Codex findings triaged (fixed + regression tests, or a documented rationale). **Effort:** 3/5/9 h. **Agent:** Sonnet (tests), **Codex** (review).

### L — Testnet deployment and adversarial demonstrations
- **Dependencies:** K, J, Q (Stage 1 fixes). **Scope:** DEPLOYMENT.md procedure; LV-01…LV-08; evidence files; addresses into `app/src/config/diana.json` and README.
- **DoD:** SM-1 and SM-2 evidence complete and reproducible from scripts. **Security gate:** DEP checks; bytecode match. **Effort:** 2/4/7 h. **Agent:** Sonnet + owner (keys, windows). **Approval:** owner approves each funded step.

### M — Frontend implementation
- **Dependencies:** F, H (ABI). **Scope:** **one page** with Overview, Attack lab and Evidence sections (ADR-20); the Approve/Submit add-on only if time remains. **DoD:** FE-01/02/03 and E2E-05 green; builds under the bundle limit; accessibility checklist. **Effort (recalculated 2026-11-26):** 3/5/8 h. **Agent:** Sonnet.

### N — Wallet and contract integration
- **Scope:** live reads and `eth_call` simulations belong to M. This milestone is now the **optional** add-on: QoreX `signArbitrary` (if G0C-17 passes), wallet EVM submission, window status. **DoD:** E2E-03 only if shipped. **Effort (recalculated):** 0/0/3 h. **Agent:** Sonnet; Opus for signing-byte issues.

### O — End-to-end testing
- **Scope:** E2E suite against the deployed contracts; manual juror walkthrough script (≤ 5 min). **Effort:** 1/2/3 h.

### P — QCAI audits and independent reviews
- **Stage 1:** flattened sources (`forge flatten src/UpgradeLock.sol` plus libraries), "Ethereum (EVM/Solidity)" setting, export a dated PDF to `docs/audit/`. **Stage 2:** the same setting, after every Stage 1 finding is worked through. **Deliverable:** `docs/AUDIT.md` (finding → action → regression test name or false-positive rationale), plus the PQC design explanation required by S-02. **Agent:** owner runs QCAI (sign-in); Claude prepares the inputs and the mapping; Codex reviews responses.

### Q — Remediation and regression testing
- **Policy:** ENGINEERING_STANDARDS §9. Each fix gets `test_Regression_<id>_*`. If contracts change after L → redeploy and rerun the scripted LV evidence; old deployments are listed as superseded.

### R — Release preparation and deployment verification (SG-4)
- **Scope:** tag `v0.1.0-hackathon`; bytecode == reviewed commit; `status()` green; README addresses == evidence; links work; rules re-verified (X-06). **Agent:** Sonnet + Codex verification of claims.

### S — Hackathon documentation and demonstration production
- **Scope:** README final, AI_USAGE.md, SUBMISSION_PLAN video script recorded (≤ 3:00), featured image, screenshots, known limitations. **Agent:** Sonnet (docs), owner (recording).

### T — Submission and final verification (SG-5)
- **Scope:** project form, category, addresses, "How it's made" with the audit line, AI-native tick; run the SUBMISSION_PLAN checklist; confirm the public repo state. **Owner only** for submission. **DoD:** submitted plus a checklist screenshot in PROGRESS.md.

### U — Post-hackathon maintenance and commercial development
- See [ROADMAP.md](../ROADMAP.md). Respond to jury change requests within 48 h (S-03). No scope from U enters the MVP without approval.

## 7. Continue, pause, simplify or reconsider

| Signal | Action |
|---|---|
| A 0C hard-stop gate fails (FEASIBILITY §4) | **Pause**; escalate; reconsider the architecture or category with the owner |
| G0C-18 shows classical-only key rotation | **Reconsider** ADR-03 (pin the key hash in the lock) before H. *Done 2026-11-26: the pin was adopted (D-10).* |
| G0C-17 fails | **Simplify**: CLI signing path; continue |
| Critical path > 4 h behind | **Simplify**: ladder step 1 |
| Codex/QCAI Critical/High unresolved before submission | **Do not release** that code; submit the last clean deployment with disclosure, or fix |
| Two failed attempts at any blocker | **Stop** and report (standing rule) |
