// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.28;

/// Phase 0C scratch probe (NOT product code). Deployed once on diana to test
/// deployment authorisation, scoped windows, mined reverts and contract-originated
/// precompile calls inside real transactions.
contract Probe0C {
    address internal constant PQC_VERIFY = 0x0000000000000000000000000000000000000a01;
    address internal constant PQC_KEYS = 0x0000000000000000000000000000000000000a02;

    uint256 public pings;
    bool public lastRegistered;
    bool public lastProven;
    uint8 public lastAlgorithm;
    uint256 public lastKeyLength;

    event Pinged(address indexed by, uint256 n, bool registered, uint8 algorithmId, uint256 keyLength, bool proven);

    /// State-changing call that reads the caller's key status through the precompile.
    function ping() external {
        (bool ok, bytes memory ret) = PQC_KEYS.staticcall(abi.encodeWithSelector(0x850dfe51, msg.sender));
        require(ok && ret.length >= 128, "Probe0C: key status unavailable");
        (bool reg, uint8 alg, bytes memory pk, bool proven) = abi.decode(ret, (bool, uint8, bytes, bool));
        pings += 1;
        lastRegistered = reg;
        lastAlgorithm = alg;
        lastKeyLength = pk.length;
        lastProven = proven;
        emit Pinged(msg.sender, pings, reg, alg, pk.length, proven);
    }

    /// Always reverts after a state write, to observe a mined status-0 transaction.
    function boom() external {
        pings += 1;
        revert("Probe0C: deliberate revert");
    }

    /// Contract-originated pqcVerify from a deployed contract (eth_call only).
    function verify(bytes calldata pk, bytes calldata sig, bytes calldata message)
        external
        view
        returns (bool ok, uint256 retLength, uint256 word)
    {
        bytes memory ret;
        (ok, ret) = PQC_VERIFY.staticcall(abi.encodeWithSelector(0xf52bde0a, pk, sig, message));
        retLength = ret.length;
        if (retLength >= 32) {
            assembly { word := mload(add(ret, 32)) }
        }
    }
}
