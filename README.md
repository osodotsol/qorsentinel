# QorSentinel — UpgradeLock

**Protect the code behind the contract.**

> **Status (2026-11-30): backend complete on a disposable diana testnet demonstration stack; the frontend is not started.** `UpgradeLock`, its libraries and the demo vaults are in `contracts/` (unchanged since the SG-2 review commit); the guardian fingerprint, approval-signing, window, arming-check, deployment-gate (K2) and demonstration sender tools are in `tools/`. On 2026-11-30 the nine live scenarios ran on diana and all matched (genuine approved upgrade V1 → V2 succeeded; the classical admin key, a forged signature, a reused approval, modified calldata, a replayed approval and a direct initialiser call were refused; a transfer outside the scoped window was refused by the window). Evidence: [demo-evidence-diana-2026-11-30.json](docs/evidence/DEMO/demo-evidence-diana-2026-11-30.json); handoff: [BACKEND_HANDOFF.md](docs/BACKEND_HANDOFF.md). **Limits:** disposable stack (not K2-gated, single-operator trust); no independent audit; the mandatory QCAI two-stage audit and QoreX `signArbitrary` check have **not** been run; independent reviews (SG-2 Codex, SG-2R ChatGPT, round-4 Codex on the sender) are scoped reviews, not audits or release clearances (see [docs/reviews/README.md](docs/reviews/README.md)). Built for *Build Before Q-Day: The QoreChain Developer Fest*, category **Post-Quantum dApp**, on the QoreChain **diana testnet** only.

## The problem

Whoever holds a protocol's upgrade key can replace its code. That key is an ECDSA key, which can be stolen today and recovered by a quantum computer tomorrow. On QoreChain, EVM windows already bound what a stolen ECDSA key can send, but they do not decide whether a particular call to an allowed contract, such as an upgrade, is legitimate.

## The idea

**UpgradeLock** becomes the sole owner of an OpenZeppelin `ProxyAdmin`. It performs an upgrade only if the guardian has signed, with **ML-DSA-87**, an approval of *exactly* that upgrade: proxy, implementation address and code hash, init calldata, nonce, deadline, chain and lock. The contract checks the signature on chain with QoreChain's `pqcVerify` precompile, against the guardian key it reads from `pqcKeyStatus` (registered and possession-proven). The lock also pins the hash of the guardian's public key at deployment, so a later change in the key registry cannot hand authority to another key. Anyone may *submit* an approved upgrade (a permitted submission); nobody can *authorise* one except the guardian.

Demonstrated live on diana on 2026-11-30 (disposable stack; see the status above):

- ✅ a legitimate PQ-approved upgrade succeeds, even when a stranger relays it;
- ❌ the old admin's classical key cannot upgrade;
- ❌ a modified implementation or modified calldata is refused;
- ❌ a replayed approval is refused;
- ❌ the initialiser of the new version cannot be called directly;
- ❌ a call outside the scoped EVM window is refused;
- every refusal leaves the protected contract unchanged.

