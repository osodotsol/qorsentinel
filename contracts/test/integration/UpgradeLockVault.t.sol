// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.28;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Initializable} from "@openzeppelin/contracts/proxy/utils/Initializable.sol";
import {ERC1967Utils} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Utils.sol";
import {ProxyAdmin} from "@openzeppelin/contracts/proxy/transparent/ProxyAdmin.sol";
import {
    TransparentUpgradeableProxy,
    ITransparentUpgradeableProxy
} from "@openzeppelin/contracts/proxy/transparent/TransparentUpgradeableProxy.sol";
import {UpgradeLock} from "../../src/UpgradeLock.sol";
import {IUpgradeLock} from "../../src/interfaces/IUpgradeLock.sol";
import {IQorePQC} from "../../src/interfaces/IQorePQC.sol";
import {DemoVaultV1} from "../../src/demo/DemoVaultV1.sol";
import {DemoVaultV2} from "../../src/demo/DemoVaultV2.sol";
import {MaliciousV2} from "../../src/demo/MaliciousV2.sol";
import {MockPqcPrecompile} from "../mocks/MockPqcPrecompile.sol";
import {ImplementationChecks} from "../helpers/ImplementationChecks.sol";

/// @dev TEST-ONLY fixture that violates CI-1/CI-2 (a UUPS-style upgrade function with no authorisation).
///      Used to document the limit of the slot guarantee (ADR-17, TC-X01). Never part of the product.
contract BackdoorV2 is DemoVaultV2 {
    function rogueUpgrade(address newImpl) external {
        ERC1967Utils.upgradeToAndCall(newImpl, "");
    }
}

