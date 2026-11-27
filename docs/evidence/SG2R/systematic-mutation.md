# Systematic mutation after SG-2 remediation

`forge test --mutate` over the six product sources, Foundry 1.10.0, seed 1, 3 jobs, 240 s per mutant. `contracts/src` is byte-identical to `f83b521` (hashes in [results/final/tree.txt](results/final/tree.txt)).

**How the result was assembled (interrupted campaign, resumed):**

1. The first campaign ran on a frozen copy of the working tree. It finished `UpgradeLock.sol` (164 mutants) and `PqcPrecompiles.sol` (331) and wrote forge's per-file result files ([results/frozen/systematic-cache/](results/frozen/systematic-cache/)). `ApprovalMessage.sol` generates no mutants. WSL then shut down during `DemoVaultV1.sol` (mutant 11 of 52); the partial log is [results/frozen/systematic-interrupted.txt](results/frozen/systematic-interrupted.txt). No demo-file result from that run is used.
2. After the freeze, the contract tests changed **only by addition**: two imports and one new test (`test_Regression_SG2_KeyStatusShorterThanTheHeadIsMalformed`). Nothing was removed or weakened, so a mutant killed by the frozen suite stays killed. The 423 frozen "Dead" verdicts and 20 "Invalid" (does not compile) verdicts are therefore reused.
3. Each of the 52 frozen "Alive" mutants was **rerun against the final 193-test suite** ([`contracts-systematic-replay.mjs`](mutation/contracts-systematic-replay.mjs), strict verdicts of `runner.mjs`). The script applies each mutant byte-exactly at its recorded span and checks that the span still holds the recorded expression. Result: **52/52 survive**, 0 invalid, timeout or broken ([results/final/replay.txt](results/final/replay.txt)).
4. The three demo files were mutated afresh against the final suite: 92 mutants, 91 killed, 1 survived ([results/final/systematic-demo.txt](results/final/systematic-demo.txt), [cache](results/final/systematic-demo-cache/)).

| | Mutants | Killed | Survived | Invalid |
|---|---|---|---|---|
| `UpgradeLock.sol` | 164 | 132 | 18 | 14 |
| `PqcPrecompiles.sol` | 331 | 291 | 34 | 6 |
| Demo vaults, `MaliciousV2` | 92 | 91 | 1 | 0 |
| **Total** | **587** | **514** | **53** | **20** |
| K1R, for comparison | 587 | 509 | 58 | 20 |

**Change from K1R:** the five K1R survivors #16–#20 (`UpgradeLock.sol:165`, the `status()` probe-key length choice) are now killed: the account- and input-sensitive mock (SG2-L01, `MockPqcPrecompile` BY_INPUT mode, `SG2Regression.t.sol`) makes the probe key observable. Every other survivor is a K1R survivor at the same location with the same mutation. **No new survivor.**

## The 53 survivors (classification is the implementer's, carried over from K1R; open to independent review)

33 equivalent, 15 gas pre-check heuristic, 5 redundant early check. The K1R number links each row to the [K1R table](../K1R/systematic-mutation.md).

