# Backend completion handoff (QorSentinel UpgradeLock, diana testnet demonstration stack)

**Status: complete (2026-11-30).** All nine live scenarios and the evidence file are reconciled read-only. Disposable testnet stack only (diana, EVM chain 9800); never mainnet. Smart-contract functionality is frozen.

## 1. Deployed addresses (diana, chain 9800)

| Contract | Address | Creation tx |
|---|---|---|
| UpgradeLock | `0xAd95975E775A5a14Fc068762DE27Cb7e93235D3f` | `0x30c34b09…bf32` |
| Proxy (demo vault, OZ TransparentUpgradeableProxy) | `0xe7876D48e8cE79Ab4063fc0A1F57a8C2EC279C29` | `0x56eb4573…d223` |
| ProxyAdmin (owned by the lock) | `0xC391f3DCD2f4a64328B148F65Ba5aE9b7069e4e3` | (created by the proxy) |
| DemoVaultV1 (original implementation) | `0xFa3Ff4Ff8972580F33604521b7dE7a4e46fE11Bc` | `0x050b5621…a19a` |
| DemoVaultV2 (current implementation, code hash `0x046056eb…04f8`) | `0x77aabe4991e5eb31138BB9e1f0C0070666752cAe` | `0x1b96a2c0…7800` |
| MaliciousV2 (attack fixture, never installed) | `0x2E34f5fB1423DCf03a27698eE3efdD01894802e6` | `0xe864b5b4…e3e3` |
| Guardian (ML-DSA-87 key, pinned) | `0x9E2BCF6f82F65CaCe4A68B5EabF764dC154B989e`, key hash `0x221d7e8f…8ce5` | – |
| Deployer / demo depositor | `0x6807A9109DD5092926a6F67b7B7d08b9F1c95Df8` | – |
| Precompiles | `pqcVerify` `0x0000000000000000000000000000000000000a01`, `pqcKeyStatus` `…0a02` | – |

Endpoints: EVM `https://evm-testnet.qore.host`, REST `https://api-testnet.qore.host`. Full hashes: `~/qorsentinel-demo/run2/record.json` (public; not in the repository) and the evidence file in §5.

## 2. ABIs

Generate from the pinned build (clone `7ff3175`; do not hand-copy):

```bash
cd contracts && forge inspect UpgradeLock abi --json      # also DemoVaultV1, DemoVaultV2
```

UpgradeLock surface: `executeUpgrade(address implementation, bytes data, uint256 deadline, bytes mldsaSignature)`; views `approvalMessage(implementation, data, nonce_, deadline)` and `approvalData(...)`, `nonce()`, `guardian()`, `guardianKeyHash()`, `proxy()`, `proxyAdmin()`, `expectedChainId()`, `status()` returning `(adminOwnedByLock, precompileLive, keyRegistered, algorithmId, keyProven, keyLength, keyMatchesPin, currentNonce)`; event `UpgradeExecuted(nonce, implementation, codehash, dataHash, submitter)`. Errors include `InvalidPqcSignature`, `ApprovalExpired`, `WrongChain`, `GuardianKey*`, `MalformedPrecompileResponse`, `PrecompileUnavailable`, `AdminNotOwnedByLock`.
Demo vault: `deposit()` (payable), `withdraw(uint256)`, `version()`, `owner()`, `totalDeposits()`, `initialize(address)`; V2 adds `depositCap()`, `initializeV2(uint256)`.

## 3. Integration instructions

