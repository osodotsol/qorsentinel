# QCAI audit record

QoreChain Contract Auditor (QCAI) is an **automated AI assessment**. Both stages are complete (reports below). It is not an independent professional security audit, and no such audit has been carried out or is claimed; neither report is a certification. The AI-assisted reviews are listed in [reviews/README.md](reviews/README.md).

| Stage | Report | Status |
|---|---|---|
| Stage 1 | [audit/2026-12-02-stage1.pdf](audit/2026-12-02-stage1.pdf) | Run by the owner 2026-12-02. All four findings worked through below (2026-12-02) |
| Stage 2 | [audit/2026-12-02-stage2.pdf](audit/2026-12-02-stage2.pdf) | Run by the owner 2026-12-02 after the Stage 1 findings were worked through. 85/100, MEDIUM, four findings; mapped to the Stage 1 dispositions and one new Low finding investigated in section 7 |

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

Stage 2 follow-up (2026-12-02, same toolchain): the gas and fail-closed tests named in section 7 (`test_RevertWhen_GasBelowVerifyPrecheck`, `test_RevertWhen_PrecompileConsumesAllGas`, `test_VerifyPrecheck_MatchesDocumentedCost`, `test_Verify_SucceedsWithRealisticGas`, `test_LowGas_NeverPartiallyExecutes`, `test_Gas_ExecuteUpgrade_Breakdown`, `testFuzz_FZ03_EveryFaultCombinationFailsClosed`) and the eight Stage 1 regression tests: all passed. No new test was added and no production contract was changed, so the full suite was not re-run (it was 201/201 earlier the same day, source unchanged).

Not run: mutation testing of the new tests, live (T3) transactions after the audit, a third QCAI run.

## 6. Remaining limitations

- QCAI is automated; there is still no independent professional audit.
- Both QCAI stages are automated assessments of the same code; the second did not reduce the number or severity of findings (85/100, four findings, in both). Three findings recur and are dispositioned as in Stage 1; one Low finding is new in wording and was investigated (section 7).
- The link between the pasted text and the reported results rests on the owner's attestation (section 2).
- The reported locations `UpgradeLock.sol:378` (Stage 1) and `UpgradeLock.sol:289` (Stage 2) do not point at UpgradeLock code (sections 2 and 7); the Stage 2 location `PqcPrecompiles.sol:200` does.
- Accepted residual risks from this review: submitter timing and approval selection (S1-01, T-09), platform trust in the precompiles and registry (S1-03), no on-chain maximum deadline (S1-04). The wider limitations (single guardian, pinned key with no rotation or exit, irreversible arming, compatibility condition, testnet only, K2 incomplete) are in [SECURITY.md](../SECURITY.md) and on the Verification page.

## 7. Stage 2 report and findings

An earlier Stage 2 attempt returned to "Awaiting Input" without producing a report (reported by the owner, 2026-12-02). A later run **succeeded**; the report below is the only Stage 2 report and is the one assessed here.

### Report integrity

