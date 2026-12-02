# Continuation checkpoint: start of frontend implementation (2026-11-30)

> **Historical record (2026-11-30).** The frontend described here has since been built; current status is in [PROGRESS.md](../PROGRESS.md) and the [README](../README.md). The statement "Nothing is pushed (no remote)" was true when written.

Backend milestone **accepted by the owner at `898bbc4`**; secret-scan housekeeping at `7c64da5` (four commit-pinned `.gitleaksignore` entries for the public `guardianKeyHash`; full-history gitleaks: no leaks). Nothing is pushed (no remote). **Targets:** submission 30 Nov 23:59 UTC (internal), hard deadline 2 Dec 23:59 UTC.

## Read, in this order (only these)
1. [AGENTS.md](../AGENTS.md), [PROGRESS.md](../PROGRESS.md).
2. [BACKEND_HANDOFF.md](BACKEND_HANDOFF.md): addresses (§1), ABIs (§2), integration (§3), verified results (§4), evidence file and LV-08 (§5), limitations and deferred gates (§6), frontend start (§7).
3. [UX_DESIGN.md](UX_DESIGN.md): personas, three-section page (ADR-20: overview, Attack lab, **Security & Evidence**), screens, design system.
4. [ARCHITECTURE.md](ARCHITECTURE.md) §6 (approval message) and the interfaces for the frontend.
5. The skill [`.agents/skills/frontend-ux/SKILL.md`](../.agents/skills/frontend-ux/SKILL.md) (Claude Code reads the canonical file; `.claude/skills` holds stubs). Also [evidence/DEMO/SCHEMA.md](evidence/DEMO/SCHEMA.md).

## Data the frontend consumes
- **Evidence file:** [evidence/DEMO/demo-evidence-diana-2026-11-30.json](evidence/DEMO/demo-evidence-diana-2026-11-30.json) (`qorsentinel.demo-evidence/v1`, T3, 9 of 9 matched). Show its `label`, `trust` and `tier` next to every result. The LV-08 hash was refused and never mined: do not link it to an explorer. Integers above 2^53 are decimal strings.
- **Live reads (read-only `eth_call`, viem):** `lock.status()`, `lock.nonce()`, proxy `version()`, EIP-1967 implementation slot, `pqcKeyStatus(guardian)`; endpoint `https://evm-testnet.qore.host`, chain 9800.
- **Chain enforces; the frontend is untrusted.** Fail closed on any anomaly; never sign raw bytes; message is `"qorechain-msg-v1|qorechain-diana|" ‖ canonical v1 text`.

## Authorised scope for the next session
**None until the owner states it.** Proposed: frontend scaffold under `frontend/` (Vite/React/viem) with the read-only sections first. Dependency installation, MCP servers and subagents each need owner authorisation (AGENTS.md hard rules; TECH_STACK.md supply-chain policy).

## Limits and gates that stay in force
- **Not run, mandatory:** QCAI two-stage audit (G0C-15; no `docs/AUDIT.md`), QoreX `signArbitrary` (G0C-17; until tested, show Approve/Submit as an offline CLI flow or a documented limitation, never as a working wallet flow), submission items (video, featured image, README claim check, rule re-verification, AI_USAGE) per [SUBMISSION_PLAN.md](SUBMISSION_PLAN.md).
- **Disposable stack, single-operator trust, not K2-gated; no independent audit.** Review wording: [reviews/README.md](reviews/README.md). Key loss or rotation makes the lock inert (no exit path; D-12 deferred).
- **Frozen:** smart contracts and backend tools (essential fixes only). **No funded operation** from the browser or an agent without owner authorisation; testnet only; no key or approval file in the repository.
- Remaining Info: `httpStatus` in the sender (non-blocking). The LV-08 window (0 of 1 used) expires by itself.

## State at handoff
Clone `7ff3175`'s tools tree equals the committed tools; stack: V2 installed, lock nonce 1, balance 93,088,800 uqor (cumulative spend 1,104,325 of 4,000,000). All evidence under `docs/evidence/DEMO/`.
