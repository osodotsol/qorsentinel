// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {ERC1967Utils} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Utils.sol";
import {ProxyAdmin} from "@openzeppelin/contracts/proxy/transparent/ProxyAdmin.sol";
import {TransparentUpgradeableProxy} from "@openzeppelin/contracts/proxy/transparent/TransparentUpgradeableProxy.sol";
import {UpgradeLock} from "../../src/UpgradeLock.sol";
import {IUpgradeLock} from "../../src/interfaces/IUpgradeLock.sol";
import {IQorePQC} from "../../src/interfaces/IQorePQC.sol";
import {DemoVaultV1} from "../../src/demo/DemoVaultV1.sol";
import {DemoVaultV2} from "../../src/demo/DemoVaultV2.sol";
import {MockPqcPrecompile} from "../mocks/MockPqcPrecompile.sol";
import {PqcPrecompilesHarness} from "../harness/PqcPrecompilesHarness.sol";
import {PqcPrecompiles} from "../../src/libraries/PqcPrecompiles.sol";

/// @dev External deploy helper: a constructor revert under `vm.expectRevert; new X()` silently ends a test (X-18).
contract SG2Deployer {
    function deploy(address g, bytes32 h, address p, address a, uint256 c) external returns (address) {
        return address(new UpgradeLock(g, h, p, a, c));
    }
}

