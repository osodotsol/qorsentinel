# Threat Model — QorSentinel / UpgradeLock

Status: **PROPOSED, self-reviewed by the authoring agent only. Not independently reviewed or audited.** Review gates are in §8.

Methodology: **STRIDE per element** over the data-flow diagram in [ARCHITECTURE.md](ARCHITECTURE.md) §2/§4, plus an **attack tree** for the primary adversary. Threats link to invariants in [INVARIANTS.md](INVARIANTS.md) and tests in [TESTING_STRATEGY.md](TESTING_STRATEGY.md).

## 1. Scope

In scope: UpgradeLock and its libraries, the OZ ProxyAdmin/TransparentUpgradeableProxy configuration, demo implementations, the approval message, the CLI, the console, deployment and the operational key handling for the demo.

Out of scope (trusted or accepted): correctness of QoreChain consensus, the x/pqc key registry, the window module and the precompile implementations; the security of the OZ library itself; the security of QoreX's key storage.

## 2. Assets

| ID | Asset | Why it matters |
|---|---|---|
| AS-1 | Upgrade authority over `P` (`implSlot(P)`) | Whoever controls it controls all protocol logic and funds. |
| AS-2 | Protocol state and funds held by `P` | The target of a malicious upgrade. |
| AS-3 | Guardian ML-DSA-87 secret key, and the guardian's recovery code/mnemonic | Equivalent to AS-1. |
| AS-4 | Integrity of the approval (what the guardian believes they sign) | Wrong review means a valid signature over a harmful action. |
| AS-5 | ProxyAdmin ownership | Reduces directly to AS-1. |
| AS-6 | Availability of upgrades (the ability to fix bugs) | Fail-closed design trades this for safety. |
| AS-7 | Evidence integrity (tx hashes, claims) | Judging ("works as described") and credibility. |
| AS-8 | Deployer/relayer classical keys and window budget | Fees; window abuse. |

## 3. Actors

| Actor | Trust | Capabilities assumed |
|---|---|---|
| Guardian | Trusted for intent; can be mistaken or phished | Holds AS-3; signs approvals |
| Release operator / relayer | Untrusted for authority | Submits txs; holds a classical key and a scoped window |
| **Primary adversary (ADV-1)** | Hostile | **Holds the former admin's / deployer's / relayer's ECDSA private key; may have an open window on that account; does not hold AS-3.** Can read the chain, the mempool and all public approvals, deploy contracts, and front-run. |
| ADV-2 | Hostile | Controls the console host, or an RPC endpoint, or ships a malicious dependency |
| ADV-3 | Hostile | Insider who proposes a malicious implementation for the guardian to approve |
| ADV-4 (future) | Hostile | Cryptographically relevant quantum computer: breaks every secp256k1 key from its public key; does not break ML-DSA-87 (assumption) |
| Jurors / users | Read-only | — |

## 4. Entry points and attack surface

| EP | Entry point | Who can call |
|---|---|---|
| EP-1 | `L.executeUpgrade(implementation, data, deadline, sig)` | Anyone |
| EP-2 | `L` views (`approvalMessage`, `status`, …) | Anyone (no state change) |
| EP-3 | `PA.upgradeAndCall`, `PA.transferOwnership`, `PA.renounceOwnership` | `PA.owner()` only (= L) |
| EP-4 | `P` fallback (non-admin calls delegated to the implementation) | Anyone |
| EP-5 | Implementation functions, including initialisers, called directly on the implementation address | Anyone |
| EP-6 | Window open/close (Native lane) | Account holder with hybrid signature |
| EP-7 | Console (browser) and CLI inputs | Users, ADV-2 |
| EP-8 | Deployment sequence (pre-migration window) | Deployer |
| EP-9 | x/pqc key registration/rotation for `G` | `G` (per platform rules; A-03) |

## 5. Attack tree for ADV-1 (goal: change `implSlot(P)` to an attacker implementation)