| Item | Value |
|---|---|
| File | `docs/audit/2026-12-02-stage2.pdf`, byte-for-byte copy of the owner's export (`QoreChain_Audit_QorSentinel — UpgradeLock Stage 2_1796251057941.pdf`; the original is unchanged) |
| SHA-256 | `2d9ad9cca83377cb19ec3ab6e788b6e9244c7ce23db6bb67bdf3486fda57aa9b` (equals the value the owner supplied; checked on the original and the copy) |
| Size | 9,929 bytes, one page |
| Generated | 2026-12-02 22:37:37 UTC (the PDF prints the viewer's local time, "11:37:37 PM"; the export file name carries the epoch-millisecond timestamp 1796251057941) |
| Contract name / setting | "QorSentinel — UpgradeLock Stage 2" / Blockchain: ethereum (the same setting as Stage 1) |
| Result | Score **85/100**, risk **MEDIUM**, quantum readiness "not scored for this setting", **4** findings: two Medium, one Low, one Informational |
| Pasted input | Not recorded by the PDF or by the owner in this record. `contracts/src` has not changed since the SG-2 review commit `f83b521`, so any flattening of the current source is the Stage 1 input (SHA-256 `0641ba95…067a`, section 2). The Stage 2 location `PqcPrecompiles.sol:200` matches the current source (the declaration of `_staticcallBounded`), which is consistent with that |

### Findings and dispositions

Severities are QCAI's, unchanged. Stage 2 contains no finding of Critical or High severity.

| ID | Severity (QCAI) | Finding (location as reported) | Relation to Stage 1 | Disposition |
|---|---|---|---|---|
| QCAI-S2-01 | MEDIUM | Missing access control on upgrade function (`UpgradeLock.sol:289`) | Recurs: same recommendation as QCAI-S1-01 | **Intentional design**, as QCAI-S1-01 (section 3). Unchanged evidence and tests; residual risk T-09 accepted |
| QCAI-S2-02 | MEDIUM | Potential overflow in nonce management (`UpgradeLock.sol:289`) | Recurs: same as QCAI-S1-02, with a new suggestion (`SafeCast`) | **False positive**, as QCAI-S1-02. `SafeCast` guards narrowing conversions; the nonce is a `uint256` incremented with checked arithmetic (`UpgradeLock.sol:128`) and no narrowing cast touches it (the only casts in the lock and library are range-checked `uint160` and `uint8` conversions at `UpgradeLock.sol:214` and `PqcPrecompiles.sol:179`). The boundary tests of Stage 1 stand |
| QCAI-S2-03 | LOW | Precompile call gas limiting (`PqcPrecompiles.sol:200`) | New wording; related to QCAI-S1-03 (precompile call safety) | **Mitigated by the existing fail-closed, atomic design; liveness-only residual risk accepted.** Investigation below. Not a confirmed defect; no contract change |
| QCAI-S2-04 | INFO | Deadline validation timing (`UpgradeLock.sol:289`) | Recurs: same as QCAI-S1-04; QCAI itself calls the behaviour "acceptable for the intended use case" | **Intentional design**, as QCAI-S1-04. Residual: no on-chain maximum deadline |

**About the reported locations.** `UpgradeLock.sol` has 216 lines, so `UpgradeLock.sol:289` is not a line of that file. Line 289 of the flattened Stage 1 input is an OpenZeppelin helper (`LowLevelCall.callNoReturn`). As in Stage 1, the three findings sharing that location were analysed against the functions their titles describe (`executeUpgrade`, the nonce increment, the deadline check), whose real lines are cited in section 3. The location `PqcPrecompiles.sol:200` is genuine.

### QCAI-S2-03 — Precompile call gas limiting (LOW)

**Recommendation (QCAI):** implement dynamic gas estimation or use a higher safety margin for precompile calls.

**Source.** `_staticcallBounded` ([PqcPrecompiles.sol:200-220](../contracts/src/libraries/PqcPrecompiles.sol#L200-L220)):
- Gas is **not capped**: the call is `staticcall(gas(), …)` ([:210](../contracts/src/libraries/PqcPrecompiles.sol#L210)), so the precompile receives all gas remaining after the EIP-150 63/64 rule. There is no fixed stipend that could starve it.
- A **pre-check** at [:205](../contracts/src/libraries/PqcPrecompiles.sol#L205) requires `gasleft() >= innerGas + innerGas/63 + 5,000` (`CALL_OVERHEAD_GAS`, [:35](../contracts/src/libraries/PqcPrecompiles.sol#L35)), where `innerGas` is the documented cost: 25,000 + 8 per input byte for `pqcVerify`, 2,500 for `pqcKeyStatus` ([:31-33](../contracts/src/libraries/PqcPrecompiles.sol#L31-L33)). Below it, the status is UNAVAILABLE and `executeUpgrade` reverts with `PrecompileUnavailable`; it never reaches the precompile starved.
- A failed call or an empty return is UNAVAILABLE ([:213](../contracts/src/libraries/PqcPrecompiles.sol#L213)), an oversized return is MALFORMED ([:214](../contracts/src/libraries/PqcPrecompiles.sol#L214)), and only an explicit canonical `true` from `pqcVerify` authorises.

**Evidence.**
- Existing tests, all re-run and passing: `test_RevertWhen_GasBelowVerifyPrecheck` (80,000 gas cannot pass the pre-check), `test_RevertWhen_PrecompileConsumesAllGas`, `test_VerifyPrecheck_MatchesDocumentedCost` (formula within the 80,000 to 95,000 band observed live), `test_Verify_SucceedsWithRealisticGas`, `test_LowGas_NeverPartiallyExecutes` (every gas limit from 60,000 in 10,000 steps fails closed with nothing changed until the first success at 400,000 in the mocked setting; the same approval then succeeds, so a failed under-gassed attempt does not consume it), `test_Gas_ExecuteUpgrade_Breakdown`, and `testFuzz_FZ03_EveryFaultCombinationFailsClosed` (256 runs).
- Derived cost (`test_Gas_ExecuteUpgrade_Breakdown`): the documented `pqcVerify` cost for a real-size input is 88,364 gas with warm access and `pqcKeyStatus` 2,600; derived execution gas on diana **356,585**, total transaction about 453,165 including 21,000 base and calldata.
- **Live (T3):** the authorised upgrade LV-02 on diana (block 11,033,593) used **358,715** gas under a limit of 700,000, 0.6 % above the derived figure, so the documented formula matches the live cost. The refused-by-contract scenarios (LV-04 to LV-07) ran under a limit of 600,000 and were decided by the contract, not by gas.

**Analysis.** The recommendation addresses a liveness question, not a safety one. Every insufficient-gas path (pre-check, inner failure, or running out of gas in the outer transaction) reverts the whole transaction: the nonce, the implementation and the ProxyAdmin ownership are unchanged and the approval stays valid until its deadline. No path accepts a signature without a canonical `true`. A larger margin would only move the point at which an under-gassed submission is rejected, and a dynamic estimate would add code to the security-critical path (and require a contract change, redeployment and new evidence) without a safety gain.

**Residual risk (accepted).**
- Submitters must supply enough gas. The tools used 700,000 for the live upgrade; the derived need is about 453,000 in total.
- If QoreChain changes the precompile's gas cost materially above the documented formula, submissions made at the minimum gas would revert (as `PrecompileUnavailable`, indistinguishable from an unavailable precompile) until callers supply more gas. This affects availability of upgrades, never authorisation.
- Not directly tested: a verifier whose real cost exceeds the documented formula by a chosen margin, at exactly the pre-check gas. It is covered indirectly by the gas sweep and the consume-all-gas test.

### What this record does and does not claim

- Both QCAI stages are complete and their reports are preserved unchanged. Every finding in both reports has a documented disposition and, where applicable, tests; no production contract was changed.
- Stage 2 did not clear the findings: it returned the same score, risk level and number of findings as Stage 1, three of them recurring. The dispositions rest on the analysis in this file, not on QCAI accepting them.
- QCAI is an automated AI assessment. Neither report is an independent professional audit or a certification, and the findings remain subject to the limits in section 6.

Remaining documentation items from the FAQ: a README line (present) and a "How it's made" line on the project page pointing to this file.
