# Product Requirements Specification — QorSentinel / UpgradeLock

Status: **PROPOSED (milestone B), revised 2026-11-26 for QS-F01…F07.** Requires owner approval at milestone D. Requirements depending on live QoreChain behaviour are marked ⚠ and remain provisional until the Phase 0C gates in [FEASIBILITY.md](FEASIBILITY.md) pass.

Tagline: **Protect the code behind the contract.**

## 1. Problem

Most upgradeable EVM protocols put a proxy in front of their logic and give one key (an EOA, a multisig of EOAs, or a timelock controlled by EOAs) the power to replace that logic. Whoever controls that power controls the protocol: they can swap in an implementation that drains funds, mints tokens or removes safeguards. Every signature behind that authority is ECDSA (secp256k1). An attacker who recovers that key, by theft today or by a quantum computer later, can upgrade the protocol in one transaction.

On QoreChain, the EVM window already limits what a stolen ECDSA key can do at the transaction layer: no window, no EVM transaction (S-06). The window does **not** decide *which* call to an allowed target is legitimate. During a window that admits calls to a protocol's admin contract (deployments, routine operations, relayers), a classical key can still make the single most damaging call there is: an upgrade. Other EVM chains have no window at all.

QorSentinel moves upgrade authority from "whoever holds the admin key" to "an ML-DSA-87 signature over the exact upgrade", verified on chain.

## 2. Product definition

**UpgradeLock** is a small, non-upgradeable Solidity controller that becomes the sole owner of a protocol's OpenZeppelin `ProxyAdmin`. It performs an upgrade only when it receives an ML-DSA-87 signature from a designated guardian account. The signature must cover the exact upgrade: proxy, implementation address, implementation code hash, initialisation calldata, nonce, deadline, chain and lock. The contract verifies it with QoreChain's `pqcVerify` precompile against the guardian's key read from `pqcKeyStatus`. Anyone may submit an approved upgrade; nobody can submit an unapproved one.

**QorSentinel** is the product around it: deployment and migration scripts, an approval CLI, an upgrade preflight that warns about implementations able to bypass the lock, and a web console that shows the protected contract, the exact bytes to approve, a live attack simulation and the on-chain evidence.

## 3. Threat scenarios (summary; full model in [THREAT_MODEL.md](THREAT_MODEL.md))

| ID | Scenario | Outcome required |
|---|---|---|
| TS-1 | Attacker holds the former admin ECDSA key and tries `ProxyAdmin.upgradeAndCall` directly | Reverts; implementation unchanged |
| TS-2 | Attacker calls `UpgradeLock.executeUpgrade` with a forged or self-made ML-DSA signature | Reverts; unchanged |
| TS-3 | Attacker takes a genuine approval and swaps the implementation, the calldata, or both | Reverts; unchanged |
| TS-4 | Attacker replays a used approval (same lock, other lock, other chain) | Reverts; unchanged |
| TS-5 | Precompile unavailable, returns empty or malformed data, or runs out of gas | Reverts (fail closed) |
| TS-6 | Guardian approves a malicious or self-upgrading implementation by mistake | **Not prevented by authorization.** Mitigated by the preflight warnings and review UX; documented residual risk. |

## 4. Users and customers

| Persona | Need | MVP relevance |
|---|---|---|
| P1 **Protocol security lead / guardian** | Approve upgrades with a PQ key; see exactly what is being approved. | Primary |
| P2 **Protocol engineer / release operator** | Prepare, simulate and submit an approved upgrade; migrate an existing proxy to the lock. | Primary |
| P3 **Hackathon juror** | See the threat, the legitimate flow and the attack refusals in minutes, without reading code first. | Primary for the competition |
| P4 **Auditor / security service provider** | Verify bindings, invariants and tests; reuse the lock for clients. | Secondary |
| P5 **Protocol user / LP** | Assurance that, for compatible implementations, upgrades cannot come from a stolen classical key. | Indirect (read-only console) |