**Scope of the guarantee:** these hold for implementations without alternate upgrade paths (no UUPS surface, no writes to the proxy's admin or implementation slots, no caller-steerable `delegatecall`, no reachable `SELFDESTRUCT`) and for a proxy that was verified before the lock was armed. The lock controls the `ProxyAdmin` path; it cannot inspect code. Details: [docs/INVARIANTS.md](docs/INVARIANTS.md).

## Security & Verification

**No independent professional audit (an automated QCAI Stage 1 assessment is recorded in [docs/AUDIT.md](docs/AUDIT.md); Stage 2 is pending). Not deployed. Every result below is local: T1 (mocked precompiles, local node) or T2 (real ML-DSA-87, verified offline). No product component has run live on diana (T3).**

| Topic | Summary | Evidence |
|---|---|---|
| What is enforced | Upgrades through the `ProxyAdmin` need an ML-DSA-87 approval of the exact upgrade, under the pinned guardian key; conditions apply | [Invariants](docs/INVARIANTS.md), [threat model](docs/THREAT_MODEL.md), [security policy](SECURITY.md) |
| Reviews | An independent review of the contracts and tools (Codex, SG-2): no Critical or High, four Medium, two Low; remediated. An external AI review of that remediation (static): further fixes. A follow-up of those fixes accepted the scoped remediation, with no live clearance (as reported by the owner). **The K2 code has no independent review**; an adversarial self-review found and fixed 14 defects ([report](docs/reviews/2026-11-27-K2-adversarial.md)) | [Review record](docs/reviews/README.md) |
| Contract tests | 201 tests (the 193 of the SG-2R runs plus 8 QCAI Stage 1 regression tests, 2026-12-02); fuzz and invariants; 100% coverage of the six `src` units as of the SG-2R runs; no contract source change since those runs | [SG-2R evidence](docs/evidence/SG2R/README.md), [AUDIT.md](docs/AUDIT.md) |
| QCAI automated assessment | Stage 1 (2026-12-02, "Ethereum (EVM/Solidity)" setting): score 85/100, risk MEDIUM, four findings (two Medium, one Low, one Informational), each analysed with evidence in [docs/AUDIT.md](docs/AUDIT.md): two intentional design, one false positive, one mitigated; no contract change. **Stage 2 has not been run (pending).** QCAI is an automated AI assessment, not an independent professional audit. Report: [PDF](docs/audit/2026-12-02-stage1.pdf) | [docs/AUDIT.md](docs/AUDIT.md) |
| Tool tests | Unit and local-node tests, with negative cases for every K2 gate (not for every check inside them) | [K2 evidence](docs/evidence/K2/README.md), [K2 review evidence](docs/evidence/K2-review/README.md) |
| Mutation testing | Retained **with two limits**: a transient failure can count as a kill, and a failed run's size is not compared with the baseline. Surviving mutants are classified by the implementer | [Dispositions](docs/reviews/2026-11-27-SG2R-ChatGPT-dispositions.md), [survivors](docs/evidence/SG2R/systematic-mutation.md) |
| Arming and deployment gates | Before the irreversible ownership transfer: ARM-1…ARM-9 and K2-1…K2-9, from two agreeing sources; the tools never send the transfer | [Architecture §5.3](docs/ARCHITECTURE.md), [deployment §3c](docs/DEPLOYMENT.md) |
| Live demonstration (planned) | A **disposable demonstration stack** on diana, not K2-gated, trusting **one operator** for chain facts. A K2-gated deployment is **not** performed | [ADR-22](docs/DECISIONS.md), [architecture §5.3](docs/ARCHITECTURE.md) |
| Static analysis and secrets | Slither findings recorded (K1); Gitleaks on history | [K1 evidence](docs/evidence/K1/README.md) |
| Open | QCAI Stage 2 pending; CI never run; no live run; single guardian and no exit path; live precompile behaviour inside a mined deployment (A-06) unproven | [Progress](PROGRESS.md), [security policy](SECURITY.md) |

## Documentation

Start at [docs/INDEX.md](docs/INDEX.md). Key documents: [requirements](docs/PRODUCT_REQUIREMENTS.md), [architecture](docs/ARCHITECTURE.md), [threat model](docs/THREAT_MODEL.md), [invariants](docs/INVARIANTS.md), [testing](docs/TESTING_STRATEGY.md), [plan](docs/SDLC.md), [progress](PROGRESS.md).

## Limitations (by design)

Testnet only: the PQC precompiles are not active on QoreChain mainnet. Authorisation is not code review: an approved implementation can still be malicious. There is a single guardian whose key hash is pinned: rotating or losing that key makes the lock permanently inert and, in the MVP, strands upgrade authority (multi-guardian and an exit path are on the [roadmap](ROADMAP.md)). The work has not been independently audited; the automated QCAI assessment (Stage 1 done, Stage 2 pending) is recorded in [docs/AUDIT.md](docs/AUDIT.md). See [Security & Verification](#security--verification) and [SECURITY.md](SECURITY.md).

## Credits (to be completed as dependencies are added)

QoreChain Workshop 2 `01-qday-vault` (Apache-2.0) is used as a technical reference only. Planned dependencies and their licences are listed in [docs/TECH_STACK.md](docs/TECH_STACK.md).

## AI-assisted development

This project is developed with AI agents (Claude Code for implementation, Codex for independent review, ChatGPT for planning) under human approval gates. See [docs/AGENT_GOVERNANCE.md](docs/AGENT_GOVERNANCE.md). [AI_USAGE.md](AI_USAGE.md) documents the workflow and the human contribution.

## Licence

Apache-2.0 ([LICENSE](LICENSE)).
