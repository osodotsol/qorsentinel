// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.28;

import {Initializable} from "@openzeppelin/contracts/proxy/utils/Initializable.sol";
import {ERC1967Utils} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Utils.sol";
import {ProxyAdmin} from "@openzeppelin/contracts/proxy/transparent/ProxyAdmin.sol";
import {
    TransparentUpgradeableProxy,
    ITransparentUpgradeableProxy
} from "@openzeppelin/contracts/proxy/transparent/TransparentUpgradeableProxy.sol";
import {DemoVaultV1} from "../../src/demo/DemoVaultV1.sol";
import {DemoVaultV2} from "../../src/demo/DemoVaultV2.sol";
import {MaliciousV2} from "../../src/demo/MaliciousV2.sol";
import {ImplementationChecks} from "../helpers/ImplementationChecks.sol";

/// @dev Re-enters `withdraw` from its receive hook, swallowing the inner failure.
contract ReentrantDepositor {
    DemoVaultV1 internal immutable vault;
    uint256 public reentries;
    uint256 public innerFailures;

    constructor(DemoVaultV1 v) {
        vault = v;
    }

    function deposit() external payable {
        vault.deposit{value: msg.value}();
    }

    function attack(uint256 amount) external {
        vault.withdraw(amount);
    }

    receive() external payable {
        if (reentries < 3) {
            ++reentries;
            try vault.withdraw(1) {}
            catch {
                ++innerFailures;
            }
        }
    }
}

/// @dev A depositor that cannot receive native value (no receive/fallback).
contract RejectingDepositor {
    function deposit(DemoVaultV1 v) external payable {
        v.deposit{value: msg.value}();
    }

    function withdraw(DemoVaultV1 v, uint256 amount) external {
        v.withdraw(amount);
    }
}

