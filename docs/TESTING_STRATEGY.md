# Testing Strategy and Test Matrix

Purpose: define, before implementation, which tests prove which requirement or invariant, at which tier, and which tests block each milestone. Test counts and coverage percentages are reported but **never** substitute for this matrix.

## 1. Test tiers (always label results by tier)

| Tier | Name | What is real | What is mocked | Proves |
|---|---|---|---|---|
| **T1** | Mocked-crypto unit/fuzz/invariant (Foundry) | Contract logic, OZ proxy, ProxyAdmin | Precompiles via `vm.etch` (configurable mock: return true/false/empty/malformed/revert, key flags) | Control flow, bindings, fail-closed paths, atomicity |
| **T2** | Genuine offline ML-DSA-87 | Real FIPS-204 signatures from `@qorechain/sdk` over the **exact bytes the contract builds** | The verifier inside Foundry (a fixture-checking mock accepts only SDK-verified triples) | Message bytes are byte-identical; real signatures for the right bytes pass and altered bytes fail (verified in Node by the SDK) |
| **T3** | Live diana | Precompiles, key registry, window, transactions | Nothing | Platform behaviour; end-to-end evidence |

Reporting rule: "N tests passed" must always be split by tier, for example "T1: 41, T2: 9, T3: 7 scenarios". A T1 pass must never be described as "verified ML-DSA-87".

## 2. Fixtures

| Fixture | Content | Generation |
|---|---|---|
| FX-1 `test/vectors/approval-v1.json` | Field inputs → expected `data` hex → full message hex (golden vectors, ≥ 5 cases incl. empty calldata, max nonce, large deadline) | Node builder, cross-checked by a Foundry test against `approvalMessage` |
| FX-2 `test/vectors/sigs/*.json` | Test-only keypairs' **public** keys, signatures over FX-1 messages, plus tampered variants (message bit-flip, signature bit-flip, wrong key) with expected SDK verdicts | `tools/fixtures/gen.ts` using SDK `generatePqcKeypair` (test keys only, generated fresh, never used on chain; secret keys are not written). Implemented at I as one file, `sigs/upgrade-v1.json`, with the SDK verdict per triple; checked by `tools/test/fixtures.test.ts`, `contracts/test/t2/` and, read-only on diana, `npm run live:verify`. The CLI path is also checked end to end on a local anvil node (`npm run test:e2e`; CI job `local-integration`, added 2026-11-26 with owner approval). Live checks stay manual |
| FX-3 Deterministic deployment | Fixed deployer, addresses from nonces (so FX-1 lock/proxy addresses match the tests) | Foundry `setUp` |
| FX-4 Live evidence | `docs/evidence/<date>-<scenario>.json`: tx hash, block, status, gas used, before/after implementation slot, RPC URL, git commit | Demo scripts (milestone L) |

## 3. Test matrix

`Pri` = M (blocking for its milestone) / S. `Tier` = T1/T2/T3. The milestone column says where the test must first pass.

### 3.1 Positive

| ID | Test | Covers | Tier | Pri | Milestone |
|---|---|---|---|---|---|
| TC-P01 | Valid approval upgrades V1→V2; `version()=="2"`; event fields correct; nonce 0→1 | FR-02, INV-01, INV-03 | T1 | M | H |
| TC-P02 | Third party (not the guardian) submits a valid approval | FR-07, T-09 | T1 | M | H |
| TC-P03 | Upgrade with bound init calldata (`initializeV2`) runs exactly once | FR-04, INV-14 | T1 | M | H |
| TC-P04 | Real SDK signature (FX-2) over the contract-built bytes accepted by the fixture verifier; executes | INV-01, INV-12 | T2 | M | I |
| LV-01 | Live: `pqcVerify` `eth_call` accepts a valid SDK signature over a QoreSign-prefixed message | A-01 | T3 | M | C (G0C-02) |
| LV-02 | Live: legitimate upgrade tx on diana; implementation slot and `version()` change | SM-1 | T3 | M | L |