```
GOAL: attacker-controlled implementation installed at P
├── 1. Use the classical admin key directly
│   ├── 1a PA.upgradeAndCall from the old admin EOA ......... blocked: PA.owner()==L (T-01, INV-02)
│   ├── 1b P.upgradeToAndCall via fallback ................... blocked: transparent proxy routes non-admin calls to impl; impl has no upgrade fn (T-21, INV-13)
│   └── 1c Take PA ownership (transfer/renounce) ............ blocked: only L can, and L exposes no such fn (T-18, INV-10)
├── 2. Pass L's checks without the guardian key
│   ├── 2a Forged/random ML-DSA signature ................... blocked: pqcVerify false (T-02, INV-01)
│   ├── 2b Attacker's own registered key / supplied pubkey ... blocked: key read from pqcKeyStatus(G) (T-10, INV-06)
│   ├── 2c Make the precompile "succeed" (empty/malformed return, low gas) ... blocked: fail closed (T-14..16, INV-08)
│   └── 2d Make G's key unproven/other-algorithm/short ....... blocked: flag and length checks (T-11, T-12, INV-07)
├── 3. Re-use a genuine guardian signature
│   ├── 3a Replay after execution ........................... blocked: nonce (T-05, INV-03)
│   ├── 3b Swap implementation address or code .............. blocked: address + EXTCODEHASH bound (T-03, INV-05)
│   ├── 3c Swap calldata (malicious reinitialiser) .......... blocked: keccak(data) bound (T-04, INV-05)
│   ├── 3d Use on another lock / proxy / chain .............. blocked: lock, proxy, chain bound (T-07, T-08, INV-05)
│   ├── 3e Use after expiry ................................. blocked: deadline (T-06, INV-04)
│   └── 3f Re-use a signature made for another app or for a tx/PoP ... blocked: QoreSign prefix + product header (T-20, INV-12)
├── 4. Change who the guardian is
│   ├── 4a Change L.guardian ................................ blocked: immutable (T-13, INV-09)
│   ├── 4b Rotate G's registered PQ key with a classical key only ... blocked by platform rule (rotation needs the old PQ key; G0C-18 docs-level) (T-17)
│   └── 4c Register an attacker PQ key before the owner does (first registration may be classical-only) ... mitigated by deployment precondition ADR-16 (T-37, T-38)
├── 5. Trick the guardian (needs G's cooperation)
│   ├── 5a Malicious console shows benign text, requests a signature over different bytes ... mitigated: QoreX shows the full message; CLI decodes independently (T-26)
│   └── 5b Insider proposes a backdoored implementation ...... NOT prevented by authorisation; preflight + review (T-22, residual)
└── 6. Exploit the deployment gap
    └── 6a Upgrade between proxy deployment and transferOwnership ... mitigated: same-session migration, post-deploy verification (T-29)
```

## 6. Threat register (STRIDE)

