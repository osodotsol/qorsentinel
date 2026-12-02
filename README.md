# QorSentinel

**Protect what you build. Control what changes.**

QorSentinel puts independent post-quantum authorisation in front of smart contract upgrades. An upgradeable contract is only as safe as the key that can replace its code, and today that key is an ordinary ECDSA key that can be stolen. QorSentinel moves upgrade authority into a contract, `UpgradeLock`, that installs new software only when a separate Security Approver has signed that exact change with an ML-DSA-87 key, verified on chain by QoreChain's native `pqcVerify` and `pqcKeyStatus` precompiles. It is deployed and tested on the QoreChain diana testnet, and every claim below links to the code, the test or the transaction that backs it.

[Live application](https://qorsentinel-release.vercel.app) · [Test results](#testing-and-evaluation) · [How it works](#how-it-works) · [Check it yourself](#check-it-yourself) · [Run it yourself](#run-it-yourself)

<!-- The demo video link is added here once it is published. -->

| Verified result | Evidence |
|---|---|
| 9 of 9 recorded live scenarios on diana behaved as expected: 2 succeeded, 6 mined and reverted, 1 refused by the network and never mined | [Live blockchain evaluation](#live-blockchain-evaluation) |
| 201 of 201 contract tests pass: unit, fuzz, invariant, genuine ML-DSA-87 signatures, regressions | [Testing and evaluation](#testing-and-evaluation) |
| 158 of 158 command-line tool tests pass; 81 of 81 local-node integration tests pass in CI | [Testing and evaluation](#testing-and-evaluation) |
| 16 of 16 website unit tests and 86 of 86 scripted browser checks pass | [Testing and evaluation](#testing-and-evaluation) |
| Two QCAI assessments, 85/100 each; every finding analysed, no contract change required | [QCAI security assessment](#qcai-security-assessment) |

<p align="center">
  <img src="docs/media/product-refinement/app-overview-1440.png" alt="QorSentinel Security Overview reading live from diana: protection status 'Upgrade protection active', one protected contract, a verified Security Approver, one completed update, and quick actions to prepare an update or view contracts" width="900">
</p>

## A concrete example

Suppose the administrator key of an upgradeable vault is stolen. In a conventional deployment the attacker calls the proxy's admin and installs a malicious implementation that drains the vault. With QorSentinel the vault's `ProxyAdmin` is owned by `UpgradeLock`, so the stolen key has nothing to call. We recorded exactly this on diana: the former administrator key tried to upgrade the vault and the `ProxyAdmin` rejected it with `OwnableUnauthorizedAccount` (transaction `0xe546e09e…900ab4b6`, block 11,033,529). A forged approval, a genuine approval reused for different software, one with altered setup data, and a replayed approval were each rejected by `UpgradeLock` with `InvalidPqcSignature`.

Then the legitimate path: the Security Approver signed the exact V1 to V2 upgrade offline, a different account relayed it, and `UpgradeLock` accepted it (transaction `0xb5236403…2794104e`, block 11,033,593). The vault's version went from 1 to 2, the lock's nonce from 0 to 1 and the deposit cap from none to 1 QOR, while its 0.01 QOR balance stayed untouched. The relayer did not need to be trusted: the signature is the authority.

## Who it is for

QorSentinel is aimed at teams that operate upgradeable contracts and want the power to change them separated from the people who write them: DeFi protocols with proxy-based contracts, DAO infrastructure operators, treasury and vault operators, smart contract developers, and organisations that control upgradeable on-chain applications. Protecting upgrade authority matters because a successful malicious upgrade bypasses every other control in the contract, including audits of the original code. The project has no customers, partners or revenue to report; these are intended users, not current ones.

## Contents

- [What you see](#what-you-see)
- [How it works](#how-it-works)
- [Security checks that decide whether an upgrade succeeds](#security-checks-that-decide-whether-an-upgrade-succeeds)
- [QoreChain technology](#qorechain-technology)
- [Live blockchain evaluation](#live-blockchain-evaluation)
- [Testing and evaluation](#testing-and-evaluation)
- [QCAI security assessment](#qcai-security-assessment)
- [Check it yourself](#check-it-yourself)
- [Run it yourself](#run-it-yourself)
- [Repository layout](#repository-layout)
- [Security and scope](#security-and-scope)
- [Why this matters](#why-this-matters)
- [Credits and license](#credits-and-license)

## What you see

The website is a static React app. It works on one preconfigured testnet workspace: the demonstration vault operated by this project.

| Page | What it does | How to verify it |
|---|---|---|
| Overview | Reads the lock and the vault from diana on every refresh and runs eight checks: the lock owns the upgrade administrator, the verifier responds, the approver key is registered, uses ML-DSA-87, has proven possession, is 2,592 bytes and matches the pinned hash, and the deployment matches the recorded configuration. Stale or failed reads are labelled and never shown as protection | Compare with `cast call … status()` ([commands](#check-it-yourself)); the block number shown is the block it read |
| Contracts | The protected Vault Contract, its current software version, approver status, completed updates and the security configuration (lock, ProxyAdmin, approver address, key fingerprint, algorithm, key size) | `cast call` the same getters; addresses match the evidence file |
| Secure Updates: New Update | Prepare, Review, Export. Runs 13 read-only network checks on a proposed software address, shows the exact operation and message, and downloads an **unsigned** request that the Security Approver can verify and sign offline. It cannot sign or send | Load Example, expect 13 of 13 checks; enter `0x123` and see it refused; the exported file has `"status": "unsigned"` and `"approved": false` |
| Secure Updates: Update History | The recorded V1 to V2 update with before and after state, what changed (deposit cap added, balance unchanged), and a walkthrough of the approval stages | Check the transaction hash and `cast call … version()` |
| Security Lab | An animated replay of the nine recorded scenarios: attempted action, security check, result, and which layer enforced it. It replays recorded results and sends nothing | Each scenario links to its record in Verification |
| Verification | Transactions, deployed contracts, test and assessment results, and a concise security and scope summary that links to the full qualifications. Downloads the evidence file and recomputes its SHA-256 in your browser | Compare the hash with the one in this README |

Live reads, interactive request preparation and recorded demonstrations are labelled as such on every page.

<table>
  <tr>
    <td width="50%"><img src="docs/media/product-refinement/app-upgrades-new-1440.png" alt="Secure Updates, New Update: protected Vault Contract summary, Load Example button, new software address field, optional description and approval expiry presets with local and UTC times"></td>
    <td width="50%"><img src="docs/media/product-refinement/app-demo-1440.png" alt="Security Lab: six core scenarios and three additional tests; the selected scenario shows the attempted action, the security check and the result, with the layer that enforced it"></td>
  </tr>
  <tr>
    <td align="center"><sub>Secure Updates prepares an unsigned request</sub></td>
    <td align="center"><sub>Security Lab replays recorded scenarios</sub></td>
  </tr>
</table>

<details>
<summary>More screenshots: Contracts, Update History, Verification, mobile</summary>
<br>
<img src="docs/media/product-refinement/app-contracts-1440.png" alt="Contracts page with the Vault Contract address, protection status, software version, Security Approver status, completed updates and action buttons" width="900">
<img src="docs/media/product-refinement/app-upgrades-history-1440.png" alt="Update History showing the recorded version 1 to version 2 update, what changed and who approved and submitted it" width="900">
<img src="docs/media/product-refinement/app-evidence-1440.png" alt="Verification page with tabs for Transactions, Contracts, Security Assurance and Security & Scope and the table of nine recorded scenarios" width="900">
<p>
<img src="docs/media/product-refinement/app-overview-390.png" alt="Overview on a phone-sized screen" width="260">
<img src="docs/media/product-refinement/app-upgrades-new-390.png" alt="Secure Updates on a phone-sized screen" width="260">
<img src="docs/media/product-refinement/app-demo-390.png" alt="Security Lab on a phone-sized screen" width="260">
</p>
</details>

## How it works

```mermaid
flowchart LR
    subgraph auth["Authorisation (off chain, independent)"]
        up["Proposed upgrade<br/>implementation and setup call"]
        msg["Canonical approval message<br/>chain, lock, proxy, implementation,<br/>code hash, calldata hash, nonce, deadline"]
        sa["Security Approver<br/>signs offline with ML-DSA-87"]
    end
    subgraph sub["Submission (anyone)"]
        rel["Any relayer<br/>executeUpgrade(implementation, data,<br/>deadline, signature)"]
    end
    subgraph chain["QoreChain diana (enforcement)"]
        lock["UpgradeLock"]
        ks["pqcKeyStatus<br/>registered key, proof of possession"]
        pv["pqcVerify<br/>ML-DSA-87 verification"]
        pa["ProxyAdmin<br/>owned by UpgradeLock"]
        px["Protected proxy"]
        im["Implementation"]
    end
    up --> msg --> sa
    sa -- "signature" --> rel
    rel --> lock
    lock -- "read approver key" --> ks
    lock -- "verify signature" --> pv
    lock -- "upgradeAndCall" --> pa
    pa --> px
    px -.->|delegates to| im
```

The approver authorises; the relayer only delivers. `UpgradeLock` rebuilds the message from its own state, so a relayer cannot change what was approved.

1. **Prepare.** The website (or the team) checks a new implementation against the network and produces the exact message to be signed.
2. **Approve.** The Security Approver verifies the request against their own records and signs the message offline with `tools/src/approve.ts`.
3. **Submit.** Any account calls `executeUpgrade`. On QoreChain that transaction must fall inside the sender's scoped EVM window.
4. **Verify and execute.** `UpgradeLock` checks the approver's key and signature natively, consumes the nonce, then calls `ProxyAdmin.upgradeAndCall`. Any failure reverts the whole transaction.

| Component | Responsibility | Source |
|---|---|---|
| `UpgradeLock` | Sole owner of the `ProxyAdmin`; the only upgrade path. `executeUpgrade`, `approvalMessage`, `approvalData`, `status`. Non-upgradeable, no owner, no setters | `contracts/src/UpgradeLock.sol` |
| `ApprovalMessage` | Builds the canonical v1 text and the signed bytes (`upgradeData`, `upgradeMessage`) | `contracts/src/libraries/ApprovalMessage.sol` |
| `PqcPrecompiles` | Strict, bounded calls to `pqcVerify` and `pqcKeyStatus`: `requireGuardianKey`, `requireValidSignature`, `decodeVerify`, `decodeKeyStatus`, `_staticcallBounded` | `contracts/src/libraries/PqcPrecompiles.sol` |
| TransparentUpgradeableProxy, `ProxyAdmin` | OpenZeppelin 5.6.1. The proxy delegates to the implementation; its admin is an immutable `ProxyAdmin` whose `upgradeAndCall` is owner-only, and the owner is `UpgradeLock` | `contracts/lib/openzeppelin-contracts` (submodule) |
| Vault V1 and V2 | The protected demo contract. V1: `deposit`, `withdraw`, `version`. V2 adds the `reinitializer(2)` function `initializeV2(cap)` and a deposit cap. `MaliciousV2` is a test implementation that is never installed | `contracts/src/demo/` |
| Offline approval tooling | Builds the same message in TypeScript, cross-checks it against the lock, signs with the approver's key file and self-verifies: `prepareApproval`, `signApproval`, `verifySignedApproval`; plus `fingerprint` | `tools/src/approve.ts`, `approval-message.ts`, `fingerprint.ts` |
| Scoped-window tooling | Plans and sizes scoped EVM windows, bounded network reads, rejection classification; dry run unless `--broadcast` | `tools/src/window/`, `npm run window` |
| Deployment and arming checks | ARM-1 to ARM-11 checks before and after handing the `ProxyAdmin` to the lock; K2 pre-transfer gates; the demonstration sender that deployed and exercised the stack | `tools/src/arming.ts`, `tools/src/k2/`, `tools/src/demo/` |
| Frontend chain reader | `readSnapshot` reads the lock, vault and registry; `deriveProtection` and `healthChecks` turn that into the displayed status | `frontend/src/data/chain.ts`, `frontend/src/app/protection.ts` |
| Request preparation | `prepareRequest` runs the 13 checks, `validateInputs` rejects bad input, `buildRequestFile` writes the unsigned request, `exportAllowed` blocks export after expiry | `frontend/src/app/secure/` |
| Evidence system | A public-fields evidence file produced by the demonstration sender, read by the website and hashed in the browser | `docs/evidence/DEMO/`, `frontend/src/data/evidence.ts` |

## Security checks that decide whether an upgrade succeeds

`UpgradeLock.executeUpgrade` ([source](contracts/src/UpgradeLock.sol#L97-L133)) runs these checks in this order. Any failure reverts the whole transaction and leaves the nonce, the implementation and the `ProxyAdmin` ownership unchanged.

| # | Check | Source | On failure | Tested by |
|---|---|---|---|---|
| 0 | Reentrancy guard (`nonReentrant`); no value accepted (the function is non-payable) | [L102](contracts/src/UpgradeLock.sol#L102) | revert | `test_RevertWhen_InitializerReentersExecuteUpgrade`, `test_RevertWhen_ValueSent` |
| 1 | Chain identity: `block.chainid == expectedChainId` (9800) | [L104](contracts/src/UpgradeLock.sol#L104), [L190](contracts/src/UpgradeLock.sol#L190) | `WrongChain` | `test_RevertWhen_ExecutedOnAnotherChain` |
| 2 | Expiry: `block.timestamp <= deadline` (the deadline itself is valid) | [L108](contracts/src/UpgradeLock.sol#L108) | `ApprovalExpired` | `test_Deadline_ExactTimestampAccepted`, `test_RevertWhen_DeadlinePassed`, `test_Regression_QCAI_S1_04_ExpiryBoundaries` |
| 3 | The new implementation has code; its code hash and the calldata hash are computed on chain, not supplied by the caller | [L110-L111](contracts/src/UpgradeLock.sol#L110-L111), [L191-L201](contracts/src/UpgradeLock.sol#L191-L201) | `NotAContract` | `test_RevertWhen_ImplementationHasNoCode`, `test_RevertWhen_ImplementationCodeChangedAfterSigning` |
| 4 | Signature length is exactly 4,627 bytes, before any precompile is called | [L113-L115](contracts/src/UpgradeLock.sol#L113-L115) | `BadSignatureLength` | `test_RevertWhen_SignatureLengthWrong` |
| 5 | `ProxyAdmin.owner()` is this lock | [L117](contracts/src/UpgradeLock.sol#L117) | `AdminNotOwnedByLock` | `test_RevertWhen_ProxyAdminNotOwnedByLock_ThenSameApprovalWorksAfterArming` |
| 6 | Approver key comes from `pqcKeyStatus(guardian)`: registered, algorithm 1 (ML-DSA-87), possession proven, 2,592 bytes | [L120](contracts/src/UpgradeLock.sol#L120), [PqcPrecompiles L65-L75](contracts/src/libraries/PqcPrecompiles.sol#L65-L75) | `GuardianKeyNotRegistered`, `GuardianKeyWrongAlgorithm`, `GuardianKeyNotProven`, `GuardianKeyWrongLength` | `test_RevertWhen_GuardianKeyFlagsFail`, `test_RevertWhen_KeyNotRegistered`, `test_RevertWhen_KeyWrongAlgorithm`, `test_RevertWhen_KeyNotProven`, `test_RevertWhen_KeyWrongLength` |
| 7 | `keccak256(pubkey)` equals the key hash pinned at construction (a rotated or substituted key is refused) | [L121-L122](contracts/src/UpgradeLock.sol#L121-L122) | `GuardianKeyMismatch` | `test_RevertWhen_RegistryKeyDiffersFromPin`, `test_RotationMakesLockPermanentlyInert`, `testFuzz_FZ02_MutatedRegisteredKeyRejectedByPin` |
| 8 | `pqcVerify(pubkey, signature, message)` returns a canonical `true` over the message the lock itself built from: chain id, lock address, proxy, implementation, implementation code hash, calldata hash, current nonce, deadline | [L125](contracts/src/UpgradeLock.sol#L125), [PqcPrecompiles L79-L87](contracts/src/libraries/PqcPrecompiles.sol#L79-L87) | `InvalidPqcSignature` | `test_RevertWhen_SignatureForged`, `testFuzz_RevertWhen_SignatureBitFlipped`, `test_RevertWhen_ImplementationSwapped`, `test_RevertWhen_CalldataModified`, `test_RevertWhen_ApprovalForAnotherLock`, `test_RevertWhen_ApprovalNamesAnotherProxyOrChain`, `testFuzz_FZ02_*` |
| 9 | Effects before the interaction: `nonce = usedNonce + 1` (checked arithmetic), then the `UpgradeExecuted` event | [L128-L129](contracts/src/UpgradeLock.sol#L128-L129) | arithmetic panic at the maximum, rolled back | `test_RevertWhen_ApprovalReplayed`, `test_Regression_QCAI_S1_02_NonceAtMaxRevertsCheckedAndNeverWraps`, `invariant_IV02_*` |
| 10 | The single external call `ProxyAdmin.upgradeAndCall(proxy, implementation, data)`, value 0; if the setup call reverts, everything reverts | [L132](contracts/src/UpgradeLock.sol#L132) | revert with the implementation's error | `test_RevertWhen_InitializerReverts_EverythingRollsBack`, `test_LowGas_NeverPartiallyExecutes`, `invariant_IV01_*`, `invariant_IV04_*` |

The constructor ([L44-L68](contracts/src/UpgradeLock.sol#L44-L68)) applies the same discipline at deployment: it refuses zero addresses, a wrong chain, a proxy equal to its admin, a non-contract proxy or admin, and an approver whose key is not registered, proven and equal to the supplied hash (`test_RevertWhen_ConstructorArgumentsInvalid`, `test_RevertWhen_ConstructorKeyDoesNotMatchPin`).

**What the precompile wrapper adds.** Every call to `pqcVerify` or `pqcKeyStatus` goes through one routine, `_staticcallBounded` ([L200-L220](contracts/src/libraries/PqcPrecompiles.sol#L200-L220)). It checks that enough gas remains, copies at most 32 bytes (verify) or 4,096 bytes (key status) of returned data, and treats a failed call or an empty return as unavailable (an inactive precompile on QoreChain succeeds with empty data, which would otherwise look like an answer). Decoding is exact: `decodeVerify` accepts only 32 bytes holding 0 or 1, and `decodeKeyStatus` accepts only the canonical ABI encoding with clean boolean words, offset 0x80, exact length and zero padding, not what `abi.decode` would tolerate. Tests: `test_KeyStatus_NonCanonicalMatrixRejected`, `test_KeyStatus_DirtyPaddingRejected`, `test_Regression_QSF05_LenientShapesRejectedThatAbiDecodeAccepts`, `test_RevertWhen_ReturnExceedsBound`, `testFuzz_DecodeKeyStatus_AcceptedImpliesCanonical`, `testFuzz_FZ03_EveryFaultCombinationFailsClosed`.

**Three layers of checking, kept separate.**

- *Contract-enforced* (above): the only checks that decide whether an upgrade happens.
- *Website preflight*, `prepareRequest` in `frontend/src/app/secure/prepare.ts`: 13 read-only checks (diana chain id; lock deployed and made for chain 9800; lock bound to the vault, its admin and the recorded approver; `ProxyAdmin` owned by the lock; the lock's own `status()` healthy; approval counter read; new software has code and is a separate contract; its code hash; clock within 120 s of the network; expiry in the future and within 7 days; and the message built locally equal to `lock.approvalMessage()` byte for byte). Any failed or unavailable read stops with no request produced. These checks do not show that the proposed software is safe, and the chain does not rely on them.
- *External tooling*, `tools/src/approve.ts`: the approver must state the code hash from their own build (`--expect-codehash`) and the expected nonce (`--expect-nonce`), time comes from the approver's own clock, the key file must equal the pinned key, and the signature is verified before it is written. The arming checks (`tools/src/arming.ts`) run before and after the irreversible ownership transfer.

## QoreChain technology

| Technology | What it does in QorSentinel | Measured or verified result | Check it yourself |
|---|---|---|---|
| `pqcVerify` precompile (`0x…0a01`) | Verifies the ML-DSA-87 approval inside the upgrade transaction | Genuine signature accepted, one flipped bit refused; 19 public fixture triples replayed against the live precompile give the SDK's verdicts; the live upgrade used 358,715 gas against a derived 356,585 | `cd tools && npm run live:verify` |
| `pqcKeyStatus` precompile (`0x…0a02`) | Supplies the approver's public key, algorithm and proof-of-possession flag from the chain's registry | Live: `(registered, algorithm 1, 2,592-byte key, proven)`; keccak256 of the key equals the pinned hash | `cast call` commands below |
| ML-DSA-87 (FIPS 204) | The approval signature: 4,627 bytes against a 2,592-byte public key | 14 genuine-signature tests; offline signing and verification in the approve tool | `cd contracts && forge test --match-contract GenuineSignaturesTest` |
| Registered, possession-proven approver key | The lock refuses to deploy or upgrade unless the key is registered, proven and equal to the pinned hash | The lock was created on diana with this check running inside the mined deployment | `cast call <lock> 'status()(…)'` |
| Scoped EVM windows | Network-level limit on which contracts an account may call; every phase of the demonstration ran inside one | One live transfer outside the window was refused by the network and never mined; 47 window-tool tests; 58 of 58 window-tool mutants killed | `cd tools && npm run window -- --help` |
| QoreSign | Official message envelope, used as an independent cross-check of our canonical message | Its envelope equals our message for all 207 test vectors (7 fixed, 200 random) | `cd tools && npm test` (test `TL-04`) |
| QoreChain SDK 0.14.0 | Offline ML-DSA-87 signing and verification, key-status reads, window messages | Used by `approve`, `fingerprint`, `window` and the fixtures | `tools/src/approve.ts` |
| Diana testnet | Where the contracts live and the scenarios ran (EVM chain 9800) | Nine recorded scenarios, deployed addresses below | `cast chain-id --rpc-url https://evm-testnet.qore.host` |
| QCAI | Automated contract audit, two stages | 85/100 and 85/100, findings analysed | [docs/AUDIT.md](docs/AUDIT.md) |

QoreX browser signing is not implemented. A [feasibility study](docs/ONBOARDING_FEASIBILITY.md) found its message signing compatible with this format by specification, but that has not been tested against a live wallet.

### Native post-quantum verification

`UpgradeLock` never contains a signature verifier. It calls QoreChain's, at `0x0000000000000000000000000000000000000a01` (`pqcVerify(bytes pubkey, bytes signature, bytes message) returns (bool)`) and `0x0000000000000000000000000000000000000a02` (`pqcKeyStatus(address) returns (bool registered, uint8 algorithmId, bytes pubkey, bool possessionProven)`). The addresses are written in lowercase in the Solidity source (`PqcPrecompiles.sol` L19-L20) and the argument order is the precompile's (public key, signature, message), which differs from the SDK's (public key, message, signature); `test_Verify_UsesPrecompileArgumentOrder` and `test_Verify_NeverUsesSdkArgumentOrder` pin this. The supported algorithm is ML-DSA-87, `algorithmId` 1, with a 2,592-byte public key and a 4,627-byte signature (L22-L24). Gas is the documented 25,000 plus 8 per input byte for `pqcVerify` and 2,500 for `pqcKeyStatus`.

The key is never taken from the caller. `requireGuardianKey` reads it from the registry, requires `registered`, `algorithmId == 1`, `possessionProven` and the exact length, and `executeUpgrade` then requires its keccak256 to equal the hash pinned in the constructor. The pin means a later change in the registry, including a legitimate key rotation, cannot hand authority to a different key; the cost, stated plainly, is that the lock then becomes permanently inert. Every precompile answer is decoded strictly and a failed, empty, oversized or non-canonical answer reverts. This is why native verification is central: the approval is checked by the chain's own cryptography against the chain's own registry, inside the same transaction that performs the upgrade, with no off-chain oracle in the trust path.

### Canonical approval messages

What the approver signs is the QoreSign envelope prefix `qorechain-msg-v1|qorechain-diana|` followed by ten fixed lines of text:

```
QorSentinel UpgradeLock v1
action: upgrade
evm-chain-id: 9800
lock: 0x…                    (40 lowercase hex)
proxy: 0x…
implementation: 0x…
implementation-codehash: 0x… (64 lowercase hex)
calldata-keccak256: 0x…
nonce: 0
deadline: 1796000000
```

Two layers of domain separation keep the signature from meaning anything else: the QoreSign prefix (the platform's guarantee that it is not a transaction, key registration or recovery payload) and the product header with the `action:` line (no other application's or future action's message). The encoding is injective: fixed labels and positions, single line feeds, no trailing line feed, lowercase fixed-width hex, decimals without leading zeros. Changing any authorised field changes the bytes, so the signature no longer verifies; the code hash and calldata hash are computed by the lock at execution time, so approving an address does not approve different code deployed there later.

The message is built twice, independently. Solidity builds it in `ApprovalMessage.upgradeMessage`; TypeScript builds it in `tools/src/approval-message.ts`. They are held equal by committed vectors: 7 fixed and 200 random in `contracts/test/vectors/`, generated by `tools/scripts/gen-approval-vectors.ts`, checked by `test_GoldenVectors_Fixed`, `test_GoldenVectors_Random200` and `test_GoldenVector_HandWrittenLiteral` in Solidity and by `TL-01` in TypeScript, plus a hand-written literal that neither builder produced. Every vector is also compared with the official `@qorechain/qoresign` envelope (`TL-04`). The website's preflight adds a live comparison with `lock.approvalMessage()` for each request, and the live run confirmed that a 461-byte message matched the deployed lock byte for byte.

### Independent authorisation and permissionless relay

`executeUpgrade` has no caller restriction, on purpose. The sender chooses only when to submit, before the deadline, and pays the gas; everything else is fixed by the signed message, which the lock rebuilds from its own bindings. Someone who copies a pending submission can only execute the approved upgrade, the original then fails on the consumed nonce, and the outcome is identical (`test_PermittedSubmission_SubmitterNeverChangesTheOutcome`, `test_Regression_QCAI_S1_01_FrontRunCopyExecutesOnlyTheApprovedUpgrade`). A caller restriction would add a classical-key gate in front of a post-quantum authority, and a key whose loss could block upgrades, without making any unauthorised upgrade harder. QCAI flagged the missing restriction as a Medium finding in both stages; it is the intended design, and the analysis is in [docs/AUDIT.md](docs/AUDIT.md). The residual risk is timing: whoever holds a valid approval can choose when to submit it before the deadline, which is why approvals are short-lived and issued one at a time.

### Scoped EVM windows

On QoreChain an EVM transaction is admitted only while its sender has a live window, opened with a hybrid post-quantum signature, bounded in blocks, transaction count and QOR value, and optionally limited to listed recipient contracts (at most 16; a scoped window also refuses contract creation). The demonstration used windows throughout: an unscoped window for the deployments, windows listing only the `ProxyAdmin` for the ownership transfer, and windows listing the lock, proxy and `ProxyAdmin` for the scenarios (`docs/evidence/DEMO/README.md`; `tools/src/window/policy.ts` sizes each one to its transactions).

Windows and `UpgradeLock` guard different boundaries. A window limits what an account may send at all; it cannot tell whether a particular upgrade to an allowed contract was agreed to. `UpgradeLock` decides exactly that, and cannot stop an account sending an unrelated transaction. The recorded network refusal shows the first layer on its own: the deployer, under a window that listed only the lock, tried to send value to `0x…dEaD`, and the endpoint refused it (recognised as a window refusal, not verbatim) before it was mined. That result is credited to the network, not to the lock.

### QoreChain SDK and QoreSign

The command-line tools use `@qorechain/sdk` 0.14.0 for the cryptography and chain messages. `approve` signs offline with `pqcSign` and verifies with `pqcVerify`; `fingerprint` derives the key hash the lock pins and can check it against the registry; `window` builds the native `MsgOpenEVMWindow` and `MsgCloseEVMWindow` messages. All of it runs outside the browser, with the approver's key file held outside the repository. `@qorechain/qoresign` is used as an independent oracle in the tests (the envelope equality above), not in the signing path. The SDK's separate `@qorechain/evm` package is deliberately not used, because its precompile ABI was stale (decision ADR-15 in [docs/DECISIONS.md](docs/DECISIONS.md)). The website itself holds no key and uses only `viem` for read-only calls.

## Live blockchain evaluation

On 2026-11-30 the nine scenarios ran against a disposable demonstration stack on diana, deployed and exercised by the sender in `tools/src/demo/`. All nine matched their expected outcome: **two succeeded, six were mined and reverted, one was refused by the network and never mined.** The website replays these results; it does not send new transactions.

| Scenario | Expected | Actual | Enforced by | Transaction | Gas |
|---|---|---|---|---|---|
| 1 Normal deposit, 0.01 test QOR | success | success | Vault Contract | `0xd07ce2352692f8c90fa1f8cc51781882ec55cdd3dd51823c91f8d4fb2ca44b80` (block 11,033,511) | 72,090 |
| 2 Former admin key tries to upgrade | revert | `OwnableUnauthorizedAccount` | `ProxyAdmin` ownership: the lock owns it | `0xe546e09e2ea0301b776d7ff6bb80a449ca819f06f60f309868f781ac900ab4b6` (11,033,529) | 60,000 |
| 3 Forged approval | revert | `InvalidPqcSignature` | `UpgradeLock` via `pqcVerify` | `0x572b93c984588a08d7f1d1c5e0b217058c6d7374768d994331a093a9548ac05b` (11,033,545) | 300,000 |
| 4 Genuine approval used for different software | revert | `InvalidPqcSignature` | `UpgradeLock` via `pqcVerify` | `0x93a5f83b3ce69e12561484842f08931900982e7becddf95b5fd9a9fe93d55e16` (11,033,562) | 300,000 |
| 5 Genuine approval with altered setup data | revert | `InvalidPqcSignature` | `UpgradeLock` via `pqcVerify` | `0xe37959bb8ff9d03a16f8fbcba705ae17a915cc4f44dfb30a6de031c66f4bf265` (11,033,579) | 300,000 |
| 6 Authorised upgrade V1 to V2, relayed by another account | success | success | `UpgradeLock` accepted the approval | `0xb5236403b392e88c0e74cdca43ae329c086ba35339fc8328203273552794104e` (11,033,593) | 358,715 |
| 7 Repeated initialisation of V2 | revert | `InvalidInitialization` | Vault Contract's one-time setup guard | `0xbd04e82f0e53f35f35af11841d8171bc828ef2e4acc088ba7202555c40b37888` (11,033,604) | 60,000 |
| 8 Replayed approval | revert | `InvalidPqcSignature` | `UpgradeLock` nonce | `0x967621b3e68078683518d626434a6fccfda44131bca56f765b1c5183921c469b` (11,033,615) | 300,000 |
| 9 Transfer outside the scoped EVM window | refused | refused, never mined | QoreChain network | `0x50fcc9be0f0ea8774c1622fbab205b85fef6c9681426116a7617c45d35538816` (refused, no block) | none |

Gas for reverted transactions is the amount diana charged, which is the larger of gas used and half the gas limit, so those figures are not execution costs. The successful upgrade's 358,715 gas is real usage under a 700,000 limit.

Five of the seven refusals (rows 2, 3, 4, 5 and 8) are decisions of the protected upgrade path: the ownership boundary and `UpgradeLock`. Row 7 was decided by the vault's own initialiser guard and row 9 by the network. Where a transaction was rejected, the recorded before and after states are identical (`changed: []` in the evidence file). In row 6 the vault's version moved from 1 to 2, the implementation from `0xFa3Ff4Ff…11Bc` to `0x77aabe49…2cAe`, the lock nonce from 0 to 1, the deposit cap from none to 1 QOR, and the balance stayed at 0.01 QOR. Before the upgrade was sent, the genuine approval was also checked against the live verifier: `pqcVerify` returned true, and false for the same signature with one bit changed.

| Contract | Address (diana, EVM chain 9800) |
|---|---|
| UpgradeLock | `0xAd95975E775A5a14Fc068762DE27Cb7e93235D3f` |
| Protected proxy (Vault Contract) | `0xe7876D48e8cE79Ab4063fc0A1F57a8C2EC279C29` |
| ProxyAdmin, owned by the lock | `0xC391f3DCD2f4a64328B148F65Ba5aE9b7069e4e3` |
| Security Approver (guardian account) | `0x9E2BCF6f82F65CaCe4A68B5EabF764dC154B989e` |
| Implementation V1 / V2 (installed) | `0xFa3Ff4Ff8972580F33604521b7dE7a4e46fE11Bc` / `0x77aabe4991e5eb31138BB9e1f0C0070666752cAe` |

The [QoreChain explorer](https://explore.qore.network) (Testnet) can show these. The evidence file is [`docs/evidence/DEMO/demo-evidence-diana-2026-11-30.json`](docs/evidence/DEMO/demo-evidence-diana-2026-11-30.json), SHA-256 `447cd349b4b5a0b770fe3057c96308732a065e8e7356d8b2922d5be5b9af94ff`. The deployed lock's runtime code was compared with a local build (immutables masked) and is identical ([docs/AUDIT.md](docs/AUDIT.md) section 2).

## Testing and evaluation

The tests are arranged by what they can and cannot prove. Mocked tests prove logic against a controllable stand-in for the precompiles. Genuine-signature tests prove that real ML-DSA-87 signatures, produced by the SDK, are accepted and altered ones rejected, but the verifier is a stand-in that replays the SDK's verdicts. Only the live run exercised the real precompiles.

| Layer | Command | Result | What it establishes |
|---|---|---|---|
| Contracts, 13 suites | `cd contracts && forge test` | **201 passed** | See below |
| Command-line tools | `cd tools && npm test` | **158 passed** (native WSL filesystem) | Message builder, approve and fingerprint tools, window tooling, arming and K2 gates, sender safeguards; chain mocked |
| Local-node integration | `cd tools && npm run test:e2e` (needs `anvil`) | **81 passed**, in the CI job `local-integration` | The tools against deployed contracts on a local node |
| Website unit tests | `cd frontend && npm test` | **16 passed** | Request preparation fails closed; expired or edited requests cannot be exported; exact request schema; routes; Security Lab attribution |
| Scripted browser checks | headless Edge, production build, live read-only reads | **86 passed** | All five sections, every navigation link, Prepare, Review and Export with the live checks, failure paths, evidence download hash, no page-wide overflow at desktop and phone widths. The script is not in the repository; its results are in [PROGRESS.md](PROGRESS.md) |
| GitHub Actions | [`.github/workflows/ci.yml`](.github/workflows/ci.yml) | six jobs green on `b12be80` | Contracts, storage-layout gate, tools, integration, dependency audit, secret scan from a clean checkout |
| Gitleaks | CI job and local run | no leaks in all 33 commits | 11 commit-pinned exceptions, each a public key hash or chain id, confirmed against the chain |
| Dependencies | `npm audit --omit=dev --audit-level=high` | 0 vulnerabilities in tools and website | A High advisory in `ws` (GHSA-37g9-w4hg-h9qr) was fixed with a `viem`-scoped override to `ws` 8.23.1 ([SECURITY.md](SECURITY.md#dependency-advisories)) |

**Contract suites** (`forge test`; fuzz 256 runs; invariants 64 runs at depth 32):

| Suite | Tests | Focus |
|---|---|---|
| `UpgradeLockTest` | 43 | Every check in the table above, positive and negative; status diagnostics; surface (no other mutating function, no `delegatecall`, `selfdestruct` or create in the bytecode) |
| `PqcPrecompilesTest` | 43 | Inactive, empty, reverting, oversized, non-canonical and gas-starved precompile answers; argument order; key-status flags |
| `ApprovalMessageTest` | 14 | Canonical encoding and golden vectors |
| `GenuineSignaturesTest` | 14 | Real ML-DSA-87 signatures: genuine upgrade and rollback, bit flips, another key, another implementation, altered calldata or deadline, replay, domain separation |
| `UpgradeLockFuzzTest` | 17 | Only the exact approved tuple upgrades; arbitrary signatures and mutated messages never do; every precompile fault combination fails closed |
| `UpgradeLockInvariantsTest`, `UpgradeLockHandlerActivityTest` | 1 + 5 | Four invariants over random call sequences (the implementation is always the last authorised one, the nonce counts successful upgrades, the lock keeps owning the `ProxyAdmin`, vault state survives upgrades and rollbacks); forge counts the four as one test |
| `UpgradeLockVaultTest`, `DemoVaultsTest` | 10 + 18 | The lock with the real vault: initialiser protection, front-running, malicious implementation, storage |
| `QCAIStage1RegressionTest` | 8 | One group per Stage 1 finding: nonce boundary at the maximum, copied-submission front-run, eight precompile faults, expiry boundaries |
| `K1RegressionTest`, `SG2RegressionTest`, `ScaffoldAssumptionsTest` | 10 + 7 + 11 | Fixes from the integrated verification and the independent review; platform assumptions |

**Mutation testing** checks that the tests would notice a broken rule. For the contracts, 587 systematic mutants gave 514 killed, 53 survived and 20 invalid, plus 88 of 90 curated mutants killed; the surviving classes are 33 equivalent, 15 inside the gas pre-check heuristic and 5 redundant early checks, as triaged by the implementer and not independently reviewed. The runner has two known limits: a transient failure can count as a kill, and a failed run's size is not compared with the baseline. The signing tools (32 of 32), window tools (58 of 58), arming checks (21 of 21) and the demonstration sender's targeted set (48 of 48) were fully killed. Records: [docs/evidence/SG2R](docs/evidence/SG2R/README.md).

**Where the tests stop.** They do not show that an approved implementation is safe and they do not cover browsers other than Edge. The tools suite takes one to two minutes per command-line start on a Windows-mounted `/mnt/c` drive, where one time-limited test fails (157 of 158); from the WSL filesystem it passes in full. Static analysis (Slither, 82 findings recorded, none a genuine defect) is in [docs/evidence/K1](docs/evidence/K1/README.md). Strategy: [docs/TESTING_STRATEGY.md](docs/TESTING_STRATEGY.md).

## QCAI security assessment

QoreChain's automated contract auditor was run twice on 2026-12-02 with the EVM/Solidity setting.

| | Stage 1 | Stage 2 |
|---|---|---|
| Report | [stage1.pdf](docs/audit/2026-12-02-stage1.pdf), SHA-256 `39e7503a…5fc7d` | [stage2.pdf](docs/audit/2026-12-02-stage2.pdf), SHA-256 `2d9ad9cc…aa9b` |
| Score and risk | 85/100, MEDIUM | 85/100, MEDIUM |
| Findings | Access control (Medium); nonce overflow (Medium); precompile call safety (Low); deadline timing (Info) | Access control (Medium); nonce overflow (Medium); precompile call gas limiting (Low); deadline timing (Info) |

Each finding was investigated against the source ([docs/AUDIT.md](docs/AUDIT.md)):

- **Access control (Medium, both stages): intentional design.** Upgrades are permissionless to submit and authorised only by the approver's signature over the exact change; [Independent authorisation and permissionless relay](#independent-authorisation-and-permissionless-relay) explains why a caller restriction would not help.
- **Nonce overflow (Medium, both stages): false positive.** `nonce` is a `uint256` incremented under Solidity 0.8.28's checked arithmetic. At the maximum the transaction reverts and the nonce cannot wrap, and an approval for the wrapped value does not verify. No narrowing cast touches it, so Stage 2's `SafeCast` suggestion does not apply.
- **Precompile call safety (Low, Stage 1): mitigated.** Bounded, canonical, fail-closed decoding already exists; trust in QoreChain's verifier and registry remains.
- **Precompile call gas limiting (Low, Stage 2): mitigated, with a liveness-only residual.** `_staticcallBounded` forwards all remaining gas after a pre-check of the documented cost, so no fixed cap can starve the precompile. Every shortage reverts atomically with the approval still usable, and nothing is accepted without a canonical `true`. The documented formula matches live cost: the derived execution gas is 356,585 and the live upgrade used 358,715. The residual is that submitters must supply enough gas (the tools used 700,000), and a future increase in precompile cost could make minimum-gas submissions revert. The 15 surviving gas-heuristic mutants are consistent with this: the pre-check is an early exit, not a safety boundary.
- **Deadline timing (Info, both stages): intentional design.** An approval is valid through its deadline; the contract sets no maximum lifetime, which the tools cap at 7 days.

Eight regression tests were added ([`QCAIStage1Regression.t.sol`](contracts/test/regression/QCAIStage1Regression.t.sol)) and no production Solidity change was needed. Stage 2 did not clear the findings; the dispositions rest on this analysis. QCAI is an automated assessment, and the project has had no independent professional audit.

## Check it yourself

No wallet, QOR or private key is needed for any of this. Open the [live application](https://qorsentinel-release.vercel.app) (or run it locally, see [Run it yourself](#run-it-yourself)). The live read in Overview can take 30 to 60 seconds to complete when the public testnet RPC is slow. Then:

1. **Live protection.** Open Overview and check the status, the block it was read at, and the eight checks under Security Details.
2. **Deployed software version.** Open Contracts, or run `cast call 0xe7876D48e8cE79Ab4063fc0A1F57a8C2EC279C29 'version()(string)' --rpc-url https://evm-testnet.qore.host`; expect `"2"`.
3. **Prepare an update.** Secure Updates, New Update, Load Example. This fills in the installed V2 address, so the request is a same-software reinstall, not a new version.
4. **Live checks.** Choose Check and Review; expect 13 of 13 network checks, including the byte-for-byte message comparison with the lock.
5. **The exact operation.** On Review, read the current and proposed software, the expiry and, under the expandable sections, the full message.
6. **Download the request.** Continue to Export and Download Request. The file is an unsigned request: `"status": "unsigned"`, `"approved": false`, no signature field. It approves and executes nothing.
7. **Invalid input.** Go back, enter `0x123` and check again; the form refuses it and produces no request.
8. **Recorded scenarios.** Step through the nine in Security Lab; each names the layer that enforced the result.
9. **Transaction evidence.** In Verification, open a scenario's details and compare its hash with the table above and the [explorer](https://explore.qore.network).
10. **Evidence fingerprint.** Download the evidence file and run `sha256sum`; it must equal `447cd349b4b5a0b770fe3057c96308732a065e8e7356d8b2922d5be5b9af94ff`. The Verification page computes the same hash in the browser.

Read-only checks against the live contracts (Foundry's `cast`):

```bash
R=https://evm-testnet.qore.host
LOCK=0xAd95975E775A5a14Fc068762DE27Cb7e93235D3f
cast call 0xC391f3DCD2f4a64328B148F65Ba5aE9b7069e4e3 'owner()(address)' --rpc-url $R   # the lock owns the ProxyAdmin
cast call $LOCK 'nonce()(uint256)' --rpc-url $R                                         # 1: one upgrade executed
cast call $LOCK 'guardianKeyHash()(bytes32)' --rpc-url $R                               # 0x221d7e8f…8ce5, the pinned key hash
cast call $LOCK 'status()(bool,bool,bool,uint8,bool,uint256,bool,uint256)' --rpc-url $R # true,true,true,1,true,2592,true,1
cd tools && npm run live:verify                                                         # 19 signature triples against the live pqcVerify
```

Signing and execution happen outside the website, with the command-line tools and testnet keys held by the Security Approver and a relayer. The website works on this one preconfigured workspace; onboarding your own contracts is planned, not implemented.

## Run it yourself

Requirements: Linux, macOS or Windows with WSL; Git; Node.js 22.12 or newer (CI uses 22.23.5); [Foundry](https://book.getfoundry.sh/) 1.10.0, which downloads solc 0.8.28. **On Windows, clone into the WSL home directory** (for example `~/qorsentinel`), not under `/mnt/c`, so that the tools' tests run at full speed.

```bash
git clone --recurse-submodules https://github.com/osodotsol/qorsentinel.git
cd qorsentinel

cd contracts && forge build && cd ..               # contracts
cd tools && npm ci --ignore-scripts && cd ..       # command-line tools (also used by the website's tests)
cd frontend && npm ci && npm run dev               # website at http://localhost:5173
```

| Task | Command (from the repository root) |
|---|---|
| Production build and preview | `cd frontend && npm run build && npm run preview` (http://localhost:4173) |
| Contract tests | `cd contracts && forge fmt --check && forge test` |
| Tool tests | `cd tools && npm run typecheck && npm run lint && npm test` |
| Local-node integration (needs `anvil`) | `cd tools && npm run test:e2e` |
| Website tests | `cd frontend && npm run typecheck && npm test` |
| Live read-only verifier check | `cd tools && npm run live:verify` |
| Evidence fingerprint | `sha256sum docs/evidence/DEMO/demo-evidence-diana-2026-11-30.json` |
| Audited source fingerprint | `cd contracts && forge flatten src/UpgradeLock.sol \| sha256sum` (expect `0641ba95…067a`) |

These need no keys. Signing an approval (`cd tools && npm run approve`), opening windows or sending transactions need a testnet key file kept outside the repository and, for sending, a funded diana account; the tools run as dry runs unless told to broadcast. Never paste a private key or recovery code anywhere. The site reads the public RPC `https://evm-testnet.qore.host` (chain 9800) from the browser and falls back to labelled recorded values when it is unreachable.

## Repository layout

```
contracts/                    Foundry project (Solidity 0.8.28, EVM cancun)
  src/UpgradeLock.sol         the lock: executeUpgrade, approvalMessage, status
  src/libraries/              ApprovalMessage (canonical message), PqcPrecompiles (strict precompile access)
  src/interfaces/             IQorePQC, IUpgradeLock
  src/demo/                   DemoVaultV1, DemoVaultV2, MaliciousV2
  test/                       unit, fuzz, invariant, integration, t2 (genuine signatures), regression, vectors
  lib/                        OpenZeppelin 5.6.1 and forge-std (git submodules)
tools/                        TypeScript command-line tools and their tests
  src/approve.ts              offline approval: prepareApproval, signApproval, verifySignedApproval
  src/approval-message.ts     TypeScript canonical message builder
  src/window/                 scoped EVM window planning, bounded reads, rejection classification
  src/arming.ts, src/k2/      arming checks ARM-1 to ARM-11 and the K2 pre-transfer gates
  src/demo/                   demonstration sender (deployment, arming, scenarios, evidence)
  test/                       158 unit tests; test/e2e: 81 local-node integration tests
frontend/                     the website (Vite, React, TypeScript, viem)
  src/app/                    Overview, Contracts, Secure Updates, Security Lab, Verification
  src/app/secure/prepare.ts   request preparation and the 13 checks
  src/data/                   chain reader and evidence loader
docs/                         architecture, invariants, threat model, decisions, testing, deployment
  evidence/DEMO/              the nine-scenario evidence file and the demonstration record
  audit/                      QCAI Stage 1 and Stage 2 reports; AUDIT.md is the analysis
  reviews/                    independent and AI-assisted review records
  media/product-refinement/   current product screenshots
.github/workflows/            ci.yml (build, test, audit, secret scan), pages.yml (site deployment)
AGENTS.md, CLAUDE.md, .agents/, .claude/   the written rules the AI agents worked under
```

Deeper documentation: [architecture](docs/ARCHITECTURE.md) (eight diagrams), [invariants](docs/INVARIANTS.md), [threat model](docs/THREAT_MODEL.md), [decisions](docs/DECISIONS.md), [testing strategy](docs/TESTING_STRATEGY.md), [deployment](docs/DEPLOYMENT.md), [backend handoff](docs/BACKEND_HANDOFF.md), [index](docs/INDEX.md).

## Security and scope

QorSentinel is a working prototype on the QoreChain diana testnet, not production security software, and it makes no claim of certification or of complete quantum immunity. Its guarantee is specific: through the `ProxyAdmin` path, an upgrade needs the pinned approver's post-quantum approval of that exact change. The boundaries that matter:

- **Scope.** It protects the `ProxyAdmin` upgrade path of compatible implementations (no UUPS functions, no writes to the proxy's admin or implementation slots, no attacker-steerable `delegatecall`, no reachable `selfdestruct`). It does not protect against other bugs, and authorisation is not code review: an approved implementation can still be malicious.
- **One approver.** The approver's key hash is pinned. If that key is lost or rotated the lock becomes permanently inert and upgrade authority is stranded; there is no recovery or alternative path in this version. Handing the `ProxyAdmin` to the lock is irreversible.
- **Trust in the data.** The website reads from one public RPC. The demonstration stack is disposable, trusts one operator for chain facts and did not go through the project's stricter K2 pre-transfer gate; the arming checks ARM-1 to ARM-8b ran before its ownership transfer.
- **Workspace and signing.** The website covers one preconfigured workspace. Signing is offline and execution is by external tooling; there is no wallet connection or browser signing.
- **Assurance.** Two automated QCAI assessments and AI-assisted reviews; no independent professional audit.

Read [SECURITY.md](SECURITY.md) (policy, full limitations, private reporting), the [threat model](docs/THREAT_MODEL.md), the [invariants](docs/INVARIANTS.md), the [audit record](docs/AUDIT.md) and the [onboarding feasibility study](docs/ONBOARDING_FEASIBILITY.md).

## Why this matters

Upgradeable contracts concentrate trust in a single key, and that key is the part of a protocol most exposed to theft today and, for ECDSA, to a sufficiently large quantum computer in the future. A key that can replace code can empty a protocol regardless of how carefully the original code was audited. Separating the authority to upgrade from the people who write and deploy code, and making that authority post-quantum, closes the gap at the point where it is most expensive: the moment code changes.

QoreChain makes this practical because the verifier and the key registry are native: a contract can ask the chain, in the same transaction, whether a post-quantum signature is valid for a registered, proven key. Plausible next steps are customer-specific workspaces with wallet connection and onboarding of compatible contracts, guided activation and in-browser approval workflows, multi-approver authorisation with a recovery path, and an independent professional audit. Beyond the open-source project, a service could offer managed approval infrastructure, upgrade monitoring and enterprise governance tooling. These are directions, not current offerings, and the [roadmap](ROADMAP.md) marks them as planned.

## Credits and license

Apache-2.0, see [LICENSE](LICENSE). QorSentinel was built by one owner working with AI agents (Claude Code for research, implementation, testing and documentation; Codex and ChatGPT for review and challenge) under written approval gates; what the AI did and what the owner did is documented, with sources, in [AI_USAGE.md](AI_USAGE.md), and every commit carries an AI co-author trailer.

Third-party material: QoreChain Workshop 2 `01-qday-vault` (Apache-2.0, technical reference only, no code copied); [OpenZeppelin Contracts](https://github.com/OpenZeppelin/openzeppelin-contracts) 5.6.1 (MIT) and [forge-std](https://github.com/foundry-rs/forge-std) 1.17.0 (MIT or Apache-2.0) as pinned submodules; [Foundry](https://github.com/foundry-rs/foundry) (MIT or Apache-2.0); `@qorechain/sdk` 0.14.0 and `@qorechain/qoresign` 0.2.0 (Apache-2.0); React, Vite and viem (MIT); fonts Space Grotesk, Geist and IBM Plex Mono via `@fontsource` (OFL-1.1). Versions: [docs/TECH_STACK.md](docs/TECH_STACK.md) and the lockfiles.
