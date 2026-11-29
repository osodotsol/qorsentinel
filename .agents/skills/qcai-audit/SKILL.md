---
name: qcai-audit
description: Use for the mandatory two-stage QCAI audit of QorSentinel - preparing flattened Solidity for the QoreChain Contract Auditor, choosing the EVM setting, recording Stage 1 findings, remediation with regression tests, Stage 2, and writing docs/AUDIT.md and docs/audit/. Not for Codex reviews (security-review).
---

# QCAI audit execution and remediation

**Purpose / boundaries:** satisfy HR-23 exactly as the FAQ describes (S-02, S-08). The owner runs the audit (sign-in required); the agent prepares inputs and responses.

**Activation:** milestones P and Q; "QCAI", "audit stage", "AUDIT.md".

**Required inputs:** a reviewed commit (after K/SG-2); docs/SOURCES.md S-02, S-08; docs/ENGINEERING_STANDARDS.md §9.

## Facts (verified 2026-11-25)
- Dashboard: `dashboard.qorechain.io/audit`, sign-in required; **paste source**; first audit per UTC day free; extra testnet audits cost test QOR.
- Use an **EVM/Solidity setting** (for example "Ethereum (EVM/Solidity)"), not "QoreChain (CosmWasm + PQC)". Quantum readiness shows "Not scored" on EVM, which is expected.
- Stage 2 = a second run after working through **every** Stage 1 finding (fixing it, adding a regression test, or documenting a false positive/no change needed). Zero findings is not required. Use the **same setting** for both.
- Deliverables: `docs/audit/` with both PDF reports, each dated; `docs/AUDIT.md` mapping each Stage 1 finding → action → regression test name or rationale; plus an explanation of the PQC design (where pqcVerify/pqcKeyStatus are called, what each protects, which tests cover it); one line in the README and in the project page "How it's made".

## Workflow
1. Prepare: `forge flatten src/UpgradeLock.sol > /tmp/UpgradeLock.flat.sol` (include the libraries; remove duplicate SPDX/pragma lines if the tool rejects them). Record the commit hash and the flattened file's SHA-256.
2. Owner runs Stage 1 (free daily run), exports the PDF → `docs/audit/<YYYY-MM-DD>-stage1.pdf`.
3. Transcribe the findings into `docs/AUDIT.md` (ID QCAI-S1-nn, severity, title, location).
4. For each finding: fix + `test_Regression_QCAI-S1-nn_*`, or a false-positive rationale with a supporting test where possible. Codex reviews the responses.
5. Owner runs Stage 2 on the remediated commit with the same setting → `docs/audit/<date>-stage2.pdf`; map any new findings the same way.
6. Write the AUDIT.md PQC design section; add the README line.

## Constraints
Never paraphrase findings into something milder. Never invent findings or a score. Unresolved Critical/High blocks release.

## Verification
Every Stage 1 finding has a row; every "fixed" row names a test that exists and passes.

## Failure handling
Dashboard down or paste limit → split by contract (record that) or retry the next UTC day; the paid run is a same-day fallback (owner decision).

## Expected outputs
Two PDFs, AUDIT.md, regression tests, README line.

## Stop conditions
Critical/High unresolved before submission → escalate to the owner (SDLC §7).

## Security
Flattened sources contain no secrets; reports are private by default, and the owner decides visibility.
