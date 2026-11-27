# QorSentinel — UpgradeLock

**Protect the code behind the contract.**

> **Status (2026-11-27): contracts and command-line tools implemented and tested locally; nothing of the product is deployed.** `UpgradeLock`, its libraries and the demo vaults are in `contracts/`; the guardian fingerprint, approval-signing, window and arming-check tools are in `tools/`. There is **no deployment script and no frontend yet**, and **no `UpgradeLock` exists on any chain**. Review SG-2 found no Critical or High issue; the owner closed its findings for the testnet MVP only (2026-11-27), with deployment gates still open. It is not an audit and not a release clearance. Built for *Build Before Q-Day: The QoreChain Developer Fest*, category **Post-Quantum dApp**, on the QoreChain **diana testnet** only.

## The problem

Whoever holds a protocol's upgrade key can replace its code. That key is an ECDSA key, which can be stolen today and recovered by a quantum computer tomorrow. On QoreChain, EVM windows already bound what a stolen ECDSA key can send, but they do not decide whether a particular call to an allowed contract, such as an upgrade, is legitimate.

## The idea

**UpgradeLock** becomes the sole owner of an OpenZeppelin `ProxyAdmin`. It performs an upgrade only if the guardian has signed, with **ML-DSA-87**, an approval of *exactly* that upgrade: proxy, implementation address and code hash, init calldata, nonce, deadline, chain and lock. The contract checks the signature on chain with QoreChain's `pqcVerify` precompile, against the guardian key it reads from `pqcKeyStatus` (registered and possession-proven). The lock also pins the hash of the guardian's public key at deployment, so a later change in the key registry cannot hand authority to another key. Anyone may *submit* an approved upgrade (a permitted submission); nobody can *authorise* one except the guardian.

Intended to be demonstrated live on diana (not yet run):

- ✅ a legitimate PQ-approved upgrade succeeds, even when a stranger relays it;
- ❌ the old admin's classical key cannot upgrade;
- ❌ a modified implementation or modified calldata is refused;
- ❌ a replayed approval is refused;
- ❌ the initialiser of the new version cannot be called directly;
- ❌ a call outside the scoped EVM window is refused;
- every refusal leaves the protected contract unchanged.

**Scope of the guarantee:** these hold for implementations without alternate upgrade paths (no UUPS surface, no writes to the proxy's admin or implementation slots, no caller-steerable `delegatecall`, no reachable `SELFDESTRUCT`) and for a proxy that was verified before the lock was armed. The lock controls the `ProxyAdmin` path; it cannot inspect code. Details: [docs/INVARIANTS.md](docs/INVARIANTS.md).

## Documentation

Start at [docs/INDEX.md](docs/INDEX.md). Key documents: [requirements](docs/PRODUCT_REQUIREMENTS.md), [architecture](docs/ARCHITECTURE.md), [threat model](docs/THREAT_MODEL.md), [invariants](docs/INVARIANTS.md), [testing](docs/TESTING_STRATEGY.md), [plan](docs/SDLC.md), [progress](PROGRESS.md).

## Limitations (by design)

Testnet only: the PQC precompiles are not active on QoreChain mainnet. Authorisation is not code review: an approved implementation can still be malicious. There is a single guardian whose key hash is pinned: rotating or losing that key makes the lock permanently inert and, in the MVP, strands upgrade authority (multi-guardian and an exit path are on the [roadmap](ROADMAP.md)). The work has not been independently audited. See [SECURITY.md](SECURITY.md).

## Credits (to be completed as dependencies are added)

QoreChain Workshop 2 `01-qday-vault` (Apache-2.0) is used as a technical reference only. Planned dependencies and their licences are listed in [docs/TECH_STACK.md](docs/TECH_STACK.md).

## AI-assisted development

This project is developed with AI agents (Claude Code for implementation, Codex for independent review, ChatGPT for planning) under human approval gates. See [docs/AGENT_GOVERNANCE.md](docs/AGENT_GOVERNANCE.md). [AI_USAGE.md](AI_USAGE.md) documents the workflow and the human contribution.

## Licence

Apache-2.0 ([LICENSE](LICENSE)).