Prospective paying segments (**HYPOTHESES, no verified buyers**): DeFi protocols with upgradeable contracts, stablecoin issuers, Web3 infrastructure providers, smart-contract development agencies, security service providers. See [MARKET_AND_COMPETITION.md](MARKET_AND_COMPETITION.md).

## 5. User needs → objectives

| Need | Objective |
|---|---|
| A stolen admin ECDSA key must not upgrade the protocol | O1: Upgrade authority requires ML-DSA-87; the classical key alone has zero upgrade power. |
| An approval must authorise exactly one intended change | O2: The approval binds every parameter that defines the upgrade, and works once. |
| Adoption must not require rewriting the protocol | O3: Works with standard OZ `TransparentUpgradeableProxy` + `ProxyAdmin` through one `transferOwnership`. |
| The approver must understand what they sign | O4: Human-readable approval text, rebuilt on chain byte for byte. |
| Must never fail open | O5: Every abnormal condition reverts. |
| Jurors and customers must be able to verify it | O6: Every claim is backed by a tx hash, a test or a reproducible command. |

## 6. Success metrics

| ID | Metric | Target |
|---|---|---|
| SM-1 | Live diana evidence of a legitimate PQ-authorised upgrade | 1 tx, implementation changes, `version()` changes |
| SM-2 | Live diana refusals: classical-key direct upgrade, forged signature, modified implementation, modified calldata, replay, off-target window call | One recorded refused tx (or `eth_call` revert where a tx is impossible) per scenario, with the implementation unchanged afterwards |
| SM-3 | Every invariant INV-01…INV-14 has at least one passing test, and every Must requirement has passing tests | 100% of Must items |
| SM-4 | QCAI Stage 1 and Stage 2 done; no unresolved Critical or High finding | Both PDFs plus a full mapping |
| SM-5 | A juror understands the product in under 3 minutes | Video ≤ 3:00; demo runnable without a wallet |
| SM-6 | Integration cost for an existing OZ transparent proxy | 1 deployment + 1 `transferOwnership`, with no protocol code change |

## 7. Functional requirements

Priority: **M** = Must (MVP), **S** = Should (do if the schedule holds), **C** = Could (post-MVP unless trivial), **W** = Won't (this MVP).

### 7.1 UpgradeLock contract