1. **Approval message.** Sign `"qorechain-msg-v1|qorechain-diana|" ‖ canonical v1 text` (ARCHITECTURE §6), never raw bytes. Fields: lock, proxy, implementation, implementation code hash, calldata keccak, nonce, deadline, chain id. Build and check with `tools/src/approval-message.ts` and `approve.ts` (`npm run approve`); `lock.approvalMessage(...)` returns the on-chain bytes to compare.
2. **Submit.** Anyone may relay `executeUpgrade(implementation, data, deadline, signature)` (4627-byte ML-DSA-87 signature); authority is the signature, not the sender. The nonce increments on success (replay of the same approval reverts `InvalidPqcSignature`).
3. **Key.** Only from `pqcKeyStatus(guardian)` (registered, `algorithmId` 1, possession proven, 2592-byte key) and pinned by `guardianKeyHash`. Precompile argument order is `pqcVerify(pubkey, signature, message)`; the SDK order is `(publicKey, message, signature)`.
4. **Health.** `lock.status()` must be `true true true 1 true 2592 true <nonce>`; also check the ProxyAdmin owner is the lock and the proxy implementation slot (EIP-1967) is as expected.
5. **Frontend/CLI are untrusted:** the chain enforces. Simulate with `eth_call` first; fail closed on any precompile anomaly.
6. **Gas (observed on diana):** `executeUpgrade` success 358,715 gas (limit it at 700,000); a reverting call is mined as status 0 and charged about half its gas limit; gas price about 112.5 gwei; sender cap 150 gwei.

## 4. Verified scenario results (T3, live diana, 2026-11-30, nonces 20–27, blocks 11033511–11033615)

| ID | Result |
|---|---|
| LV-01 | chain `pqcVerify` true for the genuine signature; false with one bit changed; SDK offline true |
| D0 | deposit 0.01 QOR: status 1 |
| LV-03 | classical admin via ProxyAdmin: `OwnableUnauthorizedAccount` |
| LV-04 / LV-05 / LV-06 / LV-07 | forged signature / approval reused for MaliciousV2 / modified init calldata / replayed approval: all `InvalidPqcSignature`, state unchanged |
| **LV-02** | genuine approval relayed by the deployer: status 1; V1 → V2, `version` "2", lock nonce 1, cap 1e18 |
| LV-10 | direct `initializeV2`: `InvalidInitialization` |
| LV-09 | final state: lock green, owns the ProxyAdmin, nonce 1, V2 installed |
| LV-08 | transfer of 1 wei to `0x…dEaD` under a window scoped to the lock only: **`refused-by-window`** at broadcast; never mined, nonce 29 unused, state unchanged (§5) |

Offline tiers (T1/T2) are in PROGRESS.md and `docs/evidence/`. Hash-level evidence: `docs/evidence/DEMO/results/scenarios-reconciliation-2026-11-30.txt`.

## 5. LV-08 and the public evidence artifact

- **LV-08 (2026-11-30 15:04 UTC):** window opened (nonce 28, scoped to the lock, 300 blocks, 1 tx, 4,501 max value). The send of 1 wei to `0x000…dEaD` (hash `0x50fcc9be…8816`) was refused by the chain at broadcast; the sender recorded `refused-by-window` from a **recognised** refusal ("the window does not list" the recipient). The journal shows `sending` then `refused-by-window`; the hash is **not found on chain** and the nonce stayed 29 (pending = latest = sequence 29), so nothing was mined. State before = after. Do not link the hash to an explorer. The endpoint's own text is not stored (only a rebuilt description).
- **Window left live:** 0 of 1 used; it expires by itself at its expiry height. No emergency close was needed or sent.
- **Evidence artifact:** [`docs/evidence/DEMO/demo-evidence-diana-2026-11-30.json`](evidence/DEMO/demo-evidence-diana-2026-11-30.json) (schema `qorsentinel.demo-evidence/v1`, SHA-256 `447cd349…94ff`, commit `7ff3175`, built 15:05 UTC): `summary` total 9, matched 9, `notRun` empty, result `passed`; 4 read-only calls and 9 scenarios (D0, LV-03…07, LV-02, LV-10, LV-08); `label` and `trust` fields must be shown next to any result. Validated: schema fields as in [SCHEMA.md](evidence/DEMO/SCHEMA.md); public fields only (no secret words, no long opaque strings); scenario hashes equal the independent receipts. The frontend reads this one file for the Attack lab and Security & Evidence sections.
- **Final expenditure (uqor):** window fees 100,000 (scenarios) + 100,000 (LV-08), scenario transactions 197,841 (fees) + 10,000 (deposit value). Balance **93,088,800**. LV-08 phase cost **100,000** (window fee only; the transaction was refused, 4,501 reserve unspent). Attempt 2 total **1,004,325** of 1,800,000; cumulative **1,104,325** of 4,000,000; margin over the 92,293,125 floor **795,675**.

