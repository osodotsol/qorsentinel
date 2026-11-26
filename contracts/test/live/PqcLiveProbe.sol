// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.28;

import {PqcPrecompiles} from "../../src/libraries/PqcPrecompiles.sol";

/// @title PqcLiveProbe (TC-F15, T3, read-only)
/// @notice Run ONLY as a creation-context `eth_call` (`cast call --create`), never deployed: the constructor runs
///         the production decoder against the real diana precompiles and returns the results as raw return data.
///         State-override simulations must not be used (X-07).
contract PqcLiveProbe {
    constructor(address registered, address unregistered) {
        (PqcPrecompiles.Status s1, PqcPrecompiles.KeyStatus memory k1) = PqcPrecompiles.tryKeyStatus(registered);
        (PqcPrecompiles.Status s2, PqcPrecompiles.KeyStatus memory k2) = PqcPrecompiles.tryKeyStatus(unregistered);
        // The reverting path must accept the real registered response too.
        bytes32 requiredKeyHash = keccak256(PqcPrecompiles.requireGuardianKey(registered));
        // A canonical `false` from the real verifier: right lengths, all-zero signature.
        (PqcPrecompiles.Status s3, bool valid) = PqcPrecompiles.tryVerify(
            k1.pubkey,
            new bytes(PqcPrecompiles.ML_DSA_87_SIGNATURE_LENGTH),
            bytes("qorechain-msg-v1|qorechain-diana|probe")
        );
        bytes memory out = bytes.concat(
            abi.encode(
                uint8(s1), k1.registered, k1.algorithmId, k1.pubkey.length, keccak256(k1.pubkey), k1.possessionProven
            ),
            abi.encode(uint8(s2), k2.registered, k2.algorithmId, k2.pubkey.length, k2.possessionProven),
            abi.encode(requiredKeyHash, uint8(s3), valid)
        );
        assembly ("memory-safe") {
            return(add(out, 0x20), mload(out))
        }
    }
}
