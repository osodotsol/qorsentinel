// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.28;

import {Initializable} from "@openzeppelin/contracts/proxy/utils/Initializable.sol";

/// @title DemoVaultV1
/// @notice A minimal native-token vault used as the protected contract in the QorSentinel demonstration (FR-20).
///         Depositors can withdraw only their own balance. It exists so that a malicious upgrade (MaliciousV2) has
///         something real to steal, and so that the legitimate upgrade (DemoVaultV2) visibly preserves state.
/// @dev Satisfies the implementation-side invariants (INVARIANTS.md): no UUPS surface, no SELFDESTRUCT, no
///      delegatecall, no write to any ERC-1967 slot (INV-13, CI-1…CI-4, CI-7); the constructor locks the
///      implementation contract (INV-14, CI-5). Storage is append-only for V2 (INV-15, CI-6): slots 0..2 are fixed.
///      Initializable keeps its state in an ERC-7201 namespace, so it does not occupy these slots.
///      Withdrawals follow checks-effects-interactions and cannot be re-entered to over-withdraw.
contract DemoVaultV1 is Initializable {
    // ---- storage (append-only across versions; checked by contracts/script/check-storage-layout.mjs) ----
    address public owner; // slot 0
    uint256 public totalDeposits; // slot 1
    mapping(address account => uint256 balance) public balanceOf; // slot 2

    event Deposited(address indexed account, uint256 amount);
    event Withdrawn(address indexed account, uint256 amount);

    error InsufficientBalance(uint256 requested, uint256 available);
    error TransferFailed();
    error ZeroOwner();

    /// @dev INV-14: the implementation contract itself can never be initialised.
    constructor() {
        _disableInitializers();
    }

    /// @notice One-time initialiser, run by the proxy constructor at deployment (INV-14). A later call reverts
    ///         with `InvalidInitialization`.
    function initialize(address owner_) external initializer {
        if (owner_ == address(0)) revert ZeroOwner();
        owner = owner_;
    }

    /// @notice Credits the sent native value to the caller.
    function deposit() external payable virtual {
        balanceOf[msg.sender] += msg.value;
        totalDeposits += msg.value;
        emit Deposited(msg.sender, msg.value);
    }

    /// @notice Pays out part of the caller's own balance.
    function withdraw(uint256 amount) external {
        uint256 available = balanceOf[msg.sender];
        if (amount > available) revert InsufficientBalance(amount, available);
        balanceOf[msg.sender] = available - amount;
        totalDeposits -= amount;
        emit Withdrawn(msg.sender, amount);
        (bool ok,) = msg.sender.call{value: amount}("");
        if (!ok) revert TransferFailed();
    }

    function version() external pure virtual returns (string memory) {
        return "1";
    }
}
