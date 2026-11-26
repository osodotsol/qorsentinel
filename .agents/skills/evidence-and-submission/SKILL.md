---
name: evidence-and-submission
description: Use for QorSentinel documentation, evidence management and hackathon compliance - keeping SOURCES/PROGRESS/TRACEABILITY current, README credits and claims, AI_USAGE.md, video script, featured image, rule re-verification, and the final submission checklist for Build Before Q-Day. Not for code.
---

# Documentation, evidence and submission

**Purpose / boundaries:** every public claim is true, sourced and traceable, and every submission check passes. The owner submits; agents prepare.

**Activation:** doc updates; README; AI_USAGE.md; milestones S and T; "submission", "checklist", "rules changed?".

**Required inputs:** docs/HACKATHON_REQUIREMENTS.md, docs/SUBMISSION_PLAN.md, docs/TRACEABILITY.md, docs/SOURCES.md, `docs/evidence/`.

## Rules
- Claims policy (AGENT_GOVERNANCE §5): only evidence-backed statements, with test results labelled by tier, and no invented values. Use `<<TBD: from evidence>>` placeholders; the final checklist fails if any remain.
- Source re-verification at milestones D, R and T: re-fetch the rules, prizes and FAQ; record the date and any changes in SOURCES.md (X-06).
- README must contain: what/why, how it works, a security model summary and limitations, an evidence table (tx hashes + explorer links), addresses, test results by tier, a QCAI line linking `docs/AUDIT.md`, setup instructions, credits (OZ, forge-std, QoreChain SDK/kits/templates, workshop reference, fonts/icons), licence, AI disclosure.
- AI_USAGE.md (Best AI-Native Build): agents and roles, the workflow (approval gates, skills, reviews), what was generated vs human-decided, review evidence, and the limitations of AI use.
- Video ≤ 3:00 (target 2:45) following SUBMISSION_PLAN §2; disclose testnet use and the simulated "stolen key".

## Workflow
1. Update TRACEABILITY status from the evidence.
2. Draft or refresh the README/AI_USAGE from the evidence files only.
3. Re-verify the rules (T) and run the SUBMISSION_PLAN §4 checklist; mark each item with its evidence.
4. Hand the checklist to the owner for the form submission.

## Verification
Link check (all relative links resolve); `grep -r "<<TBD"` is empty; the addresses are identical across README, form and deployments.json.

## Failure handling
A rule changed → update HACKATHON_REQUIREMENTS + checklist and flag the impact to the owner immediately.

## Expected outputs
README, AI_USAGE.md, checklist status, updated traceability.

## Stop conditions
Missing evidence for a claim → remove or qualify the claim; do not submit placeholders.

## Security
No secrets, private keys or personal data in docs, screenshots or video.
