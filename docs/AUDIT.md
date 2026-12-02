# QCAI audit record

QoreChain Contract Auditor (QCAI) is an **automated AI assessment**. It is not an independent professional security audit, and no such audit has been carried out or is claimed. The AI-assisted reviews are listed in [reviews/README.md](reviews/README.md).

| Stage | Report | Status |
|---|---|---|
| Stage 1 | [audit/2026-12-02-stage1.pdf](audit/2026-12-02-stage1.pdf) | Run by the owner 2026-12-02. All four findings worked through below (2026-12-02) |
| Stage 2 | **None. No report exists.** | **Incomplete.** The owner attempted it on the Diana testnet setting; the auditor returned to "Awaiting Input" without producing a report, and the audit search returned no matching results (reported by the owner, 2026-12-02; section 7). No exemption, waiver or successful Stage 2 is claimed |

## 1. Stage 1 report integrity

| Item | Value |
|---|---|
| File | `docs/audit/2026-12-02-stage1.pdf`, byte-for-byte copy of the owner's export (`QoreChain_Audit_QorSentinel — UpgradeLock_1796183056389.pdf`; the original is unchanged) |
| SHA-256 | `39e7503a4109e59d2c4558c101076dedf0db54033fc77eb0ec87c3181155fc7d` (equals the value the owner supplied; checked on the original and the copy) |
| Size | 9,907 bytes, one page |
| Generated | 2026-12-02 03:44:16 UTC (the PDF prints the viewer's local time, "12/2/2026, 4:44:16 AM"; the export file name carries the epoch-millisecond timestamp 1796183056389) |
| Contract name / setting | "QorSentinel — UpgradeLock" / Blockchain: ethereum (the EVM/Solidity setting) |
| Result | Score **85/100**, risk **MEDIUM**, quantum readiness "not scored for this setting" (expected for EVM settings), **4** findings |

## 2. Audited source and compiler configuration

| Item | Value |
|---|---|
| Input pasted into QCAI | `forge flatten src/UpgradeLock.sol` (UpgradeLock, PqcPrecompiles, ApprovalMessage, interfaces and the imported OpenZeppelin 5.6.1 sources) |
| Flattened file | `UpgradeLock.flat.sol` (repository root, untracked, listed in `.git/info/exclude`): 4,786 lines, 190,658 bytes, SHA-256 `0641ba95d54ed60cf7446dd3ecb358d5be919676ffdb50dd41a53af04229067a` |
| Reproduced 2026-12-02 | `forge flatten` at HEAD `0660950` gives the identical SHA-256 |
| Contract source history | `contracts/src` last changed in `bfd9adb`; identical to the SG-2 reviewed commit `f83b521` |
| Compiler | solc **0.8.28**, EVM **cancun**, optimizer **on, 200 runs** (`contracts/foundry.toml`); Foundry 1.10.0 |
| Deployed lock (diana) | `0xAd95975E775A5a14Fc068762DE27Cb7e93235D3f`: `eth_getCode` at block 11,151,486 equals the local build's runtime (6,836 bytes) with its 19 immutable references masked; keccak256 of the masked runtime `0x751ecde907836ead9b2f1871883c25b76e170169bc878f9bf07015fdd36ac568` |
| Limit of this evidence | The PDF does not embed a hash of the pasted text. That the owner pasted exactly this file is the owner's attestation, made at preparation time (PROGRESS, 2026-12-01). Everything after the paste is mechanically checked above |

**About the reported location.** All four findings cite `UpgradeLock.sol:378`. In the pasted file, line 378 lies inside OpenZeppelin's `LowLevelCall.returnData()` (lines 374–381); `contracts/src/UpgradeLock.sol` has 216 lines. The location therefore does not identify code. Each finding was analysed against the functions its title and recommendation describe, citing the real source lines.

## 3. Findings and dispositions

Severities are QCAI's, unchanged.

| ID | Severity (QCAI) | Finding | Disposition | Contract change | Regression tests (new) |
|---|---|---|---|---|---|
| QCAI-S1-01 | MEDIUM | Missing access control on critical functions | **Intentional design**: not a vulnerability under the security model; residual risks accepted (T-09) | None | `test_Regression_QCAI_S1_01_CallerWithoutExactApprovalCannotUpgrade`, `test_Regression_QCAI_S1_01_FrontRunCopyExecutesOnlyTheApprovedUpgrade` |
| QCAI-S1-02 | MEDIUM | Potential integer overflow in nonce management | **False positive** | None | `test_Regression_QCAI_S1_02_NonceMaxMinusOneIncrementsToMax`, `test_Regression_QCAI_S1_02_NonceAtMaxRevertsCheckedAndNeverWraps`, `test_Regression_QCAI_S1_02_ApprovalForWrappedNonceIsRefused` |
| QCAI-S1-03 | LOW | Precompile call safety | **Mitigated** by the existing fail-closed design; platform trust is an **accepted residual risk** | None | `test_Regression_QCAI_S1_03_EveryPrecompileFaultFailsClosedWithoutSuccessEvent` |
| QCAI-S1-04 | INFO | Deadline validation timing | **Intentional design**; no on-chain maximum lifetime is an **accepted residual risk** | None | `test_Regression_QCAI_S1_04_ExpiryBoundaries`, `test_Regression_QCAI_S1_04_FarFutureDeadlineAcceptedButSupersededByNonce` |

New tests: [contracts/test/regression/QCAIStage1Regression.t.sol](../contracts/test/regression/QCAIStage1Regression.t.sol) (T1, mocked precompiles). No production contract was modified.

### QCAI-S1-01 — Missing access control on critical functions (MEDIUM)

**Recommendation (QCAI):** add explicit access control modifiers so that only authorised entities can trigger upgrades.

**Source.** `executeUpgrade` ([UpgradeLock.sol:97-133](../contracts/src/UpgradeLock.sol#L97-L133)) is `external nonReentrant` with no caller check, by design: submission is permissionless (ADR-04; INVARIANTS "Terms": the submitter chooses only *when*, before the deadline, and pays gas). Authority is the guardian's ML-DSA-87 signature over the canonical message, which binds chain id, lock, proxy, implementation, `EXTCODEHASH(implementation)` computed on chain, `keccak256(data)`, the current nonce and the deadline ([UpgradeLock.sol:185-202](../contracts/src/UpgradeLock.sol#L185-L202), [:111](../contracts/src/UpgradeLock.sol#L111), [:125](../contracts/src/UpgradeLock.sol#L125)). The key comes only from `pqcKeyStatus(guardian)` and must hash to the immutable pin ([:120-122](../contracts/src/UpgradeLock.sol#L120-L122)). The other external functions are views (`approvalData`, `approvalMessage`, `status`); there are no setters and no owner (`test_Surface_NoOtherMutatingEntryPoints`).

| Threat examined | Result | Evidence |
|---|---|---|
| Unauthorised caller | Needs a signature that verifies under the pinned key; any other bytes revert `InvalidPqcSignature` | `test_RevertWhen_SignatureForged`, `test_RevertWhen_SignedByAnotherKey`, `test_RevertWhen_CallerRoleIsIrrelevantForInvalidApprovals`, `testFuzz_FZ01_ArbitrarySignatureNeverUpgrades`, new `…_CallerWithoutExactApprovalCannotUpgrade` |
| Approval bypass via the ProxyAdmin or proxy | ProxyAdmin owned by the lock; former admin and anyone else refused | `test_RevertWhen_FormerAdminCallsProxyAdminDirectly`, `test_RevertWhen_AnyoneCallsProxyUpgradeDirectly`, `invariant_IV03_ProxyAdminOwnerIsAlwaysTheLock` |
| Altered parameters | Every signed byte is bound; any change reverts | `testFuzz_RevertWhen_SubmittedFieldsDiffer`, `test_FZ02_EveryByteOfTheMessageIsBound_Part1…4`, `test_RevertWhen_ImplementationSwapped`, `test_RevertWhen_CalldataModified`, `test_RevertWhen_ImplementationCodeChangedAfterSigning`, `test_T2_ModifiedDeadlineRejected` |
| Front-running a pending submission | The copier can only execute the exact approved upgrade; the original then reverts and changes nothing; the outcome is identical | `test_PermittedSubmission_SubmitterNeverChangesTheOutcome`, new `…_FrontRunCopyExecutesOnlyTheApprovedUpgrade` |
| Replay | Nonce consumed before the external call; replay reverts | `test_RevertWhen_ApprovalReplayed`, `test_T2_ReplayAfterExecutionRejectedAsSdkRejects`, `invariant_IV02_NonceCountsExactlyTheSuccessfulUpgrades` |
| Unintended state change | Any failure reverts the whole call (atomic); reentrancy from the initialiser refused | `test_LowGas_NeverPartiallyExecutes`, `test_RevertWhen_InitializerReverts_EverythingRollsBack`, `test_RevertWhen_InitializerReentersExecuteUpgrade` |

**Would a caller restriction help?** No. It would add a classical-key (ECDSA) gate in front of the post-quantum authority: it cannot strengthen INV-02 (no classical key may *suffice*), it adds a key whose loss or compromise blocks upgrades, it needs a role and therefore a setter or a second immutable binding, and it requires a contract change, redeployment and new evidence.

**Disposition: intentional design.** Accepted residual risks, already recorded as T-09: (1) whoever holds a valid approval chooses *when* it runs before the deadline, so an approval that leaks early can be executed early; (2) if several approvals exist for the same nonce, whoever submits first chooses which one runs (the new far-future test shows the second approval dies once the nonce moves). Mitigation is procedural: one approval at a time, short deadlines (the approval tools cap them at 7 days).

### QCAI-S1-02 — Potential integer overflow in nonce management (MEDIUM)

**Recommendation (QCAI):** implement overflow protection for the nonce increment, or add checks to prevent reaching the maximum value.

**Source.** `uint256 public nonce` ([UpgradeLock.sol:33](../contracts/src/UpgradeLock.sol#L33)) is the only state variable (storage slot 0). The increment is `nonce = usedNonce + 1;` ([:128](../contracts/src/UpgradeLock.sol#L128)), compiled with solc 0.8.28, where arithmetic is checked by default; `contracts/src` contains no `unchecked` block. It runs only after the signature verified and at most once per successful upgrade.

**Analysis.** At `nonce == 2^256 − 1` the increment reverts with `Panic(0x11)`, which undoes the entire transaction (upgrade, event and increment): the nonce cannot wrap. The message is built with the current nonce ([:110-111](../contracts/src/UpgradeLock.sol#L110-L111)), so an approval for the value a wrap would produce (0) does not verify. Reaching the maximum requires 2^256 − 1 successful guardian-approved upgrades, which is not achievable; if it were, the outcome is that no further upgrade is possible (fail closed), never a replay.

**Tests (new, passing):** max − 1 → max succeeds; at max a *valid* approval reverts with the arithmetic panic, no `UpgradeExecuted` is emitted, nonce, implementation and ownership are unchanged; at max an approval for nonce 0 is refused with `InvalidPqcSignature`. Existing: `invariant_IV02_NonceCountsExactlyTheSuccessfulUpgrades`, `test_ExecuteUpgrade_SequentialApprovals`, `testFuzz_FZ01_ApprovalForAnotherNonceNeverUpgrades`.

**Disposition: false positive.** Overflow protection already exists (checked arithmetic) and the boundary is now tested. No change.

### QCAI-S1-03 — Precompile call safety (LOW)

**Recommendation (QCAI):** add additional safety checks and logging for precompile interactions.

**Source.** All precompile access goes through [PqcPrecompiles.sol](../contracts/src/libraries/PqcPrecompiles.sol):
- One bounded `staticcall` ([:200-220](../contracts/src/libraries/PqcPrecompiles.sol#L200-L220)): a gas pre-check against the documented cost under the 63/64 rule ([:205](../contracts/src/libraries/PqcPrecompiles.sol#L205)); a failed call or empty return is UNAVAILABLE (an inactive precompile returns success with empty data on diana) ([:213](../contracts/src/libraries/PqcPrecompiles.sol#L213)); a return above the bound (32 B verify, 4,096 B key status) is MALFORMED and never copied ([:214](../contracts/src/libraries/PqcPrecompiles.sol#L214)).
- Canonical decoders: verify accepts exactly 32 bytes holding 0 or 1 ([:123-131](../contracts/src/libraries/PqcPrecompiles.sol#L123-L131)); key status accepts only the canonical `(bool, uint8, bytes, bool)` encoding with clean words, offset 0x80, exact length and zero padding ([:137-184](../contracts/src/libraries/PqcPrecompiles.sol#L137-L184)).
- Policy checks: registered, algorithm 1 (ML-DSA-87), possession proven, 2,592-byte key ([:65-75](../contracts/src/libraries/PqcPrecompiles.sol#L65-L75)); signature 4,627 bytes and an explicit canonical `true` ([:79-87](../contracts/src/libraries/PqcPrecompiles.sol#L79-L87)); key hash equal to the immutable pin ([UpgradeLock.sol:120-122](../contracts/src/UpgradeLock.sol#L120-L122)).
- Precompile argument order `pqcVerify(pubkey, signature, message)` ([:99](../contracts/src/libraries/PqcPrecompiles.sol#L99)); lowercase addresses ([:19-20](../contracts/src/libraries/PqcPrecompiles.sol#L19-L20)).

**On "logging".** A failing path reverts, and a revert discards every log, so an event cannot record a failed precompile interaction. Failures are reported in the revert data instead, each with a distinct error: `PrecompileUnavailable(address)`, `MalformedPrecompileResponse(address)`, `InvalidPqcSignature`, `GuardianKeyNotRegistered`, `GuardianKeyWrongAlgorithm`, `GuardianKeyNotProven`, `GuardianKeyWrongLength`, `GuardianKeyMismatch(pinned, actual)`. Success emits `UpgradeExecuted`, and `status()` ([UpgradeLock.sol:143-178](../contracts/src/UpgradeLock.sol#L143-L178)) exposes non-reverting diagnostics, including a liveness probe that requires a canonical `false` for an all-zero signature.

**Tests.** Existing: `test_RevertWhen_PrecompilesUnavailableOrMalformed`, `test_RevertWhen_GuardianKeyFlagsFail`, `test_RevertWhen_RegistryKeyDiffersFromPin`, `test_LowGas_NeverPartiallyExecutes`, the 43 tests of `PqcPrecompiles.t.sol` (inactive, empty, wrong length, non-boolean word, revert, all-gas consumption, gas pre-check, return bombs, the non-canonical matrix, dirty padding, legacy three-output shape, `abi.decode`-lenient shapes), fuzz `testFuzz_FZ03_*` (every fault combination fails closed), regressions SG2-L01 and K1-T01/T03, and genuine signatures `test_TCN10_BitFlippedGenuineSignaturesRejected`, `test_TCG02_GenuineSignatureOfAnotherRegisteredKeyRejectedByPin`, `test_T2_TamperedPublicKeyRejected`. New: one test drives eight faults through `executeUpgrade` with a valid approval present (verify false, non-canonical, reverting, inactive; key unregistered, unproven, different fingerprint, dirty encoding) and asserts the specific error, no `UpgradeExecuted`, and unchanged nonce, implementation and ownership; a control then succeeds.

**Missing protection found:** none. **Residual trust assumptions (accepted, SECURITY.md "Platform trust"):** the correctness of QoreChain's ML-DSA-87 verifier and key registry (a verifier that wrongly returns `true` cannot be detected by any contract); governance can deactivate the precompiles, which makes the lock fail closed (no upgrades) while they are inactive, and they are inactive on mainnet; the gas pre-check uses documented costs as a lower bound only (all gas is forwarded, so a higher real cost ends as UNAVAILABLE, never as acceptance).

**Disposition: mitigated** (existing design), with the platform-trust items as accepted residual risk. No change.

### QCAI-S1-04 — Deadline validation timing (INFO)

**Recommendation (QCAI):** consider a more robust time-based validation mechanism if critical.

**Source.** `if (block.timestamp > deadline) revert ApprovalExpired(deadline, block.timestamp);` ([UpgradeLock.sol:108](../contracts/src/UpgradeLock.sol#L108)), checked before any other work except the chain id. Policy INV-04 / T-06: valid while `block.timestamp <= deadline` (inclusive). ADR-06 chose timestamps because diana's block time is variable (about 1.3 s), so a block-number deadline would be less predictable.

**Analysis.** The timestamp is set by the chain's block production, not by the submitter. Any validator-side deviation is seconds, against deadlines of minutes to hours, and can only move an already-approved window slightly. Off chain, the approval tool and the website refuse a clock that differs from the network by more than 120 s and a deadline more than 7 days ahead (`MAX_CLOCK_SKEW_SECONDS`, `MAX_TTL_SECONDS` in `tools/src/approve.ts` and `frontend/src/app/secure/prepare.ts`).

**Tests.** Existing: `test_Deadline_ExactTimestampAccepted`, `test_RevertWhen_DeadlinePassed`, `test_T2_ModifiedDeadlineRejected`. New: before (−1 s) and at the deadline accepted, +1 s refused with `ApprovalExpired` and nothing changed; a far-future (`type(uint256).max`) deadline is accepted on chain but is single-use and dies as soon as any other approval moves the nonce.

**Disposition: intentional design.** Accepted residual risk: the contract does not cap how far ahead a deadline may be; the cap is enforced by the approval tooling and by the guardian's review of the signed text. No change.

## 4. Post-quantum design (where the precompiles are used)

| Call | Where | What it protects | Tests |
|---|---|---|---|
| `pqcKeyStatus(guardian)` (0x…0a02) | Constructor ([UpgradeLock.sol:60-61](../contracts/src/UpgradeLock.sol#L60-L61)): the key must be registered, proven, ML-DSA-87, 2,592 B and equal to the pin at deployment. `executeUpgrade` ([:120-122](../contracts/src/UpgradeLock.sol#L120-L122)): the key used for verification is read from the registry in the same transaction and must equal the pin (no caller-supplied key, INV-06/07). `status()` diagnostics | Key substitution, unregistered or unproven keys, a rotated key (lock becomes inert) | `test_RevertWhen_ConstructorKeyDoesNotMatchPin`, `test_RevertWhen_GuardianKeyFlagsFail`, `test_RevertWhen_RegistryKeyDiffersFromPin`, `test_RotationMakesLockPermanentlyInert`, SG2-L01 regressions |
| `pqcVerify(pubkey, signature, message)` (0x…0a01) | `executeUpgrade` ([:125](../contracts/src/UpgradeLock.sol#L125)) over `"qorechain-msg-v1|qorechain-diana|" ‖ canonical v1 text` ([ApprovalMessage.sol](../contracts/src/libraries/ApprovalMessage.sol)); `status()` liveness probe | That exactly this upgrade was approved by the guardian's ML-DSA-87 key | `test_ExecuteUpgrade_ValidApprovalUpgrades`, fuzz FZ01/FZ02, T2 genuine-signature suite (`test_TCP04_GenuineApprovalExecutesThenGenuineRollback`, `test_T2_DomainSeparation`, …); live: LV-01/LV-02 on diana (evidence 2026-11-30) |

## 5. Test results (actual, 2026-12-02, WSL, Foundry 1.10.0, solc 0.8.28)

| Run | Tier | Result |
|---|---|---|
| `forge test --match-contract QCAIStage1RegressionTest` | T1 | **8/8 passed** |
| `forge test` (full contract suite, default profile: fuzz 256 runs, invariant 64 × 32) | T1/T2 | **201/201 passed**, 13 suites (the earlier 193 plus the 8 new) |
| `forge fmt --check` (repository) | — | clean |
| Flatten reproducibility, deployed-code comparison | T3 read-only | identical (section 2) |

Not run: a completed Stage 2 assessment (the attempt produced no report, section 7), mutation testing of the new tests, live (T3) transactions.

## 6. Remaining limitations

- QCAI is automated; there is still no independent professional audit.
- QCAI Stage 2 is incomplete: the attempt produced no report (section 7). Only Stage 1 exists.
- The link between the pasted text and the reported results rests on the owner's attestation (section 2).
- The reported location `UpgradeLock.sol:378` does not point at UpgradeLock code (section 2).
- Accepted residual risks from this review: submitter timing and approval selection (S1-01, T-09), platform trust in the precompiles and registry (S1-03), no on-chain maximum deadline (S1-04). The wider limitations (single guardian, pinned key with no rotation or exit, irreversible arming, compatibility condition, testnet only, K2 incomplete) are in [SECURITY.md](../SECURITY.md) and on the Verification page.

## 7. Stage 2 status: incomplete

**What happened (as reported by the owner, 2026-12-02).** Stage 2 was attempted on the Diana testnet setting. The auditor returned to "Awaiting Input" without producing a report, and a search of the audit list returned no matching result. There is therefore **no Stage 2 report, no Stage 2 score and no Stage 2 finding list**, and `docs/audit/` holds only the Stage 1 report. This record does not rely on any Stage 2 output.

**What this record does and does not claim.**
- Every Stage 1 finding has a documented disposition, evidence and passing tests (sections 3 and 5); no contract change was needed.
- The hackathon FAQ defines Stage 2 as "a second QCAI run after you have worked through every Stage 1 finding". That second run has **not** been completed. This repository does not claim that the requirement is met, does not claim an exemption, and does not present Stage 1 as Stage 2.
- Any statement about QCAI elsewhere in this repository should read: Stage 1 complete (85/100, four findings, all analysed); Stage 2 attempted and incomplete (no report).

**If Stage 2 is retried.** Submit the same flattened file (SHA-256 `0641ba95…067a`, section 2) with the same "Ethereum (EVM/Solidity)" setting and, if it succeeds, save the export as `docs/audit/<date>-stage2.pdf`, record its SHA-256 here, and map any new findings in the same way. A failed or empty attempt should be recorded in this section, not in the findings table.

Remaining documentation items from the FAQ: a README line (present) and a "How it's made" line on the project page pointing to this file.
