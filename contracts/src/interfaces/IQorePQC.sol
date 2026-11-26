// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.28;

/// @title IQorePQC
/// @notice Minimal ABI of QoreChain's post-quantum precompiles on the diana testnet (EVM chain 9800).
///         `pqcVerify` lives at 0x0000000000000000000000000000000000000a01, `pqcKeyStatus` at
///         0x0000000000000000000000000000000000000a02 (SOURCES S-05; selectors verified live in G0C-01).
/// @dev This is our own ABI on purpose (ADR-15): `@qorechain/evm` 0.14.0 ships a stale 3-output `pqcKeyStatus`.
///      ARGUMENT ORDER: the precompile takes `(pubkey, signature, message)`. The TypeScript SDK's
///      `pqcVerify(publicKey, message, signature)` uses a different order; never copy the SDK order here.
///      Callers must not use these typed signatures for decoding: return data is validated by
///      `PqcPrecompiles` (INV-08), never by Solidity's high-level ABI decoder (SOURCES E-17).
interface IQorePQC {
    /// @notice ML-DSA-87 verification. Returns `true` only for a valid signature over `message` under `pubkey`.
    /// @dev Selector 0xf52bde0a. Live behaviour (E-09/E-10): a 32-byte word 0 or 1; wrong lengths return 0.
    function pqcVerify(bytes calldata pubkey, bytes calldata signature, bytes calldata message)
        external
        view
        returns (bool valid);

    /// @notice Registry entry of `account`'s post-quantum key.
    /// @dev Selector 0x850dfe51. Live shapes (E-10): 160 bytes when unregistered, 2752 bytes for a registered
    ///      2592-byte ML-DSA-87 key. `algorithmId == 1` means ML-DSA-87.
    function pqcKeyStatus(address account)
        external
        view
        returns (bool registered, uint8 algorithmId, bytes memory pubkey, bool possessionProven);
}
