// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.28;

import {Vm} from "forge-std/Vm.sol";
import {stdError} from "forge-std/StdError.sol";
import {ERC1967Utils} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Utils.sol";
import {IUpgradeLock} from "../../src/interfaces/IUpgradeLock.sol";
import {DemoVaultV2} from "../../src/demo/DemoVaultV2.sol";
import {MockPqcPrecompile} from "../mocks/MockPqcPrecompile.sol";
import {LockFixture} from "../helpers/LockFixture.sol";

/// @title QCAI Stage 1 regression tests (docs/AUDIT.md, report docs/audit/2026-12-02-stage1.pdf)
/// @notice One test group per Stage 1 finding, filling the gaps the existing suite did not cover by name:
///         S1-01 mempool copy and front-run of a valid submission; S1-02 the uint256 nonce boundary;
///         S1-03 no success event and no state change on any precompile fault; S1-04 the expiry boundaries.
///         T1 (mocked precompiles). No production code was changed for these tests.
contract QCAIStage1RegressionTest is LockFixture {
    /// @dev UpgradeLock storage layout: `nonce` is the only state variable, slot 0 (`forge inspect ... storageLayout`;
    ///      OZ 5.x ReentrancyGuard uses an ERC-7201 namespaced slot, not slot 0).
    bytes32 internal constant NONCE_SLOT = bytes32(uint256(0));
    bytes32 internal constant UPGRADE_EXECUTED_TOPIC =
        keccak256("UpgradeExecuted(uint256,address,bytes32,bytes32,address)");

    function setUp() public {
        _deployFixture();
    }

    function _impl() internal view returns (address) {
        return address(uint160(uint256(vm.load(address(proxy), ERC1967Utils.IMPLEMENTATION_SLOT))));
    }

    function _assertNoUpgradeEvent(Vm.Log[] memory logs) internal pure {
        for (uint256 i; i < logs.length; ++i) {
            if (logs[i].topics.length > 0) {
                require(logs[i].topics[0] != UPGRADE_EXECUTED_TOPIC, "UpgradeExecuted emitted on a failed path");
            }
        }
    }

    // =============================================================================================
    // QCAI-S1-01 — "Missing access control on critical functions" (permissionless relay by design)
    // =============================================================================================

    /// Any caller without the guardian's approval of the exact tuple is refused, whatever it alters.
    function test_Regression_QCAI_S1_01_CallerWithoutExactApprovalCannotUpgrade() public {
        bytes memory sig = _sign(address(v2), initV2, 0, deadline);
        bytes memory otherInit = abi.encodeCall(DemoVaultV2.initializeV2, (1));

        vm.startPrank(attacker);
        // no approval at all (arbitrary bytes of the right length)
        vm.expectRevert(IUpgradeLock.InvalidPqcSignature.selector);
        lock.executeUpgrade(address(v2), initV2, deadline, _bytesOf(SIG_LEN, 0x5a));
        // genuine approval, different implementation
        vm.expectRevert(IUpgradeLock.InvalidPqcSignature.selector);
        lock.executeUpgrade(address(mal), initV2, deadline, sig);
        // genuine approval, altered setup calldata
        vm.expectRevert(IUpgradeLock.InvalidPqcSignature.selector);
        lock.executeUpgrade(address(v2), otherInit, deadline, sig);
        // genuine approval, extended deadline
        vm.expectRevert(IUpgradeLock.InvalidPqcSignature.selector);
        lock.executeUpgrade(address(v2), initV2, deadline + 1, sig);
        vm.stopPrank();

        assertEq(lock.nonce(), 0, "nonce unchanged");
        assertEq(_impl(), address(v1), "implementation unchanged");
        assertEq(admin.owner(), address(lock), "ProxyAdmin still owned by the lock");
    }

    /// A front-runner who copies a pending valid submission can only execute the very upgrade the guardian approved;
    /// the original submission then reverts and changes nothing. The outcome is identical to the honest one.
    function test_Regression_QCAI_S1_01_FrontRunCopyExecutesOnlyTheApprovedUpgrade() public {
        bytes memory sig = _sign(address(v2), initV2, 0, deadline);

        vm.expectEmit(true, true, true, true, address(lock));
        emit IUpgradeLock.UpgradeExecuted(0, address(v2), address(v2).codehash, keccak256(initV2), attacker);
        vm.prank(attacker); // the copier lands first
        lock.executeUpgrade(address(v2), initV2, deadline, sig);

        assertEq(_impl(), address(v2), "exactly the approved implementation");
        assertEq(DemoVaultV2(address(proxy)).depositCap(), 100 ether, "exactly the approved setup call");
        assertEq(lock.nonce(), 1, "one approval consumed");

        vm.prank(relayer); // the honest submission arrives second
        vm.expectRevert(IUpgradeLock.InvalidPqcSignature.selector);
        lock.executeUpgrade(address(v2), initV2, deadline, sig);
        assertEq(lock.nonce(), 1, "no second consumption");
        assertEq(_impl(), address(v2));
    }

    // =============================================================================================
    // QCAI-S1-02 — "Potential integer overflow in nonce management"
    // =============================================================================================

    /// The last representable increment works: nonce max-1 -> max.
    function test_Regression_QCAI_S1_02_NonceMaxMinusOneIncrementsToMax() public {
        uint256 n = type(uint256).max - 1;
        vm.store(address(lock), NONCE_SLOT, bytes32(n));
        assertEq(lock.nonce(), n);
        bytes memory sig = _sign(address(v2), initV2, n, deadline);
        lock.executeUpgrade(address(v2), initV2, deadline, sig);
        assertEq(lock.nonce(), type(uint256).max);
        assertEq(_impl(), address(v2));
    }

    /// At nonce == max, even a VALID approval reverts with the checked-arithmetic panic (0x11) after verification;
    /// the whole transaction rolls back, the nonce never wraps to 0, and no event or upgrade survives.
    function test_Regression_QCAI_S1_02_NonceAtMaxRevertsCheckedAndNeverWraps() public {
        uint256 n = type(uint256).max;
        vm.store(address(lock), NONCE_SLOT, bytes32(n));
        bytes memory sig = _sign(address(v2), initV2, n, deadline);

        vm.recordLogs();
        vm.expectRevert(stdError.arithmeticError);
        lock.executeUpgrade(address(v2), initV2, deadline, sig);
        _assertNoUpgradeEvent(vm.getRecordedLogs());

        assertEq(lock.nonce(), n, "nonce did not wrap");
        assertEq(_impl(), address(v1), "no upgrade");
        assertEq(admin.owner(), address(lock));
    }

    /// At nonce == max, an approval signed for nonce 0 (the value a wrap would produce) is refused by the signature
    /// check: the lock builds the message with the current nonce, so a wrapped value can never be replayed.
    function test_Regression_QCAI_S1_02_ApprovalForWrappedNonceIsRefused() public {
        bytes memory sigNonce0 = _sign(address(v2), initV2, 0, deadline);
        vm.store(address(lock), NONCE_SLOT, bytes32(type(uint256).max));
        vm.expectRevert(IUpgradeLock.InvalidPqcSignature.selector);
        lock.executeUpgrade(address(v2), initV2, deadline, sigNonce0);
        assertEq(lock.nonce(), type(uint256).max);
        assertEq(_impl(), address(v1));
    }

    // =============================================================================================
    // QCAI-S1-03 — "Precompile call safety" (fail closed; failures are reported by revert data, never by a log)
    // =============================================================================================

    /// Every precompile fault on the execution path reverts with a distinct error, emits no UpgradeExecuted, and
    /// leaves nonce, implementation and ProxyAdmin ownership unchanged. A valid approval exists throughout.
    function test_Regression_QCAI_S1_03_EveryPrecompileFaultFailsClosedWithoutSuccessEvent() public {
        bytes memory sig = _sign(address(v2), initV2, 0, deadline);
        bytes memory freshMock = address(new MockPqcPrecompile()).code;

        // (a) pqcVerify answers canonical false (an invalid signature)
        verifyMock.setReturn(abi.encode(false));
        _expectFailClosed(abi.encodeWithSelector(IUpgradeLock.InvalidPqcSignature.selector), sig);
        // (b) pqcVerify answers a non-canonical word
        verifyMock.setReturn(abi.encode(uint256(2)));
        _expectFailClosed(abi.encodeWithSelector(IUpgradeLock.MalformedPrecompileResponse.selector, VERIFY), sig);
        // (c) pqcVerify reverts
        verifyMock.setRevert("verifier down");
        _expectFailClosed(abi.encodeWithSelector(IUpgradeLock.PrecompileUnavailable.selector, VERIFY), sig);
        // (d) pqcVerify inactive (no code: success with empty data on diana)
        vm.etch(VERIFY, "");
        _expectFailClosed(abi.encodeWithSelector(IUpgradeLock.PrecompileUnavailable.selector, VERIFY), sig);
        vm.etch(VERIFY, freshMock); // storage (mode, accepted inputs) survives the re-etch
        verifyMock.setOracle(); // back to the real-verifier model: the approval is accepted again

        // (e) guardian key not registered
        keyMock.setReturn(abi.encode(false, uint8(0), bytes(""), false));
        _expectFailClosed(abi.encodeWithSelector(IUpgradeLock.GuardianKeyNotRegistered.selector), sig);
        // (f) registered but possession not proven
        keyMock.setReturn(abi.encode(true, uint8(1), guardianPk, false));
        _expectFailClosed(abi.encodeWithSelector(IUpgradeLock.GuardianKeyNotProven.selector), sig);
        // (g) a different (well-formed, proven) key: fingerprint differs from the pin
        bytes memory otherPk = _bytesOf(KEY_LEN, 0x77);
        keyMock.setReturn(abi.encode(true, uint8(1), otherPk, true));
        _expectFailClosed(
            abi.encodeWithSelector(
                IUpgradeLock.GuardianKeyMismatch.selector, keccak256(guardianPk), keccak256(otherPk)
            ),
            sig
        );
        // (h) non-canonical key-status encoding (dirty boolean word)
        bytes memory dirty = abi.encode(true, uint8(1), guardianPk, true);
        dirty[31] = 0x02;
        keyMock.setReturn(dirty);
        _expectFailClosed(abi.encodeWithSelector(IUpgradeLock.MalformedPrecompileResponse.selector, KEY_STATUS), sig);

        // Control: with the canonical registered key restored, the same approval executes.
        keyMock.setReturn(abi.encode(true, uint8(1), guardianPk, true));
        lock.executeUpgrade(address(v2), initV2, deadline, sig);
        assertEq(lock.nonce(), 1);
        assertEq(_impl(), address(v2));
    }

    function _expectFailClosed(bytes memory revertData, bytes memory sig) internal {
        vm.recordLogs();
        vm.expectRevert(revertData);
        lock.executeUpgrade(address(v2), initV2, deadline, sig);
        _assertNoUpgradeEvent(vm.getRecordedLogs());
        assertEq(lock.nonce(), 0, "nonce unchanged");
        assertEq(_impl(), address(v1), "implementation unchanged");
        assertEq(admin.owner(), address(lock), "ownership unchanged");
    }

    // =============================================================================================
    // QCAI-S1-04 — "Deadline validation timing"
    // =============================================================================================

    /// Policy (INV-04): valid while block.timestamp <= deadline. Before and at the deadline the approval executes;
    /// one second after, it is refused and nothing changes.
    function test_Regression_QCAI_S1_04_ExpiryBoundaries() public {
        uint256 d = T0 + 600;
        bytes memory sig = _sign(address(v2), initV2, 0, d);

        uint256 id = vm.snapshotState();
        vm.warp(d - 1);
        lock.executeUpgrade(address(v2), initV2, d, sig);
        assertEq(lock.nonce(), 1, "accepted one second before");
        assertTrue(vm.revertToState(id));

        id = vm.snapshotState();
        vm.warp(d);
        lock.executeUpgrade(address(v2), initV2, d, sig);
        assertEq(lock.nonce(), 1, "accepted at the exact deadline");
        assertTrue(vm.revertToState(id));

        vm.warp(d + 1);
        vm.expectRevert(abi.encodeWithSelector(IUpgradeLock.ApprovalExpired.selector, d, d + 1));
        lock.executeUpgrade(address(v2), initV2, d, sig);
        assertEq(lock.nonce(), 0, "refused one second after");
        assertEq(_impl(), address(v1));
    }

    /// Documented residual: the contract does not cap how far ahead a deadline may be (the approval tooling caps
    /// it at 7 days off chain). A far-future approval is still single-use and dies as soon as any other approval
    /// is executed, because the nonce it names is no longer current.
    function test_Regression_QCAI_S1_04_FarFutureDeadlineAcceptedButSupersededByNonce() public {
        uint256 far = type(uint256).max;
        bytes memory farSig = _sign(address(v2), initV2, 0, far);
        bytes memory nearSig = _sign(address(v2b), initV2, 0, deadline);

        uint256 id = vm.snapshotState();
        vm.warp(T0 + 3650 days);
        lock.executeUpgrade(address(v2), initV2, far, farSig);
        assertEq(lock.nonce(), 1, "on-chain policy: no maximum lifetime");
        assertTrue(vm.revertToState(id));

        lock.executeUpgrade(address(v2b), initV2, deadline, nearSig); // another approval uses nonce 0
        vm.expectRevert(IUpgradeLock.InvalidPqcSignature.selector);
        lock.executeUpgrade(address(v2), initV2, far, farSig);
        assertEq(_impl(), address(v2b));
    }
}