### 3.2 Negative (each asserts revert **and** unchanged state per INV-11)

| ID | Test | Covers | Tier | Pri | Milestone |
|---|---|---|---|---|---|
| TC-A01 | Former admin EOA calls `ProxyAdmin.upgradeAndCall` after migration → `OwnableUnauthorizedAccount` | T-01, INV-02 | T1 | M | H |
| TC-A02 | Former admin calls `transferOwnership`/`renounceOwnership` on PA → revert | T-18 | T1 | M | H |
| TC-A03 | Anyone calls `upgradeToAndCall` on the proxy (non-admin route) → revert | T-21 | T1 | M | H |
| TC-N01 | Random/forged 4,627-byte signature → `InvalidPqcSignature` | T-02 | T1+T2 | M | H/I |
| TC-N02 | Signature by a different (attacker-registered) key → rejected | T-10 | T2 | M | I |
| TC-N03 | Genuine approval, different implementation address → rejected | T-03 | T1+T2 | M | H/I |
| TC-N04 | Same implementation address, code changed (etch new code) → rejected via codehash | T-03, ADR-07 | T1 | M | H |
| TC-N05 | Genuine approval, modified calldata (one byte) → rejected | T-04 | T1+T2 | M | H/I |
| TC-N06 | Replay the same approval after success → rejected | T-05 | T1 | M | H |
| TC-N07 | Approval for lock A submitted to lock B (same guardian) → rejected | T-07 | T1 | M | H |
| TC-N08 | Approval naming another proxy → rejected | T-07 | T1 | M | H |
| TC-N09 | Deploy on chain id ≠ 9800 → constructor reverts; approval with another chain id → rejected | T-08 | T1 | M | H |
| TC-N10 | Altered signature (bit flip in a genuine signature) → rejected | G0C-05 analogue | T2 | M | I |
| TC-N11 | `msg.value > 0` → revert (non-payable) | INV-10 | T1 | M | H |
| LV-03…LV-07 | Live: classical direct upgrade (TC-A01), forged signature (N01), modified implementation (N03), modified calldata (N05), replay (N06), each as a mined status-0 tx (A-05) or, if the chain will not mine it, a recorded `eth_call` revert plus an explanation | SM-2 | T3 | M | L |
| LV-08 | Live: tx from the relayer to an address outside `allowed_targets` refused by the chain; window read-back shows the scope | HR-21 | T3 | M | L |

### 3.3 Boundary

| ID | Test | Covers | Tier |
|---|---|---|---|
| TC-B01 | `block.timestamp == deadline` → accepted | INV-04 | T1 |
| TC-B02 | `deadline + 1` → `ApprovalExpired` | INV-04 | T1 |
| TC-B03 | Signature length 4626 / 4628 / 0 → `BadSignatureLength` | INV-07 | T1 |
| TC-B04 | Implementation with no code (EOA/zero) → `NotAContract` | FR-02 | T1 |
| TC-B05 | Empty calldata vs non-empty calldata hash encodings | INV-12 | T1 |
| TC-B06 | Nonce at large values (decimal encoding width) | INV-12 | T1 |

### 3.4 Key status and fail-closed precompile handling

| ID | Test | Covers | Tier |
|---|---|---|---|
| TC-K01 | `registered=false` → `GuardianKeyNotRegistered` | INV-07 | T1 |
| TC-K02 | `possessionProven=false` → `GuardianKeyNotProven` | INV-07 | T1 |
| TC-K03 | `algorithmId != 1` → `GuardianKeyWrongAlgorithm` | INV-07 | T1 |
| TC-K04 | pubkey length ≠ 2592 → `GuardianKeyWrongLength` | INV-07 | T1 |
| TC-F01 | Precompile returns empty data (inactive) for 0xa01 and 0xa02 → `PrecompileUnavailable` | INV-08 | T1 |
| TC-F02 | `pqcVerify` returns 31/33/64 bytes, or a word of 2 or `type(uint256).max` → `MalformedPrecompileResponse` | INV-08 | T1 |
| TC-F03 | `pqcKeyStatus` returns truncated or bad-offset ABI → revert (full non-canonical matrix: TC-F10…F13) | INV-08 | T1 |
| TC-F04 | Precompile reverts / consumes all gas; caller provides little gas → revert, nonce unchanged | INV-08, T-16 | T1 |
| TC-F05 | `pqcVerify` returns false → `InvalidPqcSignature` | INV-08 | T1 |