/// @notice SG2-L01 regressions (T1, mocks). The registry mock answers per queried account, so a lock that asks the
///         registry about the wrong account (zero, the deployer, anyone else) gets a different answer and the test
///         fails. Every check is made in both directions: a correct call that would wrongly fail, and a wrong
///         answer that would wrongly pass. Also pins the exact `status()` probe inputs (systematic survivors 16-20).
contract SG2RegressionTest is Test {
    address internal constant VERIFY = 0x0000000000000000000000000000000000000a01;
    address internal constant KEY_STATUS = 0x0000000000000000000000000000000000000a02;
    uint256 internal constant CHAIN = 9800;
    /// @dev Must equal UpgradeLock's private STATUS_PROBE_MESSAGE; a mismatch fails the probe controls below.
    bytes internal constant PROBE_MESSAGE = "qorechain-msg-v1|qorechain-diana|QorSentinel status probe";

    address internal guardian = makeAddr("guardian");
    address internal deployer = makeAddr("deployer");
    address internal stranger = makeAddr("another registered account");
    MockPqcPrecompile internal keyMock;
    MockPqcPrecompile internal verifyMock;
    bytes internal pkGuardian;
    bytes internal pkZero;
    bytes internal pkDeployer;
    bytes internal pkStranger;
    address internal proxy;
    ProxyAdmin internal admin;
    SG2Deployer internal factory;
    DemoVaultV2 internal v2;

    function setUp() public {
        vm.chainId(CHAIN);
        vm.warp(1_795_000_000);
        bytes memory code = address(new MockPqcPrecompile()).code;
        vm.etch(VERIFY, code);
        vm.etch(KEY_STATUS, code);
        keyMock = MockPqcPrecompile(KEY_STATUS);
        verifyMock = MockPqcPrecompile(VERIFY);
        pkGuardian = _key(0x11);
        pkZero = _key(0x22);
        pkDeployer = _key(0x33);
        pkStranger = _key(0x44);
        keyMock.setByInput();
        _registry(guardian, abi.encode(true, uint8(1), pkGuardian, true));
        _registry(address(0), abi.encode(true, uint8(1), pkZero, true));
        _registry(deployer, abi.encode(true, uint8(1), pkDeployer, true));
        _registry(stranger, abi.encode(true, uint8(1), pkStranger, true));
        verifyMock.setOracle();

        address v1 = address(new DemoVaultV1());
        v2 = new DemoVaultV2();
        proxy =
            address(new TransparentUpgradeableProxy(v1, deployer, abi.encodeCall(DemoVaultV1.initialize, (deployer))));
        admin = ProxyAdmin(address(uint160(uint256(vm.load(proxy, ERC1967Utils.ADMIN_SLOT)))));
        factory = new SG2Deployer();
    }

    function _key(uint8 seed) internal pure returns (bytes memory k) {
        k = new bytes(2592);
        for (uint256 i; i < k.length; ++i) {
            k[i] = bytes1(uint8((uint256(seed) + i) & 0xff));
        }
    }

    function _registry(address account, bytes memory tuple) internal {
        keyMock.respond(abi.encodeCall(IQorePQC.pqcKeyStatus, (account)), tuple);
    }

    /// @dev The lock must never ask the registry about any account but the guardian.
    function _expectNoQueryForOthers() internal {
        vm.expectCall(KEY_STATUS, abi.encodeCall(IQorePQC.pqcKeyStatus, (address(0))), 0);
        vm.expectCall(KEY_STATUS, abi.encodeCall(IQorePQC.pqcKeyStatus, (deployer)), 0);
        vm.expectCall(KEY_STATUS, abi.encodeCall(IQorePQC.pqcKeyStatus, (stranger)), 0);
    }

    function _deploy(bytes32 pin) internal returns (bool ok, bytes memory ret) {
        (ok, ret) =
            address(factory).call(abi.encodeCall(SG2Deployer.deploy, (guardian, pin, proxy, address(admin), CHAIN)));
    }

    function _armedLock() internal returns (UpgradeLock lock) {
        lock = new UpgradeLock(guardian, keccak256(pkGuardian), proxy, address(admin), CHAIN);
        vm.prank(deployer);
        admin.transferOwnership(address(lock));
    }

    function _implSlot() internal view returns (address) {
        return address(uint160(uint256(vm.load(proxy, ERC1967Utils.IMPLEMENTATION_SLOT))));
    }

    // =============================================================================================
    // Constructor: requireGuardianKey(guardian_)
    // =============================================================================================

    function test_Regression_SG2L01_ConstructorQueriesExactlyTheGuardian() public {
        // one registry query per deployment, always for the guardian (4 deployments below)
        vm.expectCall(KEY_STATUS, abi.encodeCall(IQorePQC.pqcKeyStatus, (guardian)), 4);
        _expectNoQueryForOthers();
        (bool ok, bytes memory ret) = _deploy(keccak256(pkGuardian));
        assertTrue(ok, "the guardian's own registered key is accepted");
        assertEq(UpgradeLock(abi.decode(ret, (address))).guardian(), guardian);

        // a pin equal to another account's key is refused, naming the GUARDIAN's key as the actual one
        bytes32[3] memory others = [keccak256(pkZero), keccak256(pkDeployer), keccak256(pkStranger)];
        for (uint256 i; i < others.length; ++i) {
            (ok, ret) = _deploy(others[i]);
            assertFalse(ok);
            assertEq(
                ret, abi.encodeWithSelector(IUpgradeLock.GuardianKeyMismatch.selector, others[i], keccak256(pkGuardian))
            );
        }
    }

    function test_Regression_SG2L01_ConstructorRefusesWhenOnlyAnotherAccountIsValid() public {
        // every other account reports the guardian's key, fully valid; the guardian's own entry is not proven
        _registry(address(0), abi.encode(true, uint8(1), pkGuardian, true));
        _registry(deployer, abi.encode(true, uint8(1), pkGuardian, true));
        _registry(guardian, abi.encode(true, uint8(1), pkGuardian, false));
        (bool ok, bytes memory ret) = _deploy(keccak256(pkGuardian));
        assertFalse(ok);
        assertEq(ret, abi.encodeWithSelector(IUpgradeLock.GuardianKeyNotProven.selector));
    }

    // =============================================================================================
    // executeUpgrade: requireGuardianKey(guardian)
    // =============================================================================================

    function _signed(UpgradeLock lock, bytes memory data, uint256 deadline) internal returns (bytes memory sig) {
        sig = new bytes(4627);
        sig[0] = 0x5a;
        bytes memory message = lock.approvalMessage(address(v2), data, lock.nonce(), deadline);
        verifyMock.accept(abi.encodeCall(IQorePQC.pqcVerify, (pkGuardian, sig, message)));
    }

    function test_Regression_SG2L01_ExecutionQueriesExactlyTheGuardian() public {
        UpgradeLock lock = _armedLock();
        uint256 deadline = block.timestamp + 1 hours;
        bytes memory data = abi.encodeCall(DemoVaultV2.initializeV2, (100 ether));
        bytes memory sig = _signed(lock, data, deadline);
        vm.expectCall(KEY_STATUS, abi.encodeCall(IQorePQC.pqcKeyStatus, (guardian)), 1);
        _expectNoQueryForOthers();
        lock.executeUpgrade(address(v2), data, deadline, sig);
        assertEq(_implSlot(), address(v2));
        assertEq(lock.nonce(), 1);
    }

    function test_Regression_SG2L01_ExecutionRefusesWhenOnlyAnotherAccountIsValid() public {
        UpgradeLock lock = _armedLock();
        uint256 deadline = block.timestamp + 1 hours;
        bytes memory data = abi.encodeCall(DemoVaultV2.initializeV2, (100 ether));
        bytes memory sig = _signed(lock, data, deadline);
        address before = _implSlot();
        // after construction the guardian's entry stops being proven; zero and the deployer report its key, valid
        _registry(address(0), abi.encode(true, uint8(1), pkGuardian, true));
        _registry(deployer, abi.encode(true, uint8(1), pkGuardian, true));
        _registry(guardian, abi.encode(true, uint8(1), pkGuardian, false));
        vm.expectRevert(IUpgradeLock.GuardianKeyNotProven.selector);
        lock.executeUpgrade(address(v2), data, deadline, sig);
        assertEq(_implSlot(), before, "implementation unchanged");
        assertEq(lock.nonce(), 0, "nonce unchanged");
        assertEq(admin.owner(), address(lock), "ownership unchanged");

        // and a different but valid key at the guardian's entry is a mismatch with the pin
        _registry(guardian, abi.encode(true, uint8(1), pkStranger, true));
        vm.expectRevert(
            abi.encodeWithSelector(
                IUpgradeLock.GuardianKeyMismatch.selector, keccak256(pkGuardian), keccak256(pkStranger)
            )
        );
        lock.executeUpgrade(address(v2), data, deadline, sig);
        assertEq(lock.nonce(), 0);
    }

    // =============================================================================================
    // status(): tryKeyStatus(guardian) and the probe inputs
    // =============================================================================================

    function _probeAnswer(bytes memory probeKey, bool accepted) internal {
        verifyMock.setByInput();
        verifyMock.respond(
            abi.encodeCall(IQorePQC.pqcVerify, (probeKey, new bytes(4627), PROBE_MESSAGE)), abi.encode(accepted)
        );
    }

    function test_Regression_SG2L01_StatusReportsTheGuardiansEntry() public {
        UpgradeLock lock = new UpgradeLock(guardian, keccak256(pkGuardian), proxy, address(admin), CHAIN);
        _probeAnswer(pkGuardian, false);
        // every other account has a distinct, imperfect entry: any wrong query changes at least one field
        _registry(address(0), abi.encode(true, uint8(1), pkZero, false));
        _registry(deployer, abi.encode(false, uint8(1), pkDeployer, true));
        // one registry query per status() call (2 below), always for the guardian
        vm.expectCall(KEY_STATUS, abi.encodeCall(IQorePQC.pqcKeyStatus, (guardian)), 2);
        _expectNoQueryForOthers();
        (, bool live, bool registered, uint8 alg, bool proven, uint256 len, bool matches, uint256 n) = lock.status();
        assertTrue(live, "live");
        assertTrue(registered, "registered");
        assertEq(alg, 1);
        assertTrue(proven, "proven");
        assertEq(len, 2592);
        assertTrue(matches, "matches pin");
        assertEq(n, 0);

        // reverse: only the guardian's entry is unproven, every other account looks perfect
        _registry(address(0), abi.encode(true, uint8(1), pkGuardian, true));
        _registry(deployer, abi.encode(true, uint8(1), pkGuardian, true));
        _registry(guardian, abi.encode(true, uint8(1), pkGuardian, false));
        (,,,, proven,,,) = lock.status();
        assertFalse(proven, "the guardian's own entry is reported");
    }

    /// @dev Curated P17 survived at SG2R: the minimum-head check was killed at K1R only by a fuzz case that happened
    ///      to produce a short return. Every word-aligned length below the 160-byte head must be MALFORMED, never a
    ///      revert and never OK, directly and through the lock's diagnostics.
    function test_Regression_SG2_KeyStatusShorterThanTheHeadIsMalformed() public {
        PqcPrecompilesHarness h = new PqcPrecompilesHarness();
        bytes memory full = abi.encode(true, uint8(1), new bytes(0), true); // 160 bytes, canonical
        (PqcPrecompiles.Status st,) = h.decodeKeyStatus(full);
        assertEq(uint8(st), uint8(PqcPrecompiles.Status.OK), "control: the 160-byte head alone is canonical");
        UpgradeLock lock = new UpgradeLock(guardian, keccak256(pkGuardian), proxy, address(admin), CHAIN);
        for (uint256 size; size < 160; size += 32) {
            bytes memory raw = new bytes(size);
            for (uint256 i; i < size; ++i) {
                raw[i] = full[i];
            }
            (st,) = h.decodeKeyStatus(raw);
            assertEq(uint8(st), uint8(PqcPrecompiles.Status.MALFORMED), "short head");
            _registry(guardian, raw);
            (, bool live, bool registered,,, uint256 len,,) = lock.status();
            assertFalse(live || registered, "a short return is not live");
            assertEq(len, 0);
        }
    }

    /// @dev Systematic survivors 16-20: the probe uses the registered key when it is exactly 2592 bytes, and an
    ///      all-zero 2592-byte key otherwise. The verifier mock answers ONLY the intended probe input.
    function test_Regression_SG2L01_StatusProbeUsesTheRegisteredKeyOnlyAtExactLength() public {
        UpgradeLock lock = new UpgradeLock(guardian, keccak256(pkGuardian), proxy, address(admin), CHAIN);
        uint256[3] memory lengths = [uint256(100), 2592, 2600];
        for (uint256 i; i < lengths.length; ++i) {
            bytes memory registered = lengths[i] == 2592 ? pkGuardian : new bytes(lengths[i]);
            if (lengths[i] != 2592) registered[0] = 0x01;
            _registry(guardian, abi.encode(true, uint8(1), registered, true));
            bytes memory expectedProbeKey = lengths[i] == 2592 ? pkGuardian : new bytes(2592);
            // the other candidate a wrong selection would use: answered "accepted", i.e. not live
            bytes memory wrongProbeKey = lengths[i] == 2592 ? new bytes(2592) : registered;

            _probeAnswer(expectedProbeKey, false);
            _probeAnswer(wrongProbeKey, true);
            (, bool live,,,, uint256 len,,) = lock.status();
            assertTrue(live, "the intended probe input answered a canonical false");
            assertEq(len, lengths[i]);

            // control: a verifier that ACCEPTS the intended probe is not live
            _probeAnswer(expectedProbeKey, true);
            _probeAnswer(wrongProbeKey, false);
            (, live,,,,,,) = lock.status();
            assertFalse(live, "an accepting verifier is not live");
        }
    }
}