| ID | Pri | Requirement | Acceptance criterion |
|---|---|---|---|
| FR-01 | M | Constructor binds, immutably: `guardian` (QoreChain account), **`guardianKeyHash` = `keccak256` of its 2592-byte ML-DSA-87 public key (QS-F01)**, `proxy`, `proxyAdmin`, expected EVM chain id (9800). It rejects zero addresses/hash, a deployment on any other chain id, `proxy`/`proxyAdmin` without code and `proxyAdmin == proxy`; if A-06 holds it also rejects a guardian whose registered key does not match the pin. | Constructor tests (TC-N09, TC-G03); there are no setters. |
| FR-02 | M | `executeUpgrade(address implementation, bytes data, uint256 deadline, bytes mldsaSignature)` calls `ProxyAdmin.upgradeAndCall(proxy, implementation, data)` only after every check in FR-03…FR-08 passes. | Positive test changes the ERC-1967 implementation slot; every negative test leaves it unchanged. |
| FR-03 | M | The guardian key is read from `pqcKeyStatus(guardian)` on every call. Require `registered`, `algorithmId == 1`, `possessionProven`, `pubkey.length == 2592` **and `keccak256(pubkey) == guardianKeyHash` (`GuardianKeyMismatch`)**. A caller-supplied public key is never accepted. | Tests for each failing flag and the pin (TC-K01…K04, TC-G01, TC-G02). |
| FR-04 | M | The signed message is the QoreSign v1 envelope `"qorechain-msg-v1|qorechain-diana|" ‖ data`, where `data` is the canonical UpgradeLock v1 text in [ARCHITECTURE.md §6](ARCHITECTURE.md#6-canonical-approval-message-v1). It binds the domain/version, action, EVM chain id, lock, proxy, implementation, implementation `EXTCODEHASH`, `keccak256(data)`, nonce and deadline. ⚠ G0C-17 | Golden-vector test: contract bytes == off-chain builder bytes == bytes QoreX/SDK signed. |
| FR-05 | M | A strictly increasing `nonce` is part of the message and is incremented before the external upgrade call. | A replay test reverts. |
| FR-06 | M | Reject when `block.timestamp > deadline`. | Boundary tests at `deadline` and `deadline+1`. |
| FR-07 | M | **Submission is permissionless; authorisation is not.** The authority is the guardian's signature, never `msg.sender`. A third-party submission of a valid approval is a *permitted submission*, not an attack (terms in INVARIANTS.md). The event records the submitter. | TC-P02, TC-P05 (guardian, deployer, relayer, contract, stranger give identical post-state), TC-N12. |
| FR-08 | M | Fail closed with **strict, bounded, canonical decoding** (INV-08, ARCHITECTURE §5.2): revert on a failed staticcall, empty return, an over-bound return, any non-canonical encoding, a non-boolean word, `false`, insufficient gas, or a signature length ≠ 4627. One shared routine serves `executeUpgrade` and `status()`. | Mocked precompiles for each case (TC-F01…F14), fuzz round trip (TC-F13), live check TC-F15. |
| FR-09 | M | View `approvalMessage(implementation, data, nonce, deadline) → bytes` returns the exact bytes to sign, using the implementation's current code hash. Off-chain tools must use it or an equivalent builder verified against it. | Golden-vector test. |
| FR-10 | M | Event `UpgradeExecuted(nonce, implementation, codehash, dataHash, submitter)`. Custom errors for every rejection reason. | Event and error tests. |
| FR-11 | M | No other state-changing path can upgrade, transfer `ProxyAdmin` ownership, or change bindings. No owner role, no generic `execute`, no `delegatecall`, not payable, not upgradeable. | Selector inventory test; invariant test. |
| FR-12 | M | View `status()` returns `adminOwnedByLock`, `precompileLive`, guardian key flags, `keyMatchesPin` and nonce, so the UI can show whether the lock is armed. It never reverts (an inactive, failed, over-bound or non-canonical response is `precompileLive = false`), uses the same decoder as `executeUpgrade`, and no security decision depends on it. It cannot show the proxy's real admin; that is FR-28. | TC-F14, TC-G04 with each mock mode; a live read. |
| FR-13 | W (deferred, D-05) | `cancel(uint256 deadline, bytes sig)`: a guardian-signed "cancel" action that consumes the current nonce, so an issued but unused approval can be revoked before its deadline. | Test: cancel, then the old approval reverts. |
| FR-14 | W (deferred, D-05) | `rotateGuardian(address newGuardian, uint256 deadline, bytes sig)`: approved by the **current** guardian; the new guardian must have a registered, proven key at call time. | Tests including an unproven new guardian. |
| FR-15 | C | PQ-approved release of `ProxyAdmin` ownership to a new owner (exit path). | — |
| FR-16 | C | Optional timelock between approval and execution. | — |
| FR-17 | C | Factory or CREATE2 deployer for many protected proxies. | — |
| FR-18 | W | Multi-guardian M-of-N threshold. Post-MVP ([ROADMAP.md](../ROADMAP.md)). | — |
| FR-19 | W | UUPS or Beacon support. Post-MVP. | — |

### 7.2 Demonstration contracts

| ID | Pri | Requirement |
|---|---|---|
| FR-20 | M | `DemoVaultV1` behind an OZ `TransparentUpgradeableProxy`: minimal state (for example a stored value or balance record and `version() == "1"`), initialiser protected, `_disableInitializers()` in the constructor. |
| FR-21 | M | `DemoVaultV2`: storage-compatible, `version() == "2"`, and an `initializeV2` reinitialiser that is **callable only by the ProxyAdmin** (`onlyProxyAdmin` + `reinitializer(2)`, ADR-18). V2 state-dependent functions revert `NotInitializedV2` until it ran. Tests TC-I05…I10. |
| FR-22 | M | `MaliciousV2`: an "attacker" implementation (for example one that lets anyone withdraw or change state) used only as the swap target in attack demos; never authorised. |

### 7.3 Tooling (TypeScript, Node 22 in WSL)

| ID | Pri | Requirement |
|---|---|---|
| FR-23 | M | `approve` CLI: reads `approvalMessage` via `eth_call`, shows the decoded text, signs offline with `@qorechain/sdk` `pqcSign` from a key file outside the repo, self-verifies with SDK `pqcVerify`, and prints the signature hex. Never prints secret material. **Requires `--expect-codehash`** (owner, 2026-11-26): the code hash of the reviewed implementation, computed from a local build, never read from the RPC; signing is refused without it or on any difference. **Requires `--expect-nonce`** from the guardian's own record (K1-F03), and takes time from the signing machine, refusing an RPC whose block time differs by more than 120 s (K1-F02). |
| FR-24 | M | `window` script: opens a scoped EVM window (`allowed_targets = [UpgradeLock]`, small `max_txs` and `max_value`), reads it back, and closes it. Every failure after submission reports the transaction hash and broadcast state and is never resent (K1-F01). An endpoint's answer is believed only for exactly the locally computed hash; any other, missing or malformed hash, a thrown error or no answer is `outcome-unknown` (exit 3), and a CheckTx refusal is reported as the endpoint's claim (SG2-M01). Every read is bounded (60 s). ⚠ G0C-11 |
| FR-25 | M | `demo` scripts: run the legitimate upgrade and each attack scenario on diana, record tx hashes, block numbers and before/after implementation slots to `docs/evidence/`. |
| FR-26 | S | `preflight` check before approval: warns if the new implementation exposes UUPS selectors (`upgradeToAndCall` 0x4f1ef286, `proxiableUUID` 0x52d1902d), contains `SELFDESTRUCT` or `DELEGATECALL` opcodes, has no code, exposes a reinitialiser while the approval carries empty calldata (PF-05), or changes storage layout (from `forge inspect` output). Also runs on the **currently installed** implementation (PF-06, used by ARM-5b). Advisory only, not a security boundary. |
| FR-28 | M | **Arming checks** (QS-F04, SG2-M04): the deploy script and a standalone `arm` command run ARM-1…ARM-9 (ARCHITECTURE §5.3) for the lock and its rehearsal twin at one block, and abort before `transferOwnership` on any failure; the **K2 pre-transfer gates K2-1…K2-9** (ARCHITECTURE §5.3) are also mandatory before `transferOwnership`; ARM-10/11 after it; the lock address comes from the deployment record. **Status:** the checks are implemented (`tools/src/arming.ts`) and tested locally; the K2 gate (`npm run k2 -- gate`, the `arm` command), the preflight scan (ARM-5b) and the orchestration up to D4r are implemented and tested locally; the live diana sender is not built, and nothing has run on diana. | TC-D01…D06. |
| FR-29 | M | **Fingerprint tool** (QS-F01): computes `keccak256(pubkey)` from the guardian's key file (outside the repo) and writes a public fingerprint file; the deploy script compares it with `pqcKeyStatus` and refuses on mismatch. The secret key is never printed. | TC-G05. |
| FR-27 | S | Offline genuine-crypto test harness (fixtures or ffi) — see TESTING_STRATEGY.md. |

### 7.4 Web console

The MVP console is **one static page** with three sections (ADR-20, D-11). FR-30…FR-32 are sections of that page, not screens.

| ID | Pri | Requirement |
|---|---|---|
| FR-30 | M | **Overview section** (no wallet): proxy, current implementation (read from the ERC-1967 slot), code hash, `version()`, `ProxyAdmin` owner == lock, **proxy admin slot == the lock's `proxyAdmin`**, guardian key status including `keyMatchesPin` and the pinned fingerprint, nonce, network check (chain id 9800), and the scope note (compatible implementations only). |
| FR-31 | M | **Attack lab section** (no wallet): live `eth_call` simulations against the deployed lock of the *unauthorised attempts*: classical direct upgrade, forged signature, modified implementation, modified calldata, replay, direct reinitialiser call; each shows the revert reason and links to the recorded on-chain txs. One extra card, "Permitted submission", shows that a stranger relaying a valid approval succeeds (recorded). Labelled "simulation" vs "recorded transaction". |
| FR-32 | M | **Evidence section**: deployed addresses, tx hashes with explorer links, arming-check record, test summary by tier, QCAI links, and the known limits (scope, rotation/availability). |
| FR-37 | M | **Security & Evidence** (owner requirement, 2026-11-27): the third section of the console carries this title and, with FR-32, shows: what is protected and under which conditions; the verification status by tier (T1/T2/T3), never presenting local or mocked results as live; each review with who did it, its scope, whether it was independent, and a link to its report and dispositions; the arming and K2 gate record of the deployment (or "not run"); the known limits and open items; links to the evidence files. All text is generated from committed files or marked as static; a missing item is shown as missing. |
| FR-33 | **C (optional, ADR-20)** | **Browser signing and submission** add-on: enter implementation + calldata → show exact approval text → sign with QoreX `signArbitrary` (capability-checked) or paste a CLI signature → simulate → submit via the wallet inside an open window. Built only after the page, CLI and evidence are complete. ⚠ G0C-17 |
| FR-34 | S | **History** (inside the Evidence section): past `UpgradeExecuted` events, read in chunks of at most 10,000 blocks from the deployment block (G0C-20: `eth_getLogs` distance limit). |
| FR-35 | C | Window status shown from CLI-recorded snapshots (REST is not readable from a browser, G0C-20). |
| FR-36 | W | Accounts, servers, databases, indexers, notifications. |

## 8. Non-functional requirements

| ID | Category | Requirement |
|---|---|---|
| NFR-01 | Security | Fail closed on every abnormal path (INV-08). For compatible implementations (INVARIANTS.md CI-1…CI-7) there is no classical-key-only path to upgrade (INV-02); the path through `ProxyAdmin` has none unconditionally (INV-01a). Every public claim carries this scope (QS-F02). |
| NFR-02 | Security | No secrets in the repository, frontend bundle, logs or evidence files. Key files live outside the repo. |
| NFR-03 | Security | Contracts use audited OZ 5.x components without modification; no custom cryptography and no custom proxy. |
| NFR-04 | Simplicity | UpgradeLock ≲ 200 lines of Solidity excluding comments; one external mutating function in the MVP. |
| NFR-05 | Gas | `executeUpgrade` ≤ 600k gas on diana. **H4 local derivation: ≈ 453k total transaction gas** (execution ≈ 357k + intrinsic ≈ 97k for 4,900 calldata bytes). Method: measured cold with constant-return stand-ins, then the documented precompile costs substituted (`test_Gas_ExecuteUpgrade_Breakdown`). Live measurement is a milestone L gate. |
| NFR-06 | Reproducibility | Pinned versions and lockfiles; `forge build` reproduces deployed bytecode; compiler settings in the repo (the explorer cannot verify source, S-02). |
| NFR-07 | Testability | Three explicit test tiers: mocked, genuine offline, live diana (TESTING_STRATEGY.md). |
| NFR-08 | Accessibility | WCAG 2.2 AA for the console: contrast, keyboard navigation, no colour-only status. |
| NFR-09 | Performance | Console loads under 3 s on broadband; bundle under 500 KB gzip, excluding QoreX. |
| NFR-10 | Cost | Zero paid infrastructure: static hosting, public RPC, free daily QCAI run (paid testnet runs only with test QOR). |
| NFR-11 | Hardware | Every build and test runs within the WSL limit of about 3.7 GB RAM. No containers. |
| NFR-12 | Honesty | The UI and docs never show "secure" or "verified" without the underlying check; simulations are labelled as simulations. |
| NFR-13 | Portability | No diana-only logic in the contract beyond the precompile addresses, the chain-id immutable and the QoreSign chain-id string. |

## 9. Explicit exclusions (current MVP)

Mainnet deployment; real funds; multi-guardian thresholds; UUPS, Beacon and diamond proxies; on-chain timelock (unless promoted); automatic security analysis of implementations (the preflight is advisory); monitoring/alerting services; indexers; backends; mobile-specific UX; ML-KEM encryption; cross-VM; AI agents.

## 10. Dependencies

`pqcVerify` and `pqcKeyStatus` live on diana (S-05); a guardian account with a registered, possession-proven ML-DSA-87 key (G0C-09/10); testnet QOR from the faucet (G0C-13); scoped window support (S-06); OZ 5.x `TransparentUpgradeableProxy`/`ProxyAdmin`; `@qorechain/sdk` 0.14.0; QoreX extension (only for FR-33); QCAI dashboard access (G0C-15).

## 11. Assumptions (all must pass a gate before anything depends on them)

| ID | Assumption | Gate |
|---|---|---|
| A-01 | The precompile accepts the SDK `pqcSign` signature over the QoreSign-prefixed bytes (ctx = "") | G0C-02, G0C-17 |
| A-02 | QoreX `signArbitrary` produces an ML-DSA-87 signature over exactly `"qorechain-msg-v1|qorechain-diana|" ‖ data` with the account's registered key | G0C-17 |
| A-03 | Rotating an account's registered PQ key requires a PQ signature from the current key (a classical key alone cannot rotate it) | G0C-18 (docs/SDK reading) |
| A-04 | diana's EVM supports the opcodes emitted by solc 0.8.28 for the chosen `evm_version` | **Confirmed 2026-11-25** (G0C-19, deployed by tx, E-15) |
| A-06 | A precompile call made from a contract **constructor inside a deployment transaction** works like a call from a deployed contract (needed for the constructor key-pin check). Creation-context `eth_call` (G0C-07) and deployed-contract calls (G0C-12) work; the deployment-tx case is **not yet observed**. Fallback: drop the constructor check; ARM-7/ARM-8 and `status().keyMatchesPin` cover it. | Milestone H/L (T3) |
| A-07 | SELFDESTRUCT semantics on diana (EIP-6780 or classic) are unknown. Treated as a hazard in CI-4 either way. | Not needed for the MVP |
| A-05 | A reverted transaction is still mined and visible (status 0) when sent with an explicit gas limit. **Confirmed 2026-11-25** (G0C-14), with the caveat F-4: only in-scope txs are mined; scope or no-window refusals happen at broadcast with no tx hash | G0C-14 |

## 12. Smallest secure MVP

**Must ship:** FR-01…FR-12, FR-20…FR-25, **FR-28, FR-29**, FR-30…FR-32 and FR-37 (one page), HR-20…HR-24, INV-01…INV-14 and INV-19/20 tested or attested, live evidence SM-1/SM-2 (including the permitted-submission and direct-reinitialiser cases), QCAI Stage 1+2, README, video, AI_USAGE.md.

**Ship if on schedule (in this order):** FR-26 (preflight, the main originality lever and the ARM-5b tool), FR-34, then FR-33 (browser signing, optional, ADR-20). FR-13 (cancel) and FR-14 (guardian replacement) are deferred by D-05; FR-15 (exit path) is D-12.

**Why this is the right MVP:** it covers every mandatory category requirement and the core value (a classical key cannot upgrade; approvals are exact and single-use) with one small contract, standard OZ proxies and no infrastructure. Everything else is presentation or a convenience that can be cut without weakening security.

## 13. Usefulness beyond the competition

- Drop-in for any OZ v5 transparent proxy: one `transferOwnership`, no change to the protected protocol's code.
- The same contract works on mainnet once governance activates the PQC precompiles there (S-05). Until then it fails closed, which is a hazard that must be documented (SECURITY.md).
- The approval text is a reviewable, auditable artefact for change management, and the preflight is useful even without the lock.
