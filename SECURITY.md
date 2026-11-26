# Security Policy

## Status

QorSentinel is **hackathon software for the QoreChain diana testnet**. It is **not production-ready** and has **not been independently audited**. Its threat model and invariants are self-reviewed by the authoring AI agent and will be reviewed by Codex and QCAI (an AI auditor that is "not a formal audit", per QoreChain's docs). Do not use it to protect real value.

## What it protects

Upgrade authority over one OpenZeppelin v5 `TransparentUpgradeableProxy`. Upgrades require an ML-DSA-87 approval of the exact upgrade by the guardian's registered, possession-proven key, whose hash is pinned in the lock, verified on chain. Through the `ProxyAdmin` path no classical (ECDSA) key, including the former admin's, can upgrade. **For proxies whose implementations have no alternate upgrade path** (see the compatibility condition in [docs/INVARIANTS.md](docs/INVARIANTS.md)) the same holds for the implementation slot itself. Anyone may submit a valid approval (a permitted submission); only the guardian can authorise. Details: [docs/THREAT_MODEL.md](docs/THREAT_MODEL.md) §8, [docs/INVARIANTS.md](docs/INVARIANTS.md).

## Known limitations

- **Mainnet:** the PQC precompiles are inactive on mainnet. A lock there fails closed, which makes upgrades impossible. Do not deploy to mainnet.
- **Authorisation ≠ code safety:** a guardian can approve a malicious or buggy implementation. The preflight checks are advisory.
- **Implementation-side bypass:** an implementation containing its own upgrade path (UUPS functions, raw writes to ERC-1967 slots, `delegatecall` gadgets) could bypass the ProxyAdmin. Only approve implementations without such paths.
- **Single guardian, pinned key:** losing the key makes upgrades impossible; theft of the key (or the account's recovery secret) gives full upgrade authority. Because the key hash is pinned, a **legitimate rotation of the guardian's PQ key also makes the lock permanently inert**: never rotate a live guardian.
- **No exit path in the MVP:** ProxyAdmin ownership cannot be moved away from the lock, so an inert lock cannot be replaced (owner decision D-12).
- **Arming is irreversible:** `ProxyAdmin` ownership transfer is single-step. The deployment script verifies the real proxy/admin binding, implementation, initialisation state and key pin first; the lock itself cannot read those.
- **Guardian key hygiene:** the guardian's PQ key must be registered by its legitimate owner before the lock is deployed, be independent of its classical key, and its fingerprint must be computed by the guardian (INV-19).
- **Other admin functions** inside the protected implementation (for example an ECDSA-owner `pause` or `mint`) are not protected by QorSentinel.
- **Platform trust:** correctness of QoreChain's precompiles, key registry and window module is assumed.
- **Classical components remain:** TLS, browser, EVM transaction signatures.

## Reporting a vulnerability

Once the repository is public, use **GitHub private vulnerability reporting** (Security → Report a vulnerability). Do not open public issues for vulnerabilities. Include the affected file and line, a scenario, and the broken invariant if known. Testnet-only scope means there is no bounty.

## Secrets

Never post keys, mnemonics or recovery codes anywhere, including issues. Nobody from this project or QoreChain will ask for them.
