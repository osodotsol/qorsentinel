# Security Policy

## Status

QorSentinel is **hackathon software for the QoreChain diana testnet**. It is **not production-ready** and has **not been independently audited**. An independent Codex review (SG-2, 2026-11-27) found no Critical or High issue and four Medium and two Low issues, which were remediated; an external AI re-review of that remediation led to further fixes, which have not been independently re-verified in this repository. The owner closed SG-2 for the testnet MVP only (2026-11-27), with deployment gates still open. None of this is an audit. The QCAI review (an AI auditor that is "not a formal audit", per QoreChain's docs) has not run yet. Do not use it to protect real value.

## What it protects

Upgrade authority over one OpenZeppelin v5 `TransparentUpgradeableProxy`. Upgrades require an ML-DSA-87 approval of the exact upgrade by the guardian's registered, possession-proven key, whose hash is pinned in the lock, verified on chain. Through the `ProxyAdmin` path no classical (ECDSA) key, including the former admin's, can upgrade. **For proxies whose implementations have no alternate upgrade path** (see the compatibility condition in [docs/INVARIANTS.md](docs/INVARIANTS.md)) the same holds for the implementation slot itself. Anyone may submit a valid approval (a permitted submission); only the guardian can authorise. Details: [docs/THREAT_MODEL.md](docs/THREAT_MODEL.md) §8, [docs/INVARIANTS.md](docs/INVARIANTS.md).

## Known limitations

- **Mainnet:** the PQC precompiles are inactive on mainnet. A lock there fails closed, which makes upgrades impossible. Do not deploy to mainnet.
- **Authorisation ≠ code safety:** a guardian can approve a malicious or buggy implementation. The preflight checks are advisory.
- **Implementation-side bypass:** an implementation containing its own upgrade path (UUPS functions, raw writes to ERC-1967 slots, `delegatecall` gadgets) could bypass the ProxyAdmin. Only approve implementations without such paths.
- **Single guardian, pinned key:** losing the key makes upgrades impossible; theft of the key (or the account's recovery secret) gives full upgrade authority. Because the key hash is pinned, a **legitimate rotation of the guardian's PQ key also makes the lock permanently inert**: never rotate a live guardian.
- **No exit path in the MVP:** ProxyAdmin ownership cannot be moved away from the lock, so an inert lock cannot be replaced (owner decision D-12).
- **Arming is irreversible:** `ProxyAdmin` ownership transfer is single-step. The arming checks (`tools/src/arming.ts`, ARCHITECTURE §5.3) verify the real proxy/admin binding, code, implementation, initialisation state and key pin first, and rehearse the signature path on a throwaway twin lock; the lock itself cannot read those facts, and before arming it cannot reach `pqcVerify`. Further mandatory pre-transfer gates (creation provenance and rehearsal evidence, ARCHITECTURE §5.3 K2) are not built. **The deployment script that will run these checks is not built**, the preflight scan they require is not built, and they have run only on a local node. Even when they pass, a failure after the transfer cannot be undone (residual risks: ARCHITECTURE §5.3).
- **Guardian key hygiene:** the guardian's PQ key must be registered by its legitimate owner before the lock is deployed, be independent of its classical key, and its fingerprint must be computed by the guardian (INV-19).
- **Other admin functions** inside the protected implementation (for example an ECDSA-owner `pause` or `mint`) are not protected by QorSentinel.
- **Platform trust:** correctness of QoreChain's precompiles, key registry and window module is assumed.
- **Untrusted RPC:** the tools compare what one endpoint returns with values the operator knows independently (code hash, nonce, clock, fingerprint). A broadcast outcome reported by an endpoint is believed only for the exact locally computed transaction hash; anything else is reported as unknown and must be checked through an independent source.
- **Diagnostics are not proof:** `status()` needs adequate gas and a correctly bound ProxyAdmin; a canonical `false` for an invalid probe does not prove that valid signatures will verify. Treat a failed read as unknown, never as secure.
- **Classical components remain:** TLS, browser, EVM transaction signatures.

## Reporting a vulnerability

Once the repository is public, use **GitHub private vulnerability reporting** (Security → Report a vulnerability). Do not open public issues for vulnerabilities. Include the affected file and line, a scenario, and the broken invariant if known. Testnet-only scope means there is no bounty.

## Secrets

Never post keys, mnemonics or recovery codes anywhere, including issues. Nobody from this project or QoreChain will ask for them.