## 6. Security limitations (state these in the README and submission)

**Independent review: what exists, exactly.** None of it is an audit or a release clearance ([review record](reviews/README.md)).
- **SG-2 (Codex, independent of the implementer), 2026-11-27, commit `f83b521`:** contracts, tools and tests against INVARIANTS and THREAT_MODEL. Conditional; no Critical or High in the contracts under the documented assumptions; four Medium and two Low, remediated. `contracts/src` is unchanged between `f83b521` and the current commit. Not covered: live behaviour, tests needing private keys, full mutation reruns.
- **SG-2R (ChatGPT, exported package, no repository, build or chain access):** conditional pass on the remediation; a follow-up pass was **reported by the owner** (written report not in the repository); no live clearance.
- **Demonstration sender (Codex, round 4), 2026-11-29:** passed for the **disposable demonstration only**; verdict relayed by the owner, written report not in the repository. Not a clearance for a real stack or K2.
- **Self-reviews (Claude Code, not independent):** K2 gate and the demonstration sender (rounds 1–3).
- **Not covered by any review:** the live run itself beyond the reconciliation here; the frontend (not started when this handoff was written; built afterwards, see [PROGRESS.md](../PROGRESS.md) and [AUDIT.md](AUDIT.md) for current status).

**Deferred or not-run mandatory gates (do not claim them):**
- **QCAI two-stage audit** (G0C-15 access, Stage 1/2, `docs/AUDIT.md`): **not run**. Mandatory before submission per the plan; no audit report exists in the repository.
- **QoreX `signArbitrary`** (G0C-17): **not run** (owner deferred); the console's wallet-side signing path is untested.
- **K2 deployment gate:** the demonstration stack was **not** K2-gated (ADR-22/INV-20 scope); K2 tooling is independently unreviewed and unused.
- Submission items (video, featured image, final README claim check, rule re-verification, AI_USAGE) per [SUBMISSION_PLAN.md](SUBMISSION_PLAN.md).

**Remaining security limitations:**
- **Disposable stack, single-operator trust:** every chain fact comes from one endpoint; marker owner, so the 0.01 QOR deposit cannot be withdrawn. LV-08 shows the *window* refused the transaction, which is the scoped-EVM-window feature, not the lock.
- **Key loss or rotation makes the lock permanently inert** and strands ProxyAdmin ownership; no exit path was built (D-12 deferred, INV-19). The guardian's recovery secret is equivalent to the key.
- **The chain enforces; frontend and CLI are untrusted.** Only the arming snapshot reads are hash-bound; scenario snapshots, LV-08 and K2 read by number. diana's `requireCanonical` enforcement could not be demonstrated. `httpStatus` Info open. Evidence state fields are recorded as the endpoint returned them.
- **Scope of the guarantee** applies only to implementations without alternate upgrade paths (see README).
- **An approval authorises exactly one upgrade** and expires; the approvals of 29–30 Nov are expired or superseded and kept outside the repository (with all keys).
- **Measured on diana only on 2026-11-30:** one run of each scenario; reverting calls are mined as status 0 and charged about half the gas limit. No repeat-run or load testing.
- Testnet only; no mainnet deployment or claim.

## 7. Frontend start (what exists and what to read)
- Read: [UX_DESIGN.md](UX_DESIGN.md), [ARCHITECTURE.md](ARCHITECTURE.md) §6, [SCHEMA.md](evidence/DEMO/SCHEMA.md), the `frontend-ux` skill. Data: the evidence file above; live reads via the addresses in §1 (viem, `eth_call`; `status()` and `pqcKeyStatus` for the guarantee panel).
- Not available to the frontend: the guardian key or any approval file (outside the repository). A live approve/submit flow needs QoreX `signArbitrary` (G0C-17, not run); until it is tested, show the Approve/Submit screen as an offline CLI flow or a documented limitation, never as working.
- Gate rules still apply: nothing sends funds from the browser without the owner's authorisation; label every result with the evidence file's `label` and `trust`.
