# System Architecture — QorSentinel / UpgradeLock

Status: **PROPOSED**, revised 2026-11-26 for review findings QS-F01…QS-F07 (changes marked *[QS-Fxx]*). Decisions are recorded in [DECISIONS.md](DECISIONS.md). Anything marked ⚠ depends on a gate that has **not yet run** (after Phase 0C only G0C-15 QCAI and G0C-17 QoreX signing, plus the milestone-G assumptions A-06/A-07) and stays provisional until it passes. Terms (authorisation, submission, unauthorised upgrade) are defined once in [INVARIANTS.md](INVARIANTS.md). The architecture is sized for one AI-assisted developer, about four build days, and about 3.7 GB of WSL RAM.

## 1. Architectural principles

1. **The chain enforces; nothing else does.** The frontend, CLI and preflight are conveniences. Every security property must hold if they are malicious.
2. **Reuse audited parts.** OZ v5 `TransparentUpgradeableProxy` and `ProxyAdmin` are used unmodified. No custom proxy and no custom cryptography.
3. **One authority, one path.** Exactly one code path can change the implementation, and it requires a valid ML-DSA-87 approval.
4. **Bind everything that defines the action.** Approvals are exact, single-use, expiring, and domain-separated.
5. **Fail closed.** Unknown is treated as invalid.
6. **Smallest surface.** The lock is non-upgradeable, has no owner role, no setters in the MVP and no `delegatecall`.

## 2. System context

```mermaid
flowchart LR
  G["Guardian<br/>(QoreChain account with<br/>registered + proven ML-DSA-87 key)"]
  O["Release operator / relayer<br/>(any EVM account with a<br/>scoped EVM window)"]
  A["Attacker<br/>(holds the former admin ECDSA key)"]
  J["Juror / user<br/>(read-only)"]
  subgraph QC["QoreChain diana testnet (EVM chain 9800)"]
    L["UpgradeLock"]
    PA["OZ ProxyAdmin<br/>(owner = UpgradeLock)"]
    P["OZ TransparentUpgradeableProxy"]
    I["Implementation V1 / V2"]
    PV["pqcVerify 0x…0a01"]
    PK["pqcKeyStatus 0x…0a02"]
    W["EVM window module<br/>(Native lane)"]
  end
  UI["QorSentinel console<br/>(static web app)"]
  CLI["QorSentinel CLI<br/>(approve / window / demo / preflight)"]
  G -- "ML-DSA-87 signature<br/>(QoreX signArbitrary or CLI)" --> UI
  G -- "offline signing" --> CLI
  O -- "executeUpgrade tx" --> L
  A -- "direct upgrade / forged tx" --> PA
  A -- "forged or modified approval" --> L
  J -- "eth_call reads & simulations" --> UI
  UI -- "JSON-RPC" --> QC
  CLI -- "JSON-RPC / REST" --> QC
  L --> PK
  L --> PV
  L -- "upgradeAndCall" --> PA
  PA -- "upgradeToAndCall" --> P
  P -- "delegatecall" --> I
  W -. "admits EVM txs of the account" .- O
```

## 3. Components and responsibilities

| Component | Required? | Responsibility | Trust |
|---|---|---|---|
| **UpgradeLock** (`src/UpgradeLock.sol`) | Required | Sole owner of `ProxyAdmin`. Rebuilds the canonical approval bytes, reads the guardian key from `pqcKeyStatus` and requires it to match the pinned `guardianKeyHash` *[QS-F01]*, verifies with `pqcVerify`, consumes the nonce, then calls `upgradeAndCall`. | Trusted (the security core) |
| **PqcPrecompiles** library (`src/libraries/PqcPrecompiles.sol`) | Required | The **single** bounded-copy `staticcall` and strict canonical decoder used by both `executeUpgrade` and `status()` *[QS-F05]* (§5.2). | Trusted |
| **ApprovalMessage** library (`src/libraries/ApprovalMessage.sol`) | Required | Deterministic canonical text encoder for v1 approvals (§6). | Trusted |
| OZ `ProxyAdmin` (v5.x) | Required | Owner-gated `upgradeAndCall`. Ownership is transferred to the lock once. | Trusted (audited dependency) |
| OZ `TransparentUpgradeableProxy` (v5.x) | Required | Holds protocol state. Its admin is immutable and is the `ProxyAdmin`. | Trusted (audited dependency) |
| `DemoVaultV1` / `DemoVaultV2` / `MaliciousV2` | Required for the demo | A small, understandable protected contract plus an attack payload. | Untrusted (by design) |
| QoreChain precompiles 0xa01 / 0xa02 | Required | ML-DSA-87 verification and key registry. | Trusted platform dependency (assumption) |
| EVM window module | Required (category requirement) | Bounds what an ECDSA-only EVM account can do; scoped to the lock for the submitter. | Trusted platform dependency |
| CLI (`tools/`, TypeScript) | Required | Builds and inspects approvals, signs offline, opens/reads/closes windows, runs demo scenarios, writes evidence. | Untrusted for security, trusted for evidence capture |
| Console (`app/`, Vite + React + viem) | Required: **one static page** with three sections, Overview, Attack lab and Evidence (ADR-20). Optional (Could): browser signing and submission | Explains and visualises; simulates with `eth_call`. Browser signing via QoreX is an optional add-on; the CLI is the canonical signer. | **Untrusted** |
| Preflight (`tools/preflight`) | Should | Advisory bytecode and storage-layout hazard checks before approval. | Untrusted (advisory) |
| Backend, database, indexer | **Unnecessary** | — | — |

## 4. Trust boundaries

```mermaid
flowchart TB
  subgraph TB1["TB-1 Guardian device (highest trust)"]
    K["ML-DSA-87 secret key<br/>(QoreX vault or key file outside repo)"]
  end
  subgraph TB2["TB-2 Untrusted client zone"]
    UI2["Console in browser"]
    CLI2["CLI on dev machine"]
    RPC["Public RPC endpoints"]
  end
  subgraph TB3["TB-3 On-chain enforcement (diana)"]
    L2["UpgradeLock"] --> PA2["ProxyAdmin"] --> P2["Proxy"]
    L2 --> PC["PQC precompiles"]
  end
  subgraph TB4["TB-4 Platform"]
    WIN["EVM window / Native lane"]
    REG["PQC key registry (x/pqc)"]
  end
  K -- "signature only (never the key)" --> TB2
  TB2 -- "tx / eth_call (attacker-controllable)" --> TB3
  PC -- "reads" --> REG
  WIN -- "gates EVM txs" --> TB3
```

