// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.28;

import {PqcPrecompiles} from "../../src/libraries/PqcPrecompiles.sol";

/// @notice Test-only external wrapper around the internal PqcPrecompiles library.
contract PqcPrecompilesHarness {
    function requireGuardianKey(address guardian) external view returns (bytes memory) {
        return PqcPrecompiles.requireGuardianKey(guardian);
    }

    function requireValidSignature(bytes memory pubkey, bytes memory signature, bytes memory message) external view {
        PqcPrecompiles.requireValidSignature(pubkey, signature, message);
    }

    function tryVerify(bytes memory pubkey, bytes memory signature, bytes memory message)
        external
        view
        returns (PqcPrecompiles.Status status, bool valid)
    {
        return PqcPrecompiles.tryVerify(pubkey, signature, message);
    }

    function tryKeyStatus(address account)
        external
        view
        returns (PqcPrecompiles.Status status, PqcPrecompiles.KeyStatus memory ks)
    {
        return PqcPrecompiles.tryKeyStatus(account);
    }

    function decodeVerify(bytes memory raw) external pure returns (PqcPrecompiles.Status status, bool valid) {
        return PqcPrecompiles.decodeVerify(raw);
    }

    function decodeKeyStatus(bytes memory raw)
        external
        pure
        returns (PqcPrecompiles.Status status, PqcPrecompiles.KeyStatus memory ks)
    {
        return PqcPrecompiles.decodeKeyStatus(raw);
    }

    /// @dev Reference for the QS-F05 regression: what Solidity's high-level decoder would accept.
    function plainAbiDecode(bytes memory raw) external pure returns (bool, uint8, bytes memory, bool) {
        return abi.decode(raw, (bool, uint8, bytes, bool));
    }
}
