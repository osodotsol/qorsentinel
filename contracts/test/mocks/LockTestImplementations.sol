// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.28;

import {Initializable} from "@openzeppelin/contracts/proxy/utils/Initializable.sol";
import {ERC1967Utils} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Utils.sol";
import {IUpgradeLock} from "../../src/interfaces/IUpgradeLock.sol";

/// @dev TEST-ONLY implementations for the H4 UpgradeLock tests. The real demo contracts (DemoVaultV1/V2,
///      MaliciousV2) are milestone H5; these mirror only what the lock tests need.

contract LockTestV1 is Initializable {
    uint256 public value; // slot 0 (Initializable uses ERC-7201 namespaced storage)
    address public owner; // slot 1

    constructor() {
        _disableInitializers();
    }

    function initialize(address owner_, uint256 value_) external initializer {
        owner = owner_;
        value = value_;
    }

    function version() external pure virtual returns (string memory) {
        return "1";
    }
}

contract LockTestV2 is LockTestV1 {
    uint256 public extra; // slot 2 (append-only)

    error NotProxyAdmin();

    /// @dev ADR-18 pattern: admin-only reinitialiser, reachable only from ProxyAdmin.upgradeAndCall.
    function initializeV2(uint256 extra_) external reinitializer(2) {
        if (msg.sender != ERC1967Utils.getAdmin()) revert NotProxyAdmin();
        extra = extra_;
    }

    function version() external pure override returns (string memory) {
        return "2";
    }
}

contract LockTestMaliciousV2 is LockTestV1 {
    function version() external pure override returns (string memory) {
        return "malicious";
    }

    function steal(address to) external {
        owner = to;
    }
}

contract LockTestRevertingInit is LockTestV1 {
    error InitFailed();

    function initializeFails() external pure {
        revert InitFailed();
    }

    function version() external pure override returns (string memory) {
        return "reverting";
    }
}

/// @dev Its initialiser re-enters UpgradeLock.executeUpgrade from the proxy's context (TC-R01, T-35).
contract LockTestReentrantInit is LockTestV1 {
    function initializeReenter(
        address lock,
        address implementation,
        bytes calldata data,
        uint256 deadline,
        bytes calldata sig
    ) external {
        IUpgradeLock(lock).executeUpgrade(implementation, data, deadline, sig);
    }

    function version() external pure override returns (string memory) {
        return "reentrant";
    }
}

/// @dev A contract submitter (permitted submission from a contract account, TC-P05).
contract LockTestRelayer {
    function relay(address lock, address implementation, bytes calldata data, uint256 deadline, bytes calldata sig)
        external
    {
        IUpgradeLock(lock).executeUpgrade(implementation, data, deadline, sig);
    }
}
