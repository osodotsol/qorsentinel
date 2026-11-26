// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.28;

import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";

/// @title ApprovalMessage
/// @notice Deterministic builder of the canonical UpgradeLock v1 approval (docs/ARCHITECTURE.md §6, INV-12).
///         Signed bytes = UTF-8("qorechain-msg-v1|qorechain-diana|") ‖ data, where `data` is:
///
///         QorSentinel UpgradeLock v1
///         action: upgrade
///         evm-chain-id: <decimal>
///         lock: 0x<40 lowercase hex>
///         proxy: 0x<40 lowercase hex>
///         implementation: 0x<40 lowercase hex>
///         implementation-codehash: 0x<64 lowercase hex>
///         calldata-keccak256: 0x<64 lowercase hex>
///         nonce: <decimal>
///         deadline: <decimal>
///
///         Lines are separated by a single LF, there is no trailing LF, every value follows exactly one space after
///         its label's colon, hex is fixed-width lowercase and decimals have no leading zeros. Every field has a fixed
///         label and position and no field can contain LF, so the encoding is injective (INV-12).
/// @dev The two layers of domain separation: the QoreSign prefix (platform: never a tx, PoP or recovery payload,
///      S-09) and the product header plus `action:` (no other app's or future action's message, T-20).
///      The caller (UpgradeLock) supplies `block.chainid`, itself, its proxy, and computes the code hash and the
///      calldata hash on chain (INV-05, ADR-07). This library performs no hashing of the message: ML-DSA signs the
///      message bytes themselves.
library ApprovalMessage {
    /// @notice QoreSign v1 envelope prefix for the diana testnet (cosmos chain id `qorechain-diana`).
    bytes internal constant QORESIGN_PREFIX = "qorechain-msg-v1|qorechain-diana|";

    /// @notice Product header and action line; shared by every v1 upgrade approval.
    bytes internal constant UPGRADE_HEADER = "QorSentinel UpgradeLock v1\naction: upgrade\n";

    /// @notice All fields bound into an upgrade approval (INV-01, INV-05).
    struct Upgrade {
        uint256 evmChainId;
        address lock;
        address proxy;
        address implementation;
        bytes32 implementationCodehash;
        bytes32 calldataHash;
        uint256 nonce;
        uint256 deadline;
    }

    /// @notice The canonical v1 `data` text for `a` (what the guardian reads; FR-09).
    function upgradeData(Upgrade memory a) internal pure returns (bytes memory data) {
        // Built in steps to stay within the legacy pipeline's stack limit (no via-IR).
        data = bytes.concat(
            UPGRADE_HEADER,
            _line("evm-chain-id: ", Strings.toString(a.evmChainId)),
            _line("lock: ", Strings.toHexString(a.lock)),
            _line("proxy: ", Strings.toHexString(a.proxy))
        );
        data = bytes.concat(
            data,
            _line("implementation: ", Strings.toHexString(a.implementation)),
            _line("implementation-codehash: ", _hex32(a.implementationCodehash)),
            _line("calldata-keccak256: ", _hex32(a.calldataHash))
        );
        // The last line carries no LF (no trailing LF).
        data = bytes.concat(
            data, _line("nonce: ", Strings.toString(a.nonce)), "deadline: ", bytes(Strings.toString(a.deadline))
        );
    }

    /// @dev `label ‖ value ‖ LF`. Labels are compile-time constants that include ": ".
    function _line(bytes memory label, string memory value) private pure returns (bytes memory) {
        return bytes.concat(label, bytes(value), "\n");
    }

    /// @notice The exact bytes the guardian signs: `QORESIGN_PREFIX ‖ upgradeData(a)` (INV-12).
    function upgradeMessage(Upgrade memory a) internal pure returns (bytes memory) {
        return bytes.concat(QORESIGN_PREFIX, upgradeData(a));
    }

    /// @dev `0x` + exactly 64 lowercase hex digits (leading zeros kept).
    function _hex32(bytes32 value) private pure returns (string memory) {
        return Strings.toHexString(uint256(value), 32);
    }
}
