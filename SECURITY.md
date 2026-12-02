# Security Policy

## Status

QorSentinel is **hackathon software for the QoreChain diana testnet**. It is **not production-ready** and has **not been independently audited**. An independent Codex review (SG-2, 2026-11-27) found no Critical or High issue and four Medium and two Low issues, which were remediated; an external AI re-review of that remediation led to further fixes, whose scoped remediation a follow-up accepted without live clearance (as reported by the owner; that report is not in the repository). The K2 deployment-gate code has had no independent review. The owner closed SG-2 for the testnet MVP only (2026-11-27), with deployment gates still open. None of this is an audit. QoreChain's automated QCAI assessment (an AI auditor that is "not a formal audit", per QoreChain's docs) completed both stages on 2026-12-02 (85/100 and four findings in each; every finding analysed in [docs/AUDIT.md](docs/AUDIT.md), with no contract change needed). Stage 2 did not clear the findings: three recur and one Low finding (precompile call gas limiting) is new in wording. Neither report is a certification. Do not use it to protect real value.

The record of every review, what it covered and what it did not, is in [docs/reviews/README.md](docs/reviews/README.md).

## What it protects

Upgrade authority over one OpenZeppelin v5 `TransparentUpgradeableProxy`. Upgrades require an ML-DSA-87 approval of the exact upgrade by the guardian's registered, possession-proven key, whose hash is pinned in the lock, verified on chain. Through the `ProxyAdmin` path no classical (ECDSA) key, including the former admin's, can upgrade. **For proxies whose implementations have no alternate upgrade path** (see the compatibility condition in [docs/INVARIANTS.md](docs/INVARIANTS.md)) the same holds for the implementation slot itself. Anyone may submit a valid approval (a permitted submission); only the guardian can authorise. Details: [docs/THREAT_MODEL.md](docs/THREAT_MODEL.md) §8, [docs/INVARIANTS.md](docs/INVARIANTS.md).

## Known limitations

- **Mainnet:** the PQC precompiles are inactive on mainnet. A lock there fails closed, which makes upgrades impossible. Do not deploy to mainnet.
- **Authorisation ≠ code safety:** a guardian can approve a malicious or buggy implementation. The preflight checks are advisory.
- **Implementation-side bypass:** an implementation containing its own upgrade path (UUPS functions, raw writes to ERC-1967 slots, `delegatecall` gadgets) could bypass the ProxyAdmin. Only approve implementations without such paths.
- **Single guardian, pinned key:** losing the key makes upgrades impossible; theft of the key (or the account's recovery secret) gives full upgrade authority. Because the key hash is pinned, a **legitimate rotation of the guardian's PQ key also makes the lock permanently inert**: never rotate a live guardian.
- **No exit path in the MVP:** ProxyAdmin ownership cannot be moved away from the lock, so an inert lock cannot be replaced (owner decision D-12).
- **Arming is irreversible:** `ProxyAdmin` ownership transfer is single-step. The arming checks (`tools/src/arming.ts`, ARCHITECTURE §5.3) verify the real proxy/admin binding, code, implementation, initialisation state and key pin first, and rehearse the signature path on a throwaway twin lock; the lock itself cannot read those facts, and before arming it cannot reach `pqcVerify`. The K2 gates (creation provenance against pinned builds, rehearsal evidence, preflight, live probes, two agreeing sources, freshness; ARCHITECTURE §5.3) are implemented and tested **on a local node only**. The live deployment sender is not built, no second diana RPC source is identified, and the preflight is a bytecode heuristic that does not prove compatibility. Even when they pass, a failure after the transfer cannot be undone (residual risks: ARCHITECTURE §5.3).
- **Guardian key hygiene:** the guardian's PQ key must be registered by its legitimate owner before the lock is deployed, be independent of its classical key, and its fingerprint must be computed by the guardian (INV-19).
- **Other admin functions** inside the protected implementation (for example an ECDSA-owner `pause` or `mint`) are not protected by QorSentinel.
- **Gas and liveness (QCAI-S2-03):** an upgrade submission must carry enough gas for the precompile calls (the tools use 700,000; about 453,000 is needed). Too little gas, or a future increase in the precompiles' cost above the documented formula, makes the submission revert with nothing changed; it can block an upgrade but never authorise one ([docs/AUDIT.md](docs/AUDIT.md) section 7).
- **Platform trust:** correctness of QoreChain's precompiles, key registry and window module is assumed.
- **Single operator on diana (demonstration stack):** the live demonstration trusts one operator for every chain fact; it is a disposable stack, not a K2-gated deployment, and no claim about independent verification is made (ARCHITECTURE §5.3, ADR-22).
- **Untrusted RPC:** the tools compare what one endpoint returns with values the operator knows independently (code hash, nonce, clock, fingerprint). A broadcast outcome reported by an endpoint is believed only for the exact locally computed transaction hash; anything else is reported as unknown and must be checked through an independent source.
- **Diagnostics are not proof:** `status()` needs adequate gas and a correctly bound ProxyAdmin; a canonical `false` for an invalid probe does not prove that valid signatures will verify. Treat a failed read as unknown, never as secure.
- **Classical components remain:** TLS, browser, EVM transaction signatures.

## Dependency advisories

- **GHSA-37g9-w4hg-h9qr** (`ws`: memory exhaustion through unbounded automatic pong responses; High; published 2026-12-01). Affected `ws` 8.0.0 to 8.22.x (fixed in 8.23.0) and earlier lines (fixed in 5.2.8, 6.2.7 and 7.5.14), checked against the GitHub advisory and the npm registry. It reached this project only through `viem`, which pins `ws` 8.21.0 (also in the latest `viem`, 2.58.8). **Resolved 2026-12-02** with a `viem`-scoped npm override to `ws` 8.23.1 in `tools/package.json` and `frontend/package.json`; in `tools` a second override keeps the `isomorphic-ws` dependency of `@cosmjs/socket` on its original `ws` 7.5.14 (already patched), so that path is unchanged. No other dependency changed. `npm audit --omit=dev --audit-level=high` reports 0 vulnerabilities for both packages. Exposure before the fix was limited (the project's code uses HTTP JSON-RPC, not WebSocket transports, and the browser bundle does not include `ws`), but it was fixed rather than accepted. Remove the overrides once `viem` depends on a patched `ws`.

## Reporting a vulnerability

Once the repository is public, use **GitHub private vulnerability reporting** (Security → Report a vulnerability). Do not open public issues for vulnerabilities. Include the affected file and line, a scenario, and the broken invariant if known. Testnet-only scope means there is no bounty.

## Secrets

Never post keys, mnemonics or recovery codes anywhere, including issues. Nobody from this project or QoreChain will ask for them.