| ID | STRIDE | Threat | Mitigation | Invariant | Tests |
|---|---|---|---|---|---|
| T-01 | E | Classical admin key calls `PA.upgradeAndCall` | `PA.owner() == L` after migration | INV-02, INV-10 | TC-A01, LV-03 |
| T-02 | S | Forged ML-DSA signature submitted to L | `pqcVerify` against G's key | INV-01 | TC-N01, LV-04 |
| T-03 | T | Genuine approval with a different implementation, or same address with different code | Address + `EXTCODEHASH` bound | INV-05 | TC-N03, TC-N04, LV-05 |
| T-04 | T | Genuine approval with modified init calldata | `keccak256(data)` bound | INV-05 | TC-N05, LV-06 |
| T-05 | R/T | Replay of an executed approval | Sequential nonce, incremented before the external call | INV-03 | TC-N06, LV-07 |
| T-06 | T | Use of an expired approval | `block.timestamp <= deadline` | INV-04 | TC-B01, TC-B02 |
| T-07 | T | Cross-contract replay (another lock/proxy) | Lock + proxy in the message | INV-05 | TC-N07, TC-N08 |
| T-08 | T | Cross-chain replay (mainnet 9801, other EVM chains) | EVM chain id in the text + QoreSign chain id in the prefix + constructor chain check | INV-05 | TC-N09 |
| T-09 | T/D | **Permitted submission** of a valid approval by a third party (front-running, relaying). *Not an unauthorised upgrade.* | Only executes the guardian's own signed action with the signed values; the result is identical. Residual: the submitter chooses the timing within the deadline and, with several approvals for one nonce, which one runs → one approval at a time, short deadline | — | TC-P02, TC-P05, TC-N12 |
| T-10 | S | Signer substitution: attacker supplies their own pubkey or uses their own registered key | No pubkey parameter; key read from `pqcKeyStatus(G)` | INV-06 | TC-N02 |
| T-11 | S | Incorrect key binding: registered but unproven key (registered without PoP) | Require `possessionProven` | INV-07 | TC-K02 |
| T-12 | S | Wrong algorithm id or key length | `algorithmId == 1`, length 2592 | INV-07 | TC-K03, TC-K04 |
| T-13 | E | Guardian replacement / role escalation | Immutable bindings, no roles | INV-09 | TC-S01 |
| T-14 | S/D | Precompile inactive → empty return treated as success | Explicit length checks | INV-08 | TC-F01 |
| T-15 | S | Malformed, non-canonical or oversized return data | One shared bounded, canonical-only decoder (a plain `abi.decode` accepts trailing bytes, odd offsets and dirty padding, E-17); 0/1 boolean only | INV-08 | TC-F02, TC-F03, TC-F10…F14 |
| T-16 | D | Gas griefing: insufficient gas makes the staticcall fail | `ok == false` → revert | INV-08 | TC-F04 |
| T-17 | E | Guardian's registered key rotated or recovered by someone holding only a classical key or the recovery code | **Verified at documentation level (G0C-18):** `MsgRotatePQCKey` is dual-signed and hybrid-signed with the old key, root-key-only, not delegable, not via authz; hybrid signatures are required with no classical fallback (live params). Treat the recovery code and the mnemonic as AS-3. Residual: semantics of the `qorechain:pqc:recovery:v1` domain unverified | INV-06 | G0C-18 (docs); optional live rotation-refusal test |
| T-37 | E | **Registration hijack:** the guardian account's classical key leaks *before* its PQ key is registered; the attacker (first registration may be classical-only) registers their own PQ key with a valid proof of possession and becomes the guardian | Deployment precondition ADR-16: guardian registered by its owner first; D0 checks `(true,1,2592,true)`; attestation in `deployments.json`; **pin `keccak256(pubkey)` in the lock (adopted 2026-11-26, T-39): a hijack after deployment fails; a hijack before the pin is taken is prevented by the guardian-computed fingerprint (INV-19e)** | INV-06, INV-07, INV-19 | DEPLOYMENT D0; owner attestation; TC-G02, TC-G05 |
| T-38 | E | **Shared-secret guardian key:** the guardian's PQ key is derived from the same mnemonic as its classical key, so a mnemonic leak compromises both and "classical-key-only attack" no longer applies | Guardian PQ key generated independently (independent PQC secret or recovery code); not the deployer account (D-09); QoreX social-recovery guardians treated as holders of AS-3 | — | DEPLOYMENT D0 checklist |
| T-18 | E | ProxyAdmin ownership transfer/renounce through L | L has no such function | INV-10 | TC-S02 (selector inventory) |
| T-19 | E | Arbitrary-call or delegatecall gadget in L | None exists; non-payable | INV-10 | TC-S02 |
| T-20 | S | Cross-protocol signature reuse (Conclave vote, PoP, tx sign-bytes) | QoreSign prefix + product header + action | INV-12 | TC-E02 |
| T-21 | E | Implementation contains its own upgrade path (UUPS, raw sstore to ERC-1967 slots) and bypasses PA | Demo impls have none; preflight warns; the guarantee is **scoped** to compatible implementations (ADR-17, T-40) | INV-13 | TC-I01, PF-01 |
| T-22 | E | Guardian approves a malicious implementation (insider, review failure) | **Residual.** Preflight, readable approval, codehash display | INV-13 | PF-01…04 |
| T-23 | E | Implementation initialiser called directly | `_disableInitializers()` | INV-14 | TC-I02, TC-I08 |
| T-24 | E | Re-initialisation of the proxy | OZ `initializer`/`reinitializer`; reinitialisers admin-only (ADR-18); calldata bound | INV-14 | TC-I03, TC-I06, TC-I10 |
| T-25 | T | Storage layout corruption on upgrade | Append-only layout; layout diff | INV-15 | TC-I04 |
| T-26 | S/T | Compromised console shows benign text but asks for a signature over other bytes; fake success | QoreX displays the full message; CLI decodes independently; UI requires a receipt and post-state | INV-17 | E2E-03 |
| T-27 | I | Secret leakage (keys in repo, logs, bundle, agent output) | `.gitignore`, deny rules, secret scan, key files outside the repo | INV-16 | CI job `secrets` (gitleaks) |
| T-28 | R | Fabricated or unverifiable evidence | Evidence files with tx hash, block, RPC, commit; agents forbidden to invent | INV-18 | Review gate |
| T-29 | E | Deployment-gap upgrade before `transferOwnership` | Migrate in the same session; arming checks before, `PA.owner()==L` and the admin slot after (ARM-10) | INV-20 | DEPLOYMENT D5, TC-D01, TC-D05 |
| T-30 | D | Guardian key lost → upgrades impossible | Accepted on testnet; multi-guardian post-MVP | — | — |
| T-31 | D | Malicious RPC returns false data to console/CLI | Show raw data; recommend a second RPC; the chain enforces regardless | INV-17 | — |
| T-32 | T | Dependency compromise (npm/forge libs) | Pinned versions, lockfiles, `npm audit`, minimal deps | — | CI job `deps` |
| T-33 | D | Window exhausted or closed at a critical moment | Scripts read the window first; small budgets opened just in time | — | LV-08 |
| T-34 | I | Approval text leaks planned upgrade details before execution | Accepted (transparency); a short deadline reduces exposure | — | — |
| T-35 | T | Reentrancy from the new implementation's initialiser into L | Nonce already consumed; `nonReentrant` | INV-03 | TC-R01 |
| T-36 | D | Deployment misconfiguration (lock bound to the wrong proxy/admin pair) | ARM-1…ARM-9 before the irreversible transfer (ADR-19); `status()` shows the lock's own view only | INV-20 | DEPLOYMENT D3–D5, D7; TC-D02 |
| T-39 | D/E | **Pinned guardian key vs registry changes.** After deployment the registry is changed (rotation, hijack attempt, platform change). Attack: hijack gains nothing (`GuardianKeyMismatch`). Cost: a legitimate rotation, key loss or a mis-pin makes the lock permanently inert and `PA` stranded | Pin `K` (INV-06, INV-19e); never rotate a live guardian; exit path FR-15 is D-12 | INV-06, INV-09, INV-19 | TC-G01…G06 |
| T-40 | E | **Alternate upgrade path in an implementation** (CI-1…CI-7 violated) bypasses `PA`; or the *currently installed* implementation already has one | Guarantee scoped (INV-01a/b); preflight; ARM-5b scans the current implementation; guardian review (T-22) | INV-01, INV-13 | TC-X01, PF-01…PF-06 |
| T-41 | E | **Open reinitialiser:** after an upgrade whose data omitted `initializeV2`, or before it runs, anyone initialises V2 state (owner, parameters) | `onlyProxyAdmin` + `reinitializer`; fail-closed V2 state functions (ADR-18) | INV-14 | TC-I05…I10, LV-10 |
| T-42 | D/E | **Mis-armed lock:** irreversible `transferOwnership` to a lock bound to a wrong proxy, key hash, implementation or uninitialised state | Arming checks, lock address from the deployment record, rehearsal ARM-9 and the K2 pre-transfer gates, including creation provenance (ADR-19, ARCHITECTURE §5.3; implemented, local tests only) | INV-20 | TC-D01…D05 |
| T-45 | D | **Single operator for every diana fact** (RPC, REST, explorer): a lying or compromised operator could falsify demonstration evidence (identity, nonce, window, receipts, code) | Disposable stack only (ADR-22), no value, local verification of own transactions; the real transfer stays blocked without independent sources | INV-20 | disclosure; demo-sender tests |
| T-43 | S | **Lenient decoder accepts a non-canonical precompile return** (trailing bytes, odd offset, dirty padding), or copies unbounded data | Canonical-only bounded decoder, round-trip fuzz (ADR-08) | INV-08 | TC-F10…F15 |
| T-44 | R/I | **Mislabelled claims:** a permitted submission shown as an attack or a bypass; the guarantee stated without its compatibility scope; refusals labelled without evidence | Terminology rule (ADR-04, INVARIANTS Terms); scoped wording; honesty tests | INV-17 | FE-03, review gate |

