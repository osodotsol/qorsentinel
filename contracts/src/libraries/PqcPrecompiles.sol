// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.28;

import {IQorePQC} from "../interfaces/IQorePQC.sol";
import {IUpgradeLock} from "../interfaces/IUpgradeLock.sol";

/// @title PqcPrecompiles
/// @notice Fail-closed access to QoreChain's `pqcVerify` (0xa01) and `pqcKeyStatus` (0xa02) precompiles with a
///         bounded returndata copy and strict, canonical-only decoding (INV-08, ADR-08, docs/ARCHITECTURE.md §5.2).
/// @dev One routine (`_staticcallBounded`) serves every call, and the same decoders back both the reverting
///      `require*` functions used by `executeUpgrade` and the non-reverting `try*` functions used by `status()`.
///      Plain `abi.decode` is deliberately NOT used: it accepts trailing bytes, non-canonical offsets and
///      non-zero padding (SOURCES E-17).
library PqcPrecompiles {
    // ---------------------------------------------------------------------------------------------
    // Platform constants (lowercase addresses, S-02)
    // ---------------------------------------------------------------------------------------------

    address internal constant PQC_VERIFY = 0x0000000000000000000000000000000000000a01;
    address internal constant PQC_KEY_STATUS = 0x0000000000000000000000000000000000000a02;

    uint8 internal constant ALGORITHM_ML_DSA_87 = 1;
    uint256 internal constant ML_DSA_87_PUBKEY_LENGTH = 2592;
    uint256 internal constant ML_DSA_87_SIGNATURE_LENGTH = 4627;

    /// @dev Maximum number of returndata bytes ever copied into memory (return-bomb bound).
    uint256 internal constant VERIFY_RETURN_BOUND = 32;
    uint256 internal constant KEY_STATUS_RETURN_BOUND = 4096;

    /// @dev Documented precompile gas (S-05): 25,000 + 8 per input byte for pqcVerify; 2,500 for pqcKeyStatus.
    uint256 internal constant VERIFY_BASE_GAS = 25_000;
    uint256 internal constant VERIFY_GAS_PER_INPUT_BYTE = 8;
    uint256 internal constant KEY_STATUS_GAS = 2_500;
    /// @dev Headroom for the CALL itself, memory expansion of the output buffer and post-call checks.
    uint256 internal constant CALL_OVERHEAD_GAS = 5_000;

    /// @dev Canonical `(bool, uint8, bytes, bool)` layout: 4 head words, then the length word at 0x80.
    uint256 private constant KEY_STATUS_HEAD_SIZE = 160;
    uint256 private constant KEY_STATUS_BYTES_OFFSET = 0x80;

    /// @notice Outcome of a precompile call before any security decision is made.
    /// @dev UNAVAILABLE: call failed, empty return (inactive precompile), or not enough gas.
    ///      MALFORMED: return longer than the bound, or not the exact canonical encoding.
    enum Status {
        OK,
        UNAVAILABLE,
        MALFORMED
    }

    /// @notice A decoded `pqcKeyStatus` response (field order as in the precompile's return tuple).
    struct KeyStatus {
        bool registered;
        uint8 algorithmId;
        bytes pubkey;
        bool possessionProven;
    }

    // ---------------------------------------------------------------------------------------------
    // Reverting API (used by executeUpgrade)
    // ---------------------------------------------------------------------------------------------

    /// @notice Returns `guardian`'s registered public key, or reverts.
    /// @dev Enforces INV-07 for the key: registered, ML-DSA-87, possession proven, exactly 2592 bytes; and INV-08
    ///      for the response. The key-hash pin (INV-06) is checked by the caller, which holds the pin.
    function requireGuardianKey(address guardian) internal view returns (bytes memory pubkey) {
        (Status status, KeyStatus memory ks) = tryKeyStatus(guardian);
        _requireOk(status, PQC_KEY_STATUS);
        if (!ks.registered) revert IUpgradeLock.GuardianKeyNotRegistered();
        if (ks.algorithmId != ALGORITHM_ML_DSA_87) revert IUpgradeLock.GuardianKeyWrongAlgorithm(ks.algorithmId);
        if (!ks.possessionProven) revert IUpgradeLock.GuardianKeyNotProven();
        if (ks.pubkey.length != ML_DSA_87_PUBKEY_LENGTH) {
            revert IUpgradeLock.GuardianKeyWrongLength(ks.pubkey.length);
        }
        return ks.pubkey;
    }

    /// @notice Reverts unless `pqcVerify(pubkey, signature, message)` returns a canonical `true`.
    /// @dev INV-07 lengths are checked before the call; INV-08: only an explicit canonical `true` authorises.
    function requireValidSignature(bytes memory pubkey, bytes memory signature, bytes memory message) internal view {
        if (pubkey.length != ML_DSA_87_PUBKEY_LENGTH) revert IUpgradeLock.GuardianKeyWrongLength(pubkey.length);
        if (signature.length != ML_DSA_87_SIGNATURE_LENGTH) {
            revert IUpgradeLock.BadSignatureLength(signature.length);
        }
        (Status status, bool valid) = tryVerify(pubkey, signature, message);
        _requireOk(status, PQC_VERIFY);
        if (!valid) revert IUpgradeLock.InvalidPqcSignature();
    }

    // ---------------------------------------------------------------------------------------------
    // Non-reverting API (used by status(); never reverts on any precompile behaviour)
    // ---------------------------------------------------------------------------------------------

    /// @notice Calls `pqcVerify` and decodes the result strictly. `valid` is meaningful only when `status == OK`.
    function tryVerify(bytes memory pubkey, bytes memory signature, bytes memory message)
        internal
        view
        returns (Status status, bool valid)
    {
        bytes memory input = abi.encodeCall(IQorePQC.pqcVerify, (pubkey, signature, message));
        bytes memory ret;
        (status, ret) = _staticcallBounded(
            PQC_VERIFY, input, VERIFY_RETURN_BOUND, VERIFY_BASE_GAS + VERIFY_GAS_PER_INPUT_BYTE * input.length
        );
        if (status != Status.OK) return (status, false);
        return decodeVerify(ret);
    }

    /// @notice Calls `pqcKeyStatus(account)` and decodes the result strictly. `ks` is zero unless `status == OK`.
    function tryKeyStatus(address account) internal view returns (Status status, KeyStatus memory ks) {
        bytes memory ret;
        (status, ret) = _staticcallBounded(
            PQC_KEY_STATUS, abi.encodeCall(IQorePQC.pqcKeyStatus, (account)), KEY_STATUS_RETURN_BOUND, KEY_STATUS_GAS
        );
        if (status != Status.OK) return (status, ks);
        return decodeKeyStatus(ret);
    }

    // ---------------------------------------------------------------------------------------------
    // Canonical decoders (pure; exposed for direct testing and fuzzing)
    // ---------------------------------------------------------------------------------------------

    /// @notice Accepts only exactly 32 bytes holding 0 or 1.
    function decodeVerify(bytes memory raw) internal pure returns (Status status, bool valid) {
        if (raw.length != 32) return (Status.MALFORMED, false);
        uint256 word;
        assembly ("memory-safe") {
            word := mload(add(raw, 0x20))
        }
        if (word > 1) return (Status.MALFORMED, false);
        return (Status.OK, word == 1);
    }

    /// @notice Accepts only the canonical ABI encoding of `(bool, uint8, bytes, bool)` within the 4096-byte bound.
    /// @dev Rules (ARCHITECTURE §5.2): length ≥ 160, a multiple of 32 and ≤ 4096; word0 and word3 ∈ {0,1};
    ///      word1 ≤ 255; word2 == 0x80; L = word at 0x80; length == 160 + ceil32(L); padding after the key is zero.
    ///      Property (TC-F13): for every accepted input, `abi.encode(decoded fields) == raw`.
    function decodeKeyStatus(bytes memory raw) internal pure returns (Status status, KeyStatus memory ks) {
        uint256 size = raw.length;
        if (size < KEY_STATUS_HEAD_SIZE || size > KEY_STATUS_RETURN_BOUND || size % 32 != 0) {
            return (Status.MALFORMED, ks);
        }
        uint256 wRegistered;
        uint256 wAlgorithm;
        uint256 wOffset;
        uint256 wProven;
        uint256 keyLength;
        assembly ("memory-safe") {
            let p := add(raw, 0x20)
            wRegistered := mload(p)
            wAlgorithm := mload(add(p, 0x20))
            wOffset := mload(add(p, 0x40))
            wProven := mload(add(p, 0x60))
            keyLength := mload(add(p, 0x80))
        }
        if (wRegistered > 1 || wAlgorithm > type(uint8).max || wOffset != KEY_STATUS_BYTES_OFFSET || wProven > 1) {
            return (Status.MALFORMED, ks);
        }
        // Checked before rounding so that ceil32 cannot overflow; size - 160 ≤ 3936 here.
        if (keyLength > size - KEY_STATUS_HEAD_SIZE) return (Status.MALFORMED, ks);
        uint256 paddedLength = (keyLength + 31) & ~uint256(31);
        if (size != KEY_STATUS_HEAD_SIZE + paddedLength) return (Status.MALFORMED, ks);

        uint256 tail = keyLength % 32;
        if (tail != 0) {
            uint256 lastWord;
            assembly ("memory-safe") {
                // The last word of the key area: data bytes in its high end, padding in its low end.
                lastWord := mload(add(add(raw, 0x20), sub(add(160, paddedLength), 0x20)))
            }
            if (lastWord << (tail * 8) != 0) return (Status.MALFORMED, ks);
        }

        bytes memory pubkey = new bytes(keyLength);
        assembly ("memory-safe") {
            mcopy(add(pubkey, 0x20), add(add(raw, 0x20), 160), keyLength)
        }
        // casting to 'uint8' is safe because wAlgorithm <= type(uint8).max was checked above (non-canonical => MALFORMED)
        // forge-lint: disable-next-line(unsafe-typecast)
        uint8 algorithmId = uint8(wAlgorithm);
        ks = KeyStatus({
            registered: wRegistered == 1, algorithmId: algorithmId, pubkey: pubkey, possessionProven: wProven == 1
        });
        return (Status.OK, ks);
    }

    // ---------------------------------------------------------------------------------------------
    // Internals
    // ---------------------------------------------------------------------------------------------

    /// @dev Maps a non-OK status to the interface error for `precompile`.
    function _requireOk(Status status, address precompile) private pure {
        if (status == Status.UNAVAILABLE) revert IUpgradeLock.PrecompileUnavailable(precompile);
        if (status == Status.MALFORMED) revert IUpgradeLock.MalformedPrecompileResponse(precompile);
    }

    /// @dev The single bounded staticcall. Copies at most `maxOut` bytes; never copies or allocates in proportion
    ///      to a larger return (return-bomb safe). Forwards all available gas (no fixed stipend, ADR-08) after a
    ///      pre-check that the documented precompile cost fits under the EIP-150 63/64 rule, so that a low-gas
    ///      submission is reported as UNAVAILABLE rather than reaching the precompile starved.
    function _staticcallBounded(address target, bytes memory input, uint256 maxOut, uint256 innerGas)
        private
        view
        returns (Status status, bytes memory out)
    {
        if (gasleft() < innerGas + innerGas / 63 + CALL_OVERHEAD_GAS) return (Status.UNAVAILABLE, out);
        out = new bytes(maxOut);
        bool ok;
        uint256 size;
        assembly ("memory-safe") {
            ok := staticcall(gas(), target, add(input, 0x20), mload(input), add(out, 0x20), maxOut)
            size := returndatasize()
        }
        if (!ok || size == 0) return (Status.UNAVAILABLE, new bytes(0));
        if (size > maxOut) return (Status.MALFORMED, new bytes(0));
        assembly ("memory-safe") {
            // Shrink the buffer's length to the bytes actually returned (size ≤ maxOut, so in bounds).
            mstore(out, size)
        }
        return (Status.OK, out);
    }
}
