---
name: contract-testing
description: Use when writing, running or reporting QorSentinel tests - Foundry unit, negative, boundary, fuzz, invariant, mutation, gas and coverage tests, mock precompiles, genuine ML-DSA fixtures, live diana acceptance scenarios, and regression tests for audit findings. Not for designing contracts.
---

# Contract testing (unit, adversarial, invariant)

**Purpose / boundaries:** prove the invariants with tiered, honest evidence. It does not change production contracts except through the solidity-upgrades skill.

**Activation:** anything under `contracts/test/`; `forge test`/`coverage`/gas; milestones H, I, K, L, Q; reporting test results.

**Required inputs:** docs/TESTING_STRATEGY.md (matrix + gates), docs/INVARIANTS.md, docs/THREAT_MODEL.md §6.

## Rules
- Label every result by tier: **T1 mocked**, **T2 genuine offline ML-DSA-87**, **T3 live diana**. Never call T1 "verified ML-DSA".
- Every negative test asserts the revert **and** unchanged state (implementation slot via `vm.load(proxy, 0x3608…2bbc)`, admin slot, `ProxyAdmin.owner()`, `lock.nonce()`) — INV-11.
- Mock precompile (`vm.etch` at 0xa01/0xa02) must support modes: true, false, empty return, short/long return, non-boolean word, revert, gas burn, key flags (registered/alg/proven/len).
- Fixture verifier (T2) returns true only for exact `(pk, sig, msg)` triples from `test/vectors/sigs` that the SDK verified.
- Names: `test_<Unit>_<Behaviour>`, `test_RevertWhen_<Condition>`, `testFuzz_…`, `invariant_…`, `test_Regression_<FindingId>_…`.
- Fuzz/invariant defaults: runs 256 / 64, depth 32 (3.7 GB RAM). Note any change.
- `ffi = false` unless an ADR enables it.

## Workflow
1. Pick matrix rows for the current milestone gate (TESTING_STRATEGY §5).
2. Write the tests, run `forge test -vv`, and fix the tests (never the invariants).
3. K: `forge coverage --report summary` (memory-heavy), gas report, manual mutation table (remove each check → some test must fail).
4. L: run the scripted LV scenarios; write evidence JSON (tx hash, block, status, gasUsed, slots before/after, RPC, commit).
5. Report: counts per tier + failing tests verbatim + coverage numbers + mutation table.

## Verification
The test output is pasted or linked in PROGRESS.md. Coverage of the three security contracts is 100% lines and branches, or the gaps are explained.

## Failure handling
A flaky live test → re-run once and record both runs. OOM → reduce runs/depth, record it. Never mark a failing test skipped to pass a gate.

## Expected outputs
Test files, a tiered results summary, evidence files (L), regression tests (Q).

## Stop conditions
An invariant appears false in the implementation → stop, report as Critical/High, do not "fix" the test.

## Security
Fixtures contain public data only. Live tests use approved accounts and budgets; no new funded actions without approval.

## Phase 0C findings (verified 2026-11-25)
- Mock the **observed** precompile shapes (TESTING_STRATEGY §8: TC-F06…F09): 32-byte word for `pqcVerify`; 160/2752-byte `pqcKeyStatus`; extra trailing bytes and legacy 3-output shapes must revert.
- **Review remediation tests (TESTING_STRATEGY §9, 2026-11-26):** decoder canonical matrix and round-trip fuzz (TC-F10…F15); key pin (TC-G01…G06); direct-call rejection matrix for reinitialisers (TC-I05…I10); documented-limit test TC-X01 (`test_Documented_SlotGuaranteeNeedsCompatibleImpl`); arming mutation set on local anvil (TC-D01…D05); permitted submission vs unauthorised attempts (TC-P05, TC-N12). Test and UI names use "unauthorised attempt" vs "permitted submission".
- A local scratch check showed plain `abi.decode` accepts trailing bytes, odd offsets and dirty padding (docs/evidence/0D); never use it as the oracle for canonical-form tests.
- **Foundry 1.10 pitfall (found at H4, SOURCES X-18):** `vm.expectRevert(...); new Contract(...)` in a test compiles to a `deployCode` cheatcode. The expected revert **ends the test function and still reports PASS**, so every later statement is silently skipped. Never put a constructor revert under `vm.expectRevert` unless it is the last statement. Use an external deploy helper called with a low-level call, assert the exact revert data, and count the cases (see `UpgradeLock.t.sol` `_assertDeployReverts`). Mutation testing is what exposed this; keep running it.
- **Foundry 1.10 snapshot fuzzing (found at H6, SOURCES X-19):** an invariant run may resume from a state an earlier run reached. Never assume a fresh `setUp` state per run, and never sum handler counters across runs in `afterInvariant`. Prove non-vacuity with deterministic seeded campaigns inside one test (see `UpgradeLockInvariants.t.sol`).
- Gas: storage-backed mocks distort gas (a 2,752-byte response costs about 190k in cold SLOADs). Measure with constant-return bytecode stand-ins and `vm.cool`, then substitute the documented precompile costs (`test_Gas_ExecuteUpgrade_Breakdown`).
- Live simulations must target deployed contracts; state-override `eth_call` falsely reports "inactive precompile" (X-07).
- `eth_getLogs` distance ≤ 10,000 blocks; Node scripts need `--dns-result-order=ipv4first --no-network-family-autoselection` in WSL.
