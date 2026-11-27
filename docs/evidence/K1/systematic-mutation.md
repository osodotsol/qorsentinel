# Systematic mutation (forge test --mutate), commit 97792f5

Foundry 1.10.0, `--mutate` over `UpgradeLock`, `PqcPrecompiles`, `ApprovalMessage`, `DemoVaultV1`, `DemoVaultV2`, `MaliciousV2`; full test suite; `--fuzz-seed 1`; 59 min 30 s.

| Result | Mutants |
|---|---|
| Killed | 497 |
| Survived | 70 |
| Invalid (did not compile) | 20 |
| Timed out / skipped | 0 |
| Score (killed / viable) | 87.7% (497/567) |

## Survivor triage (implementer's classification; for independent review)

| Class | Count |
|---|---|
| equivalent (type semantics or enforced by another check) | 34 |
| redundant early check (outcome same; revert reason can differ) | 5 |
| gas pre-check heuristic (fails closed either way) | 15 |
| status() probe-key choice (diagnostic) | 5 |
| GENUINE TEST GAP (proposed test kills it) | 11 |

| # | Location | Original | Mutant | Class |
|---|---|---|---|---|
| 1 | src/UpgradeLock.sol:51 | `guardian_ == address(0)` | `guardian_ <= address(0)` | equivalent (type semantics or enforced by another check) |
| 2 | src/UpgradeLock.sol:51 | `proxy_ == address(0)` | `proxy_ <= address(0)` | equivalent (type semantics or enforced by another check) |
| 3 | src/UpgradeLock.sol:51 | `proxyAdmin_ == address(0)` | `proxyAdmin_ <= address(0)` | equivalent (type semantics or enforced by another check) |
| 4 | src/UpgradeLock.sol:54 | `guardianKeyHash_ == bytes32(0)` | `guardianKeyHash_ <= bytes32(0)` | equivalent (type semantics or enforced by another check) |
| 5 | src/UpgradeLock.sol:55 | `block.chainid != expectedChainId_` | `block.chainid < expectedChainId_` | GENUINE TEST GAP (proposed test kills it) |
| 6 | src/UpgradeLock.sol:57 | `proxy_.code.length == 0` | `proxy_.code.length <= 0` | equivalent (type semantics or enforced by another check) |
| 7 | src/UpgradeLock.sol:58 | `proxyAdmin_.code.length == 0` | `proxyAdmin_.code.length <= 0` | equivalent (type semantics or enforced by another check) |
| 8 | src/UpgradeLock.sol:61 | `registered != guardianKeyHash_` | `registered > guardianKeyHash_` | GENUINE TEST GAP (proposed test kills it) |
| 9 | src/UpgradeLock.sol:104 | `block.chainid != expectedChainId` | `block.chainid < expectedChainId` | redundant early check (outcome same; revert reason can differ) |
| 10 | src/UpgradeLock.sol:104 | `block.chainid != expectedChainId` | `block.chainid > expectedChainId` | redundant early check (outcome same; revert reason can differ) |
| 11 | src/UpgradeLock.sol:113 | `mldsaSignature.length != PqcPrecompiles.ML_DSA_87_SIGNATURE_LENGTH` | `mldsaSignature.length < PqcPrecompiles.ML_DSA_87_SIGNATURE_LENGTH` | redundant early check (outcome same; revert reason can differ) |
| 12 | src/UpgradeLock.sol:113 | `mldsaSignature.length != PqcPrecompiles.ML_DSA_87_SIGNATURE_LENGTH` | `mldsaSignature.length > PqcPrecompiles.ML_DSA_87_SIGNATURE_LENGTH` | redundant early check (outcome same; revert reason can differ) |
| 13 | src/UpgradeLock.sol:117 | `ProxyAdmin(proxyAdmin).owner() != address(this)` | `ProxyAdmin(proxyAdmin).owner() > address(this)` | redundant early check (outcome same; revert reason can differ) |
| 14 | src/UpgradeLock.sol:158 | `currentNonce = nonce` | `0` | GENUINE TEST GAP (proposed test kills it) |
| 15 | src/UpgradeLock.sol:161 | `keyStatus != PqcPrecompiles.Status.OK` | `keyStatus > PqcPrecompiles.Status.OK` | equivalent (type semantics or enforced by another check) |
| 16 | src/UpgradeLock.sol:165 | `ks.pubkey.length == PqcPrecompiles.ML_DSA_87_PUBKEY_LENGTH` | `ks.pubkey.length != PqcPrecompiles.ML_DSA_87_PUBKEY_LENGTH` | status() probe-key choice (diagnostic) |
| 17 | src/UpgradeLock.sol:165 | `ks.pubkey.length == PqcPrecompiles.ML_DSA_87_PUBKEY_LENGTH` | `ks.pubkey.length < PqcPrecompiles.ML_DSA_87_PUBKEY_LENGTH` | status() probe-key choice (diagnostic) |
| 18 | src/UpgradeLock.sol:165 | `ks.pubkey.length == PqcPrecompiles.ML_DSA_87_PUBKEY_LENGTH` | `ks.pubkey.length <= PqcPrecompiles.ML_DSA_87_PUBKEY_LENGTH` | status() probe-key choice (diagnostic) |
| 19 | src/UpgradeLock.sol:165 | `ks.pubkey.length == PqcPrecompiles.ML_DSA_87_PUBKEY_LENGTH` | `ks.pubkey.length > PqcPrecompiles.ML_DSA_87_PUBKEY_LENGTH` | status() probe-key choice (diagnostic) |
| 20 | src/UpgradeLock.sol:165 | `ks.pubkey.length == PqcPrecompiles.ML_DSA_87_PUBKEY_LENGTH` | `ks.pubkey.length >= PqcPrecompiles.ML_DSA_87_PUBKEY_LENGTH` | status() probe-key choice (diagnostic) |
| 21 | src/UpgradeLock.sol:171 | `verifyStatus == PqcPrecompiles.Status.OK` | `verifyStatus <= PqcPrecompiles.Status.OK` | equivalent (type semantics or enforced by another check) |
| 22 | src/UpgradeLock.sol:171 | `verifyStatus == PqcPrecompiles.Status.OK && !probeAccepted` | `verifyStatus == PqcPrecompiles.Status.OK == !probeAccepted` | equivalent (type semantics or enforced by another check) |
| 23 | src/UpgradeLock.sol:177 | `ks.pubkey.length != 0` | `ks.pubkey.length > 0` | equivalent (type semantics or enforced by another check) |
| 24 | src/UpgradeLock.sol:177 | `ks.pubkey.length != 0` | `ks.pubkey.length >= 0` | equivalent (type semantics or enforced by another check) |
| 25 | src/UpgradeLock.sol:177 | `keccak256(ks.pubkey) == guardianKeyHash` | `keccak256(ks.pubkey) >= guardianKeyHash` | GENUINE TEST GAP (proposed test kills it) |
| 26 | src/UpgradeLock.sol:190 | `block.chainid != expectedChainId` | `block.chainid < expectedChainId` | GENUINE TEST GAP (proposed test kills it) |
| 27 | src/UpgradeLock.sol:191 | `implementation.code.length == 0` | `implementation.code.length <= 0` | equivalent (type semantics or enforced by another check) |
| 28 | src/UpgradeLock.sol:207 | `!ok \|\| ret.length != 32` | `!ok && ret.length != 32` | GENUINE TEST GAP (proposed test kills it) |
| 29 | src/UpgradeLock.sol:207 | `ret.length != 32` | `ret.length < 32` | GENUINE TEST GAP (proposed test kills it) |
| 30 | src/UpgradeLock.sol:207 | `ret.length != 32` | `ret.length > 32` | equivalent (type semantics or enforced by another check) |
| 31 | src/UpgradeLock.sol:211 | `word >> 160 != 0` | `word >> 160 > 0` | equivalent (type semantics or enforced by another check) |
| 32 | src/UpgradeLock.sol:214 | `address(uint160(word)) == address(this)` | `address(uint160(word)) <= address(this)` | GENUINE TEST GAP (proposed test kills it) |
| 33 | src/demo/DemoVaultV1.sol:36 | `owner_ == address(0)` | `owner_ <= address(0)` | equivalent (type semantics or enforced by another check) |
| 34 | src/libraries/PqcPrecompiles.sol:33 | `uint256 internal constant KEY_STATUS_GAS = 2_500;` | `0` | gas pre-check heuristic (fails closed either way) |
| 35 | src/libraries/PqcPrecompiles.sol:35 | `uint256 internal constant CALL_OVERHEAD_GAS = 5_000;` | `0` | gas pre-check heuristic (fails closed either way) |
| 36 | src/libraries/PqcPrecompiles.sol:80 | `pubkey.length != ML_DSA_87_PUBKEY_LENGTH` | `pubkey.length < ML_DSA_87_PUBKEY_LENGTH` | GENUINE TEST GAP (proposed test kills it) |
| 37 | src/libraries/PqcPrecompiles.sol:104 | `status != Status.OK` | `status > Status.OK` | equivalent (type semantics or enforced by another check) |
| 38 | src/libraries/PqcPrecompiles.sol:114 | `status != Status.OK` | `status > Status.OK` | equivalent (type semantics or enforced by another check) |
| 39 | src/libraries/PqcPrecompiles.sol:130 | `word == 1` | `word >= 1` | equivalent (type semantics or enforced by another check) |
| 40 | src/libraries/PqcPrecompiles.sol:139 | `size < KEY_STATUS_HEAD_SIZE \|\| size > KEY_STATUS_RETURN_BOUND` | `size < KEY_STATUS_HEAD_SIZE != size > KEY_STATUS_RETURN_BOUND` | equivalent (type semantics or enforced by another check) |
| 41 | src/libraries/PqcPrecompiles.sol:139 | `size % 32` | `size >> 32` | equivalent (type semantics or enforced by another check) |
| 42 | src/libraries/PqcPrecompiles.sol:139 | `size % 32 != 0` | `size % 32 < 0` | equivalent (type semantics or enforced by another check) |
| 43 | src/libraries/PqcPrecompiles.sol:139 | `size % 32 != 0` | `size % 32 > 0` | equivalent (type semantics or enforced by another check) |
| 44 | src/libraries/PqcPrecompiles.sol:155 | `wRegistered > 1 \|\| wAlgorithm > type(uint8).max` | `wRegistered > 1 != wAlgorithm > type(uint8).max` | GENUINE TEST GAP (proposed test kills it) |
| 45 | src/libraries/PqcPrecompiles.sol:155 | `wRegistered > 1 \|\| wAlgorithm > type(uint8).max \|\| wOffset != KEY_STATUS_BYTES_OFFSET \|\| wProven > 1` | `wRegistered > 1 \|\| wAlgorithm > type(uint8).max \|\| wOffset != KEY_STATUS_BYTES_OFFSET != wProven > 1` | GENUINE TEST GAP (proposed test kills it) |
| 46 | src/libraries/PqcPrecompiles.sol:159 | `size - KEY_STATUS_HEAD_SIZE` | `size * KEY_STATUS_HEAD_SIZE` | equivalent (type semantics or enforced by another check) |
| 47 | src/libraries/PqcPrecompiles.sol:159 | `size - KEY_STATUS_HEAD_SIZE` | `size + KEY_STATUS_HEAD_SIZE` | equivalent (type semantics or enforced by another check) |
| 48 | src/libraries/PqcPrecompiles.sol:159 | `size - KEY_STATUS_HEAD_SIZE` | `size << KEY_STATUS_HEAD_SIZE` | equivalent (type semantics or enforced by another check) |
| 49 | src/libraries/PqcPrecompiles.sol:159 | `size - KEY_STATUS_HEAD_SIZE` | `size ^ KEY_STATUS_HEAD_SIZE` | equivalent (type semantics or enforced by another check) |
| 50 | src/libraries/PqcPrecompiles.sol:159 | `size - KEY_STATUS_HEAD_SIZE` | `size \| KEY_STATUS_HEAD_SIZE` | equivalent (type semantics or enforced by another check) |
| 51 | src/libraries/PqcPrecompiles.sol:161 | `size != KEY_STATUS_HEAD_SIZE + paddedLength` | `size > KEY_STATUS_HEAD_SIZE + paddedLength` | equivalent (type semantics or enforced by another check) |
| 52 | src/libraries/PqcPrecompiles.sol:164 | `tail != 0` | `tail > 0` | equivalent (type semantics or enforced by another check) |
| 53 | src/libraries/PqcPrecompiles.sol:170 | `lastWord << (tail * 8) != 0` | `lastWord << (tail * 8) > 0` | equivalent (type semantics or enforced by another check) |
| 54 | src/libraries/PqcPrecompiles.sol:181 | `wRegistered == 1` | `wRegistered >= 1` | equivalent (type semantics or enforced by another check) |
| 55 | src/libraries/PqcPrecompiles.sol:181 | `wProven == 1` | `wProven >= 1` | equivalent (type semantics or enforced by another check) |
| 56 | src/libraries/PqcPrecompiles.sol:193 | `status == Status.MALFORMED` | `status >= Status.MALFORMED` | equivalent (type semantics or enforced by another check) |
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
| 70 | src/libraries/PqcPrecompiles.sol:213 | `size == 0` | `size <= 0` | equivalent (type semantics or enforced by another check) |

#30 (`ret.length != 32` → `> 32`): a shorter return is zero-padded on the right, so it can only equal the lock's address if that address ends in zero bytes; classed as equivalent in practice. The proposed test did not kill it.
