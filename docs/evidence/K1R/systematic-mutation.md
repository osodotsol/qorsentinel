# Systematic mutation after remediation

Command: `bash docs/evidence/K1R/mutation/run.sh systematic` (`forge test --mutate`, six product sources, full suite, `--fuzz-seed 1`). Product sources are identical to commit 97792f5; only tests changed. Foundry 1.10.0, 59 min 22 s.

| Result | K1 | After remediation |
|---|---|---|
| Killed | 497 | **509** |
| Survived | 70 | **58** |
| Invalid (did not compile) | 20 | 20 |
| Timed out | 0 | 0 |
| Score (killed / 567 viable) | 87.7% | **89.8%** |

The 58 survivors are exactly the K1 survivors minus K1 numbers #5, #8, #14, #25, #26, #28, #29, #30, #32, #36, #44, #45 (the 11 gaps and #30). No new survivor appeared.

## Classification of the 58 (implementer's; **open to independent review, SG-2**)

| Class | Count |
|---|---|
| equivalent (type semantics, or enforced by another check) | 33 |
| redundant early check (same outcome; revert reason can differ) | 5 |
| gas pre-check heuristic (fails closed either way) | 15 |
| status() probe-key choice (diagnostic) | 5 |

| K1 # | Location | Original | Mutant | Class |
|---|---|---|---|---|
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
| 16 | src/UpgradeLock.sol:165 | `ks.pubkey.length == PqcPrecompiles.ML_DSA_87_PUBKEY_LENGTH` | `ks.pubkey.length != PqcPrecompiles.ML_DSA_87_PUBKEY_LENGTH` | status() probe-key choice (diagnostic) |
| 17 | src/UpgradeLock.sol:165 | `ks.pubkey.length == PqcPrecompiles.ML_DSA_87_PUBKEY_LENGTH` | `ks.pubkey.length < PqcPrecompiles.ML_DSA_87_PUBKEY_LENGTH` | status() probe-key choice (diagnostic) |
| 18 | src/UpgradeLock.sol:165 | `ks.pubkey.length == PqcPrecompiles.ML_DSA_87_PUBKEY_LENGTH` | `ks.pubkey.length <= PqcPrecompiles.ML_DSA_87_PUBKEY_LENGTH` | status() probe-key choice (diagnostic) |
| 19 | src/UpgradeLock.sol:165 | `ks.pubkey.length == PqcPrecompiles.ML_DSA_87_PUBKEY_LENGTH` | `ks.pubkey.length > PqcPrecompiles.ML_DSA_87_PUBKEY_LENGTH` | status() probe-key choice (diagnostic) |
| 20 | src/UpgradeLock.sol:165 | `ks.pubkey.length == PqcPrecompiles.ML_DSA_87_PUBKEY_LENGTH` | `ks.pubkey.length >= PqcPrecompiles.ML_DSA_87_PUBKEY_LENGTH` | status() probe-key choice (diagnostic) |
| 21 | src/UpgradeLock.sol:171 | `verifyStatus == PqcPrecompiles.Status.OK` | `verifyStatus <= PqcPrecompiles.Status.OK` | equivalent (type semantics, or enforced by another check) |
| 22 | src/UpgradeLock.sol:171 | `verifyStatus == PqcPrecompiles.Status.OK && !probeAccepted` | `verifyStatus == PqcPrecompiles.Status.OK == !probeAccepted` | equivalent (type semantics, or enforced by another check) |
| 23 | src/UpgradeLock.sol:177 | `ks.pubkey.length != 0` | `ks.pubkey.length > 0` | equivalent (type semantics, or enforced by another check) |
| 24 | src/UpgradeLock.sol:177 | `ks.pubkey.length != 0` | `ks.pubkey.length >= 0` | equivalent (type semantics, or enforced by another check) |
| 27 | src/UpgradeLock.sol:191 | `implementation.code.length == 0` | `implementation.code.length <= 0` | equivalent (type semantics, or enforced by another check) |
| 31 | src/UpgradeLock.sol:211 | `word >> 160 != 0` | `word >> 160 > 0` | equivalent (type semantics, or enforced by another check) |
| 33 | src/demo/DemoVaultV1.sol:36 | `owner_ == address(0)` | `owner_ <= address(0)` | equivalent (type semantics, or enforced by another check) |
| 34 | src/libraries/PqcPrecompiles.sol:33 | `uint256 internal constant KEY_STATUS_GAS = 2_500;` | `0` | gas pre-check heuristic (fails closed either way) |
| 35 | src/libraries/PqcPrecompiles.sol:35 | `uint256 internal constant CALL_OVERHEAD_GAS = 5_000;` | `0` | gas pre-check heuristic (fails closed either way) |
| 37 | src/libraries/PqcPrecompiles.sol:104 | `status != Status.OK` | `status > Status.OK` | equivalent (type semantics, or enforced by another check) |
| 38 | src/libraries/PqcPrecompiles.sol:114 | `status != Status.OK` | `status > Status.OK` | equivalent (type semantics, or enforced by another check) |
| 39 | src/libraries/PqcPrecompiles.sol:130 | `word == 1` | `word >= 1` | equivalent (type semantics, or enforced by another check) |
| 40 | src/libraries/PqcPrecompiles.sol:139 | `size < KEY_STATUS_HEAD_SIZE \|\| size > KEY_STATUS_RETURN_BOUND` | `size < KEY_STATUS_HEAD_SIZE != size > KEY_STATUS_RETURN_BOUND` | equivalent (type semantics, or enforced by another check) |
| 41 | src/libraries/PqcPrecompiles.sol:139 | `size % 32` | `size >> 32` | equivalent (type semantics, or enforced by another check) |
| 42 | src/libraries/PqcPrecompiles.sol:139 | `size % 32 != 0` | `size % 32 < 0` | equivalent (type semantics, or enforced by another check) |
| 43 | src/libraries/PqcPrecompiles.sol:139 | `size % 32 != 0` | `size % 32 > 0` | equivalent (type semantics, or enforced by another check) |
| 46 | src/libraries/PqcPrecompiles.sol:159 | `size - KEY_STATUS_HEAD_SIZE` | `size * KEY_STATUS_HEAD_SIZE` | equivalent (type semantics, or enforced by another check) |
| 47 | src/libraries/PqcPrecompiles.sol:159 | `size - KEY_STATUS_HEAD_SIZE` | `size + KEY_STATUS_HEAD_SIZE` | equivalent (type semantics, or enforced by another check) |
| 48 | src/libraries/PqcPrecompiles.sol:159 | `size - KEY_STATUS_HEAD_SIZE` | `size << KEY_STATUS_HEAD_SIZE` | equivalent (type semantics, or enforced by another check) |
| 49 | src/libraries/PqcPrecompiles.sol:159 | `size - KEY_STATUS_HEAD_SIZE` | `size ^ KEY_STATUS_HEAD_SIZE` | equivalent (type semantics, or enforced by another check) |
| 50 | src/libraries/PqcPrecompiles.sol:159 | `size - KEY_STATUS_HEAD_SIZE` | `size \| KEY_STATUS_HEAD_SIZE` | equivalent (type semantics, or enforced by another check) |
| 51 | src/libraries/PqcPrecompiles.sol:161 | `size != KEY_STATUS_HEAD_SIZE + paddedLength` | `size > KEY_STATUS_HEAD_SIZE + paddedLength` | equivalent (type semantics, or enforced by another check) |
| 52 | src/libraries/PqcPrecompiles.sol:164 | `tail != 0` | `tail > 0` | equivalent (type semantics, or enforced by another check) |
| 53 | src/libraries/PqcPrecompiles.sol:170 | `lastWord << (tail * 8) != 0` | `lastWord << (tail * 8) > 0` | equivalent (type semantics, or enforced by another check) |
| 54 | src/libraries/PqcPrecompiles.sol:181 | `wRegistered == 1` | `wRegistered >= 1` | equivalent (type semantics, or enforced by another check) |
| 55 | src/libraries/PqcPrecompiles.sol:181 | `wProven == 1` | `wProven >= 1` | equivalent (type semantics, or enforced by another check) |
| 56 | src/libraries/PqcPrecompiles.sol:193 | `status == Status.MALFORMED` | `status >= Status.MALFORMED` | equivalent (type semantics, or enforced by another check) |
| 57 | src/libraries/PqcPrecompiles.sol:205 | `gasleft() < innerGas + innerGas / 63 + CALL_OVERHEAD_GAS` | `gasleft() <= innerGas + innerGas / 63 + CALL_OVERHEAD_GAS` | gas pre-check heuristic (fails closed either way) |
| 58 | src/libraries/PqcPrecompiles.sol:205 | `innerGas + innerGas / 63` | `innerGas - innerGas / 63` | gas pre-check heuristic (fails closed either way) |
| 59 | src/libraries/PqcPrecompiles.sol:205 | `innerGas + innerGas / 63` | `innerGas ^ innerGas / 63` | gas pre-check heuristic (fails closed either way) |
| 60 | src/libraries/PqcPrecompiles.sol:205 | `innerGas + innerGas / 63` | `innerGas \| innerGas / 63` | gas pre-check heuristic (fails closed either way) |
| 61 | src/libraries/PqcPrecompiles.sol:205 | `innerGas + innerGas / 63 + CALL_OVERHEAD_GAS` | `innerGas + innerGas / 63 % CALL_OVERHEAD_GAS` | gas pre-check heuristic (fails closed either way) |
| 62 | src/libraries/PqcPrecompiles.sol:205 | `innerGas + innerGas / 63 + CALL_OVERHEAD_GAS` | `innerGas + innerGas / 63 / CALL_OVERHEAD_GAS` | gas pre-check heuristic (fails closed either way) |
| 63 | src/libraries/PqcPrecompiles.sol:205 | `innerGas + innerGas / 63 + CALL_OVERHEAD_GAS` | `innerGas + innerGas / 63 ^ CALL_OVERHEAD_GAS` | gas pre-check heuristic (fails closed either way) |
| 64 | src/libraries/PqcPrecompiles.sol:205 | `innerGas + innerGas / 63 + CALL_OVERHEAD_GAS` | `innerGas + innerGas / 63 \| CALL_OVERHEAD_GAS` | gas pre-check heuristic (fails closed either way) |
| 65 | src/libraries/PqcPrecompiles.sol:205 | `innerGas / 63` | `innerGas % 63` | gas pre-check heuristic (fails closed either way) |
| 66 | src/libraries/PqcPrecompiles.sol:205 | `innerGas / 63` | `innerGas + 63` | gas pre-check heuristic (fails closed either way) |
| 67 | src/libraries/PqcPrecompiles.sol:205 | `innerGas / 63` | `innerGas - 63` | gas pre-check heuristic (fails closed either way) |
| 68 | src/libraries/PqcPrecompiles.sol:205 | `innerGas / 63` | `innerGas ^ 63` | gas pre-check heuristic (fails closed either way) |
| 69 | src/libraries/PqcPrecompiles.sol:205 | `innerGas / 63` | `innerGas \| 63` | gas pre-check heuristic (fails closed either way) |
| 70 | src/libraries/PqcPrecompiles.sol:213 | `size == 0` | `size <= 0` | equivalent (type semantics, or enforced by another check) |