/// @notice H5 integration tests: the real demo contracts behind the real UpgradeLock (T1: oracle precompile mocks).
///         TC-I05…I10, TC-X01, TC-P01/P03 with the real V2, and the demonstration scenarios of DEPLOYMENT §4.
contract UpgradeLockVaultTest is ImplementationChecks {
    address internal constant VERIFY = 0x0000000000000000000000000000000000000a01;
    address internal constant KEY_STATUS = 0x0000000000000000000000000000000000000a02;
    uint256 internal constant CHAIN = 9800;
    uint256 internal constant T0 = 1_795_000_000;

    address internal guardian = makeAddr("guardian");
    address internal deployer = makeAddr("deployer (former classical admin)");
    address internal relayer = makeAddr("relayer");
    address internal alice = makeAddr("alice");
    address internal bob = makeAddr("bob");
    address internal attacker = makeAddr("attacker");

    MockPqcPrecompile internal verifyMock;
    MockPqcPrecompile internal keyMock;
    bytes internal guardianPk;

    DemoVaultV1 internal v1;
    DemoVaultV2 internal v2;
    MaliciousV2 internal mal;
    TransparentUpgradeableProxy internal proxy;
    ProxyAdmin internal admin;
    UpgradeLock internal lock;
    uint256 internal deadline;
    bytes internal initV2;

    function setUp() public {
        vm.chainId(CHAIN);
        vm.warp(T0);
        deadline = T0 + 1 hours;
        bytes memory code = address(new MockPqcPrecompile()).code;
        vm.etch(VERIFY, code);
        vm.etch(KEY_STATUS, code);
        verifyMock = MockPqcPrecompile(VERIFY);
        keyMock = MockPqcPrecompile(KEY_STATUS);
        verifyMock.setOracle();
        guardianPk = _bytesOf(2592, 0x11);
        keyMock.setReturn(abi.encode(true, uint8(1), guardianPk, true));

        v1 = new DemoVaultV1();
        v2 = new DemoVaultV2();
        mal = new MaliciousV2();
        vm.prank(deployer);
        proxy =
            new TransparentUpgradeableProxy(address(v1), deployer, abi.encodeCall(DemoVaultV1.initialize, (deployer)));
        admin = ProxyAdmin(address(uint160(uint256(vm.load(address(proxy), ERC1967Utils.ADMIN_SLOT)))));
        lock = new UpgradeLock(guardian, keccak256(guardianPk), address(proxy), address(admin), CHAIN);
        vm.prank(deployer);
        admin.transferOwnership(address(lock)); // arming (D5)

        vm.deal(alice, 100 ether);
        vm.deal(bob, 100 ether);
        vm.deal(attacker, 100 ether);
        vm.prank(alice);
        DemoVaultV1(address(proxy)).deposit{value: 3 ether}();
        vm.prank(bob);
        DemoVaultV1(address(proxy)).deposit{value: 2 ether}();
        initV2 = abi.encodeCall(DemoVaultV2.initializeV2, (100 ether));
    }

    // =============================================================================================
    // The legitimate upgrade with the real contracts (TC-P01, TC-P03, TC-I04 end to end)
    // =============================================================================================

    function test_LegitimateUpgrade_PreservesStateAndAppliesBoundInit() public {
        bytes32 aliceSlot = keccak256(abi.encode(alice, uint256(2)));
        bytes32 before0 = vm.load(address(proxy), bytes32(0));
        bytes32 before1 = vm.load(address(proxy), bytes32(uint256(1)));
        bytes32 beforeAlice = vm.load(address(proxy), aliceSlot);

        vm.prank(relayer); // a permitted submission by a non-guardian
        lock.executeUpgrade(address(v2), initV2, deadline, _sign(address(v2), initV2, 0));

        DemoVaultV2 vault = DemoVaultV2(address(proxy));
        assertEq(_impl(), address(v2));
        assertEq(vault.version(), "2");
        assertEq(vault.depositCap(), 100 ether);
        assertEq(vault.owner(), deployer);
        assertEq(vault.balanceOf(alice), 3 ether);
        assertEq(vault.totalDeposits(), 5 ether);
        assertEq(address(proxy).balance, 5 ether);
        assertEq(vm.load(address(proxy), bytes32(0)), before0);
        assertEq(vm.load(address(proxy), bytes32(uint256(1))), before1);
        assertEq(vm.load(address(proxy), aliceSlot), beforeAlice);
        assertEq(lock.nonce(), 1);
        assertEq(admin.owner(), address(lock));
        // the proxy's Initializable namespace records exactly version 2, not initialising (INV-14; a later V3
        // reinitializer(3) must still be possible)
        uint256 initRaw =
            uint256(vm.load(address(proxy), 0xf0c57e16840df040f15088dc2f81fe391c3923bec73e23a9662efc9c229c6a00));
        assertEq(uint64(initRaw), 2);
        assertEq(uint8(initRaw >> 64), 0);

        vm.prank(bob);
        vault.deposit{value: 1 ether}(); // V2 logic works, cap applies
        vm.prank(alice);
        vault.withdraw(3 ether); // funds are never stuck
        assertEq(alice.balance, 100 ether);
    }

    // =============================================================================================
    // TC-I05…I10 authorised reinitialisation (ADR-18, INV-14, T-24, T-41)
    // =============================================================================================

    function _directInitCallers() internal view returns (address[7] memory) {
        return [attacker, deployer, guardian, relayer, alice, address(lock), address(admin)];
    }

    /// TC-I05: before the upgrade V1 has no initializeV2; every caller reverts with no state change.
    function test_I05_BeforeUpgradeNoOneCanInitialiseV2() public {
        address[7] memory callers = _directInitCallers();
        for (uint256 i; i < callers.length; ++i) {
            vm.prank(callers[i]);
            (bool ok,) = address(proxy).call(abi.encodeCall(DemoVaultV2.initializeV2, (1)));
            assertFalse(ok);
        }
        assertEq(_impl(), address(v1));
        assertEq(DemoVaultV1(address(proxy)).totalDeposits(), 5 ether);
    }

    /// TC-I06: after an upgrade WITH the bound calldata nobody can call it again; values are the approved ones.
    function test_I06_AfterApprovedInitNobodyCanReinitialise() public {
        lock.executeUpgrade(address(v2), initV2, deadline, _sign(address(v2), initV2, 0));
        address[7] memory callers = _directInitCallers();
        for (uint256 i; i < callers.length; ++i) {
            vm.prank(callers[i]);
            (bool ok,) = address(proxy).call(abi.encodeCall(DemoVaultV2.initializeV2, (1)));
            assertFalse(ok);
        }
        assertEq(DemoVaultV2(address(proxy)).depositCap(), 100 ether);
    }

    /// TC-I07: an approved upgrade with EMPTY calldata leaves V2 uninitialised; nobody can initialise it directly,
    /// deposits fail closed, withdrawals still work, and only a further approved upgrade with the calldata repairs it.
    function test_I07_EmptyCalldataFailsClosedAndOnlyAnApprovalRepairs() public {
        lock.executeUpgrade(address(v2), "", deadline, _sign(address(v2), "", 0));
        DemoVaultV2 vault = DemoVaultV2(address(proxy));
        assertEq(vault.depositCap(), 0);

        address[7] memory callers = _directInitCallers();
        for (uint256 i; i < callers.length; ++i) {
            vm.prank(callers[i]);
            (bool ok,) = address(proxy).call(abi.encodeCall(DemoVaultV2.initializeV2, (666 ether)));
            assertFalse(ok);
        }
        assertEq(vault.depositCap(), 0, "attacker could not set the cap");

        vm.prank(bob);
        vm.expectRevert(DemoVaultV2.NotInitializedV2.selector);
        vault.deposit{value: 1 ether}();
        vm.prank(alice);
        vault.withdraw(1 ether); // exits stay open

        // Repair: a second approval (nonce 1) for the SAME implementation carrying the init calldata.
        lock.executeUpgrade(address(v2), initV2, deadline, _sign(address(v2), initV2, 1));
        assertEq(vault.depositCap(), 100 ether);
        assertEq(lock.nonce(), 2);
        vm.prank(bob);
        vault.deposit{value: 1 ether}();
    }

    /// TC-I08: initialiser calls on the implementation contracts themselves.
    function test_I08_ImplementationsRejectDirectInitialisation() public {
        vm.prank(attacker);
        vm.expectRevert(Initializable.InvalidInitialization.selector);
        v2.initializeV2(1);
        vm.prank(address(admin));
        vm.expectRevert(Initializable.InvalidInitialization.selector);
        v2.initializeV2(1);
        vm.prank(attacker);
        vm.expectRevert(Initializable.InvalidInitialization.selector);
        v2.initialize(attacker);
    }

    /// TC-I09: a front-run attempt before and in the same block after the upgrade changes nothing.
    function test_I09_FrontRunAttemptsFail() public {
        bytes memory sig = _sign(address(v2), initV2, 0);
        vm.prank(attacker);
        (bool ok,) = address(proxy).call(abi.encodeCall(DemoVaultV2.initializeV2, (0)));
        assertFalse(ok); // before: selector absent

        lock.executeUpgrade(address(v2), initV2, deadline, sig);
        vm.prank(attacker);
        (ok,) = address(proxy).call(abi.encodeCall(DemoVaultV2.initializeV2, (0))); // same block, after
        assertFalse(ok);
        assertEq(DemoVaultV2(address(proxy)).depositCap(), 100 ether, "approved calldata applied exactly once");
    }

    /// TC-I10: a second approved upgrade carrying initializeV2 again reverts and consumes nothing.
    function test_I10_SecondInitialisationViaApprovalReverts() public {
        lock.executeUpgrade(address(v2), initV2, deadline, _sign(address(v2), initV2, 0));
        address v2b = address(new DemoVaultV2());
        bytes memory again = abi.encodeCall(DemoVaultV2.initializeV2, (1 ether));
        bytes memory sig = _sign(v2b, again, 1);
        vm.expectRevert(Initializable.InvalidInitialization.selector);
        lock.executeUpgrade(v2b, again, deadline, sig);
        assertEq(lock.nonce(), 1);
        assertEq(_impl(), address(v2));
        assertEq(DemoVaultV2(address(proxy)).depositCap(), 100 ether);
    }

    // =============================================================================================
    // Attack demonstrations with the real payload (SM-2 / LV-03…LV-07 as T1)
    // =============================================================================================

    function test_Attack_MaliciousV2CannotBeInstalledWithoutApproval() public {
        uint256 vaultBalance = address(proxy).balance;
        // LV-03: the former classical admin
        vm.startPrank(deployer);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, deployer));
        admin.upgradeAndCall(ITransparentUpgradeableProxy(address(proxy)), address(mal), "");
        vm.stopPrank();
        // LV-04: forged signature
        vm.prank(attacker);
        vm.expectRevert(IUpgradeLock.InvalidPqcSignature.selector);
        lock.executeUpgrade(address(mal), "", deadline, _bytesOf(4627, 0x5a));
        // LV-05: a genuine approval for V2 submitted with the malicious implementation
        bytes memory sigV2 = _sign(address(v2), initV2, 0);
        vm.prank(attacker);
        vm.expectRevert(IUpgradeLock.InvalidPqcSignature.selector);
        lock.executeUpgrade(address(mal), initV2, deadline, sigV2);
        // LV-06: a genuine approval for V2, modified calldata
        vm.prank(attacker);
        vm.expectRevert(IUpgradeLock.InvalidPqcSignature.selector);
        lock.executeUpgrade(address(v2), abi.encodeCall(DemoVaultV2.initializeV2, (1_000_000 ether)), deadline, sigV2);

        assertEq(_impl(), address(v1));
        assertEq(address(proxy).balance, vaultBalance);
        // and the drain function does not exist on the live implementation
        vm.prank(attacker);
        (bool ok,) = address(proxy).call(abi.encodeCall(MaliciousV2.drain, (attacker)));
        assertFalse(ok);
        assertEq(address(proxy).balance, vaultBalance);

        // LV-02 afterwards: the genuine approval still works, then LV-07 replay fails
        lock.executeUpgrade(address(v2), initV2, deadline, sigV2);
        vm.expectRevert(IUpgradeLock.InvalidPqcSignature.selector);
        lock.executeUpgrade(address(v2), initV2, deadline, sigV2);
        assertEq(_impl(), address(v2));
    }

    /// The same attack on an UNarmed proxy succeeds: this is what the lock changes (T-29, deployment gap).
    function test_Contrast_UnarmedProxyLosesEverythingToTheClassicalAdmin() public {
        vm.prank(deployer);
        TransparentUpgradeableProxy p =
            new TransparentUpgradeableProxy(address(v1), deployer, abi.encodeCall(DemoVaultV1.initialize, (deployer)));
        ProxyAdmin pa = ProxyAdmin(address(uint160(uint256(vm.load(address(p), ERC1967Utils.ADMIN_SLOT)))));
        vm.prank(alice);
        DemoVaultV1(address(p)).deposit{value: 4 ether}();
        vm.prank(deployer); // the stolen classical admin key
        pa.upgradeAndCall(ITransparentUpgradeableProxy(address(p)), address(mal), "");
        vm.prank(attacker);
        MaliciousV2(address(p)).drain(attacker);
        assertEq(address(p).balance, 0);
    }

    // =============================================================================================
    // TC-X01: the slot guarantee needs a compatible implementation (ADR-17, INV-01b, T-40)
    // =============================================================================================

    function test_Documented_SlotGuaranteeNeedsCompatibleImpl() public {
        BackdoorV2 backdoor = new BackdoorV2();
        // The static scan flags the hazard the guardian is supposed to catch (preflight analogue, PF-01/02).
        // CI-1 (UUPS-style upgrade function): the library-based `upgradeToAndCall(address,bytes)` is internal, so the
        // selector the scan watches is absent; the DELEGATECALL inside ERC1967Utils is what flags it (CI-3).
        assertTrue(scanRuntime(address(backdoor).code).delegatecall, "scan flags the backdoor's delegatecall");
        assertCompatibleStatically(address(v2), "DemoVaultV2 (control)");

        // The guardian nevertheless approves it (the approval IS the compatibility attestation).
        bytes memory data = abi.encodeCall(DemoVaultV2.initializeV2, (100 ether));
        lock.executeUpgrade(address(backdoor), data, deadline, _sign(address(backdoor), data, 0));
        assertEq(_impl(), address(backdoor));
        // INV-01(a), the path guarantee, still holds: the lock's own state is intact.
        assertEq(lock.nonce(), 1);
        assertEq(admin.owner(), address(lock));

        // INV-01(b) fails for this implementation: a stranger swaps the implementation without the lock.
        startRecording();
        vm.prank(attacker);
        BackdoorV2(address(proxy)).rogueUpgrade(address(mal));
        (uint256 protectedWrites,) = stopAndCountProtectedSlotWrites(address(proxy));
        assertEq(protectedWrites, 1, "dynamic CI-2 check flags the slot write");
        assertEq(_impl(), address(mal));
        assertEq(lock.nonce(), 1, "the lock never saw it");
        assertEq(admin.owner(), address(lock), "ProxyAdmin ownership is still the lock's");
    }

    // =============================================================================================
    // helpers
    // =============================================================================================

    function _impl() internal view returns (address) {
        return address(uint160(uint256(vm.load(address(proxy), ERC1967Utils.IMPLEMENTATION_SLOT))));
    }

    function _sign(address impl, bytes memory data, uint256 nonce_) internal returns (bytes memory sig) {
        bytes memory message = lock.approvalMessage(impl, data, nonce_, deadline);
        sig = new bytes(4627);
        bytes32 seed = keccak256(message);
        for (uint256 i; i < sig.length; ++i) {
            sig[i] = seed[i % 32];
        }
        verifyMock.accept(abi.encodeCall(IQorePQC.pqcVerify, (guardianPk, sig, message)));
    }

    function _bytesOf(uint256 length, uint8 fill) internal pure returns (bytes memory out) {
        out = new bytes(length);
        for (uint256 i; i < length; ++i) {
            out[i] = bytes1(uint8((uint256(fill) + i) & 0xff));
        }
    }
}