### 3.5 Structure, encoding, implementation safety

| ID | Test | Covers | Tier |
|---|---|---|---|
| TC-S01 | No function changes guardian/proxy/admin/chain (ABI inventory: the only non-view selector is `executeUpgrade`; cancel is deferred by D-05) | INV-09, INV-10 | T1 |
| TC-S02 | Bytecode contains no `DELEGATECALL`/`SELFDESTRUCT`; the only `CALL` target is PA (via a source-level check + preflight run on L itself) | INV-10 | T1 |
| TC-E01 | `approvalData`/`approvalMessage` equal the FX-1 golden vectors byte for byte | INV-12, FR-09 | T1 |
| TC-E02 | Message starts with `qorechain-msg-v1|qorechain-diana|QorSentinel UpgradeLock v1\naction: upgrade\n`; different actions (future cancel) differ | INV-12, T-20 | T1 |
| TC-E03 | Node builder == contract builder for 200 random field sets (export via `forge test --json` or `cast call` on anvil) | INV-12 | T2 |
| TC-I01 | Demo V1/V2 expose no UUPS selectors; preflight on MaliciousV2-with-UUPS variant flags it | INV-13 | T1 |
| TC-I02 | Calling `initialize` on the implementation directly reverts | INV-14 | T1 |
| TC-I03 | Calling `initialize` on the proxy a second time reverts | INV-14 | T1 |
| TC-I04 | `forge inspect` storage layout V1 ⊂ V2 (append-only), compared **structurally and recursively** (mapping keys/values, array bases/lengths, struct members, ERC-7201 namespaces; never compiler type IDs). Self-test on real compiled probes (`contracts/test/layout/LayoutProbes.sol`): struct reorder, nested mapping value/key change, array-of-struct reorder/growth, fixed-array length, namespace swap/insert/nested change must fail; compatible nested layouts and the demo pairs must pass; **enums and user-defined value types fail closed** (the layout gives no member order or underlying type: an existing variable containing one is always reported for manual review, SG2R R-M02); checked through `compare` and the `--layouts` exit code (SG2-M02) | INV-15 | T1 (script) |
| TC-R01 | Malicious initialiser re-enters `executeUpgrade` → revert (nonReentrant); nonce consumed exactly once | T-35 | T1 |

### 3.6 Fuzz and invariant (Foundry)