Rules derived from these boundaries:

- Nothing crossing TB-2 → TB-3 is trusted: implementation address, calldata, deadline and signature all come from an untrusted caller. The lock derives the code hash, nonce, chain and key itself.
- The public key never crosses TB-2 as an input; the lock reads it in TB-3/TB-4.
- RPC responses shown in the console are untrusted. The console shows what the chain returned, never a computed "safe" verdict on its own.

## 5. Contract interface (proposed)

```solidity
// SPDX-License-Identifier: <D-03>
pragma solidity 0.8.28;

interface IUpgradeLock {
    // --- events ---
    event UpgradeExecuted(
        uint256 indexed nonce,
        address indexed implementation,
        bytes32 codehash,
        bytes32 dataHash,
        address indexed submitter
    );
    // (cancel / guardian rotation events deferred by D-05; not in the MVP interface)

    // --- errors (all fail-closed paths) ---
    error WrongChain(uint256 expected, uint256 actual);
    error ZeroAddress();
    error ApprovalExpired(uint256 deadline, uint256 nowTs);
    error NotAContract(address implementation);
    error BadSignatureLength(uint256 length);
    error PrecompileUnavailable(address precompile);
    error MalformedPrecompileResponse(address precompile);
    error GuardianKeyNotRegistered();
    error GuardianKeyWrongAlgorithm(uint8 algorithmId);
    error GuardianKeyNotProven();
    error GuardianKeyWrongLength(uint256 length);
    error GuardianKeyMismatch(bytes32 pinned, bytes32 actual);   // [QS-F01]
    error InvalidPqcSignature();
    error AdminNotOwnedByLock();
    error ZeroGuardianKeyHash();   // constructor: zero pin (added at H1)
    error ProxyIsProxyAdmin();     // constructor: proxy == proxyAdmin (added at H1)
    // constructor(guardian, guardianKeyHash, proxy, proxyAdmin, expectedChainId):
    // reverts on zero address (ZeroAddress) or hash (ZeroGuardianKeyHash), chainid != expectedChainId (WrongChain),
    // proxy/proxyAdmin without code (NotAContract), proxyAdmin == proxy (ProxyIsProxyAdmin), and (if A-06 holds)
    // when pqcKeyStatus(guardian) does not match the pin (GuardianKeyMismatch).
    // H1 note: NotAContract's parameter is named `account` (selector unchanged) because constructor bindings use it too.

    // --- immutable bindings ---
    function guardian() external view returns (address);   // immutable in the MVP (D-05)
    function guardianKeyHash() external view returns (bytes32);   // keccak256(2592-byte pubkey), immutable [QS-F01]
    function proxy() external view returns (address);
    function proxyAdmin() external view returns (address);
    function expectedChainId() external view returns (uint256);
    function nonce() external view returns (uint256);

    // --- approval construction (single source of truth for signers) ---
    function approvalData(address implementation, bytes calldata data, uint256 nonce_, uint256 deadline)
        external view returns (bytes memory);   // the human-readable `data` part
    function approvalMessage(address implementation, bytes calldata data, uint256 nonce_, uint256 deadline)
        external view returns (bytes memory);   // full signed bytes incl. QoreSign prefix

    // --- the only upgrade path ---
    function executeUpgrade(address implementation, bytes calldata data, uint256 deadline, bytes calldata mldsaSignature)
        external;   // non-payable

    // --- diagnostics for the console (no security decision depends on it) ---
    // Must never revert. It uses the SAME PqcPrecompiles routine as executeUpgrade [QS-F05]:
    // an inactive, failed, over-bound or non-canonical response is reported as precompileLive=false
    // (never as a partial decode), and the key fields are then zero.
    function status() external view returns (
        bool adminOwnedByLock, bool precompileLive, bool keyRegistered, uint8 algorithmId,
        bool keyProven, uint256 keyLength, bool keyMatchesPin, uint256 currentNonce
    );
}
```

