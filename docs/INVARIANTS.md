# Security Invariants

Purpose: the exact properties QorSentinel must always satisfy. Every invariant has a stable ID, which tests ([TESTING_STRATEGY.md](TESTING_STRATEGY.md)), threats ([THREAT_MODEL.md](THREAT_MODEL.md)) and requirements ([TRACEABILITY.md](TRACEABILITY.md)) reference. An implementation that violates one of them is wrong, whatever the tests say. Changing an invariant requires owner approval and a DECISIONS.md entry.

**Revision 2026-11-26 (milestones D/E/F, owner directive resolving review findings QS-F01…QS-F07).** The owner directed the changes to INV-01, 02, 06, 08, 09, 13, 14 and the acceptance of INV-19. INV-20 was proposed by the agent and **accepted by the owner on 2026-11-26** (SG-1 conditionally passed).

Notation: `L` = UpgradeLock, `PA` = its bound ProxyAdmin, `P` = its bound proxy, `G` = guardian, `K` = `guardianKeyHash` (immutable `keccak256` of G's 2592-byte ML-DSA-87 public key), `implSlot(P)` = ERC-1967 implementation slot of P.

## Terms (used the same way in every document, UI string and test name)

| Term | Meaning |
|---|---|
| **Authorisation** | A valid ML-DSA-87 approval by `G` of one exact upgrade. Only `G`'s secret key can produce it. |
| **Submission** | Any account calling `L.executeUpgrade` with an authorisation. Permissionless by design (ADR-04): the submitter chooses only *when* (before the deadline) and pays the gas; it cannot change anything that is signed. |
| **Unauthorised upgrade** | A change of `implSlot(P)` without a valid authorisation. Prevented by INV-01/02 (subject to the compatibility condition below). |
| **Permitted submission** | A submission of a valid authorisation by someone other than `G`. This is **not** an attack and **not** an authorisation bypass (T-09). |

## Compatibility condition (scope of INV-01 and INV-02)

The lock controls the **ProxyAdmin path** only. `L` cannot see inside an implementation. INV-01 and INV-02 therefore hold **for proxies whose current and every future implementation is *compatible***. An implementation is compatible when (CI-1…CI-7):

| ID | Condition |
|---|---|
| CI-1 | It has no UUPS surface (`upgradeToAndCall`, `proxiableUUID`, `upgradeTo`). |
| CI-2 | It has no path that writes the ERC-1967 implementation, admin or beacon slots (raw `sstore`, assembly, or unstructured-storage helpers). |
| CI-3 | It has no `delegatecall` whose target or data an unprivileged caller can influence (including upgradeable or admin-settable targets). |
| CI-4 | It has no reachable `SELFDESTRUCT` (diana's SELFDESTRUCT semantics are unverified, so treated as a hazard). |
| CI-5 | Every initialiser and reinitialiser is callable only by the ProxyAdmin during `upgradeAndCall`, and was run (INV-14). |
| CI-6 | Its storage layout is append-only with respect to the previous implementation (INV-15), including ERC-7201 namespaces. |
| CI-7 | It has no other function that lets a party without `G`'s approval change code or the storage of those slots. |

**Revision 2026-11-27 (owner directive):** INV-20 extended with the K2 pre-transfer gates, then scoped: throwaway stacks (K2 twin, ADR-22 demonstration) are outside it under stated conditions.

`L` enforces **which code and which init calldata were approved** (address, `EXTCODEHASH`, calldata hash). It does **not** enforce compatibility: the guardian's approval is the compatibility attestation, helped by the advisory preflight (FR-26). The currently installed implementation must be checked **before arming** (INV-20), because `L` cannot repair a hazard in it afterwards. Outside the condition the product claims nothing beyond the *path* guarantee in INV-01(a).

## On-chain invariants (enforced by UpgradeLock)

| ID | Invariant | Primary threats |
|---|---|---|
| **INV-01** | (a) **Path guarantee (unconditional):** through `PA` and `L`, `implSlot(P)` changes **only** inside a successful `L.executeUpgrade` whose signature verifies, under `G`'s pinned key, over the canonical v1 message for exactly that `(chainid, L, P, implementation, EXTCODEHASH(implementation), keccak256(data), nonce, deadline)`. (b) **Slot guarantee (conditional on the compatibility condition):** `implSlot(P)` changes by no means other than (a). | T-01…T-08, T-21, T-40 |
| **INV-02** | Under the compatibility condition, an actor without `G`'s ML-DSA-87 secret key cannot change `implSlot(P)`, `PA.owner()`, or any binding of `L` — even with every classical (ECDSA) key involved: deployer, former admin, relayer, guardian's own secp256k1 key. Who *submits* a valid authorisation does not matter (see Terms). | T-01, T-02, T-13 |
| **INV-03** | `L.nonce` starts at 0 and increases by exactly 1 per successful authorised action. A given `(L, nonce)` authorises at most one action. | T-05 |
| **INV-04** | An approval with `deadline < block.timestamp` is rejected. | T-06 |
| **INV-05** | An approval signed for any other lock, proxy, EVM chain id, QoreSign chain id, implementation address, implementation code hash or calldata is rejected. | T-03, T-04, T-07, T-08 |
| **INV-06** | The public key used for verification is the one `pqcKeyStatus(G)` returns in the same transaction **and** its `keccak256` equals the immutable `K`. No caller-supplied key is ever used, and a key that is registered but different from `K` is rejected (`GuardianKeyMismatch`). | T-10, T-11, T-37, T-39 |
| **INV-07** | Verification proceeds only if `registered == true`, `algorithmId == 1`, `possessionProven == true`, `pubkey.length == 2592` and `signature.length == 4627`. | T-11, T-12 |
| **INV-08** | **Fail closed, strict and bounded decoding:** every precompile response is decoded by one shared routine that (i) copies at most a fixed bound (32 B for `pqcVerify`, 4096 B for `pqcKeyStatus`), (ii) rejects empty data (inactive), an over-bound return and a failed call, (iii) accepts **only canonical encodings**: exact expected length, boolean words exactly 0/1, `algorithmId` ≤ 255, the dynamic-bytes offset exactly `0x80`, total length = `0xa0 + ceil32(pubkey length)`, zero padding. Anything else reverts. For every accepted return, re-encoding the decoded tuple reproduces the bytes exactly. Nothing other than an explicit, canonical `true` from `pqcVerify` authorises. | T-14, T-15, T-16, T-43 |
| **INV-09** | `L`'s bindings (`guardian`, `guardianKeyHash`, `proxy`, `proxyAdmin`, `expectedChainId`) are fixed at construction (MVP). There is no setter and no rotation path in the MVP (D-05). | T-13, T-39 |
| **INV-10** | `L` exposes no function that transfers or renounces `PA` ownership, calls arbitrary targets, `delegatecall`s, self-destructs, or accepts value. The only external call to `PA` is `upgradeAndCall(P, …)`, with value 0. | T-18, T-19 |
| **INV-11** | **Atomicity:** every rejected or reverted operation leaves `implSlot(P)`, the admin slot of `P`, the storage of `P`, `PA.owner()` and `L.nonce` unchanged. | all |
| **INV-12** | **Encoding:** the signed message is `"qorechain-msg-v1|qorechain-diana|" ‖ data`, with `data` the canonical v1 text. The encoding is injective (distinct actions ⇒ distinct bytes) and carries the product header `QorSentinel UpgradeLock v1` and an explicit `action:` field. | T-07, T-20 |

## Implementation-side invariants (demo contracts; advisory for third-party implementations)

| ID | Invariant | Primary threats |
|---|---|---|
| **INV-13** | Demo implementations satisfy CI-1…CI-4 and CI-7: no UUPS `upgradeToAndCall`/`proxiableUUID`, no `SELFDESTRUCT`, no `delegatecall` to caller-chosen targets, no writes to ERC-1967 slots (reading the admin slot for INV-14 is allowed). For candidate implementations the preflight (FR-26) warns about these hazards; this is advisory, not enforced. | T-21, T-22, T-40 |
| **INV-14** | Implementations call `_disableInitializers()` in the constructor. The proxy's initialiser runs once, at deployment. A reinitialiser (`reinitializer(n)`) is callable **only when `msg.sender` is the ProxyAdmin recorded in the ERC-1967 admin slot**, i.e. only from inside `PA.upgradeAndCall`, hence only through calldata bound into an approval. A direct call from any other sender (deployer, guardian, relayer, `L`, attacker, the implementation address itself) reverts. State-dependent functions of a version that needs initialisation revert until it ran (`NotInitializedV2`). | T-23, T-24, T-41 |
| **INV-15** | V2 is storage-layout-compatible with V1 (append-only), checked with `forge inspect … storageLayout` diffs. | T-25 |

## Off-chain and operational invariants

| ID | Invariant | Primary threats |
|---|---|---|
| **INV-16** | No secret key, mnemonic, recovery code or PQ secret key is ever in the repository, the frontend bundle, logs, evidence files or agent output. | T-27 |
| **INV-17** | The console and CLI never report "upgraded", "rejected by chain" or "secure" without a mined receipt (status shown) and a post-state read. Simulations (`eth_call`) are always labelled as simulations. A permitted submission is never labelled an attack or a bypass, and a refusal is never labelled "unauthorised upgrade succeeded/blocked" unless the caller lacked authorisation. | T-26, T-44 |
| **INV-18** | Evidence is reproducible: every recorded claim has a tx hash or block number, the RPC used, and the commit of the code that produced it. | T-28 |
| **INV-19** | **Guardian key custody and pinning (accepted by the owner 2026-11-26).** A deployment of UpgradeLock is valid only if (a) the guardian's ML-DSA-87 key was registered on chain with verified proof of possession by the guardian's legitimate holder **before** the lock is deployed or relied on; (b) it derives from a secret independent of the guardian's classical key (no shared mnemonic; independent recovery code or PQC secret); (c) the account is not the deployer, relayer or administrator of any other part of the system; (d) the account has no social-recovery guardians other than parties trusted with full upgrade authority; and (e) `K` was computed **by the guardian from its own key file** (not read from the chain by the deployer) and the deployment script verified `keccak256(pqcKeyStatus(G).pubkey) == K` before deployment. The script MUST refuse unless `pqcKeyStatus(G) == (true, 1, 2592-byte key, true)` and MUST record the (b)–(d) attestation and `K` in `deployments.json`. Only (a)'s on-chain half and (e) are mechanically checkable; (b)–(d) are attestations. | T-37, T-38, T-39 |
| **INV-20** *(accepted by the owner 2026-11-26; extended by owner directive 2026-11-27 with the K2 gates)* | **Arming precondition.** `PA.transferOwnership(L)` (single-step, irreversible, `Ownable` not `Ownable2Step`) is executed only after, in one recorded session, **all** of the following pass: the arming checks ARM-1…ARM-9 (ARCHITECTURE §5.3: actual proxy/admin binding, expected implementation address and code hash, initialisation state, `PA.owner()`, lock getters equal to the intended values, `K` match) **and** the K2 pre-transfer gates K2-1…K2-9 (creation bytecode and constructor arguments equal to the **pinned** build and the plan; deployment provenance; the rehearsal's initial V1 state; a genuine guardian V1→V2 approval; its receipt and exact events; the resulting V2 state; preflight and live-verifier probes). Every chain fact is read at one block through **two independent sources that agree**. Any missing, stale or inconsistent evidence aborts. Freshness and the real lock's bindings are re-checked immediately before the transfer, and `PA.owner()` after it. The lock's address comes from the deployment record, never from manual input. **Scope (owner directive 2026-11-27):** this precondition binds every transfer of a `ProxyAdmin` that protects, or is presented as protecting, anything, in particular the real deployment's `PA → L`. It does not bind the transfer of a **throwaway** `ProxyAdmin`: the K2 rehearsal twin's (`PA_t → R`, D4r) and the ADR-22 **disposable demonstration stack's**. A demonstration stack qualifies only if it was deployed by the demonstration sender from pinned builds, holds no value when armed, passes ARM-1…ARM-8b before its transfer, is recorded as a demonstration (a record the K2 gate rejects) and is never presented as protected or K2-gated. Nothing else is exempt. | T-29, T-31, T-36, T-42 |

## What the invariants deliberately do not claim

- That an authorised implementation is safe (authorisation ≠ code safety), or that an implementation outside the compatibility condition cannot bypass `PA`.
- That the guardian's key cannot be lost (availability) or stolen from the guardian's device.
- **Rotation and availability (consequence of the pinned `K`):** a legitimate on-chain rotation of the guardian's PQ key (`MsgRotatePQCKey`), a loss of the key, a registry change or an inactive precompile all make `L` **inert** (fail closed). Because `K` is immutable and the MVP has no exit path (FR-15 is Could), `PA` ownership cannot move to a new lock: for that deployment, upgrades are impossible afterwards. Rotation must not be performed while a lock is live; a replacement guardian needs a new full deployment of a not-yet-armed proxy, or FR-15 (owner decision D-12).
- That the QoreChain precompiles, key registry or window module are correct. They are trusted platform dependencies.
- Complete post-quantum security of every component: RPC transport (TLS), the browser, the deployer's classical key and the EVM transaction signature are all classical.
