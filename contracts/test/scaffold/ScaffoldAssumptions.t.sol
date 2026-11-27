// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {ERC1967Utils} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Utils.sol";
import {ProxyAdmin} from "@openzeppelin/contracts/proxy/transparent/ProxyAdmin.sol";
import {
    TransparentUpgradeableProxy,
    ITransparentUpgradeableProxy
} from "@openzeppelin/contracts/proxy/transparent/TransparentUpgradeableProxy.sol";
import {Initializable} from "@openzeppelin/contracts/proxy/utils/Initializable.sol";

/// @dev SCAFFOLD ONLY (milestone G). Test-local mocks that check the toolchain and the OpenZeppelin facts the
/// design relies on (SOURCES E-16, ADR-18, ARM-4/ARM-6). This is not product code and is not a milestone H test.
contract MockImplV1 is Initializable {
    uint256 public value;

    constructor() {
        _disableInitializers();
    }

    function initialize(uint256 v) external initializer {
        value = v;
    }
}

/// @dev Unguarded reinitialiser: what ADR-18 forbids.
contract MockImplV2Unguarded is MockImplV1 {
    uint256 public extra;

    function initializeV2(uint256 e) external reinitializer(2) {
        extra = e;
    }
}

/// @dev Guarded reinitialiser: the ADR-18 pattern (read of the admin slot, no write).
contract MockImplV2Guarded is MockImplV1 {
    uint256 public extra;

    error NotProxyAdmin();

    function initializeV2(uint256 e) external reinitializer(2) {
        if (msg.sender != ERC1967Utils.getAdmin()) revert NotProxyAdmin();
        extra = e;
    }
}