/// @notice H5 unit tests for the demo contracts (FR-20…FR-22): behaviour, INV-13/14/15 (CI-1…CI-7), layout.
contract DemoVaultsTest is ImplementationChecks {
    address internal deployer = makeAddr("deployer");
    address internal alice = makeAddr("alice");
    address internal bob = makeAddr("bob");
    address internal attacker = makeAddr("attacker");

    DemoVaultV1 internal v1;
    DemoVaultV2 internal v2;
    MaliciousV2 internal mal;
    TransparentUpgradeableProxy internal proxy;
    ProxyAdmin internal admin;

    function setUp() public {
        v1 = new DemoVaultV1();
        v2 = new DemoVaultV2();
        mal = new MaliciousV2();
        vm.prank(deployer);
        proxy =
            new TransparentUpgradeableProxy(address(v1), deployer, abi.encodeCall(DemoVaultV1.initialize, (deployer)));
        admin = ProxyAdmin(address(uint160(uint256(vm.load(address(proxy), ERC1967Utils.ADMIN_SLOT)))));
        vm.deal(alice, 100 ether);
        vm.deal(bob, 100 ether);
        vm.deal(attacker, 100 ether);
    }

    function _vault() internal view returns (DemoVaultV1) {
        return DemoVaultV1(address(proxy));
    }

    // =============================================================================================
    // V1 behaviour
    // =============================================================================================

    function test_V1_InitialisedOnceAtDeployment() public view {
        assertEq(_vault().owner(), deployer);
        assertEq(_vault().version(), "1");
        assertEq(_vault().totalDeposits(), 0);
    }

    function test_V1_DepositAndWithdraw() public {
        vm.prank(alice);
        _vault().deposit{value: 3 ether}();
        vm.prank(bob);
        _vault().deposit{value: 2 ether}();
        assertEq(_vault().balanceOf(alice), 3 ether);
        assertEq(_vault().totalDeposits(), 5 ether);
        assertEq(address(proxy).balance, 5 ether);

        vm.prank(alice);
        _vault().withdraw(1 ether);
        assertEq(_vault().balanceOf(alice), 2 ether);
        assertEq(alice.balance, 98 ether);
        assertEq(_vault().totalDeposits(), 4 ether);
    }

    function test_RevertWhen_WithdrawingMoreThanOwnBalance() public {
        vm.prank(alice);
        _vault().deposit{value: 1 ether}();
        vm.prank(bob);
        _vault().deposit{value: 5 ether}();
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(DemoVaultV1.InsufficientBalance.selector, 2 ether, 1 ether));
        _vault().withdraw(2 ether); // bob's funds are not alice's
        assertEq(address(proxy).balance, 6 ether);
    }

    function test_Withdraw_ReentrancyCannotOverWithdraw() public {
        ReentrantDepositor r = new ReentrantDepositor(_vault());
        vm.prank(bob);
        _vault().deposit{value: 10 ether}();
        r.deposit{value: 1 ether}(); // funded by this test contract

        r.attack(1 ether);
        // the hook re-entered once and tried to withdraw 1 wei; the balance was already zero, so it failed
        assertEq(r.reentries(), 1);
        assertEq(r.innerFailures(), 1);
        assertEq(_vault().balanceOf(address(r)), 0);
        assertEq(_vault().balanceOf(bob), 10 ether);
        assertEq(address(proxy).balance, 10 ether);
        assertEq(_vault().totalDeposits(), 10 ether);

        // A re-entrant depositor with spare balance can only ever take its own funds: accounting stays exact.
        ReentrantDepositor r2 = new ReentrantDepositor(_vault());
        r2.deposit{value: 2 ether}(); // funded by this test contract; r2 itself starts with 0
        r2.attack(1 ether);
        assertEq(r2.reentries(), 3);
        assertEq(_vault().balanceOf(bob), 10 ether);
        assertEq(_vault().totalDeposits(), address(proxy).balance, "accounting equals funds");
        assertEq(_vault().totalDeposits(), 10 ether + _vault().balanceOf(address(r2)));
        assertEq(address(r2).balance + _vault().balanceOf(address(r2)), 2 ether, "no value created");
    }

    function test_RevertWhen_PayoutRecipientRejectsValue_StateRollsBack() public {
        RejectingDepositor d = new RejectingDepositor();
        d.deposit{value: 2 ether}(_vault());
        vm.expectRevert(DemoVaultV1.TransferFailed.selector);
        d.withdraw(_vault(), 1 ether);
        assertEq(_vault().balanceOf(address(d)), 2 ether, "balance restored by the revert");
        assertEq(_vault().totalDeposits(), 2 ether);
        assertEq(address(proxy).balance, 2 ether);

        // the same for MaliciousV2.drain to a rejecting recipient (once installed by a pre-arming admin)
        vm.prank(deployer);
        admin.upgradeAndCall(ITransparentUpgradeableProxy(address(proxy)), address(mal), "");
        vm.expectRevert(DemoVaultV1.TransferFailed.selector);
        MaliciousV2(address(proxy)).drain(address(d));
        assertEq(address(proxy).balance, 2 ether);
    }

    function test_RevertWhen_InitialiseWithZeroOwner() public {
        (bool ok, bytes memory ret) = address(this).call(abi.encodeCall(this.deployProxyExternal, (address(0))));
        assertFalse(ok);
        assertEq(ret, abi.encodeWithSelector(DemoVaultV1.ZeroOwner.selector));
    }

    function deployProxyExternal(address owner_) external returns (address) {
        return address(
            new TransparentUpgradeableProxy(address(v1), deployer, abi.encodeCall(DemoVaultV1.initialize, (owner_)))
        );
    }

    // =============================================================================================
    // TC-I02 / TC-I03: initialiser protection (INV-14, CI-5)
    // =============================================================================================

    function test_RevertWhen_InitialisingImplementationsDirectly() public {
        address[3] memory impls = [address(v1), address(v2), address(mal)];
        for (uint256 i; i < impls.length; ++i) {
            vm.prank(attacker);
            vm.expectRevert(Initializable.InvalidInitialization.selector);
            DemoVaultV1(impls[i]).initialize(attacker);
        }
        // the implementation's own namespaced storage says "initializers disabled" (max uint64)
        bytes32 raw = vm.load(address(v2), 0xf0c57e16840df040f15088dc2f81fe391c3923bec73e23a9662efc9c229c6a00);
        assertEq(uint64(uint256(raw)), type(uint64).max);
        vm.prank(attacker);
        vm.expectRevert(Initializable.InvalidInitialization.selector);
        v2.initializeV2(1);
    }

    function test_RevertWhen_InitialisingProxyASecondTime() public {
        address[4] memory callers = [attacker, deployer, alice, address(admin)];
        for (uint256 i; i < callers.length; ++i) {
            vm.prank(callers[i]);
            // the admin address is denied by the transparent proxy; everyone else hits InvalidInitialization
            vm.expectRevert(
                callers[i] == address(admin)
                    ? TransparentUpgradeableProxy.ProxyDeniedAdminAccess.selector
                    : Initializable.InvalidInitialization.selector
            );
            _vault().initialize(attacker);
        }
        assertEq(_vault().owner(), deployer);
    }

    // =============================================================================================
    // TC-I01 / INV-13: no alternate upgrade path (CI-1…CI-4, CI-7)
    // =============================================================================================

    function test_DemoImplementations_PassStaticCompatibilityScan() public view {
        assertCompatibleStatically(address(v1), "DemoVaultV1");
        assertCompatibleStatically(address(v2), "DemoVaultV2");
        assertCompatibleStatically(address(mal), "MaliciousV2");
    }

    function test_StaticScan_FlagsRealHazards() public pure {
        // The scan must be able to fail: crafted runtimes containing each hazard are flagged.
        assertTrue(scanRuntime(hex"60005ff4").delegatecall);
        assertTrue(scanRuntime(hex"60005ff2").callcode);
        assertTrue(scanRuntime(hex"5fff").selfdestruct);
        assertTrue(scanRuntime(hex"5ff0").create);
        assertTrue(scanRuntime(hex"5ff5").create);
        assertTrue(scanRuntime(hex"634f1ef286").uupsSelector);
        assertTrue(scanRuntime(hex"6352d1902d").uupsSelector);
        assertTrue(scanRuntime(hex"633659cfe6").uupsSelector);
        // PUSH data is skipped: 0xf4 inside a PUSH payload is not an opcode
        StaticReport memory clean = scanRuntime(hex"61f4f45f");
        assertFalse(clean.delegatecall);
        assertEq(clean.uupsSelector ? 1 : 0, 0);
    }

    function test_UupsAndUpgradeSelectorsAreNotReachableThroughTheProxy() public {
        bytes4[3] memory sels = [SEL_UPGRADE_TO_AND_CALL, SEL_PROXIABLE_UUID, SEL_UPGRADE_TO];
        for (uint256 i; i < sels.length; ++i) {
            vm.prank(attacker);
            (bool ok,) = address(proxy).call(abi.encodePacked(sels[i], new bytes(64)));
            assertFalse(ok, "selector must revert for non-admins");
            (ok,) = address(v2).call(abi.encodePacked(sels[i], new bytes(64)));
            assertFalse(ok, "selector absent on the implementation");
        }
    }

    function test_NoDemoFunctionWritesErc1967Slots() public {
        // CI-2: exercise every state-changing demo function through the proxy and record all writes.
        DemoVaultV1 vault = _vault();
        startRecording();
        vm.prank(alice);
        vault.deposit{value: 1 ether}();
        vm.prank(alice);
        vault.withdraw(0.5 ether);
        vm.prank(attacker);
        (bool ok,) = address(proxy).call(abi.encodeCall(DemoVaultV1.initialize, (attacker))); // reverts
        assertFalse(ok);
        (uint256 protectedWrites, uint256 allWrites) = stopAndCountProtectedSlotWrites(address(proxy));
        assertEq(protectedWrites, 0, "demo code wrote an ERC-1967 slot");
        assertGt(allWrites, 0, "recording must observe the legitimate writes");

        // Same for V2 and the Malicious fixture (installed by the pre-arming admin, as a test setup).
        vm.prank(deployer);
        admin.upgradeAndCall(
            ITransparentUpgradeableProxy(address(proxy)),
            address(v2),
            abi.encodeCall(DemoVaultV2.initializeV2, (100 ether))
        );
        startRecording();
        vm.prank(bob);
        vault.deposit{value: 1 ether}();
        vm.prank(bob);
        vault.withdraw(1 ether);
        vm.prank(attacker);
        (ok,) = address(proxy).call(abi.encodeCall(DemoVaultV2.initializeV2, (1)));
        assertFalse(ok);
        (protectedWrites, allWrites) = stopAndCountProtectedSlotWrites(address(proxy));
        assertEq(protectedWrites, 0);
        assertGt(allWrites, 0);

        vm.prank(deployer);
        admin.upgradeAndCall(ITransparentUpgradeableProxy(address(proxy)), address(mal), "");
        startRecording();
        vm.prank(alice);
        MaliciousV2(address(proxy)).drain(alice);
        (protectedWrites,) = stopAndCountProtectedSlotWrites(address(proxy));
        assertEq(protectedWrites, 0);
    }

    function test_RecorderDetectsAProtectedSlotWrite() public {
        // The recorder must be able to fail: a proxy whose implementation writes the implementation slot.
        SlotWriter w = new SlotWriter();
        vm.prank(deployer);
        TransparentUpgradeableProxy p =
            new TransparentUpgradeableProxy(address(w), deployer, abi.encodeCall(SlotWriter.noop, ()));
        startRecording();
        vm.prank(attacker);
        SlotWriter(address(p)).poke(address(0xBEEF));
        (uint256 protectedWrites,) = stopAndCountProtectedSlotWrites(address(p));
        assertEq(protectedWrites, 1);
    }

    // =============================================================================================
    // TC-I04 / INV-15: storage layout, behaviourally (the forge-inspect diff is script/check-storage-layout.mjs)
    // =============================================================================================

    function test_StorageLayout_V1StateSurvivesUpgradeBitForBit() public {
        vm.prank(alice);
        _vault().deposit{value: 3 ether}();
        vm.prank(bob);
        _vault().deposit{value: 2 ether}();
        bytes32[3] memory fixedSlots =
            [vm.load(address(proxy), bytes32(0)), vm.load(address(proxy), bytes32(uint256(1))), bytes32(0)];
        bytes32 aliceSlot = keccak256(abi.encode(alice, uint256(2)));
        bytes32 bobSlot = keccak256(abi.encode(bob, uint256(2)));
        bytes32 aliceRaw = vm.load(address(proxy), aliceSlot);
        bytes32 bobRaw = vm.load(address(proxy), bobSlot);
        assertEq(uint256(aliceRaw), 3 ether);
        assertEq(address(uint160(uint256(fixedSlots[0]))), deployer);

        address[2] memory targets = [address(v2), address(mal)];
        for (uint256 i; i < targets.length; ++i) {
            uint256 id = vm.snapshotState();
            bytes memory data =
                targets[i] == address(v2) ? abi.encodeCall(DemoVaultV2.initializeV2, (50 ether)) : bytes("");
            vm.prank(deployer);
            admin.upgradeAndCall(ITransparentUpgradeableProxy(address(proxy)), targets[i], data);
            assertEq(vm.load(address(proxy), bytes32(0)), fixedSlots[0], "owner slot");
            assertEq(vm.load(address(proxy), bytes32(uint256(1))), fixedSlots[1], "totalDeposits slot");
            assertEq(vm.load(address(proxy), aliceSlot), aliceRaw, "alice balance slot");
            assertEq(vm.load(address(proxy), bobSlot), bobRaw, "bob balance slot");
            assertEq(_vault().owner(), deployer);
            assertEq(_vault().balanceOf(bob), 2 ether);
            if (targets[i] == address(v2)) {
                assertEq(
                    uint256(vm.load(address(proxy), bytes32(uint256(3)))), 50 ether, "depositCap appended at slot 3"
                );
            }
            assertTrue(vm.revertToState(id));
        }
    }

    // =============================================================================================
    // FR-21: V2 behaviour (standalone, with the ProxyAdmin as the pre-arming owner)
    // =============================================================================================

    function test_V2_CapEnforcedAndFailClosedWithoutInit() public {
        vm.prank(deployer);
        admin.upgradeAndCall(ITransparentUpgradeableProxy(address(proxy)), address(v2), "");
        DemoVaultV2 vault = DemoVaultV2(address(proxy));
        assertEq(vault.version(), "2");
        vm.prank(alice);
        vm.expectRevert(DemoVaultV2.NotInitializedV2.selector);
        vault.deposit{value: 1 ether}();
        assertEq(vault.depositCap(), 0);
    }

    function test_V2_DepositCap() public {
        vm.prank(deployer);
        admin.upgradeAndCall(
            ITransparentUpgradeableProxy(address(proxy)),
            address(v2),
            abi.encodeCall(DemoVaultV2.initializeV2, (5 ether))
        );
        DemoVaultV2 vault = DemoVaultV2(address(proxy));
        vm.prank(alice);
        vault.deposit{value: 5 ether}();
        vm.prank(bob);
        vm.expectRevert(abi.encodeWithSelector(DemoVaultV2.DepositCapExceeded.selector, 5 ether, 6 ether));
        vault.deposit{value: 1 ether}();
        vm.prank(alice);
        vault.withdraw(2 ether);
        vm.prank(bob);
        vault.deposit{value: 2 ether}();
        assertEq(vault.totalDeposits(), 5 ether);
    }

    // =============================================================================================
    // FR-22: MaliciousV2 is dangerous (so the attack demos are meaningful) but has no upgrade path
    // =============================================================================================

    function test_MaliciousV2_LetsAnyoneDrainOnceInstalled() public {
        vm.prank(alice);
        _vault().deposit{value: 3 ether}();
        vm.prank(bob);
        _vault().deposit{value: 2 ether}();
        vm.prank(deployer); // pre-arming: the classical admin can install anything (T-29, the deployment gap)
        admin.upgradeAndCall(ITransparentUpgradeableProxy(address(proxy)), address(mal), "");
        assertEq(DemoVaultV1(address(proxy)).version(), "2"); // impersonates V2
        uint256 before_ = attacker.balance;
        vm.prank(attacker);
        MaliciousV2(address(proxy)).drain(attacker);
        assertEq(attacker.balance, before_ + 5 ether);
        assertEq(address(proxy).balance, 0);
    }

    function test_MaliciousV2_HasDifferentCodeHashFromV2() public view {
        assertTrue(address(mal).codehash != address(v2).codehash);
        assertEq(MaliciousV2(address(mal)).version(), v2.version());
    }
}

/// @dev Test fixture that violates CI-2: writes the ERC-1967 implementation slot itself.
contract SlotWriter {
    function noop() external pure {}

    function poke(address newImpl) external {
        bytes32 slot = ERC1967Utils.IMPLEMENTATION_SLOT;
        assembly {
            sstore(slot, newImpl)
        }
    }
}
