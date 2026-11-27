// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.28;

import {Initializable} from "@openzeppelin/contracts/proxy/utils/Initializable.sol";
import {Test} from "forge-std/Test.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ERC1967Utils} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Utils.sol";
import {ProxyAdmin} from "@openzeppelin/contracts/proxy/transparent/ProxyAdmin.sol";
import {
    TransparentUpgradeableProxy,
    ITransparentUpgradeableProxy
} from "@openzeppelin/contracts/proxy/transparent/TransparentUpgradeableProxy.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {UpgradeLock} from "../../src/UpgradeLock.sol";
import {IUpgradeLock} from "../../src/interfaces/IUpgradeLock.sol";
import {IQorePQC} from "../../src/interfaces/IQorePQC.sol";
import {ApprovalMessage} from "../../src/libraries/ApprovalMessage.sol";
import {MockPqcPrecompile} from "../mocks/MockPqcPrecompile.sol";
import {
    LockTestV1,
    LockTestV2,
    LockTestMaliciousV2,
    LockTestRevertingInit,
    LockTestReentrantInit,
    LockTestRelayer
} from "../mocks/LockTestImplementations.sol";

/// @notice H4 tests for UpgradeLock (T1: mocked precompiles; the verify mock is an oracle that accepts only the exact
///         (pubkey, signature, message) triples the test "guardian" signed). IDs refer to docs/TESTING_STRATEGY.md.
contract UpgradeLockTest is Test {
    address internal constant VERIFY = 0x0000000000000000000000000000000000000a01;
    address internal constant KEY_STATUS = 0x0000000000000000000000000000000000000a02;
    uint256 internal constant CHAIN = 9800;
    uint256 internal constant T0 = 1_795_000_000;

    address internal guardian = makeAddr("guardian");
    address internal deployer = makeAddr("deployer (former classical admin)");
    address internal relayer = makeAddr("relayer");
    address internal stranger = makeAddr("stranger");
    address internal attacker = makeAddr("attacker");

    MockPqcPrecompile internal verifyMock;
    MockPqcPrecompile internal keyMock;

    bytes internal guardianPk;
    bytes internal attackerPk;

    TransparentUpgradeableProxy internal proxy;
    ProxyAdmin internal admin;
    UpgradeLock internal lock;
    address internal v1;
    address internal v2;
    address internal malicious;

    uint256 internal deadline;
    bytes internal initV2;

    struct Snapshot {
        bytes32 implSlot;
        bytes32 adminSlot;
        address adminOwner;
        uint256 nonce;
        bytes32 slot0;
        bytes32 slot1;
        bytes32 slot2;
    }

    function setUp() public {
        vm.chainId(CHAIN);
        vm.warp(T0);
        deadline = block.timestamp + 1 hours;

        bytes memory code = address(new MockPqcPrecompile()).code;
        vm.etch(VERIFY, code);
        vm.etch(KEY_STATUS, code);
        verifyMock = MockPqcPrecompile(VERIFY);
        keyMock = MockPqcPrecompile(KEY_STATUS);
        verifyMock.setOracle();

        guardianPk = _bytesOf(2592, 0x11);
        attackerPk = _bytesOf(2592, 0x99);
        _registerKey(guardianPk);

        v1 = address(new LockTestV1());
        v2 = address(new LockTestV2());
        malicious = address(new LockTestMaliciousV2());
        vm.prank(deployer);
        proxy = new TransparentUpgradeableProxy(v1, deployer, abi.encodeCall(LockTestV1.initialize, (deployer, 7)));
        admin = ProxyAdmin(address(uint160(uint256(vm.load(address(proxy), ERC1967Utils.ADMIN_SLOT)))));

        lock = new UpgradeLock(guardian, keccak256(guardianPk), address(proxy), address(admin), CHAIN);
        vm.prank(deployer);
        admin.transferOwnership(address(lock)); // arming (D5)
        initV2 = abi.encodeCall(LockTestV2.initializeV2, (42));
    }

    // =============================================================================================
    // Constructor (FR-01, TC-N09, TC-G03, INV-19 on chain)
    // =============================================================================================

    function test_Constructor_BindsEverythingImmutably() public view {
        assertEq(lock.guardian(), guardian);
        assertEq(lock.guardianKeyHash(), keccak256(guardianPk));
        assertEq(lock.proxy(), address(proxy));
        assertEq(lock.proxyAdmin(), address(admin));
        assertEq(lock.expectedChainId(), CHAIN);
        assertEq(lock.nonce(), 0);
    }

    // NOTE (H4 finding): with Foundry 1.10, `vm.expectRevert(); new X(...)` compiles to a `deployCode` cheatcode
    // whose expected revert ENDS the test function and still reports PASS, silently skipping every later statement.
    // Constructor reverts are therefore checked through an external helper with exact revert data, and each test
    // counts its cases to prove that all of them executed.

    function test_RevertWhen_ConstructorArgumentsInvalid() public {
        bytes32 h = keccak256(guardianPk);
        uint256 cases;
        bytes memory zero = abi.encodeWithSelector(IUpgradeLock.ZeroAddress.selector);
        cases += _assertDeployReverts(zero, address(0), h, address(proxy), address(admin), CHAIN);
        cases += _assertDeployReverts(zero, guardian, h, address(0), address(admin), CHAIN);
        cases += _assertDeployReverts(zero, guardian, h, address(proxy), address(0), CHAIN);
        cases += _assertDeployReverts(
            abi.encodeWithSelector(IUpgradeLock.ZeroGuardianKeyHash.selector),
            guardian,
            bytes32(0),
            address(proxy),
            address(admin),
            CHAIN
        );
        cases += _assertDeployReverts(
            abi.encodeWithSelector(IUpgradeLock.WrongChain.selector, 9801, CHAIN),
            guardian,
            h,
            address(proxy),
            address(admin),
            9801
        );
        cases += _assertDeployReverts(
            abi.encodeWithSelector(IUpgradeLock.ProxyIsProxyAdmin.selector),
            guardian,
            h,
            address(proxy),
            address(proxy),
            CHAIN
        );
        cases += _assertDeployReverts(
            abi.encodeWithSelector(IUpgradeLock.NotAContract.selector, stranger),
            guardian,
            h,
            stranger,
            address(admin),
            CHAIN
        );
        cases += _assertDeployReverts(
            abi.encodeWithSelector(IUpgradeLock.NotAContract.selector, stranger),
            guardian,
            h,
            address(proxy),
            stranger,
            CHAIN
        );
        assertEq(cases, 8, "every constructor case must execute");
        // and the valid arguments still deploy
        assertTrue(this.deployLockExternal(guardian, h, address(proxy), address(admin), CHAIN) != address(0));
    }

    function test_RevertWhen_ConstructorKeyDoesNotMatchPin() public {
        bytes32 wrong = keccak256(attackerPk);
        uint256 cases = _assertDeployReverts(
            abi.encodeWithSelector(IUpgradeLock.GuardianKeyMismatch.selector, wrong, keccak256(guardianPk)),
            guardian,
            wrong,
            address(proxy),
            address(admin),
            CHAIN
        );
        assertEq(cases, 1);
    }

    function test_RevertWhen_ConstructorGuardianNotRegisteredOrPrecompileDown() public {
        bytes32 h = keccak256(guardianPk);
        uint256 cases;
        keyMock.setReturn(abi.encode(false, uint8(0), bytes(""), false));
        cases += _assertDeployReverts(
            abi.encodeWithSelector(IUpgradeLock.GuardianKeyNotRegistered.selector),
            guardian,
            h,
            address(proxy),
            address(admin),
            CHAIN
        );
        keyMock.setReturn(abi.encode(true, uint8(1), guardianPk, false));
        cases += _assertDeployReverts(
            abi.encodeWithSelector(IUpgradeLock.GuardianKeyNotProven.selector),
            guardian,
            h,
            address(proxy),
            address(admin),
            CHAIN
        );
        keyMock.setReturn(abi.encode(true, uint8(2), guardianPk, true));
        cases += _assertDeployReverts(
            abi.encodeWithSelector(IUpgradeLock.GuardianKeyWrongAlgorithm.selector, uint8(2)),
            guardian,
            h,
            address(proxy),
            address(admin),
            CHAIN
        );
        vm.etch(KEY_STATUS, "");
        cases += _assertDeployReverts(
            abi.encodeWithSelector(IUpgradeLock.PrecompileUnavailable.selector, KEY_STATUS),
            guardian,
            h,
            address(proxy),
            address(admin),
            CHAIN
        );
        assertEq(cases, 4, "every constructor case must execute");
    }

    /// External so that a constructor revert is an ordinary failed call for the caller (see the note above).
    function deployLockExternal(address g, bytes32 h, address p, address pa, uint256 c) external returns (address) {
        return address(new UpgradeLock(g, h, p, pa, c));
    }

    function _assertDeployReverts(bytes memory expected, address g, bytes32 h, address p, address pa, uint256 c)
        internal
        returns (uint256)
    {
        (bool ok, bytes memory ret) = address(this).call(abi.encodeCall(this.deployLockExternal, (g, h, p, pa, c)));
        assertFalse(ok, "deployment must revert");
        assertEq(ret, expected, "exact constructor revert data");
        return 1;
    }

    // =============================================================================================
    // Positive paths (TC-P01…P03, P05)
    // =============================================================================================

    function test_ExecuteUpgrade_ValidApprovalUpgrades() public {
        bytes memory sig = _sign(v2, initV2, 0, deadline);
        vm.expectEmit(true, true, true, true, address(lock));
        emit IUpgradeLock.UpgradeExecuted(0, v2, v2.codehash, keccak256(initV2), relayer);
        vm.prank(relayer);
        lock.executeUpgrade(v2, initV2, deadline, sig);

        assertEq(_impl(), v2);
        assertEq(LockTestV2(address(proxy)).version(), "2");
        assertEq(LockTestV2(address(proxy)).extra(), 42); // TC-P03: bound init calldata ran
        assertEq(LockTestV2(address(proxy)).value(), 7); // V1 state preserved
        assertEq(lock.nonce(), 1);
        assertEq(admin.owner(), address(lock));
    }

    function test_ExecuteUpgrade_BoundInitRunsExactlyOnce() public {
        _upgradeToV2();
        // A second approved upgrade carrying initializeV2 again cannot re-run it (INV-14, TC-I10 analogue).
        bytes memory sig = _sign(v2, initV2, 1, deadline);
        Snapshot memory s = _snap();
        vm.expectRevert(Initializable.InvalidInitialization.selector); // bubbles up
        lock.executeUpgrade(v2, initV2, deadline, sig);
        _assertUnchanged(s);
    }

    function test_ExecuteUpgrade_SequentialApprovals() public {
        _upgradeToV2();
        address v2b = address(new LockTestV2());
        bytes memory sig = _sign(v2b, "", 1, deadline);
        lock.executeUpgrade(v2b, "", deadline, sig);
        assertEq(_impl(), v2b);
        assertEq(lock.nonce(), 2);
    }

    /// TC-P02 / TC-P05: any submitter gives the same post-state; only the event's submitter differs.
    function test_PermittedSubmission_SubmitterNeverChangesTheOutcome() public {
        bytes memory sig = _sign(v2, initV2, 0, deadline);
        LockTestRelayer relayContract = new LockTestRelayer();
        address[5] memory callers = [guardian, deployer, relayer, stranger, address(relayContract)];
        Snapshot memory reference_;
        for (uint256 i; i < callers.length; ++i) {
            uint256 id = vm.snapshotState();
            vm.expectEmit(true, true, true, true, address(lock));
            emit IUpgradeLock.UpgradeExecuted(0, v2, v2.codehash, keccak256(initV2), callers[i]);
            if (callers[i] == address(relayContract)) {
                relayContract.relay(address(lock), v2, initV2, deadline, sig);
            } else {
                vm.prank(callers[i]);
                lock.executeUpgrade(v2, initV2, deadline, sig);
            }
            Snapshot memory s = _snap();
            if (i == 0) reference_ = s;
            else _assertEqualSnap(s, reference_);
            assertTrue(vm.revertToState(id));
        }
    }

    // =============================================================================================
    // Unauthorised attempts (TC-A01…A03, TC-N01…N12) — every one leaves all state unchanged (INV-11)
    // =============================================================================================

    function test_RevertWhen_FormerAdminCallsProxyAdminDirectly() public {
        Snapshot memory s = _snap();
        vm.startPrank(deployer);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, deployer));
        admin.upgradeAndCall(ITransparentUpgradeableProxy(address(proxy)), malicious, "");
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, deployer));
        admin.transferOwnership(deployer);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, deployer));
        admin.renounceOwnership();
        vm.stopPrank();
        _assertUnchanged(s);
    }

    function test_RevertWhen_AnyoneCallsProxyUpgradeDirectly() public {
        Snapshot memory s = _snap();
        address[3] memory callers = [deployer, attacker, guardian];
        for (uint256 i; i < callers.length; ++i) {
            vm.prank(callers[i]);
            vm.expectRevert(bytes("")); // non-admin call is delegated to V1, which has no such function
            ITransparentUpgradeableProxy(address(proxy)).upgradeToAndCall(malicious, "");
        }
        _assertUnchanged(s);
    }

    function test_RevertWhen_SignatureForged() public {
        Snapshot memory s = _snap();
        bytes memory forged = _bytesOf(4627, 0x5a);
        vm.prank(attacker);
        vm.expectRevert(IUpgradeLock.InvalidPqcSignature.selector);
        lock.executeUpgrade(malicious, "", deadline, forged);
        _assertUnchanged(s);
    }

    function test_RevertWhen_SignedByAnotherKey() public {
        // TC-N02: attacker signs the exact message with their own key; the lock only uses the guardian's key.
        bytes memory message = lock.approvalMessage(malicious, "", 0, deadline);
        bytes memory sig = _sigFor(message);
        verifyMock.accept(abi.encodeCall(IQorePQC.pqcVerify, (attackerPk, sig, message)));
        Snapshot memory s = _snap();
        vm.prank(attacker);
        vm.expectRevert(IUpgradeLock.InvalidPqcSignature.selector);
        lock.executeUpgrade(malicious, "", deadline, sig);
        _assertUnchanged(s);
    }

    function test_RevertWhen_ImplementationSwapped() public {
        // TC-N03 / LV-05: genuine approval for V2 submitted with the malicious implementation.
        bytes memory sig = _sign(v2, initV2, 0, deadline);
        Snapshot memory s = _snap();
        vm.expectRevert(IUpgradeLock.InvalidPqcSignature.selector);
        lock.executeUpgrade(malicious, initV2, deadline, sig);
        _assertUnchanged(s);
    }

    function test_RevertWhen_ImplementationCodeChangedAfterSigning() public {
        // TC-N04: same address, different code (metamorphic / redeploy) → code hash differs.
        bytes memory sig = _sign(v2, initV2, 0, deadline);
        vm.etch(v2, malicious.code);
        Snapshot memory s = _snap();
        vm.expectRevert(IUpgradeLock.InvalidPqcSignature.selector);
        lock.executeUpgrade(v2, initV2, deadline, sig);
        _assertUnchanged(s);
    }

    function test_RevertWhen_CalldataModified() public {
        // TC-N05 / LV-06: one byte of the init calldata changed.
        bytes memory sig = _sign(v2, initV2, 0, deadline);
        bytes memory modified = abi.encodeCall(LockTestV2.initializeV2, (43));
        Snapshot memory s = _snap();
        vm.expectRevert(IUpgradeLock.InvalidPqcSignature.selector);
        lock.executeUpgrade(v2, modified, deadline, sig);
        vm.expectRevert(IUpgradeLock.InvalidPqcSignature.selector);
        lock.executeUpgrade(v2, "", deadline, sig);
        _assertUnchanged(s);
    }

    function test_RevertWhen_ApprovalReplayed() public {
        // TC-N06 / LV-07
        bytes memory sig = _sign(v2, initV2, 0, deadline);
        lock.executeUpgrade(v2, initV2, deadline, sig);
        Snapshot memory s = _snap();
        vm.expectRevert(IUpgradeLock.InvalidPqcSignature.selector);
        lock.executeUpgrade(v2, initV2, deadline, sig);
        _assertUnchanged(s);
    }

    function test_RevertWhen_ApprovalForAnotherLock() public {
        // TC-N07: same guardian, second lock (different address) over another proxy/admin pair.
        vm.prank(deployer);
        TransparentUpgradeableProxy proxyB =
            new TransparentUpgradeableProxy(v1, deployer, abi.encodeCall(LockTestV1.initialize, (deployer, 1)));
        ProxyAdmin adminB = ProxyAdmin(address(uint160(uint256(vm.load(address(proxyB), ERC1967Utils.ADMIN_SLOT)))));
        UpgradeLock lockB = new UpgradeLock(guardian, keccak256(guardianPk), address(proxyB), address(adminB), CHAIN);
        vm.prank(deployer);
        adminB.transferOwnership(address(lockB));

        bytes memory sigForA = _sign(v2, initV2, 0, deadline);
        vm.expectRevert(IUpgradeLock.InvalidPqcSignature.selector);
        lockB.executeUpgrade(v2, initV2, deadline, sigForA);
        assertEq(lockB.nonce(), 0);
    }

    function test_RevertWhen_ApprovalNamesAnotherProxyOrChain() public {
        // TC-N08 and the message half of TC-N09: a signature over a message naming another proxy or chain.
        ApprovalMessage.Upgrade memory a = _fields(v2, initV2, 0, deadline);
        a.proxy = address(0xBEEF);
        bytes memory sigProxy = _acceptMessage(ApprovalMessage.upgradeMessage(a));
        a = _fields(v2, initV2, 0, deadline);
        a.evmChainId = 9801;
        bytes memory sigChain = _acceptMessage(ApprovalMessage.upgradeMessage(a));
        Snapshot memory s = _snap();
        vm.expectRevert(IUpgradeLock.InvalidPqcSignature.selector);
        lock.executeUpgrade(v2, initV2, deadline, sigProxy);
        vm.expectRevert(IUpgradeLock.InvalidPqcSignature.selector);
        lock.executeUpgrade(v2, initV2, deadline, sigChain);
        _assertUnchanged(s);
    }

    function test_RevertWhen_ExecutedOnAnotherChain() public {
        // TC-N09 (execution half): a fork or another chain id.
        bytes memory sig = _sign(v2, initV2, 0, deadline);
        vm.chainId(9801);
        Snapshot memory s = _snap();
        vm.expectRevert(abi.encodeWithSelector(IUpgradeLock.WrongChain.selector, CHAIN, 9801));
        lock.executeUpgrade(v2, initV2, deadline, sig);
        _assertUnchanged(s);
    }

    function test_RevertWhen_ValueSent() public {
        // TC-N11: non-payable; the lock never accepts value and has no receive/fallback.
        bytes memory sig = _sign(v2, initV2, 0, deadline);
        vm.deal(relayer, 1 ether);
        vm.prank(relayer);
        (bool ok,) = address(lock).call{value: 1}(abi.encodeCall(lock.executeUpgrade, (v2, initV2, deadline, sig)));
        assertFalse(ok);
        vm.prank(relayer);
        (ok,) = address(lock).call{value: 1}("");
        assertFalse(ok);
        assertEq(lock.nonce(), 0);
        assertEq(address(lock).balance, 0);
    }

    function test_RevertWhen_CallerRoleIsIrrelevantForInvalidApprovals() public {
        // TC-N12: from every role, missing, forged or replayed approvals fail identically.
        bytes memory forged = _bytesOf(4627, 0x01);
        address[5] memory callers = [guardian, deployer, relayer, stranger, attacker];
        Snapshot memory s = _snap();
        for (uint256 i; i < callers.length; ++i) {
            vm.prank(callers[i]);
            vm.expectRevert(IUpgradeLock.InvalidPqcSignature.selector);
            lock.executeUpgrade(v2, initV2, deadline, forged);
            vm.prank(callers[i]);
            vm.expectRevert(abi.encodeWithSelector(IUpgradeLock.BadSignatureLength.selector, 0));
            lock.executeUpgrade(v2, initV2, deadline, "");
        }
        _assertUnchanged(s);
    }

    // =============================================================================================
    // Boundaries (TC-B01…B04)
    // =============================================================================================

    function test_Deadline_ExactTimestampAccepted() public {
        bytes memory sig = _sign(v2, initV2, 0, block.timestamp);
        lock.executeUpgrade(v2, initV2, block.timestamp, sig);
        assertEq(lock.nonce(), 1);
    }

    function test_RevertWhen_DeadlinePassed() public {
        uint256 d = T0; // the timestamp set in setUp
        bytes memory sig = _sign(v2, initV2, 0, d);
        vm.warp(d + 1);
        Snapshot memory s = _snap();
        vm.expectRevert(abi.encodeWithSelector(IUpgradeLock.ApprovalExpired.selector, d, d + 1));
        lock.executeUpgrade(v2, initV2, d, sig);
        _assertUnchanged(s);
    }

    function test_RevertWhen_SignatureLengthWrong() public {
        Snapshot memory s = _snap();
        uint256[3] memory lens = [uint256(4626), 4628, 0];
        for (uint256 i; i < lens.length; ++i) {
            vm.expectRevert(abi.encodeWithSelector(IUpgradeLock.BadSignatureLength.selector, lens[i]));
            lock.executeUpgrade(v2, initV2, deadline, _bytesOf(lens[i], 0x22));
        }
        _assertUnchanged(s);
    }

    function test_RevertWhen_ImplementationHasNoCode() public {
        bytes memory sig = _bytesOf(4627, 0x22);
        vm.expectRevert(abi.encodeWithSelector(IUpgradeLock.NotAContract.selector, stranger));
        lock.executeUpgrade(stranger, "", deadline, sig);
        vm.expectRevert(abi.encodeWithSelector(IUpgradeLock.NotAContract.selector, address(0)));
        lock.executeUpgrade(address(0), "", deadline, sig);
    }

    // =============================================================================================
    // Key flags and pin at lock level (TC-K01…K04, TC-G01, G02, G04, G06)
    // =============================================================================================

    function test_RevertWhen_GuardianKeyFlagsFail() public {
        bytes memory sig = _sign(v2, initV2, 0, deadline);
        Snapshot memory s = _snap();
        keyMock.setReturn(abi.encode(false, uint8(0), bytes(""), false));
        vm.expectRevert(IUpgradeLock.GuardianKeyNotRegistered.selector);
        lock.executeUpgrade(v2, initV2, deadline, sig);
        keyMock.setReturn(abi.encode(true, uint8(2), guardianPk, true));
        vm.expectRevert(abi.encodeWithSelector(IUpgradeLock.GuardianKeyWrongAlgorithm.selector, uint8(2)));
        lock.executeUpgrade(v2, initV2, deadline, sig);
        keyMock.setReturn(abi.encode(true, uint8(1), guardianPk, false));
        vm.expectRevert(IUpgradeLock.GuardianKeyNotProven.selector);
        lock.executeUpgrade(v2, initV2, deadline, sig);
        keyMock.setReturn(abi.encode(true, uint8(1), _bytesOf(2591, 0x11), true));
        vm.expectRevert(abi.encodeWithSelector(IUpgradeLock.GuardianKeyWrongLength.selector, uint256(2591)));
        lock.executeUpgrade(v2, initV2, deadline, sig);
        _assertUnchanged(s);
    }

    function test_RevertWhen_RegistryKeyDiffersFromPin() public {
        // TC-G01 / G02: the registry now reports the attacker's valid, proven key and the attacker signs with it.
        bytes memory message = lock.approvalMessage(malicious, "", 0, deadline);
        bytes memory sig = _sigFor(message);
        verifyMock.accept(abi.encodeCall(IQorePQC.pqcVerify, (attackerPk, sig, message)));
        _registerKey(attackerPk);
        Snapshot memory s = _snap();
        vm.prank(attacker);
        vm.expectRevert(
            abi.encodeWithSelector(
                IUpgradeLock.GuardianKeyMismatch.selector, keccak256(guardianPk), keccak256(attackerPk)
            )
        );
        lock.executeUpgrade(malicious, "", deadline, sig);
        _assertUnchanged(s);
        (,,,,,, bool matches,) = lock.status();
        assertFalse(matches); // TC-G04
    }

    function test_RotationMakesLockPermanentlyInert() public {
        // TC-G06 (documented limit, ARCHITECTURE §5.4): a legitimate rotation strands the lock; PA stays owned.
        bytes memory sig = _sign(v2, initV2, 0, deadline);
        _registerKey(_bytesOf(2592, 0x77)); // the guardian rotated to a new, valid, proven key
        Snapshot memory s = _snap();
        vm.expectRevert(
            abi.encodeWithSelector(
                IUpgradeLock.GuardianKeyMismatch.selector, keccak256(guardianPk), keccak256(_bytesOf(2592, 0x77))
            )
        );
        lock.executeUpgrade(v2, initV2, deadline, sig);
        _assertUnchanged(s);
        assertEq(admin.owner(), address(lock)); // no exit path in the MVP (D-12)
        (, bool live, bool registered,,,, bool matches,) = lock.status();
        assertTrue(live && registered);
        assertFalse(matches);
    }

    // =============================================================================================
    // Fail-closed precompile behaviour at lock level (TC-F01, F04, F08)
    // =============================================================================================

    function test_RevertWhen_PrecompilesUnavailableOrMalformed() public {
        bytes memory sig = _sign(v2, initV2, 0, deadline);
        Snapshot memory s = _snap();
        vm.etch(KEY_STATUS, "");
        vm.expectRevert(abi.encodeWithSelector(IUpgradeLock.PrecompileUnavailable.selector, KEY_STATUS));
        lock.executeUpgrade(v2, initV2, deadline, sig);
        vm.etch(KEY_STATUS, address(new MockPqcPrecompile()).code);
        keyMock.setReturn(bytes.concat(abi.encode(true, uint8(1), guardianPk, true), new bytes(32)));
        vm.expectRevert(abi.encodeWithSelector(IUpgradeLock.MalformedPrecompileResponse.selector, KEY_STATUS));
        lock.executeUpgrade(v2, initV2, deadline, sig);
        _registerKey(guardianPk);
        vm.etch(VERIFY, "");
        vm.expectRevert(abi.encodeWithSelector(IUpgradeLock.PrecompileUnavailable.selector, VERIFY));
        lock.executeUpgrade(v2, initV2, deadline, sig);
        vm.etch(VERIFY, address(new MockPqcPrecompile()).code);
        verifyMock.setReturn(abi.encode(uint256(2)));
        vm.expectRevert(abi.encodeWithSelector(IUpgradeLock.MalformedPrecompileResponse.selector, VERIFY));
        lock.executeUpgrade(v2, initV2, deadline, sig);
        verifyMock.setConsumeAllGas();
        vm.expectRevert(abi.encodeWithSelector(IUpgradeLock.PrecompileUnavailable.selector, VERIFY));
        lock.executeUpgrade{gas: 3_000_000}(v2, initV2, deadline, sig);
        _assertUnchanged(s);
    }

    /// TC-F08: every gas limit below the success threshold fails with all state unchanged; none succeeds early.
    function test_LowGas_NeverPartiallyExecutes() public {
        bytes memory sig = _sign(v2, initV2, 0, deadline);
        bytes memory callData = abi.encodeCall(lock.executeUpgrade, (v2, initV2, deadline, sig));
        Snapshot memory s = _snap();
        bool sawVerifyUnavailable;
        uint256 successAt;
        for (uint256 g = 60_000; g <= 1_500_000; g += 10_000) {
            (bool ok, bytes memory ret) = address(lock).call{gas: g}(callData);
            if (ok) {
                successAt = g;
                break;
            }
            _assertUnchanged(s);
            if (
                keccak256(ret) == keccak256(abi.encodeWithSelector(IUpgradeLock.PrecompileUnavailable.selector, VERIFY))
            ) {
                sawVerifyUnavailable = true;
            }
        }
        assertTrue(sawVerifyUnavailable, "the verify gas pre-check must be reachable");
        assertGt(successAt, 0, "must succeed with enough gas");
        assertEq(lock.nonce(), 1);
        emit log_named_uint("lowest 10k-step gas limit that succeeds (mocked precompiles)", successAt);
    }

    // =============================================================================================
    // External-call rollback, arming, reentrancy (INV-11, T-35, TC-R01)
    // =============================================================================================

    function test_RevertWhen_InitializerReverts_EverythingRollsBack() public {
        address bad = address(new LockTestRevertingInit());
        bytes memory data = abi.encodeCall(LockTestRevertingInit.initializeFails, ());
        bytes memory sig = _sign(bad, data, 0, deadline);
        Snapshot memory s = _snap();
        vm.recordLogs();
        vm.expectRevert(LockTestRevertingInit.InitFailed.selector);
        lock.executeUpgrade(bad, data, deadline, sig);
        assertEq(vm.getRecordedLogs().length, 0); // no UpgradeExecuted survives
        _assertUnchanged(s); // nonce increment rolled back
    }

    function test_RevertWhen_ProxyAdminNotOwnedByLock_ThenSameApprovalWorksAfterArming() public {
        // Before arming (or if mis-armed) the call fails closed with nothing consumed; the approval stays usable.
        vm.prank(deployer);
        TransparentUpgradeableProxy proxyB =
            new TransparentUpgradeableProxy(v1, deployer, abi.encodeCall(LockTestV1.initialize, (deployer, 1)));
        ProxyAdmin adminB = ProxyAdmin(address(uint160(uint256(vm.load(address(proxyB), ERC1967Utils.ADMIN_SLOT)))));
        UpgradeLock lockB = new UpgradeLock(guardian, keccak256(guardianPk), address(proxyB), address(adminB), CHAIN);
        bytes memory message = lockB.approvalMessage(v2, initV2, 0, deadline);
        bytes memory sig = _acceptMessage(message);

        vm.expectRevert(IUpgradeLock.AdminNotOwnedByLock.selector);
        lockB.executeUpgrade(v2, initV2, deadline, sig);
        assertEq(lockB.nonce(), 0);
        (bool owned,,,,,,,) = lockB.status();
        assertFalse(owned);

        vm.prank(deployer);
        adminB.transferOwnership(address(lockB));
        lockB.executeUpgrade(v2, initV2, deadline, sig);
        assertEq(lockB.nonce(), 1);
    }

    function test_RevertWhen_InitializerReentersExecuteUpgrade() public {
        // TC-R01: the new implementation's initialiser calls executeUpgrade again with another genuine approval.
        address reentrant = address(new LockTestReentrantInit());
        bytes memory innerSig = _sign(malicious, "", 1, deadline);
        bytes memory data = abi.encodeCall(
            LockTestReentrantInit.initializeReenter, (address(lock), malicious, bytes(""), deadline, innerSig)
        );
        bytes memory outerSig = _sign(reentrant, data, 0, deadline);
        Snapshot memory s = _snap();
        vm.expectRevert(ReentrancyGuard.ReentrancyGuardReentrantCall.selector);
        lock.executeUpgrade(reentrant, data, deadline, outerSig);
        _assertUnchanged(s);
    }

    // =============================================================================================
    // status() diagnostics (FR-12, TC-F14, TC-G04)
    // =============================================================================================

    function test_Status_AllGreenWhenArmed() public view {
        (
            bool owned,
            bool live,
            bool registered,
            uint8 alg,
            bool proven,
            uint256 keyLength,
            bool matches,
            uint256 currentNonce
        ) = lock.status();
        assertTrue(owned && live && registered && proven && matches);
        assertEq(alg, 1);
        assertEq(keyLength, 2592);
        assertEq(currentNonce, 0);
    }

    function test_Status_NeverRevertsAndReportsEachFault() public {
        // keyStatus faults → precompileLive false, key fields zero
        vm.etch(KEY_STATUS, "");
        _assertStatusDown();
        vm.etch(KEY_STATUS, address(new MockPqcPrecompile()).code);
        keyMock.setRevert("x");
        _assertStatusDown();
        keyMock.setConsumeAllGas();
        _assertStatusDown();
        keyMock.setReturnSize(5000);
        _assertStatusDown();
        keyMock.setReturn(bytes.concat(abi.encode(true, uint8(1), guardianPk, true), hex"00"));
        _assertStatusDown();

        // verify faults → precompileLive false, key fields still reported
        _registerKey(guardianPk);
        vm.etch(VERIFY, "");
        _assertVerifyDown();
        vm.etch(VERIFY, address(new MockPqcPrecompile()).code);
        verifyMock.setReturn(abi.encode(true)); // a verifier that accepts an all-zero signature is not "live"
        _assertVerifyDown();
        verifyMock.setReturn(abi.encode(uint256(2)));
        _assertVerifyDown();
        verifyMock.setConsumeAllGas();
        _assertVerifyDown();
    }

    function test_Status_DiagnosticsEdgeCases() public {
        // A registered key of the wrong length: the liveness probe still runs (with a zero key) and the key is
        // reported as-is, but it never matches the pin.
        keyMock.setReturn(abi.encode(true, uint8(1), _bytesOf(2591, 0x11), true));
        (, bool live, bool registered,,, uint256 len, bool matches,) = lock.status();
        assertTrue(live && registered);
        assertEq(len, 2591);
        assertFalse(matches);
        _registerKey(guardianPk);

        // A ProxyAdmin whose owner() fails, is short, has dirty upper bits, names someone else, or names the lock.
        MockPqcPrecompile fakeAdmin = new MockPqcPrecompile(); // answers owner() from its fallback
        UpgradeLock lockX = new UpgradeLock(guardian, keccak256(guardianPk), address(proxy), address(fakeAdmin), CHAIN);
        fakeAdmin.setRevert("");
        assertFalse(_owned(lockX));
        fakeAdmin.setReturn(_bytesOf(31, 0));
        assertFalse(_owned(lockX));
        fakeAdmin.setReturn(abi.encode(uint256(uint160(address(lockX))) | (uint256(1) << 200)));
        assertFalse(_owned(lockX));
        fakeAdmin.setReturn(abi.encode(stranger));
        assertFalse(_owned(lockX));
        fakeAdmin.setReturn(abi.encode(address(lockX)));
        assertTrue(_owned(lockX));
    }

    function _owned(UpgradeLock l) internal view returns (bool owned) {
        (owned,,,,,,,) = l.status();
    }

    // =============================================================================================
    // Approval views (FR-09)
    // =============================================================================================

    function test_ApprovalViews_MatchLibraryAndCurrentCode() public view {
        ApprovalMessage.Upgrade memory a = _fields(v2, initV2, 5, deadline);
        assertEq(lock.approvalData(v2, initV2, 5, deadline), ApprovalMessage.upgradeData(a));
        assertEq(lock.approvalMessage(v2, initV2, 5, deadline), ApprovalMessage.upgradeMessage(a));
    }

    function test_RevertWhen_ApprovalViewsForEoaOrOtherChain() public {
        vm.expectRevert(abi.encodeWithSelector(IUpgradeLock.NotAContract.selector, stranger));
        lock.approvalMessage(stranger, "", 0, deadline);
        vm.chainId(1);
        vm.expectRevert(abi.encodeWithSelector(IUpgradeLock.WrongChain.selector, CHAIN, 1));
        lock.approvalData(v2, "", 0, deadline);
    }

    // =============================================================================================
    // Surface (TC-S01, TC-S02)
    // =============================================================================================

    function test_Surface_NoOtherMutatingEntryPoints() public {
        bytes4[9] memory forbidden = [
            Ownable.transferOwnership.selector,
            Ownable.renounceOwnership.selector,
            ProxyAdmin.upgradeAndCall.selector,
            ITransparentUpgradeableProxy.upgradeToAndCall.selector,
            bytes4(keccak256("upgradeTo(address)")),
            bytes4(keccak256("execute(address,uint256,bytes)")),
            bytes4(keccak256("multicall(bytes[])")),
            bytes4(keccak256("setGuardian(address)")),
            bytes4(keccak256("cancel(uint256,bytes)"))
        ];
        Snapshot memory s = _snap();
        for (uint256 i; i < forbidden.length; ++i) {
            (bool ok,) = address(lock).call(abi.encodePacked(forbidden[i], new bytes(96)));
            assertFalse(ok, "unexpected entry point");
        }
        _assertUnchanged(s);
    }

    function test_Surface_BytecodeHasNoDelegatecallSelfdestructOrCreate() public view {
        bytes memory code = address(lock).code;
        uint256 calls;
        for (uint256 i; i < code.length; ++i) {
            uint8 op = uint8(code[i]);
            assertTrue(op != 0xf4 && op != 0xff && op != 0xf2 && op != 0xf0 && op != 0xf5, "forbidden opcode");
            if (op == 0xf1) ++calls;
            if (op >= 0x60 && op <= 0x7f) i += op - 0x5f; // skip PUSH data
        }
        // CALL appears only for ProxyAdmin.upgradeAndCall (owner() and the precompiles use STATICCALL).
        assertGe(calls, 1);
    }

    // =============================================================================================
    // Fuzz: any change to a signed field, or to the signature, is rejected (FZ-01/02 lite; full set H6)
    // =============================================================================================

    function testFuzz_RevertWhen_SignatureBitFlipped(uint256 index, uint8 bit) public {
        bytes memory sig = _sign(v2, initV2, 0, deadline);
        index = bound(index, 0, sig.length - 1);
        sig[index] = sig[index] ^ bytes1(uint8(1) << (bit % 8));
        Snapshot memory s = _snap();
        vm.expectRevert(IUpgradeLock.InvalidPqcSignature.selector);
        lock.executeUpgrade(v2, initV2, deadline, sig);
        _assertUnchanged(s);
    }

    function testFuzz_RevertWhen_SubmittedFieldsDiffer(bytes calldata otherData, uint256 otherDeadline) public {
        bytes memory sig = _sign(v2, initV2, 0, deadline);
        otherDeadline = bound(otherDeadline, block.timestamp, type(uint256).max);
        vm.assume(keccak256(otherData) != keccak256(initV2) || otherDeadline != deadline);
        Snapshot memory s = _snap();
        vm.expectRevert(IUpgradeLock.InvalidPqcSignature.selector);
        lock.executeUpgrade(v2, otherData, otherDeadline, sig);
        _assertUnchanged(s);
    }

    // =============================================================================================
    // Gas (NFR-05): measured with mocked precompiles; real precompile cost added from the documented formula
    // =============================================================================================

    /// Execution gas with near-free constant-return precompile stand-ins, every touched account and slot made cold
    /// (a first-touch transaction), then the stand-ins' measured cost replaced by the documented precompile cost
    /// (S-05; a precompile is always warm, so +100 access each). Live measurement remains a milestone L gate.
    function test_Gas_ExecuteUpgrade_Breakdown() public {
        bytes memory sig = _sign(v2, initV2, 0, deadline);
        bytes memory message = lock.approvalMessage(v2, initV2, 0, deadline);
        bytes memory verifyInput = abi.encodeCall(IQorePQC.pqcVerify, (guardianPk, sig, message));
        bytes memory keyInput = abi.encodeCall(IQorePQC.pqcKeyStatus, (guardian));
        _etchConstantReturn(KEY_STATUS, abi.encode(true, uint8(1), guardianPk, true));
        _etchConstantReturn(VERIFY, abi.encode(true));

        uint256 standInKey = _coldStaticcallGas(KEY_STATUS, keyInput);
        uint256 standInVerify = _coldStaticcallGas(VERIFY, verifyInput);

        bytes memory callData = abi.encodeCall(lock.executeUpgrade, (v2, initV2, deadline, sig));
        _coolEverything();
        uint256 g = gasleft();
        lock.executeUpgrade(v2, initV2, deadline, sig);
        uint256 measured = g - gasleft();
        assertEq(lock.nonce(), 1);

        uint256 realVerify = 25_000 + 8 * verifyInput.length + 100;
        uint256 realKey = 2_500 + 100;
        uint256 execution = measured - standInKey - standInVerify + realVerify + realKey;
        uint256 intrinsic = 21_000 + _calldataGas(callData);
        emit log_named_uint("executeUpgrade measured, cold, constant-return stand-ins", measured);
        emit log_named_uint("stand-in pqcKeyStatus call, cold (subtracted)", standInKey);
        emit log_named_uint("stand-in pqcVerify call, cold (subtracted)", standInVerify);
        emit log_named_uint("documented pqcVerify cost + warm access (added)", realVerify);
        emit log_named_uint("documented pqcKeyStatus cost + warm access (added)", realKey);
        emit log_named_uint("=> execution gas on diana (derived)", execution);
        emit log_named_uint("intrinsic gas: 21000 + calldata (EIP-2028)", intrinsic);
        emit log_named_uint("=> total transaction gas (derived)", execution + intrinsic);
        emit log_named_uint("calldata bytes", callData.length);
        assertLt(execution + intrinsic, 600_000, "NFR-05");
    }

    function _coldStaticcallGas(address target, bytes memory input) internal returns (uint256 used) {
        vm.cool(target);
        uint256 g = gasleft();
        (bool ok,) = target.staticcall(input);
        used = g - gasleft();
        assertTrue(ok);
    }

    function _coolEverything() internal {
        address[7] memory accounts = [address(lock), address(admin), address(proxy), v1, v2, KEY_STATUS, VERIFY];
        for (uint256 i; i < accounts.length; ++i) {
            vm.cool(accounts[i]);
        }
    }

    /// Runtime code that returns `data` for any call: CODECOPY the payload appended after a 14-byte prologue.
    function _etchConstantReturn(address target, bytes memory data) internal {
        bytes2 len = bytes2(uint16(data.length));
        vm.etch(target, bytes.concat(hex"61", len, hex"600e600039", hex"61", len, hex"6000f3", data));
    }

    // =============================================================================================
    // Helpers
    // =============================================================================================

    function _registerKey(bytes memory pk) internal {
        keyMock.setReturn(abi.encode(true, uint8(1), pk, true));
    }

    function _fields(address impl, bytes memory data, uint256 nonce_, uint256 d)
        internal
        view
        returns (ApprovalMessage.Upgrade memory)
    {
        return ApprovalMessage.Upgrade({
            evmChainId: CHAIN,
            lock: address(lock),
            proxy: address(proxy),
            implementation: impl,
            implementationCodehash: impl.codehash,
            calldataHash: keccak256(data),
            nonce: nonce_,
            deadline: d
        });
    }

    /// The test guardian "signs": a deterministic 4627-byte signature accepted by the oracle only for (pk, sig, msg).
    function _sign(address impl, bytes memory data, uint256 nonce_, uint256 d) internal returns (bytes memory) {
        return _acceptMessage(lock.approvalMessage(impl, data, nonce_, d));
    }

    function _acceptMessage(bytes memory message) internal returns (bytes memory sig) {
        sig = _sigFor(message);
        verifyMock.accept(abi.encodeCall(IQorePQC.pqcVerify, (guardianPk, sig, message)));
    }

    function _sigFor(bytes memory message) internal pure returns (bytes memory sig) {
        sig = new bytes(4627);
        bytes32 seed = keccak256(message);
        for (uint256 i; i < sig.length; ++i) {
            sig[i] = seed[i % 32];
        }
    }

    function _upgradeToV2() internal {
        lock.executeUpgrade(v2, initV2, deadline, _sign(v2, initV2, 0, deadline));
    }

    function _impl() internal view returns (address) {
        return address(uint160(uint256(vm.load(address(proxy), ERC1967Utils.IMPLEMENTATION_SLOT))));
    }

    function _snap() internal view returns (Snapshot memory s) {
        s.implSlot = vm.load(address(proxy), ERC1967Utils.IMPLEMENTATION_SLOT);
        s.adminSlot = vm.load(address(proxy), ERC1967Utils.ADMIN_SLOT);
        s.adminOwner = admin.owner();
        s.nonce = lock.nonce();
        s.slot0 = vm.load(address(proxy), bytes32(uint256(0)));
        s.slot1 = vm.load(address(proxy), bytes32(uint256(1)));
        s.slot2 = vm.load(address(proxy), bytes32(uint256(2)));
    }

    function _assertUnchanged(Snapshot memory before) internal view {
        _assertEqualSnap(_snap(), before);
    }

    function _assertEqualSnap(Snapshot memory a, Snapshot memory b) internal pure {
        assertEq(a.implSlot, b.implSlot, "implementation slot changed");
        assertEq(a.adminSlot, b.adminSlot, "admin slot changed");
        assertEq(a.adminOwner, b.adminOwner, "ProxyAdmin owner changed");
        assertEq(a.nonce, b.nonce, "nonce changed");
        assertEq(a.slot0, b.slot0, "proxy storage changed");
        assertEq(a.slot1, b.slot1, "proxy storage changed");
        assertEq(a.slot2, b.slot2, "proxy storage changed");
    }

    function _assertStatusDown() internal view {
        (bool owned, bool live, bool registered, uint8 alg, bool proven, uint256 len, bool matches, uint256 n) =
            lock.status();
        assertTrue(owned);
        assertFalse(live || registered || proven || matches);
        assertEq(alg, 0);
        assertEq(len, 0);
        assertEq(n, 0);
    }

    function _assertVerifyDown() internal view {
        (bool owned, bool live, bool registered,, bool proven, uint256 len, bool matches,) = lock.status();
        assertTrue(owned && registered && proven && matches);
        assertFalse(live);
        assertEq(len, 2592);
    }

    function _calldataGas(bytes memory data) internal pure returns (uint256 g) {
        for (uint256 i; i < data.length; ++i) {
            g += data[i] == 0 ? 4 : 16;
        }
    }

    function _bytesOf(uint256 length, uint8 fill) internal pure returns (bytes memory out) {
        out = new bytes(length);
        for (uint256 i; i < length; ++i) {
            out[i] = bytes1(uint8((uint256(fill) + i) & 0xff));
        }
    }
}
