// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.28;

import {DemoVaultV1} from "./DemoVaultV1.sol";

/// @title MaliciousV2
/// @notice ATTACK TARGET ONLY (FR-22): looks like a plain V2 but lets anyone drain the vault. It exists solely so the
///         attack demonstrations have a realistic payload. It is never authorised, and must never be approved.
/// @dev It deliberately has NO upgrade path of its own (it is not a CI-violating backdoor): the point of the demo is
///      that even a drain-only implementation cannot be installed without the guardian's approval of its exact
///      address and code hash. Storage is layout-compatible with V1 so the swap would "work" if it were installed.
contract MaliciousV2 is DemoVaultV1 {
    /// @notice Sends the vault's whole native balance to `to`, to anyone calling it.
    // forge-lint: disable-next-line(missing-zero-check)
    function drain(address to) external {
        // forge-lint: disable-next-line(arbitrary-send-eth)
        (bool ok,) = to.call{value: address(this).balance}("");
        if (!ok) revert TransferFailed();
    }

    function version() external pure override returns (string memory) {
        return "2"; // impersonates the real V2 string; the code hash is what differs
    }
}