## 7. Assumptions

| ID | Assumption | Status |
|---|---|---|
| CA-1 | ML-DSA-87 (FIPS 204) is unforgeable for classical and quantum adversaries | Accepted cryptographic assumption |
| CA-2 | QoreChain `pqcVerify` is a correct ML-DSA-87 verifier with ctx = "" | Platform trust; live-tested in G0C-02…05 |
| CA-3 | `pqcKeyStatus` reflects the x/pqc registry, and PoP was verified by the chain | Platform trust; G0C-06/07/10 |
| NA-1 | Public RPC endpoints may lie or go down | Handled: the chain enforces; the UI shows raw data |
| OA-1 | The guardian reviews the approval text before signing | Operational; UX supports it |
| OA-2 | Key rotation requires the current PQ key (A-03) | **Unverified** → G0C-18 |
| OA-3 | The demo's "leaked classical key" is simulated by the team using its own testnet key | Disclosed in the demo |

## 8. What QorSentinel protects, and what it does not

**Protects.** Upgrade authority over one OZ transparent proxy from anyone lacking the guardian's ML-DSA-87 key. That includes holders of every classical key in the system, today's thieves and a future quantum adversary against ECDSA. Approvals are exact, single-use, expiring and domain-separated. **Scope (applies to every sentence above):** through the `ProxyAdmin` path always (INV-01a); for the implementation slot itself only while every installed implementation meets the compatibility condition (INV-01b, CI-1…CI-7); and only for a lock that was armed after the arming checks passed (INV-20, ARCHITECTURE §5.3). Before arming, the deployer's classical key can upgrade.

