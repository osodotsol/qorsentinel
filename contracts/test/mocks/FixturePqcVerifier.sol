// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.28;

/// @title FixturePqcVerifier (T2 test double for pqcVerify at 0xa01)
/// @notice Returns `true` only for the exact (pubkey, signature, message) triples that the QoreChain SDK verified as
///         genuine ML-DSA-87 signatures (FX-2). It performs no cryptography itself. It has no fallback, so any other
///         selector reverts; an argument-order mistake therefore cannot be silently accepted.
/// @dev `allow` is called by the test only for triples the fixture marks `valid`.
contract FixturePqcVerifier {
    mapping(bytes32 tripleHash => bool) private allowed;

    function allow(bytes calldata pubkey, bytes calldata signature, bytes calldata message) external {
        allowed[keccak256(abi.encode(pubkey, signature, message))] = true;
    }

    function pqcVerify(bytes calldata pubkey, bytes calldata signature, bytes calldata message)
        external
        view
        returns (bool)
    {
        return allowed[keccak256(abi.encode(pubkey, signature, message))];
    }
}
