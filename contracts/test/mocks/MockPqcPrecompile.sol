// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.28;

/// @title MockPqcPrecompile (T1 test double)
/// @notice Etched at 0xa01 / 0xa02 with `vm.etch`. Answers every unknown selector (i.e. `pqcVerify` and
///         `pqcKeyStatus`) from its fallback with raw, attacker-controllable bytes, so tests can exercise every
///         malformed, oversized, reverting and gas-exhausting behaviour (TESTING_STRATEGY §3.4, §9.1).
/// @dev Configured through normal calls on the etched address (its own storage). Under STATICCALL it only reads.
contract MockPqcPrecompile {
    enum Mode {
        RETURN_RAW, // return `response` exactly, without ABI wrapping
        REVERT, // revert with `response` as revert data
        CONSUME_ALL_GAS, // INVALID opcode: consumes all forwarded gas
        RETURN_SIZE, // return `returnSize` zero bytes (oversized responses / return bombs)
        ORACLE, // verifier oracle: canonical true only for accepted exact inputs, canonical false otherwise
        BY_INPUT // answer exactly the response registered for the full calldata; revert for any other input
    }

    /// @dev ORACLE mode: keccak256(full calldata) => accepted. Models a real verifier for T1 lock tests: a
    ///      "signature" is valid only for the exact (pubkey, signature, message) triple it was registered for.
    mapping(bytes32 => bool) public accepted;

    function setOracle() external {
        mode = Mode.ORACLE;
    }

    function accept(bytes calldata input) external {
        accepted[keccak256(input)] = true;
    }

    Mode public mode;
    bytes public response;
    uint256 public returnSize;
    /// @dev If non-zero, the fallback reverts unless keccak256(calldata) equals it (argument-order checks).
    bytes32 public expectedInputHash;

    function setReturn(bytes calldata raw) external {
        mode = Mode.RETURN_RAW;
        response = raw;
    }

    function setRevert(bytes calldata revertData) external {
        mode = Mode.REVERT;
        response = revertData;
    }

    function setConsumeAllGas() external {
        mode = Mode.CONSUME_ALL_GAS;
    }

    function setReturnSize(uint256 size) external {
        mode = Mode.RETURN_SIZE;
        returnSize = size;
    }

    function setExpectedInput(bytes calldata input) external {
        expectedInputHash = keccak256(input);
    }

    /// @dev BY_INPUT mode (SG2-L01): e.g. a different `pqcKeyStatus` tuple per queried account, so a call with the
    ///      wrong account gets a wrong (or no) answer instead of the same one.
    mapping(bytes32 => bytes) public responseFor;
    mapping(bytes32 => bool) public hasResponseFor;

    function setByInput() external {
        mode = Mode.BY_INPUT;
    }

    function respond(bytes calldata input, bytes calldata raw) external {
        responseFor[keccak256(input)] = raw;
        hasResponseFor[keccak256(input)] = true;
    }

    fallback(bytes calldata input) external returns (bytes memory) {
        bytes32 expected = expectedInputHash;
        if (expected != bytes32(0) && keccak256(input) != expected) revert("mock: unexpected input");
        Mode m = mode;
        if (m == Mode.ORACLE) return abi.encode(accepted[keccak256(input)]);
        if (m == Mode.BY_INPUT) {
            bytes32 h = keccak256(input);
            if (!hasResponseFor[h]) revert("mock: no response for this input");
            return responseFor[h];
        }
        if (m == Mode.REVERT) {
            bytes memory data = response;
            assembly ("memory-safe") {
                revert(add(data, 0x20), mload(data))
            }
        }
        if (m == Mode.CONSUME_ALL_GAS) {
            assembly ("memory-safe") {
                invalid()
            }
        }
        if (m == Mode.RETURN_SIZE) {
            uint256 size = returnSize;
            assembly {
                return(0x1000, size)
            }
        }
        return response;
    }
}