**Does not protect.**
- Against a malicious or buggy implementation that the guardian approves.
- Other privileged functions inside the implementation (for example an `owner`-gated `mint` or `pause` guarded by ECDSA). Those need their own PQ protection, which is out of scope.
- Against guardian key theft from the device, or loss of the key (availability).
- Against platform failures (precompile bugs, registry rules).
- On mainnet today: the precompiles are inactive, so the lock is inert.
- Classical-only components such as TLS to RPC, the browser and the EVM transaction signature itself. QorSentinel protects against classical-key compromise of upgrade authority; it does not make every component post-quantum.

## 9. Mandatory security review gates

| Gate | When | Reviewer | Pass condition |
|---|---|---|---|
| SG-1 | End of milestone E (before contract code) | Owner + ChatGPT (independent reasoning) | Threat model and invariants approved; open questions resolved or accepted |
| SG-2 | End of milestone K (contracts + tests) | **Codex independent review** (security prompt in `.agents/skills/security-review`) | No unresolved Critical/High; every finding has a test or a written rationale |
| SG-3 | Milestone P (QCAI Stage 1 → remediation → Stage 2) | QCAI + Codex | As SG-2; `docs/AUDIT.md` complete |
| SG-4 | Before deployment of the final contracts (milestone R) | Owner | Deployed bytecode == reviewed commit; configuration verified |
| SG-5 | Before submission (milestone T) | Owner + Codex | Claims in README/video match the evidence |

Severity policy: see [ENGINEERING_STANDARDS.md](ENGINEERING_STANDARDS.md) §9.