| ID | Test | Property |
|---|---|---|
| FZ-01 | Fuzz `(implementation, data, deadline, sig)` with the mock verifier accepting only the honest message → no change unless every field matches | INV-01, INV-05 |
| FZ-02 | Fuzz mutated single bytes of a valid message (via the mock's "expected message") → always reject | INV-05 |
| FZ-03 | Fuzz malformed precompile return lengths/contents → never succeed | INV-08 |
| IV-01 | Stateful invariant: handler randomly calls PA (as the old admin), the proxy, L with random/valid/replayed approvals; ghost tracks authorised upgrades → `implSlot(P)` always equals the last authorised implementation | INV-01, INV-02, INV-11 |
| IV-02 | `L.nonce` == number of successful upgrades; never decreases | INV-03 |
| IV-03 | `PA.owner()` is always L | INV-02, INV-10 |
| IV-04 | Vault owner, balances, `totalDeposits` and native balance match the model through upgrades, rollbacks and rejected attempts | INV-15 |
| IV-NV | Handler non-vacuity: a scripted sequence drives every action and fault type; four seeded 400-action campaigns check IV-01…04 after every action and require every counter to be non-zero. Do not aggregate counters across invariant runs (SOURCES X-19) | test integrity |

Default runs: `fuzz.runs = 256`, `invariant.runs = 64`, `depth = 32` (sized for 3.7 GB RAM; raise in CI if time allows).

### 3.7 Mutation testing (where practical)

Manual mutation pass on `UpgradeLock.sol` at milestone K: remove each `require`/check in turn (the chain-id check, deadline, codehash, calldata hash, nonce increment, `possessionProven`, `alg`, lengths, return-length checks) and confirm at least one test fails per mutant. Record the results table in the K evidence. Tooling (for example `gambit`) is optional; it is not installed by default.

**Runner integrity (SG2-M03).** Mutation output is evidence only if the runner itself is trustworthy. Every runner (`docs/evidence/SG2R/mutation/runner.mjs`) reports `KILLED` only when the child ran and at least one **named** test failed for an assertion; `SURVIVED` only for a complete pass with the baseline's test count; anything else is `INVALID` (does not apply or compile), `TIMEOUT` or `BROKEN` (missing binary, signal, output limit, failure without a named test, a pass without a summary), and makes the runner exit non-zero. Each run first checks that the unmutated baseline passes. **SG2R R-M03:** a kill also needs the final test summary (a named failure without it is `BROKEN`), a failure whose reason is a time-out is `TIMEOUT`, and a survival must reproduce the baseline's total, passed and skipped counts (forge) or test, skipped and todo counts (node); a survival that skipped or lost tests is `BROKEN`. **Known limits (qualify every kill count with these):** (1) *transient failures*: the baseline runs once, before the mutants, so a flaky or environmental failure during a mutant run that appears as a named test failure is counted as a kill; kills are not repeated and the baseline is not rerun afterwards; (2) *incomplete failure runs*: a kill requires a summary and a named failing test, but its test counts are **not** compared with the baseline, so a failed run may have executed only part of the suite. The curated runner does this deliberately (`forge test --fail-fast`); a failing `setUp` or a cancelled test can do it elsewhere. A kill therefore shows that at least one named test failed with the mutant applied, not that the whole suite ran. Node kill lines do not record counts. Sources are restored byte for byte, also on a signal. The runners are tested against scripted fake `forge`/`npx` binaries and with real-forge controls (`run.sh selftest`, `run.sh controls`). The scratch directory is guarded: never the repository, a parent or child of it, a system or home directory, or a non-empty unmarked directory.

### 3.8 Tooling, frontend and end-to-end

| ID | Test | Tier |
|---|---|---|
| TL-01 | CLI builder equals the golden vectors (Node test runner, `node:test`) | T2 |
| TL-02 | CLI `approve` self-verifies a signature with the SDK; refuses to sign if the decoded text does not match its inputs | T2 |
| TL-03 | CLI never prints or writes secret key material (output scan) | T2 |
| PF-01 | Preflight flags UUPS selectors (`upgradeToAndCall` 0x4f1ef286, `proxiableUUID` 0x52d1902d) | T2 |
| PF-02 | Preflight flags `SELFDESTRUCT` / `DELEGATECALL` opcodes (outside metadata) | T2 |
| PF-03 | Preflight flags an implementation with no code | T2 |
| PF-04 | Preflight flags a storage-layout change vs the current implementation | T2 |
| FE-01 | Component tests (Vitest + Testing Library): status badges never show green without data; simulation vs recorded labels | — |
| FE-02 | Error decoding maps every custom error to user text | — |
| E2E-01 | Console Overview reads live diana values (smoke) | T3 |
| E2E-02 | Attack lab simulations return the expected revert names live | T3 |
| E2E-03 | Approve flow: the QoreX-signed message equals `approvalMessage` (only if FR-33 ships) | T3 |

### 3.9 Gas and calldata measurements

`forge test --gas-report` for `executeUpgrade` (T1, mock gas ≠ real). Live measurement in LV-02: `gasUsed`, calldata size, and fee in uqor, recorded in evidence and compared with NFR-05.

### 3.10 Live diana acceptance (milestone L) — summary

LV-01…LV-08 plus: lock `status()` all green; `ProxyAdmin.owner()==lock`; proxy admin slot == ProxyAdmin; deployed runtime bytecode == local build for the reviewed commit (`cast code` vs `forge inspect … deployedBytecode`, modulo immutables).

## 4. Coverage targets (security-critical first)

- **100% of the lines and branches of `UpgradeLock.sol`, `PqcPrecompiles.sol` and `ApprovalMessage.sol`** (via `forge coverage`, which can be memory-heavy; run with `--ir-minimum` only if needed and note that in the evidence).
- Every INV has ≥ 1 T1 test; INV-01, INV-05 and INV-12 also have ≥ 1 T2 test; SM-1/SM-2 have T3 evidence.
- No percentage target for demo contracts or frontend beyond the listed tests.

## 5. Milestone test gates

| Milestone | Must pass before the milestone closes |
|---|---|
| C (Phase 0C) | G0C gate tests (FEASIBILITY.md) |
| H | All T1 tests in 3.1–3.5, FZ-01…03, IV-01…03; `forge build` with no warnings in `src/` |
| I | TC-P04, TC-N02/N10, TC-E03, TL-01/02/03 |
| J | LV-08 dry run on a scratch target |
| K | Full T1+T2 suite green; mutation table; coverage target met; Codex review SG-2 done |
| L | LV-01…LV-08 with evidence files |
| N/O | FE-01/02, E2E-01/02 (E2E-03 if FR-33) |
| P/Q | Every QCAI/Codex finding fixed has a regression test named `test_Regression_<findingId>_*` |
| R | Bytecode-match check; post-deploy `status()` |

## 6. Regression policy

Every fixed security issue gets a regression test, named with the finding ID, that fails on the pre-fix code (demonstrate by checkout or mutation) and passes after the fix. `docs/AUDIT.md` links each finding to its test.

## 7. Commands (target; created in milestone G)

```bash
# WSL, from contracts/
export PATH=$HOME/node/bin:$HOME/.foundry/bin:$PATH
forge build --sizes
forge test -vv                       # T1 + T2 (fixtures)
forge test --gas-report --match-contract UpgradeLock
forge coverage --report summary      # memory-heavy; close other apps
# tools/
npm test                             # node:test: builder, CLI, preflight
```

## 8. Additions from Phase 0C (2026-11-25)

| ID | Test | Covers | Tier |
|---|---|---|---|
| TC-F06 | Mock returns a valid 32-byte `true` followed by extra bytes (length 33/64) → rejected (exact-length rule) | INV-08, ADR-08 | T1 |
| TC-F07 | Mock `pqcKeyStatus` returns the observed **real shapes**: 160 B (unregistered) and 2752 B (registered, key 2592) accepted/rejected correctly; 3-output legacy shape (96+ B head, no `possessionProven`) → revert | INV-07, ADR-15 | T1 |
| TC-F08 | Inner gas budget: `executeUpgrade` with just enough gas for the outer logic but < ~90k inner → reverts with nonce unchanged (use `vm.expectRevert` with a gas-limited call) | INV-08, T-16 | T1 (live: observed ≈ 80–90k needed) |
| TC-F09 | Contract-originated precompile calls from a **deployed** contract on diana (not state override) return the shapes in evidence/0C §5 | A-01, X-07 | T3 |
| DP-01 | Deploy script refuses to proceed unless `pqcKeyStatus(guardian) == (true,1,2592,true)` and `ACC-G != ACC-D`, and records the ADR-16 attestation | T-37, T-38 | T3 / script test |
| E2E-04 | Attack-lab simulations are issued against the deployed lock (never `stateOverride`); a unit test asserts the client never sends a third `eth_call` parameter | X-07, R-27 | Vitest |
| TL-04 | CLI builder equals `@qorechain/qoresign` `messagePqSignBytes` for the golden vectors (cross-library check) | ADR-05, FR-09 | T2 |
| LV-NOTE | Live refusals: scope/no-window rejections are broadcast errors (no tx hash); mined status-0 evidence requires an **in-scope** reverting call (E-15, F-4). The LV-03…LV-07 scenarios use the D8 operations window that lists UpgradeLock, ProxyAdmin and Proxy. | SM-2 | T3 |

## 9. Additions from the foundation-review remediation (2026-11-26)

Naming rule (QS-F06): test and UI names say *unauthorised attempt* for anything lacking the guardian's authorisation, and *permitted submission* for a valid authorisation relayed by anyone. A permitted submission is expected to succeed.

### 9.1 Strict precompile decoding (QS-F05, INV-08)

| ID | Test | Covers | Tier |
|---|---|---|---|
| TC-F10 | `pqcKeyStatus` canonical shapes accepted: 160 B unregistered; 2752 B registered; a registered shape with `registered=false` decodes but the lock rejects by flag | INV-08, INV-07 | T1 |
| TC-F11 | Rejected: trailing bytes (+32), non-canonical offset (`0xa0` with a junk word), non-zero padding after the key bytes, bool word 2, `algorithmId` 256, `L` larger than the remaining data, length ≠ `0xa0 + ceil32(L)`, return not a multiple of 32, 3-output legacy shape | INV-08 | T1 |
| TC-F12 | Over-bound return (mock returns 4097 and 1 MiB bytes) → `MALFORMED`, no unbounded copy (gas bounded); `pqcVerify` return of 33/64 bytes or a word of 2 → `MALFORMED`; failed call and empty return → `UNAVAILABLE` | INV-08, T-15 | T1 |
| TC-F13 | **Fuzz round trip:** for arbitrary `bytes`, if the decoder accepts, `abi.encode(decoded) == raw` (256 runs minimum, higher in CI); otherwise it must reject | INV-08 | T1 fuzz |
| TC-F14 | `status()` never reverts for every mock mode in TC-F10…F12 and reports `precompileLive=false` for each non-canonical one; `executeUpgrade` and `status()` agree (same routine) | FR-12, INV-08 | T1 |
| TC-F15 | Live: the deployed lock's `status()` and an `eth_call` of the decoder against the **real** 160 B and 2752 B returns accept (confirms the canonical rules match the real chain) | A-06, X-07 | T3 |

### 9.2 Key pin (QS-F01, INV-06, INV-09, INV-19)

| ID | Test | Covers | Tier |
|---|---|---|---|
| TC-G01 | Correct key but `guardianKeyHash` of another key → `GuardianKeyMismatch`, nonce unchanged | INV-06 | T1 |
| TC-G02 | Registry switches to an attacker's registered, proven key (valid flags) after deployment; the attacker's genuine signature is rejected with `GuardianKeyMismatch` | T-37, T-39 | T1 + T2 |
| TC-G03 | Constructor rejects a zero hash; with A-06 true, rejects a key that does not match the pin | FR-01 | T1 / T3 |
| TC-G04 | `status().keyMatchesPin` false when the registry key differs; true otherwise | FR-12 | T1 |
| TC-G05 | Fingerprint tool: `keccak256` from the guardian key file equals `keccak256(pqcKeyStatus.pubkey)` live; a wrong fingerprint file aborts the deploy script | INV-19e, DP-01 | T3 / script |
| TC-G06 | Rotation-limit demonstration (documented, not run live): mock registry rotates to a new valid key → lock inert, `executeUpgrade` reverts, `PA.owner()` still the lock | §5.4 | T1 |

### 9.3 Authorised reinitialisation (QS-F03, INV-14)

| ID | Test | Covers | Tier |
|---|---|---|---|
| TC-I05 | Before the upgrade, any caller invoking `initializeV2` through the proxy (V1 has no such selector) reverts and changes no state | INV-14 | T1 |
| TC-I06 | After an approved upgrade **with** the `initializeV2` calldata, a second call from attacker, deployer, guardian, relayer, the lock and the ProxyAdmin each reverts (`NotProxyAdmin` or `InvalidInitialization`); version is 2 and the values are those of the approved calldata | INV-14, T-24 | T1 |
| TC-I07 | After an approved upgrade with **empty** calldata: every direct `initializeV2` call reverts `NotProxyAdmin` (the ProxyAdmin cannot call it either, `ProxyDeniedAdminAccess`); V2 state-dependent functions revert `NotInitializedV2` (fail closed); withdrawals still work; a further approval for the same implementation carrying the calldata repairs it. **Implemented at H5** (`test/integration/UpgradeLockVault.t.sol`) | INV-14, ADR-18 | T1 |
| TC-I08 | `initializeV2` called directly on the V2 implementation contract reverts (`_disableInitializers`, and `msg.sender` ≠ admin) | INV-14 | T1 |
| TC-I09 | Front-run attempt: the attacker calls `initializeV2` in the block before the approved upgrade executes and in the same block after it → both revert; the approved calldata still applies exactly once | T-41 | T1 |
| TC-I10 | A second approved upgrade carrying `initializeV2` again reverts `InvalidInitialization` and leaves the implementation unchanged (INV-11) | INV-14, INV-11 | T1 |

### 9.4 Compatibility scope (QS-F02, INV-01, INV-13)

| ID | Test | Covers | Tier |
|---|---|---|---|
| TC-X01 | **Documented-limit test:** a test-only `BackdoorV2` (UUPS surface or a slot-writing function) approved by a genuine approval is installable; afterwards a non-guardian can change `implSlot` through it. The test asserts the *path* guarantee (INV-01a) held for the lock and that preflight PF-01/02 flags the hazard; it is named `test_Documented_SlotGuaranteeNeedsCompatibleImpl` | INV-01(b), T-40 | T1 |
| PF-05 | Preflight flags a reinitialiser selector approved with empty calldata | ADR-18 | node |
| PF-06 | Preflight run on the **currently installed** implementation (used by ARM-5b) | ADR-17, INV-20 | node |

### 9.5 Arming checks (QS-F04, INV-20)

| ID | Test | Covers | Tier |
|---|---|---|---|
| TC-D01 | Arming gate against a local anvil deployment in the **real owner states** (real lock unarmed, twin armed and exercised): passes for the correct set at one block; then the transfer; then ARM-10/11 pass | ARM-1…ARM-11 | T1 (local), **implemented**: `tools/test/e2e/arming.e2e.ts` |
| TC-D02 | Mutation set, each must abort **before** `transferOwnership`: lock bound to a different proxy; proxy admin slot ≠ `proxyAdmin`; wrong implementation address; right address but different code hash; V1 not initialised (`_initialized == 0`); wrong business owner; `PA.owner()` ≠ expected deployer; wrong `guardianKeyHash`; guardian == deployer; registry key changed, unregistered, wrong algorithm or unproven; no preflight record; lock, proxy or ProxyAdmin code differs from the build; implementation initializers not disabled. (Chain id ≠ 9800 is not testable on a 9800 node; it is a unit-level check.) | INV-20, T-36, T-42 | T1 (local), **implemented** |
| TC-D03 | ARM-8b: the unarmed real lock answers exactly `AdminNotOwnedByLock`; ARM-9: the armed twin answers exactly `InvalidPqcSignature`; any other answer (another selector, no revert, no revert data) fails; a twin sharing the real proxy, using another key pin, unarmed or never exercised (ARM-9c) fails; a verifier that accepts everything fails ARM-8 | ARM-8b, ARM-9, ARM-9c | T1 (local), **implemented**; T3 at milestone L |
| TC-D07 | **K2 gates:** every one of K2-1…K2-9 and freshness has a negative case that aborts, including a twin whose creation code presets `nonce` and returns the genuine runtime code (the arming checks accept it; the gate does not), wrong constructor arguments, factory or other-sender creation, a non-V1 start, a real proxy upgraded and reverted, an approval or receipt for another upgrade, missing or extra events, a wrong V2 state, a disagreeing verifier, disagreeing or missing sources, stale head, rehearsal or result | INV-20; K2-1…K2-9 | T1, **implemented**: `tools/test/k2.test.ts`, `tools/test/e2e/k2.e2e.ts` and `tools/test/k2-review.test.ts` (review regressions K2-R1…R15; mutation: `run.sh k2`); T3 at milestone L |
| TC-D08 | **Demonstration sender (ADR-22):** every precondition mismatch refuses with nothing sent; a signer that alters the transaction sends nothing; after the hand-over any doubt is outcome-unknown with exactly one send and no resend; arming needs ARM-1…ARM-8b and a value-free demo stack; `send` stops at its gates before any key file is read | ADR-22 | T1, **implemented**: `tools/test/e2e/demo.e2e.ts` (mutation: `run.sh demo`) |
| TC-D09 | **Demonstration scenarios:** a genuine ML-DSA-87 approval upgrades once; LV-03…07 and LV-10 revert with the exact error and no state change; simulate-before-send; a mismatch (including an attack that succeeds) is recorded as it happened and stops the run; LV-08 passes only on the recipient refusal with an unchanged nonce; foreign approvals, unmarked stacks and mixed evidence sources are refused | INV-18, ADR-22 | T1 (mocked precompiles, genuine signature checked offline), **implemented**. Live LV-01…09: **not run** |
| TC-D04 | The lock address comes only from the deployment record: `--lock` is an unknown option, and a plan naming a lock is rejected | INV-20 | T1, **implemented**: `tools/test/k2.test.ts` |
| TC-D05 | Live: ARM-1…ARM-11 (with the twin, 9c and 9d) recorded on diana at milestone L with block numbers | SM-1 | T3 |
| TC-D06 | After the transfer: ARM-10 refuses a read block not after the gate's, ARM-11 refuses any answer but `InvalidPqcSignature`, and a verifier fault after the transfer is detected; the gate cannot be re-run on an armed lock | ARM-10, ARM-11 | T1 (local), **implemented** |

### 9.6 Permitted submission vs unauthorised attempts (QS-F06, INV-17)

| ID | Test | Covers | Tier |
|---|---|---|---|
| TC-P05 | The same valid approval submitted by the guardian address, the deployer, a relayer EOA, a contract and a stranger produces identical post-state; only `submitter` in the event differs | FR-07, T-09 | T1 |
| TC-N12 | From each of those same callers, a missing, forged or replayed approval always reverts; the caller's role never changes the verdict | INV-02, FR-07 | T1 |
| FE-03 | UI copy test: no string labels a permitted submission "attack", "bypass" or "unauthorised"; Attack-lab cards labelled "unauthorised attempt" never claim success without a receipt | INV-17 | Vitest |
| LV-02b | Live: LV-02 states in the evidence that the submitter is the relayer account, distinct from the guardian ("permitted submission") | FR-07 | T3 |
| LV-10 | Live (D8 window, in-scope): a direct `initializeV2` call through the proxy by the relayer after the V2 upgrade mines with status 0 and changes nothing | INV-14, A-05 | T3 |

### 9.7 Console (ADR-20)

| ID | Test | Tier |
|---|---|---|
| E2E-05 | The single page renders Overview, Attack lab and Evidence with no wallet and no QoreX present; the optional signing add-on stays hidden when `window.qorex` is absent | Vitest |
| E2E-03 | (unchanged, only if the optional add-on ships) | T3 |
