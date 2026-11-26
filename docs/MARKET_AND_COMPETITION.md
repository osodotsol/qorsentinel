# Market and Competitive Analysis

Status: **PROPOSED.** The earlier research reports referenced in the brief (Gemini, Grok, handoff) are **missing** (SOURCES §4). This analysis is rebuilt from public project pages read on 2026-11-25 (SECONDARY evidence; competitor code **not** reviewed) plus general knowledge of EVM upgrade practice (marked as such). Commercial statements are **hypotheses**.

## 1. Problem relevance (general knowledge, not project-specific evidence)

- Upgradeable proxies are standard in EVM DeFi. Control of the upgrade key equals control of the protocol.
- Common industry mitigations are multisigs (for example Safe) owning the ProxyAdmin, timelocks (for example OZ `TimelockController`), and governance contracts. **All of them rest on ECDSA signatures**, so they protect against a single-key theft but not against an adversary able to recover ECDSA keys at scale (Q-Day).
- No established EVM pattern verifies a post-quantum signature over the upgrade itself, because mainstream EVM chains have no PQ verification precompile. QoreChain diana does (S-05).

These are framing statements. We have **no verified data** on how many protocols would adopt PQ upgrade authority or what they would pay.

## 2. Competing and adjacent QoreChain fest projects (SECONDARY)

| Project | Category | Verified functionality (from its page) | Overlap with QorSentinel | Difference |
|---|---|---|---|---|
| **Conclave** (S-20) | PQ dApp | DAO treasury; ML-DSA-87 votes via pqcVerify against the pqcKeyStatus key; QoreX message signing with the QoreSign prefix rebuilt on chain; relayer under a scoped window; timelock; "runs behind a TransparentUpgradeableProxy owned by the DAO" | **High in mechanism:** PQ-authorised actions, including upgrades of its own contract | Conclave is a DAO product whose upgrades are one governance action among many. QorSentinel is a **reusable upgrade-authority component for any existing OZ proxy**, adopted with one `transferOwnership`, with code-hash and calldata binding and a preflight. *We have not verified whether Conclave binds the code hash or calldata.* |
| **Workshop 2 QDayVault** (S-11) | Official example | Guardian ML-DSA signature authorises withdrawals | **High in pattern** ("guardian signs X, contract verifies") | Different asset (upgrade authority vs funds); fixes the workshop's raw-byte signing (X-01) and missing checks (X-03, X-04) |
| **Veylith** (S-21) | PQ dApp | Two-key ML-DSA approval of off-chain software releases; binds fingerprints, sequence, expiry, epoch; revocation | Medium (same "approve exact release" idea) | Off-chain artefacts and installers vs on-chain implementation upgrades. Veylith is stronger on multi-approver and revocation. |
| **Hallmark** (S-22) | Quantum Pass | Source-to-bytecode verification; reports pqcVerify use; proxy detection | Low–medium (code identity) | Complementary: Hallmark could verify what QorSentinel authorises (integration idea, not a dependency) |
| **PQ Permit** (S-23) | PQ dApp | ML-DSA replacement for EIP-2612 permits; 36 Foundry tests on real ML-DSA via ffi | Low (different action) | Sets a **quality bar** for testing and live evidence that we must meet or exceed |
| PQ Timelock Vault (S-24) | PQ dApp | Vault with timelock, guardian cancel, ML-DSA threshold | Low–medium (timelock/guardian vocabulary) | Funds, not upgrades |
| Quantum Sentinel / Sentinel (S-24) | PQ AI Agents | Agent allowance / invoice agents | Name only (D-04) | Different category |

A keyword scan of about 53 PQ dApp titles and taglines found no other project positioned on upgrade authorisation. Full descriptions were not read, so absence is **not proven**.

## 3. Honest positioning assessment

**Meaningful differences**
1. **Drop-in for existing deployments:** no protocol code change; integration = deploy the lock + `transferOwnership`.
2. **Upgrade-specific binding:** implementation **code hash** and **init-calldata hash**, not just an address.
3. **Upgrade preflight:** warns when an implementation could bypass the lock (UUPS functions, `SELFDESTRUCT`, `DELEGATECALL`) or breaks storage layout. This addresses the gap that authorisation ≠ safety.
4. **Judge-verifiable attack lab:** live `eth_call` refusals without a wallet, plus recorded txs.

**Weaknesses / duplication risks**
- Mechanistically it is "guardian signs, contract verifies", the official workshop pattern. Jurors may see it as a re-skin unless differences 1–4 are front and centre.
- Conclave already shows a PQ-governed proxy. If Conclave binds code identity too, our differentiation reduces to reusability and the preflight.
- Single guardian (MVP) is weaker than Veylith's two-key approvals. Multi-guardian is on the roadmap, not in the MVP.

**Decision required (D-01):** proceed with the positioning above (recommended), optionally strengthened by timelock + cancel if time allows. No product change is made without owner approval.

## 4. Customer integration workflow (proposed)

1. Protocol already uses an OZ v5 `TransparentUpgradeableProxy` + `ProxyAdmin` (owned by an EOA, multisig or timelock).
2. Its security lead registers a QoreChain account with an ML-DSA-87 key and proof of possession (QoreX / Dashboard).
3. The team deploys `UpgradeLock(guardian, proxy, proxyAdmin, chainId)` and verifies the bindings in the console.
4. The current owner calls `ProxyAdmin.transferOwnership(lock)`.
5. Future upgrades: prepare → preflight → guardian reviews and signs → anyone submits.

Adoption barriers (hypotheses): precompiles live on testnet only (mainnet needs governance, S-05); single-guardian key-loss risk; customers using UUPS need a different integration; no third-party audit; mainstream EVM chains lack PQ verification, so the product is QoreChain-specific today.

## 5. Monetisation hypotheses (unvalidated)

| Model | Hypothesis | Validation needed |
|---|---|---|
| Open-source core + paid integration/support for protocols | Protocols pay for setup, review and monitoring | Customer interviews with QoreChain dApp teams |
| Security service providers bundle QorSentinel in audits | Auditors want a standard upgrade-authority component | Interviews with auditors |
| Hosted monitoring/alerting for pending approvals (post-MVP) | Teams pay for alerting on approvals and upgrades | Requires infrastructure; deferred |
| QoreChain ecosystem grant (follow-on grants in QOR from Jan 2027, S-04) | Grant funds hardening + audit | Apply after the fest |

No claims of first-mover status, proven demand, profitability or a validated business model are made anywhere in this repository.

## 6. Claims needing validation before public use

- "No other project provides PQ upgrade authorisation": requires reading all PQ dApp projects (or say "we did not find").
- "Drop-in for any OZ proxy": true for OZ v5 Transparent + ProxyAdmin only; v4 ProxyAdmin semantics differ (not tested).
- Any gas or cost figure: only from LV measurements.