`status()` shows the lock's *own* view only. It cannot show that `proxyAdmin` is the proxy's real admin (a contract cannot read another contract's storage); that is the job of the arming checks (§5.3).

`executeUpgrade` check order (checks → effects → interactions):

1. `block.chainid == expectedChainId`, otherwise `WrongChain`.
2. `block.timestamp <= deadline`, otherwise `ApprovalExpired`.
3. `implementation.code.length > 0`, otherwise `NotAContract`; `codehash = implementation.codehash`.
4. `mldsaSignature.length == 4627`, otherwise `BadSignatureLength`.
5. `(registered, alg, pubkey, proven) = PqcPrecompiles.keyStatus(guardian)` with strict canonical decoding (§5.2); require `registered`, `alg == 1`, `proven`, `pubkey.length == 2592`, **then `keccak256(pubkey) == guardianKeyHash`, otherwise `GuardianKeyMismatch`** *[QS-F01]*.
6. `msg = ApprovalMessage.upgrade(chainid, this, proxy, implementation, codehash, keccak256(data), nonce, deadline)` with the QoreSign prefix.
7. `PqcPrecompiles.verify(pubkey, mldsaSignature, msg) == true` with strict canonical decoding, otherwise `InvalidPqcSignature`.
8. **Effects:** `nonce = nonce + 1`; emit `UpgradeExecuted`.
9. **Interaction:** `ProxyAdmin(proxyAdmin).upgradeAndCall(ITransparentUpgradeableProxy(proxy), implementation, data)` with `value = 0`. A revert bubbles up and undoes the nonce increment, which is acceptable: the approval simply stays unused.
10. `nonReentrant` guard (classic `ReentrancyGuard`; the transient variant only after A-04/G0C-19 confirms `TSTORE`; A-04 is confirmed, the choice stays with milestone H).

**As implemented at H4 (`contracts/src/UpgradeLock.sol`, 133 nSLOC):**
- The steps run in the order above.
- After step 4 there is a cheap `ProxyAdmin.owner() == this` pre-check (`AdminNotOwnedByLock`) before any precompile call. It is a STATICCALL to the bound OZ ProxyAdmin; nothing is consumed on failure, and the approval stays usable after arming.
- The constructor performs the INV-19 a/e check on chain: it calls `requireGuardianKey(guardian)` and requires the key hash to equal the pin. This depends on A-06 (a precompile call inside a mined deployment). **The check is kept (owner instruction, 2026-11-27).** A-06 is first exercised by the rehearsal twin's deployment (D4r): if that deployment fails, stop and ask the owner; removing the constructor check is not an approved fallback.
- `status().precompileLive` is true only if `pqcKeyStatus` decodes **and** `pqcVerify` returns a canonical `false` for an all-zero signature. A verifier that accepts it is reported as not live.
- Measured local gas: about 357k execution and about 453k total transaction (NFR-05).

`executeUpgrade` has no caller restriction (ADR-04): `msg.sender` is recorded in the event only. Whether the caller is the guardian, the deployer, a relayer or a stranger changes nothing about the verdict (terms: INVARIANTS.md).

### 5.1 Scope of the guarantee *[QS-F02]*

The lock guarantees the **path**: via `ProxyAdmin`, only the approved `(implementation, EXTCODEHASH, calldata)` can be installed. It guarantees the **slot** (no other change of the implementation) only while every installed implementation meets the compatibility condition CI-1…CI-7 (INVARIANTS.md). Consequences, all documented in README/SECURITY and the console's "How it works":

- The guardian's approval doubles as the compatibility attestation; the advisory preflight (FR-26) helps but is not a boundary.
- The **currently installed** implementation is checked before arming (ARM-5b), because after `transferOwnership` the lock cannot fix it.
- OZ v5 specifics relied on (read from the v5.6.1 source, E-16): the proxy's `_admin` is an immutable `ProxyAdmin` created in the proxy's constructor; calls from that admin reach only `upgradeToAndCall`; any other sender is delegated to the implementation, including a non-admin call to `upgradeToAndCall`; `ProxyAdmin` is single-step `Ownable` (transfer and renounce take effect immediately).

### 5.2 Strict bounded precompile decoding *[QS-F05]*

One internal routine `PqcPrecompiles._callBounded(target, input, maxOut)` performs the `staticcall` in assembly with a fixed output buffer (`maxOut` = 32 for `pqcVerify`, 4096 for `pqcKeyStatus`). It returns a status: `OK`, `UNAVAILABLE` (call failed or empty return, including an inactive precompile and out-of-gas) or `MALFORMED` (return longer than `maxOut`, or any rule below violated). `executeUpgrade` maps `UNAVAILABLE`/`MALFORMED` to the custom errors; `status()` maps them to `precompileLive = false`.

| Response | Accepted only if |
|---|---|
| `pqcVerify` | `returndatasize == 32` and the word is exactly 0 or 1. Authorises only on 1. |
| `pqcKeyStatus` | `returndatasize ≥ 160` and a multiple of 32; word0 ∈ {0,1}; word1 ≤ 255; word2 == `0x80`; word3 ∈ {0,1}; `L = word at 0x80` ≤ 4096; `returndatasize == 0xa0 + ceil32(L)`; the padding after the `L` key bytes is all zero. |

Implemented at H2 (`contracts/src/libraries/PqcPrecompiles.sol`): `Status {OK, UNAVAILABLE, MALFORMED}`; reverting `requireGuardianKey` / `requireValidSignature` for `executeUpgrade`, non-reverting `tryKeyStatus` / `tryVerify` for `status()`, all over the same decoders. Because the whole return is bounded at 4096 bytes, the effective key-length limit is `L ≤ 3936`. The length check runs before rounding, so no `L` can overflow `ceil32`. The gas pre-check requires `gasleft() ≥ G + G/63 + 5000`, where `G = 25,000 + 8 × input length` for `pqcVerify` (S-05; ≈ 88k for a real approval, in the live 80–90k band) and `G = 2,500` for `pqcKeyStatus`. The live check TC-F15 (E-18) confirmed that the decoder accepts the real 2752-byte and 160-byte returns and a canonical `false`. Observed live shapes (E-10): 160 B (unregistered) and 2752 B (registered, key 2592). **Property:** for every accepted return, `abi.encode(registered, alg, pubkey, proven)` equals the raw bytes (fuzz test TC-F13). The decoder must **not** be a plain `abi.decode`: a local experiment (E-17) showed Solidity 0.8.28 `abi.decode` rejects bool 2, `uint8` 256 and truncation but **accepts trailing bytes, a non-canonical offset and non-zero padding**. Assembly here is required by the bounded copy and is covered by the fuzz and mutation tests (ENGINEERING_STANDARDS: documented exception). Gas: callers must not forward a fixed stipend; a minimum-gas pre-check (`gasleft()`, calibrated at H2 from ≈ 90k for `pqcVerify`) is proposed so low gas is reported as `PrecompileUnavailable` early.

### 5.3 Arming checks *[QS-F04]*

`PA.transferOwnership(L)` cannot be undone (OZ `Ownable`, single step), and a lock bound to the wrong proxy, the wrong key hash or an uninitialised or hazardous implementation is permanently useless. Facts the lock cannot read on chain (the proxy's admin slot, the implementation slot, the initialisation state) are therefore verified off-chain by the deployment script, **before** the transfer, in one recorded run (block numbers recorded). Any failure aborts. The same script re-runs the read-only subset after the transfer.

| ID | Check | Source |
|---|---|---|
| ARM-1 | `eth_chainId == 9800` and `L.expectedChainId() == 9800` | RPC |
| ARM-2 | `L.guardian()`, `guardianKeyHash()`, `proxy()`, `proxyAdmin()` equal the **intended** values from the deployment plan, not merely self-consistent | RPC vs plan |
| ARM-3 | Runtime code of `L` equals the local build (immutables masked) | `eth_getCode` |
| ARM-4 | ERC-1967 **admin slot of `P` == `proxyAdmin`**, and **`P`'s immutable admin == `proxyAdmin`** (read from `P`'s code at the pinned build's single immutable position; OZ v5 obeys the immutable, which an earlier implementation could leave different from the slot: SG2R R-M04-A); `PA` and `P` runtime code match the pinned OZ build; `PA.owner()` == the expected deployer **before** the transfer; `PA.UPGRADE_INTERFACE_VERSION() == "5.0.0"` | `eth_getStorageAt`, calls |
| ARM-5 | ERC-1967 **implementation slot of `P`** == the expected implementation; its code hash equals the local build; `version()` through the proxy == the expected value. **ARM-5b:** the implementation passes the preflight hazard scan (CI-1…CI-4) | slot, `eth_getCode`, call |
| ARM-6 | **Initialisation state:** the proxy's `Initializable` slot (`0xf0c57e16840df040f15088dc2f81fe391c3923bec73e23a9662efc9c229c6a00`, ERC-7201) shows `_initialized == 1`, `_initializing == false`; the implementation's own slot shows `_initialized == 2^64−1`; the business owner/state values equal the plan | `eth_getStorageAt` |
| ARM-7 | `pqcKeyStatus(G) == (true,1,2592 B,true)` and `keccak256(pubkey) == K` == the fingerprint file supplied by the guardian (INV-19e); `G` ≠ deployer | `eth_call` |
| ARM-8 | `L.status()`: `precompileLive`, `keyRegistered`, `keyProven`, `keyMatchesPin` all true, algorithm 1, key length 2592; `adminOwnedByLock == false` (expected before the transfer) | `eth_call` |
| ARM-8b | **Unarmed state:** `eth_call L.executeUpgrade(currentImpl, 0x, far deadline, 4627 junk bytes)` from the deployer reverts with exactly `AdminNotOwnedByLock()` (the 4-byte selector and nothing else; SG2R R-M04-C). Proves `L` is not armed and stops at its owner pre-check. It does **not** prove the signature path (that is ARM-9) | `eth_call` against the deployed lock |
| ARM-9 | **Rehearsal twin (SG2-M04).** A second lock `R` with the same build, guardian, key pin and chain, bound to a **throwaway** proxy `P_t` and ProxyAdmin `PA_t` (never the real ones), deployed in the same session (D4r). `PA_t` is transferred to `R` first. For `R`: ARM-1…ARM-7 and ARM-8 in the armed state; then `eth_call R.executeUpgrade(…, 4627 junk bytes)` reverts with exactly `InvalidPqcSignature()` (selector only): the identical code, the real registered key and the live precompiles reach `pqcVerify` and refuse | `eth_call` against the twin |
| ARM-9c | **Genuine rehearsal approval:** the guardian signs a real approval **bound to `R`** (lock address in the message, INV-05) for a V1→V2 upgrade of `P_t`; it is executed in a mined transaction: `R.nonce() == 1`, `P_t` runs V2. The first contract-originated `pqcVerify` inside a mined transaction with a genuine ML-DSA-87 signature, before the real transfer. The signature is useless for `L` | mined tx + reads |
| ARM-9d | **Genuine PQ probes:** `npm run live:verify` in the same session: the 19 public FX-2 triples against the live `pqcVerify` give the SDK's verdicts | `eth_call` |
| ARM-10 | After the transfer: `PA.owner() == L`; admin, implementation and `Initializable` slots unchanged since the gate's block; `L.status()` green with `adminOwnedByLock == true`; the read block is after the gate's block | RPC |
| ARM-11 | After the transfer: `eth_call L.executeUpgrade(…, 4627 junk bytes)` reverts with exactly `InvalidPqcSignature()` (selector only): the deployed lock's **own** signature path | `eth_call` against the deployed lock |

ARM-1…ARM-9 (with 9c) for both `L` and `R` run at **one pinned block** (`armingGate`, `tools/src/arming.ts`); the transfer is allowed only if all pass **and every K2 pre-transfer gate below passes**. ARM-9d runs in the same session. ARM-10/11 run after the transfer. The single RPC endpoint is untrusted (T-31): every record lists its block for an independent cross-check, and the evidence lists the explorer links. **Local rehearsal:** `tools/test/e2e/arming.e2e.ts` runs this whole sequence on anvil with mocked precompiles in the real owner states, including every abort before the transfer (TC-D01…D03, D06); it must pass on the commit being deployed.

**Why a twin (SG2-M04).** `executeUpgrade` checks `ProxyAdmin.owner() == this` before any precompile call (kept on purpose: clear error, no precompile cost while unarmed). Before the transfer, the real lock therefore cannot reach `pqcVerify`, so the original "pre-transfer `eth_call` returns `InvalidPqcSignature`" was impossible. State-override simulation is not a substitute: diana does not dispatch the precompiles under an override (X-07).

**What the pre-transfer checks prove, and what they do not.** Proven before the transfer: `L`'s bindings equal the plan (ARM-2), its code is the reviewed build (ARM-3), the proxy's real admin is the bound ProxyAdmin and both are the pinned OZ build (ARM-4), the installed implementation and its initialisation state are as planned (ARM-5/6), the registry holds exactly the fingerprinted key (ARM-7), `L`'s diagnostics are green and it is unarmed (ARM-8/8b), and the same code with the same guardian and pin, once armed, reaches `pqcVerify` and refuses a junk approval (ARM-9), and shows `nonce() == 1` (ARM-9c; this proves that a genuine approval executed **only together with the K2 gates below**), with the live verifier agreeing with the SDK (ARM-9d). **Not proven before the transfer:** that `L` itself, armed, reaches `pqcVerify`. `L` and `R` differ only in their address and in the `proxy` / `proxyAdmin` immutables, which the signature path reads only to build the message and to check ownership. ARM-11 closes that gap, but only after the irreversible step.

**K2 pre-transfer gates (mandatory; owner, 2026-11-27; implemented in `tools/src/k2/`, tested on a local node only; never run on diana).** `armingGate` compares runtime code and reads current state. It does not check how the contracts were created, nor which operation produced `nonce() == 1`: creation code can write any storage (including `nonce`) and still return the genuine runtime code, and the gate accepts whatever implementation the `twin` plan names (SG2R R-M04-B). Therefore `transferOwnership` on the real ProxyAdmin is **not authorised** until all of the following are implemented, have negative tests, and pass:

| Gate | Requirement (every comparison against the deployment plan and the local build; any missing or mismatching item aborts) |
|---|---|
| K2-1 Creation bytecode | For `R`, `L`, the throwaway proxy `P_t`, the real proxy `P` and the V1 and V2 implementations: the creation transaction's input starts with exactly the local build's **creation** bytecode |
| K2-2 Constructor arguments | The rest of that input is exactly the ABI encoding of the planned arguments (locks: guardian, key hash, proxy, ProxyAdmin, 9800; proxies: V1, ACC-D, the planned init data) |
| K2-3 Deployment provenance | Each creation is a direct transaction (no factory) from the planned deployer, with a successful receipt whose `contractAddress` is the address used by the gate; the ProxyAdmin is the one that proxy's own creation produced |
| K2-4 Initial V1 state | Before the rehearsal upgrade, `P_t` runs V1 (`version() == "1"`, `Initializable` 1, planned owner) and `R.nonce() == 0`. Evidence: reads recorded **before** the rehearsal is submitted, plus the creation input and no earlier `Upgraded` or `UpgradeExecuted` after creation |
| K2-5 Genuine V1→V2 approval | The signed message is rebuilt from the planned fields (lock `R`, proxy `P_t`, implementation V2, its code hash, the `initializeV2(cap)` calldata, nonce 0, deadline) and the ML-DSA-87 signature verifies offline under the guardian's fingerprinted public key |
| K2-6 Receipt | The rehearsal transaction has status 1, is sent to `R`, and its calldata decodes to exactly that implementation, calldata, deadline and signature; its block is not after the gate's block |
| K2-7 Events | In that receipt: exactly one `R.UpgradeExecuted` (nonce 0, V2, code hash, data hash, submitter), `P_t.Upgraded(V2)`, `P_t.Initialized(2)` and `P_t.DepositCapSet(cap)`. No other `UpgradeExecuted` from `R` |
| K2-8 Resulting V2 state | `P_t`'s implementation slot is V2, `version() == "2"`, `Initializable` 2, `depositCap` equals the signed cap, owner and balances preserved, `R.nonce() == 1` |
| K2-9 Previously stated obligations | ARM-5b preflight bound to the exact artefact (a hand-supplied pass defeats INV-20); ARM-9d in the same session |

**How the gate enforces them (`runK2Gate`, `tools/src/k2/gate.ts`).**
- **Pinned artifacts:** the local build must equal `tools/pins/build-pins.json` (creation and runtime bytecode of the lock, proxy, ProxyAdmin, V1, V2, and the probe file). The pin file is reviewed with the commit.
- **Two sources (T-31):** every chain fact, including transactions, receipts and logs, is read from two RPC endpoints and must be identical; a missing answer or any difference aborts. The pinned block is the lower head, and heads more than 10 blocks apart abort. Refused as not independent: the same URL, and two remote endpoints under one registrable domain (K2-R1). **That rule is necessary, not sufficient:** two domains can lead to one backend; real independence is the operator's attestation, and two endpoints of one operator are never independent.
- **Provenance (K2-1…K2-3), beyond the table:** each created address must equal `CREATE(sender, nonce)`; the ProxyAdmin must equal `CREATE(proxy, 1)`, be set by that creation's single `AdminChanged` and be born owned by the deployer.
- **History (K2-4), beyond the table:** the **real** proxy's only `Upgraded` event and only `AdminChanged` must be its creation's, so an upgrade-and-revert by the classical key before the transfer is detected; the real lock has executed nothing.
- **Integrity of what is read (K2-R3, R8, R12, R13, R14):** every transaction is rebuilt from its fields and must hash to its hash and recover its sender; transactions and receipts must carry the canonical block's hash; the gate block's hash is re-checked at the end and before the transfer; the V1 snapshot is re-read at its own block; a run recorded as live must find a pinned diana block hash. Receipts, logs, state and call results are **not** authenticated (they rest on the two sources).
- **Preflight (ARM-5b, K2-9):** run by the gate on the code read from chain, which must be the pinned code; a hand-supplied "passed" is not accepted. It covers CI-1, CI-3, CI-4, contract creation and a CI-2 constant heuristic; **not** CI-5, CI-6 or CI-7, nor runtime-computed or caller-chosen storage keys and call targets (known false negatives are pinned by tests, K2-R15). The assurance for V1 and V2 is their pinned, reviewed bytecode, not the preflight.
- **Live probes (ARM-9d):** run by the gate at the pinned block over the 19 public triples, with the argument-order control.
- **Freshness (K2-F):** head time within 120 s of the local clock; deployment at most 4 h old; rehearsal at most 2 h old; a result is usable for 300 s, in the process that produced it.
- **No sending:** `prepareTransfer` re-checks freshness, the real lock (ARM-1…ARM-8b) and the real proxy's history at a new head, and returns the **unsigned** `transferOwnership` call. Sending it (D5) is the owner's separate act. The call carries `chainId`, `gateBlockHash` and `notAfter` (gate time + 300 s); the sender must enforce them (DEPLOYMENT §3c).

The V1 snapshot of K2-4 is recorded by the orchestrator **and re-read from both sources at its block** (K2-R8); this needs historical state on both sources (worked 100,000 blocks back on 2026-11-27). After the transfer, ARM-10/11 and the first genuine approval on the real lock are recorded. Review: [adversarial self-review](reviews/2026-11-27-K2-adversarial.md).

**Residual risks of the irreversible transfer** (accepted only by the owner, before D5):
- **ARM-11 or the first real upgrade fails after the transfer** for a reason the twin could not show (an `L`-specific deployment defect not caught by ARM-2/3/4, or a platform change between the gate and D5). Then `P` can never be upgraded again: the lock has no exit (FR-15, D-12). For the demo, redeploy a new stack and mark the old one inert in the evidence; for a real protocol this is a permanent loss of upgradeability.
- **Time between the gate and D5:** a guardian key rotation, a registry change or a precompile change in that interval is not seen by the gate. D4r, D4a and D5 run in one session; both blocks are recorded.
- **One untrusted RPC** (T-31): a lying endpoint could make every read look correct. Mitigation: the explorer cross-check of the recorded blocks; no automated second source yet.
- **The twin's own transfer** of `PA_t` is irreversible too; `P_t` is throwaway and holds no value.
- **The guardian signs one extra approval** (for `R`). It is bound to `R`'s address, so it cannot authorise anything on `L`; the guardian must still read it before signing.
- **Preflight is a bytecode heuristic** (see above): a clean result is not proof of compatibility (CI-5…CI-7 are not covered). Only the K2 gate may supply its result; a hand-written one would defeat INV-20.

#### Disposable demonstration stack vs K2-gated deployment (ADR-22, owner, 2026-11-27)

| | **Disposable demonstration stack** | **K2-gated deployment** |
|---|---|---|
| Purpose | live demonstration of PQ-approved and refused upgrades on diana | protecting a proxy that matters |
| Contracts | its own throwaway `TransparentUpgradeableProxy`, `ProxyAdmin` and lock; demo vaults; no user funds | the real `P`, `PA`, `L`, plus the rehearsal twin |
| Ownership transfer | the throwaway `ProxyAdmin` to its lock, after ARM-1…ARM-8b | only after ARM-1…ARM-9 **and** K2-1…K2-9 (INV-20), through two agreeing independent sources |
| Rehearsal | none beyond the demonstration itself | the twin, exercised by a genuine approval |
| Chain facts | **single operator** (see below), never "independent" or "verified" | two independent sources |
| Claim allowed | "a lock on a demonstration stack on diana, deployed by this tool" | none today: **not performed** (no independent second source) |

A demonstration deployment is **not** a K2 rehearsal and **not** a K2-gated deployment: it has its own record schema (`qorsentinel.demo-record/v1`) that the K2 gate rejects.

**Single-operator trust assumption.** Every public diana interface (EVM RPC, consensus RPC, REST, explorer) is run by one operator behind one edge (SOURCES E-32, E-33). For the demonstration stack, every fact read before or after a transaction (network identity, nonce, window, code, receipts) is **that operator's claim**; the tools verify their own transactions' contents and hashes locally, and nothing else independently. If the operator, its edge or its node lied, the demonstration evidence could be wrong. Consequences are limited to the disposable stack and test funds. The same assumption applies to the chain itself (platform trust). The assumption is **not** extended to INV-20's real transfer, whose two-source rule is unchanged.


### 5.4 Rotation and availability limits of the pinned key *[QS-F01]*

Pinning `K` removes the registry-hijack-after-deploy class (T-37 after deployment) and makes the key the lock trusts independent of later registry changes. The price is availability, stated plainly in SECURITY.md and the console:

- Legitimate rotation of the guardian's PQ key, key loss, a registry or precompile change, or a mis-pinned `K` makes the lock inert; `PA` ownership cannot move; the proxy can never be upgraded again.
- There is no in-MVP remedy. The only mitigation is the exit path FR-15 (PQ-approved release of `PA` ownership to a new owner), which is Could; raising it is owner decision D-12. Without it: do not rotate; treat a key change as "redeploy a new protected proxy and migrate state".
- An attacker who cannot sign with the pinned key can at worst cause denial of service through the platform, never an upgrade.

## 6. Canonical approval message (v1)

Status: **PROPOSED, pending G0C-17** (byte-exact compatibility with QoreX `signArbitrary` and SDK `pqcSign`).

Signed bytes:

```
UTF-8("qorechain-msg-v1|qorechain-diana|") ‖ data
```

`data` is US-ASCII. Lines are separated by a single LF (0x0A), there is no trailing LF, there are no spaces other than the one after each colon, the fields come in a fixed order, hex is lowercase, and decimals have no leading zeros:

```
QorSentinel UpgradeLock v1
action: upgrade
evm-chain-id: 9800
lock: 0x<40 hex>
proxy: 0x<40 hex>
implementation: 0x<40 hex>
implementation-codehash: 0x<64 hex>
calldata-keccak256: 0x<64 hex>
nonce: <uint256 decimal>
deadline: <unix seconds decimal>
```

Why this encoding:

- **Domain separation, layer 1 (platform):** the QoreSign `qorechain-msg-v1|<chain>|` prefix means no signature can be valid as a transaction, PoP or recovery payload, and vice versa (S-09). The cosmos chain id `qorechain-diana` sits in the prefix.
- **Domain separation, layer 2 (product):** the `QorSentinel UpgradeLock v1` header and the `action:` field separate UpgradeLock approvals from every other app's `qorechain-msg-v1` messages (for example Conclave votes) and from our own future actions (`cancel`, `rotate-guardian`).
- **Injective:** every field has a fixed label, a fixed position and a fixed-width hex or canonical decimal form, and there is no free-text field. Two different actions can never produce the same bytes.
- **Human-readable (WYSIWYS):** QoreX shows the user the whole message before approving (S-02), so the guardian reads the actual addresses and hashes.
- **Bound to code, not just address:** `implementation-codehash` is computed on chain at execution, so a redeployed or metamorphic implementation at the same address invalidates the approval.
- **Bound to the lock and the proxy:** stops cross-contract replay. `evm-chain-id` plus the prefix stop cross-chain replay. `nonce` stops replay. `deadline` stops late use.
- Length is about 420 bytes, well inside QoreX's 1–4096-byte limit, and it starts with no reserved prefix.

Reserved future actions (same header, not in the MVP unless promoted): `action: cancel` (fields: chain, lock, nonce, deadline) and `action: rotate-guardian` (adds `new-guardian`).

Golden vectors (milestone H): `test/vectors/approval-v1.json` holds input fields → exact `data` hex → full message hex. It is checked by Foundry (contract output), Node (CLI builder) and, at G0C-17, by a QoreX-produced signature.

**Implemented at H3 (2026-11-26):**
- `contracts/src/libraries/ApprovalMessage.sol` (struct `Upgrade`, `upgradeData`, `upgradeMessage`, constants `QORESIGN_PREFIX`, `UPGRADE_HEADER`; OZ `Strings` for lowercase fixed-width hex and canonical decimals).
- `tools/src/approval-message.ts`, written independently, with strict input validation.
- Vectors generated deterministically by `tools/scripts/gen-approval-vectors.ts` into `contracts/test/vectors/approval-v1.json` (7 edge cases) and `approval-v1-random.json` (200 seeded).

Results: a typical message is 461 bytes, and the maximum possible `data` (all values at their maximum) is well under QoreX's 4,096-byte limit. Build gas is about 74k (measured).

## 7. Sequence diagrams

### 7.1 Deployment and migration (existing-protocol path)

```mermaid
sequenceDiagram
  autonumber
  actor D as Deployer (classical key, unscoped short window)
  participant P as TransparentUpgradeableProxy
  participant PA as ProxyAdmin
  participant L as UpgradeLock
  D->>D: open short window (no allowed_targets; creation needed)
  D->>P: deploy impl V1, V2, MaliciousV2; deploy proxy(V1, initialOwner=D, initData)
  P-->>PA: constructor creates ProxyAdmin(owner=D)
  D->>L: deploy UpgradeLock(guardian, guardianKeyHash, proxy, proxyAdmin, 9800)
  D->>D: D4r: deploy throwaway proxy P_t and twin R (same build, guardian, pin); arm R; guardian approval executed on R
  D->>D: ARM-1…ARM-9 for L and R at one block, then K2-1…K2-9 (§5.3); abort on any failure
  D->>PA: transferOwnership(L) (irreversible)
  Note over D,PA: From here the classical key has no upgrade power
  D->>D: ARM-10/11: PA.owner()==L, slots unchanged, L.status() green, junk approval refused by pqcVerify
  D->>D: close window
```

The deployer briefly holds upgrade power between proxy deployment and `transferOwnership`. That gap is the real migration path for existing protocols; it is documented and verified after deployment (DEPLOYMENT.md).

### 7.2 Legitimate PQ-authorised upgrade

```mermaid
sequenceDiagram
  autonumber
  actor G as Guardian (QoreX / CLI)
  actor R as Relayer (scoped window: allowed_targets=[L])
  participant L as UpgradeLock
  participant K as pqcKeyStatus 0xa02
  participant V as pqcVerify 0xa01
  participant PA as ProxyAdmin
  participant P as Proxy
  G->>L: eth_call approvalMessage(V2, data, nonce, deadline)
  L-->>G: exact bytes (prefix + text)
  G->>G: review text (+ preflight), sign ML-DSA-87 (this is the authorisation)
  G->>R: implementation, data, deadline, signature
  Note over R: Permitted submission: R is not the guardian and needs no trust (ADR-04)
  R->>L: eth_call executeUpgrade(...) (simulate)
  R->>L: executeUpgrade(V2, data, deadline, sig) [gas set explicitly]
  L->>K: staticcall pqcKeyStatus(guardian)
  K-->>L: (true, 1, pubkey[2592], true)
  L->>V: staticcall pqcVerify(pubkey, sig, msg)
  V-->>L: true
  L->>L: nonce++ ; emit UpgradeExecuted
  L->>PA: upgradeAndCall(P, V2, data)
  PA->>P: upgradeToAndCall(V2, data)
  P-->>R: success; version() == "2"
```

### 7.3 Attack paths (all must revert with state unchanged)

```mermaid
sequenceDiagram
  autonumber
  actor X as Attacker (former admin ECDSA key, window open)
  participant PA as ProxyAdmin
  participant L as UpgradeLock
  participant P as Proxy
  X->>PA: upgradeAndCall(P, MaliciousV2, "")
  PA-->>X: revert OwnableUnauthorizedAccount
  X->>P: upgradeToAndCall(MaliciousV2, "") (non-admin → delegated to impl)
  P-->>X: revert (function not in implementation)
  X->>L: executeUpgrade(MaliciousV2, "", d, attackerOwnMldsaSig)
  L-->>X: revert InvalidPqcSignature (key is read from the guardian and must equal the pinned hash)
  X->>L: executeUpgrade(MaliciousV2, data, d, genuineSigForV2)
  L-->>X: revert InvalidPqcSignature (codehash/address differ)
  X->>L: executeUpgrade(V2, data, d, usedSig)
  L-->>X: revert InvalidPqcSignature (nonce advanced)
```

### 7.4 Scoped window lifecycle (category requirement)

```mermaid
sequenceDiagram
  autonumber
  actor R as Relayer account
  participant N as Native lane (x/pqc)
  participant E as EVM lane
  R->>N: MsgOpenEVMWindow{blocks≈600, maxTxs≈5, maxValue cap, allowedTargets=[UpgradeLock]} (hybrid-signed)
  N-->>R: code 0
  R->>N: GET /qorechain/pqc/v1/evm_window/{qor1} → live:true, allowed_targets
  R->>E: tx to UpgradeLock → admitted
  R->>E: tx to any other address → refused by the chain at broadcast (RPC error, no tx hash, no block)
  R->>N: MsgCloseEVMWindow (hybrid-signed)
```

Verified in Phase 0C (E-15): scope and no-window refusals produce an RPC error text and **no transaction hash**; only an in-scope call that reverts is mined (status 0). Evidence for an off-target refusal is therefore the error text, the window read-back and an unchanged state read.

## 8. State models

### 8.1 Lock configuration state

```mermaid
stateDiagram-v2
  [*] --> Deployed: constructor (bindings and key pin immutable)
  Deployed --> Verified: ARM-1…ARM-9 and K2-1…K2-9 pass for the lock and its rehearsal twin (off-chain, recorded)
  Deployed --> Misconfigured: any ARM check fails (do NOT transfer ownership)
  Verified --> Armed: ProxyAdmin.transferOwnership(lock) (irreversible); ARM-10/11 confirm
  Verified --> Inert: transfer done but ARM-11 fails (residual risk, §5.3)
  Armed --> Armed: executeUpgrade (valid approval) / nonce++
  Armed --> Inert: key unregistered / unproven / precompile inactive / registered key != pinned hash
  Inert --> Armed: only if the platform again reports the pinned key (not known to be possible) / precompile active
  note right of Inert: Fails closed: no upgrade possible (availability loss, not a security loss). A legitimate key rotation lands here permanently (§5.4)
```

There is deliberately no transition out of `Armed` that returns authority to a classical key (FR-15 exit is Could, and would itself need PQ approval).

### 8.2 Approval lifecycle (off-chain object)

```mermaid
stateDiagram-v2
  [*] --> Prepared: approvalMessage(...) read
  Prepared --> Signed: guardian signs
  Signed --> Executed: executeUpgrade succeeds (nonce consumed)
  Signed --> Expired: block.timestamp > deadline
  Signed --> Superseded: nonce consumed by another approval / cancel
  Signed --> Invalidated: implementation code hash changed
  Executed --> [*]
  Expired --> [*]
  Superseded --> [*]
  Invalidated --> [*]
```

## 9. Data flows

| Flow | Data | Integrity source |
|---|---|---|
| DF-1 Approval build | implementation, data, nonce, deadline → `approvalMessage` | Contract view (CLI/console must use it or match the golden vectors) |
| DF-2 Signing | message bytes → ML-DSA-87 signature (4,627 B) | Guardian key; never leaves TB-1 |
| DF-3 Submission | `(implementation, data, deadline, signature)` calldata ≈ 5 KB | Untrusted; re-derived on chain |
| DF-4 Key lookup | guardian → `(registered, alg, pubkey, proven)` | x/pqc registry via 0xa02 |
| DF-5 Evidence | tx hashes, receipts, storage-slot reads → `docs/evidence/*.json` | Chain RPC (recorded with block numbers) |
| DF-6 Console reads | ERC-1967 slots (`eth_getStorageAt`), `status()`, `version()`, events | Public RPC (untrusted; shown as-is) |

ERC-1967 slots: implementation `0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc`, admin `0xb53127684a568b3173ae13b9f8a6016e243e63b6e8ee1178d6a717850b5d6103`.

## 10. Wallet, frontend and RPC architecture

- **MVP shape (ADR-20):** a **single page** with three anchored sections: *Overview*, *Attack lab*, *Evidence*. No router, no wallet required. The header shows the network pill, the lock-status pill and an optional "Connect QoreX" button that only unlocks the optional signing add-on. Browser signing and submission are **optional (Could)** and must never be on the critical path; if cut, the CLI path (`approve`, `submit`) is used in the video.
- **Stack:** Vite + React + TypeScript + viem. wagmi/RainbowKit only if the QoreX EVM connector requires it (decided in milestone M). The `create-qorechain-dapp` template is evaluated first and credited if used.
- **Read path:** viem public client → `https://evm-testnet.qore.host` (chain 9800), **EVM JSON-RPC only**: the EVM RPC allows any origin (CORS `*`), while the Cosmos REST endpoint sends no CORS headers and cannot be read from a browser (G0C-20, X-08). There are no writes without an explicit user action. `eth_getLogs` spans are limited to 10,000 blocks, so history pages backwards in chunks. **Simulations must run against deployed contracts, never with state overrides** (X-07).
- **PQ signing:** `window.qorex.native.signArbitrary("qorechain-diana", bech32, data)` after checking `capabilities.includes("signArbitrary")` (S-02). Fallback: paste a signature produced by the CLI.
- **EVM submission:** through the wallet's EVM provider while the account has an open window. The console cannot read the window state over REST (no CORS); it shows the window snapshot recorded by the CLI (block-stamped, labelled "recorded") and explains a refused transaction by **parsing the RPC error text** (the SDK's `classifyEvmWindowRejection` mislabels scope refusals as "exhausted", X-15) instead of failing obscurely. The console never opens a window by itself; opening is an explicit, visible user action (mirrors the SDK policy, S-06).
- **State management:** React state plus a small query cache. Contract addresses come from a committed `app/src/config/diana.json` generated by the deploy script. No local persistence of secrets.
- **Error handling:** decode custom errors against the ABI; map window refusals from the error message text (use the SDK classifier only for the no-window case, X-15); show raw RPC errors in a details drawer.
- **Hosting:** static build on GitHub Pages (same public repo) or Vercel; a public HTTPS URL is needed for QoreX mobile (S-02).

## 11. Failure paths

| Failure | Detection | Behaviour |
|---|---|---|
| Precompile inactive (empty return) | `ret.length == 0` | Revert `PrecompileUnavailable`; console shows "lock inert". |
| Malformed precompile return | length or ABI mismatch, non-0/1 bool | Revert `MalformedPrecompileResponse`. |
| Out of gas inside staticcall | `ok == false` | Revert `PrecompileUnavailable`. The relayer re-submits with more gas; the nonce is untouched. |
| Guardian key missing/unproven/wrong algorithm/length | flags | Specific revert; console explains how to register and prove (QoreX/Dashboard). |
| Implementation code changed after signing | codehash mismatch → signature mismatch | `InvalidPqcSignature`; the approval is invalidated. |
| New implementation's initialiser reverts | bubbled revert | Whole tx reverts; nonce unchanged; approval still usable until its deadline. |
| `ProxyAdmin` not owned by lock | `upgradeAndCall` reverts `OwnableUnauthorizedAccount` | Whole tx reverts; `status()` shows `adminOwnedByLock=false`. |
| Window closed/exhausted/out of scope | chain refuses the tx **at broadcast** (RPC error, no hash) | CLI/console parses the error text (X-15); no partial state. |
| Registered key differs from the pinned hash (rotation, hijack, registry change) | `keccak256(pubkey) != guardianKeyHash` | Revert `GuardianKeyMismatch`; console shows "lock inert: key mismatch". Permanent for this deployment (§5.4). |
| Non-canonical or over-long precompile return | decoder rules (§5.2) | Revert `MalformedPrecompileResponse`; `status()` shows `precompileLive=false`. |
| Reinitialiser called directly | `msg.sender != PA` | Revert `NotProxyAdmin` (INV-14); V2 state functions revert `NotInitializedV2` if V2's data was never applied. |
| Lock armed against the wrong proxy, key hash, implementation or init state | ARM-1…ARM-9 and K2-1…K2-9 before `transferOwnership` | Abort; do not transfer; redeploy the lock (cheap before arming). After arming it is permanent. |
| RPC down | timeout | Console shows "network unavailable"; never shows stale data as current. |
| Guardian key lost | — | Upgrades are impossible (fail closed). This is an availability risk; mitigated post-MVP by multi-guardian (ROADMAP). Documented in SECURITY.md. |

## 12. External dependencies

| Dependency | Version (S-16) | Used by | Licence |
|---|---|---|---|
| Solidity compiler | 0.8.28 (pinned; `evm_version = cancun` ran live, G0C-12/19) | contracts | GPL-3.0 (compiler only) |
| Foundry | 1.10.0 | build/test/deploy | MIT/Apache-2.0 |
| forge-std | pin a tag at milestone G | tests | MIT/Apache-2.0 |
| @openzeppelin/contracts | 5.6.1 (pin) | proxy, ProxyAdmin, ReentrancyGuard, Strings | MIT |
| @qorechain/sdk | 0.14.0 | CLI: signing, windows, key status | Apache-2.0 |
| @qorechain/qoresign | 0.2.0 (envelope identical, G0C-08 PASS; QoreX-produced bytes still ⚠ G0C-17) | message envelope cross-check | Apache-2.0 |
| @qorechain/qorex-types | 0.1.0 (evaluate) | console typings | Apache-2.0 |
| viem | 2.58.x (pin) | CLI/console RPC | MIT |
| React, Vite, TypeScript | pin at milestone M | console | MIT |

`@qorechain/evm` 0.14.0 was evaluated in G0C-08: its precompile ABI is stale (3 outputs, mixed-case addresses). It is **not used** (ADR-15); a non-precompile helper is adopted only if a later gate shows it is needed.

## 13. Repository layout (target, created in milestone G)

```
contracts/            Foundry project (foundry.toml, src/, test/, script/, lib/ via forge install)
  src/UpgradeLock.sol
  src/libraries/{PqcPrecompiles,ApprovalMessage}.sol
  src/interfaces/{IQorePQC,IUpgradeLock}.sol
  src/demo/{DemoVaultV1,DemoVaultV2,MaliciousV2}.sol
  test/{unit,fuzz,invariant,mocks,vectors}/
  script/Deploy.s.sol
tools/                TypeScript CLI (fingerprint, approve, submit, window, arm, demo, preflight, evidence)
app/                  Vite + React console (single page: Overview, Attack lab, Evidence)
docs/                 this knowledge base; docs/audit/, docs/evidence/
.agents/skills/       canonical agent skills (Codex + Claude)
.claude/skills/       Claude Code discovery stubs → .agents/skills
```

## 14. Required, optional and unnecessary (summary)

- **Required:** UpgradeLock and its two libraries, OZ proxy + ProxyAdmin, demo contracts, Foundry tests, deploy script with arming checks, fingerprint/approve/submit/window/demo CLI, the single-page console (Overview + Attack lab + Evidence).
- **Optional:** preflight (Should), history (Should), QoreX browser signing and submission (Could, ADR-20). (Cancel and guardian rotation are deferred by D-05; the exit path FR-15 is D-12.)
- **Unnecessary:** backend, database, indexer, containers, paid APIs, custom proxy, on-chain storage of the 2,592-byte key, wagmi (unless needed), Next.js.