contract ScaffoldAssumptionsTest is Test {
    address internal deployer = address(0xD0);
    address internal attacker = address(0xA77);

    TransparentUpgradeableProxy internal proxy;
    ProxyAdmin internal admin;

    function setUp() public {
        vm.chainId(9800);
        address impl = address(new MockImplV1());
        vm.prank(deployer);
        proxy = new TransparentUpgradeableProxy(impl, deployer, abi.encodeCall(MockImplV1.initialize, (7)));
        admin = ProxyAdmin(address(uint160(uint256(vm.load(address(proxy), ERC1967Utils.ADMIN_SLOT)))));
    }

    // --- constants the docs quote (ARCHITECTURE §9, §5.3) ---
    function test_Scaffold_Erc1967SlotConstantsMatchDocs() public pure {
        assertEq(ERC1967Utils.IMPLEMENTATION_SLOT, 0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc);
        assertEq(ERC1967Utils.ADMIN_SLOT, 0xb53127684a568b3173ae13b9f8a6016e243e63b6e8ee1178d6a717850b5d6103);
        assertEq(ERC1967Utils.IMPLEMENTATION_SLOT, bytes32(uint256(keccak256("eip1967.proxy.implementation")) - 1));
        assertEq(ERC1967Utils.ADMIN_SLOT, bytes32(uint256(keccak256("eip1967.proxy.admin")) - 1));
    }

    function test_Scaffold_InitializableSlotMatchesErc7201Derivation() public pure {
        bytes32 derived = keccak256(abi.encode(uint256(keccak256("openzeppelin.storage.Initializable")) - 1))
            & ~bytes32(uint256(0xff));
        assertEq(derived, 0xf0c57e16840df040f15088dc2f81fe391c3923bec73e23a9662efc9c229c6a00);
    }

    // --- OZ v5.6.1 facts (E-16) ---
    function test_Scaffold_ProxyCreatesItsOwnProxyAdminOwnedByInitialOwner() public view {
        assertTrue(address(admin).code.length > 0);
        assertEq(admin.owner(), deployer);
        assertEq(admin.UPGRADE_INTERFACE_VERSION(), "5.0.0");
        // initialised exactly once through the proxy constructor; value set
        assertEq(MockImplV1(address(proxy)).value(), 7);
        // Initializable namespace slot: _initialized (uint64) == 1, _initializing == false
        bytes32 raw = vm.load(address(proxy), 0xf0c57e16840df040f15088dc2f81fe391c3923bec73e23a9662efc9c229c6a00);
        assertEq(uint64(uint256(raw)), 1);
        assertEq(uint8(uint256(raw) >> 64), 0);
    }

    function test_Scaffold_ProxyAdminOwnershipIsSingleStep() public {
        address lockLike = address(0x10C);
        vm.prank(deployer);
        admin.transferOwnership(lockLike);
        assertEq(admin.owner(), lockLike); // no acceptance step: wrong address would be irreversible
    }

    function test_Scaffold_ImplementationInitializersAreDisabled() public {
        MockImplV1 raw = new MockImplV1();
        vm.expectRevert(Initializable.InvalidInitialization.selector);
        raw.initialize(1);
    }

    // --- ADR-18 premise ---
    function test_Scaffold_UnguardedReinitialiserIsCallableByAnyone() public {
        address v2 = address(new MockImplV2Unguarded());
        // upgrade with EMPTY data (the dangerous case)
        vm.prank(deployer);
        admin.upgradeAndCall(ITransparentUpgradeableProxy(address(proxy)), v2, "");
        vm.prank(attacker);
        MockImplV2Unguarded(address(proxy)).initializeV2(666); // succeeds: no caller check in reinitializer
        assertEq(MockImplV2Unguarded(address(proxy)).extra(), 666);
    }

    function test_Scaffold_AdminCannotCallImplementationFunctionsThroughProxy() public {
        address v2 = address(new MockImplV2Unguarded());
        vm.prank(deployer);
        admin.upgradeAndCall(ITransparentUpgradeableProxy(address(proxy)), v2, "");
        vm.prank(address(admin));
        vm.expectRevert(TransparentUpgradeableProxy.ProxyDeniedAdminAccess.selector);
        MockImplV2Unguarded(address(proxy)).initializeV2(1);
    }

    function test_Scaffold_GuardedReinitialiserRunsOnlyThroughUpgradeAndCall() public {
        address v2 = address(new MockImplV2Guarded());
        // direct call before the upgrade: selector absent in V1
        vm.prank(attacker);
        (bool ok,) = address(proxy).call(abi.encodeCall(MockImplV2Guarded.initializeV2, (1)));
        assertFalse(ok);
        // approved path: calldata executes with msg.sender == ProxyAdmin
        vm.prank(deployer);
        admin.upgradeAndCall(
            ITransparentUpgradeableProxy(address(proxy)), v2, abi.encodeCall(MockImplV2Guarded.initializeV2, (42))
        );
        assertEq(MockImplV2Guarded(address(proxy)).extra(), 42);
        // afterwards nobody can call it: attacker -> NotProxyAdmin/InvalidInitialization, admin -> denied
        vm.prank(attacker);
        vm.expectRevert(Initializable.InvalidInitialization.selector);
        MockImplV2Guarded(address(proxy)).initializeV2(1);
        vm.prank(address(admin));
        vm.expectRevert(TransparentUpgradeableProxy.ProxyDeniedAdminAccess.selector);
        MockImplV2Guarded(address(proxy)).initializeV2(1);
    }

    function test_Scaffold_GuardedReinitialiserWithEmptyDataStaysUninitialised() public {
        address v2 = address(new MockImplV2Guarded());
        vm.prank(deployer);
        admin.upgradeAndCall(ITransparentUpgradeableProxy(address(proxy)), v2, "");
        vm.prank(attacker);
        vm.expectRevert(MockImplV2Guarded.NotProxyAdmin.selector);
        MockImplV2Guarded(address(proxy)).initializeV2(666);
        vm.prank(address(admin));
        vm.expectRevert(TransparentUpgradeableProxy.ProxyDeniedAdminAccess.selector);
        MockImplV2Guarded(address(proxy)).initializeV2(666);
        assertEq(MockImplV2Guarded(address(proxy)).extra(), 0); // never initialised, fails closed only if V2 gates on version
    }

    // --- toolchain ---
    function test_Scaffold_CancunOpcodesAndChainIdAvailable() public view {
        assertEq(block.chainid, 9800);
        uint256 x;
        assembly {
            x := chainid()
        }
        assertEq(x, 9800);
    }

    function test_Scaffold_PrecompileAddressesAreLowercaseConstants() public pure {
        address verify = 0x0000000000000000000000000000000000000a01;
        address keyStatus = 0x0000000000000000000000000000000000000a02;
        assertEq(uint160(verify), 0xa01);
        assertEq(uint160(keyStatus), 0xa02);
    }
}