| K1R # | Location | Original | Mutant | Class (implementer's, carried from K1R) |
|---|---|---|---|---|
| 33 | src/demo/DemoVaultV1.sol:36 | `owner_ == address(0)` | `owner_ <= address(0)` | equivalent (type semantics, or enforced by another check) |
| 34 | src/libraries/PqcPrecompiles.sol:33 | `2_500` | `0x0` | gas pre-check heuristic (fails closed either way) |
| 35 | src/libraries/PqcPrecompiles.sol:35 | `5_000` | `0x0` | gas pre-check heuristic (fails closed either way) |
| 37 | src/libraries/PqcPrecompiles.sol:104 | `status != Status.OK` | `status > Status.OK` | equivalent (type semantics, or enforced by another check) |
| 38 | src/libraries/PqcPrecompiles.sol:114 | `status != Status.OK` | `status > Status.OK` | equivalent (type semantics, or enforced by another check) |
| 39 | src/libraries/PqcPrecompiles.sol:130 | `word == 1` | `word >= 1` | equivalent (type semantics, or enforced by another check) |
| 40 | src/libraries/PqcPrecompiles.sol:139 | `size < KEY_STATUS_HEAD_SIZE || size > KEY_STATUS_RETURN_BOUND` | `size < KEY_STATUS_HEAD_SIZE != size > KEY_STATUS_RETURN_BOUND` | equivalent (type semantics, or enforced by another check) |
| 41 | src/libraries/PqcPrecompiles.sol:139 | `size % 32` | `size >> 32` | equivalent (type semantics, or enforced by another check) |
| 42 | src/libraries/PqcPrecompiles.sol:139 | `size % 32 != 0` | `size % 32 < 0` | equivalent (type semantics, or enforced by another check) |
| 43 | src/libraries/PqcPrecompiles.sol:139 | `size % 32 != 0` | `size % 32 > 0` | equivalent (type semantics, or enforced by another check) |
| 48 | src/libraries/PqcPrecompiles.sol:159 | `size - KEY_STATUS_HEAD_SIZE` | `size << KEY_STATUS_HEAD_SIZE` | equivalent (type semantics, or enforced by another check) |
| 50 | src/libraries/PqcPrecompiles.sol:159 | `size - KEY_STATUS_HEAD_SIZE` | `size | KEY_STATUS_HEAD_SIZE` | equivalent (type semantics, or enforced by another check) |
| 49 | src/libraries/PqcPrecompiles.sol:159 | `size - KEY_STATUS_HEAD_SIZE` | `size ^ KEY_STATUS_HEAD_SIZE` | equivalent (type semantics, or enforced by another check) |
| 47 | src/libraries/PqcPrecompiles.sol:159 | `size - KEY_STATUS_HEAD_SIZE` | `size + KEY_STATUS_HEAD_SIZE` | equivalent (type semantics, or enforced by another check) |
| 46 | src/libraries/PqcPrecompiles.sol:159 | `size - KEY_STATUS_HEAD_SIZE` | `size * KEY_STATUS_HEAD_SIZE` | equivalent (type semantics, or enforced by another check) |
| 51 | src/libraries/PqcPrecompiles.sol:161 | `size != KEY_STATUS_HEAD_SIZE + paddedLength` | `size > KEY_STATUS_HEAD_SIZE + paddedLength` | equivalent (type semantics, or enforced by another check) |
| 52 | src/libraries/PqcPrecompiles.sol:164 | `tail != 0` | `tail > 0` | equivalent (type semantics, or enforced by another check) |
| 53 | src/libraries/PqcPrecompiles.sol:170 | `lastWord << (tail * 8) != 0` | `lastWord << (tail * 8) > 0` | equivalent (type semantics, or enforced by another check) |
| 54 | src/libraries/PqcPrecompiles.sol:181 | `wRegistered == 1` | `wRegistered >= 1` | equivalent (type semantics, or enforced by another check) |
| 55 | src/libraries/PqcPrecompiles.sol:181 | `wProven == 1` | `wProven >= 1` | equivalent (type semantics, or enforced by another check) |
| 56 | src/libraries/PqcPrecompiles.sol:193 | `status == Status.MALFORMED` | `status >= Status.MALFORMED` | equivalent (type semantics, or enforced by another check) |
| 57 | src/libraries/PqcPrecompiles.sol:205 | `gasleft() < innerGas + innerGas / 63 + CALL_OVERHEAD_GAS` | `gasleft() <= innerGas + innerGas / 63 + CALL_OVERHEAD_GAS` | gas pre-check heuristic (fails closed either way) |
| 60 | src/libraries/PqcPrecompiles.sol:205 | `innerGas + innerGas / 63` | `innerGas | innerGas / 63` | gas pre-check heuristic (fails closed either way) |
| 59 | src/libraries/PqcPrecompiles.sol:205 | `innerGas + innerGas / 63` | `innerGas ^ innerGas / 63` | gas pre-check heuristic (fails closed either way) |
| 58 | src/libraries/PqcPrecompiles.sol:205 | `innerGas + innerGas / 63` | `innerGas - innerGas / 63` | gas pre-check heuristic (fails closed either way) |
| 64 | src/libraries/PqcPrecompiles.sol:205 | `innerGas + innerGas / 63 + CALL_OVERHEAD_GAS` | `innerGas + innerGas / 63 | CALL_OVERHEAD_GAS` | gas pre-check heuristic (fails closed either way) |
| 63 | src/libraries/PqcPrecompiles.sol:205 | `innerGas + innerGas / 63 + CALL_OVERHEAD_GAS` | `innerGas + innerGas / 63 ^ CALL_OVERHEAD_GAS` | gas pre-check heuristic (fails closed either way) |
| 62 | src/libraries/PqcPrecompiles.sol:205 | `innerGas + innerGas / 63 + CALL_OVERHEAD_GAS` | `innerGas + innerGas / 63 / CALL_OVERHEAD_GAS` | gas pre-check heuristic (fails closed either way) |
| 61 | src/libraries/PqcPrecompiles.sol:205 | `innerGas + innerGas / 63 + CALL_OVERHEAD_GAS` | `innerGas + innerGas / 63 % CALL_OVERHEAD_GAS` | gas pre-check heuristic (fails closed either way) |
| 69 | src/libraries/PqcPrecompiles.sol:205 | `innerGas / 63` | `innerGas | 63` | gas pre-check heuristic (fails closed either way) |
| 68 | src/libraries/PqcPrecompiles.sol:205 | `innerGas / 63` | `innerGas ^ 63` | gas pre-check heuristic (fails closed either way) |
| 66 | src/libraries/PqcPrecompiles.sol:205 | `innerGas / 63` | `innerGas + 63` | gas pre-check heuristic (fails closed either way) |
| 67 | src/libraries/PqcPrecompiles.sol:205 | `innerGas / 63` | `innerGas - 63` | gas pre-check heuristic (fails closed either way) |
| 65 | src/libraries/PqcPrecompiles.sol:205 | `innerGas / 63` | `innerGas % 63` | gas pre-check heuristic (fails closed either way) |
| 70 | src/libraries/PqcPrecompiles.sol:213 | `size == 0` | `size <= 0` | equivalent (type semantics, or enforced by another check) |
| 1 | src/UpgradeLock.sol:51 | `guardian_ == address(0)` | `guardian_ <= address(0)` | equivalent (type semantics, or enforced by another check) |
| 2 | src/UpgradeLock.sol:51 | `proxy_ == address(0)` | `proxy_ <= address(0)` | equivalent (type semantics, or enforced by another check) |
| 3 | src/UpgradeLock.sol:51 | `proxyAdmin_ == address(0)` | `proxyAdmin_ <= address(0)` | equivalent (type semantics, or enforced by another check) |
| 4 | src/UpgradeLock.sol:54 | `guardianKeyHash_ == bytes32(0)` | `guardianKeyHash_ <= bytes32(0)` | equivalent (type semantics, or enforced by another check) |
| 6 | src/UpgradeLock.sol:57 | `proxy_.code.length == 0` | `proxy_.code.length <= 0` | equivalent (type semantics, or enforced by another check) |
| 7 | src/UpgradeLock.sol:58 | `proxyAdmin_.code.length == 0` | `proxyAdmin_.code.length <= 0` | equivalent (type semantics, or enforced by another check) |
| 9 | src/UpgradeLock.sol:104 | `block.chainid != expectedChainId` | `block.chainid < expectedChainId` | redundant early check (same outcome; revert reason can differ) |
| 10 | src/UpgradeLock.sol:104 | `block.chainid != expectedChainId` | `block.chainid > expectedChainId` | redundant early check (same outcome; revert reason can differ) |
| 11 | src/UpgradeLock.sol:113 | `mldsaSignature.length != PqcPrecompiles.ML_DSA_87_SIGNATURE_LENGTH` | `mldsaSignature.length < PqcPrecompiles.ML_DSA_87_SIGNATURE_LENGTH` | redundant early check (same outcome; revert reason can differ) |
| 12 | src/UpgradeLock.sol:113 | `mldsaSignature.length != PqcPrecompiles.ML_DSA_87_SIGNATURE_LENGTH` | `mldsaSignature.length > PqcPrecompiles.ML_DSA_87_SIGNATURE_LENGTH` | redundant early check (same outcome; revert reason can differ) |
| 13 | src/UpgradeLock.sol:117 | `ProxyAdmin(proxyAdmin).owner() != address(this)` | `ProxyAdmin(proxyAdmin).owner() > address(this)` | redundant early check (same outcome; revert reason can differ) |
| 15 | src/UpgradeLock.sol:161 | `keyStatus != PqcPrecompiles.Status.OK` | `keyStatus > PqcPrecompiles.Status.OK` | equivalent (type semantics, or enforced by another check) |
| 21 | src/UpgradeLock.sol:171 | `verifyStatus == PqcPrecompiles.Status.OK` | `verifyStatus <= PqcPrecompiles.Status.OK` | equivalent (type semantics, or enforced by another check) |
| 22 | src/UpgradeLock.sol:171 | `verifyStatus == PqcPrecompiles.Status.OK && !probeAccepted` | `verifyStatus == PqcPrecompiles.Status.OK == !probeAccepted` | equivalent (type semantics, or enforced by another check) |
| 23 | src/UpgradeLock.sol:177 | `ks.pubkey.length != 0` | `ks.pubkey.length > 0` | equivalent (type semantics, or enforced by another check) |
| 24 | src/UpgradeLock.sol:177 | `ks.pubkey.length != 0` | `ks.pubkey.length >= 0` | equivalent (type semantics, or enforced by another check) |
| 27 | src/UpgradeLock.sol:191 | `implementation.code.length == 0` | `implementation.code.length <= 0` | equivalent (type semantics, or enforced by another check) |
| 31 | src/UpgradeLock.sol:211 | `word >> 160 != 0` | `word >> 160 > 0` | equivalent (type semantics, or enforced by another check) |
