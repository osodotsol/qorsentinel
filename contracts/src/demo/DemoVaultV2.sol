// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.28;

import {ERC1967Utils} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Utils.sol";
import {DemoVaultV1} from "./DemoVaultV1.sol";

/// @title DemoVaultV2
/// @notice The legitimate upgrade target (FR-21): V1 plus a per-vault deposit cap. State of V1 is preserved.
/// @dev The cap exists to demonstrate ADR-18. `initializeV2` is a reinitialiser that only the ProxyAdmin can run,
///      which is only possible from inside `ProxyAdmin.upgradeAndCall`, hence only through calldata that the guardian
///      signed (INV-14, CI-5). If an approval carried empty calldata, `deposit` fails closed with `NotInitializedV2`
///      rather than running with an unset cap. The admin cannot call `initializeV2` through the transparent proxy, so
///      approvals for V2 MUST carry the `initializeV2` calldata (ADR-18); the only repair is a further approved
///      upgrade to the same implementation that carries the calldata (tested: TC-I07). Withdrawals stay open.
///      Storage: `depositCap` is appended at slot 3 (INV-15, CI-6). Reading the ERC-1967 admin slot is a read, not a
///      write (INV-13).
contract DemoVaultV2 is DemoVaultV1 {
    uint256 public depositCap; // slot 3 (appended)

    error NotProxyAdmin();
    error NotInitializedV2();
    error DepositCapExceeded(uint256 cap, uint256 newTotal);

    event DepositCapSet(uint256 cap);

    /// @notice Sets the cap; callable only by the ProxyAdmin, only once (version 2).
    function initializeV2(uint256 cap_) external reinitializer(2) {
        if (msg.sender != ERC1967Utils.getAdmin()) revert NotProxyAdmin();
        depositCap = cap_;
        emit DepositCapSet(cap_);
    }

    /// @inheritdoc DemoVaultV1
    function deposit() external payable override {
        if (_getInitializedVersion() < 2) revert NotInitializedV2();
        uint256 newTotal = totalDeposits + msg.value;
        if (newTotal > depositCap) revert DepositCapExceeded(depositCap, newTotal);
        balanceOf[msg.sender] += msg.value;
        totalDeposits = newTotal;
        emit Deposited(msg.sender, msg.value);
    }

    function version() external pure override returns (string memory) {
        return "2";
    }
}
