// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {ERC1967Utils} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Utils.sol";
import {ProxyAdmin} from "@openzeppelin/contracts/proxy/transparent/ProxyAdmin.sol";
import {TransparentUpgradeableProxy} from "@openzeppelin/contracts/proxy/transparent/TransparentUpgradeableProxy.sol";
import {UpgradeLock} from "../../src/UpgradeLock.sol";
import {IUpgradeLock} from "../../src/interfaces/IUpgradeLock.sol";
import {PqcPrecompiles} from "../../src/libraries/PqcPrecompiles.sol";
import {DemoVaultV1} from "../../src/demo/DemoVaultV1.sol";
import {MockPqcPrecompile} from "../mocks/MockPqcPrecompile.sol";
import {PqcPrecompilesHarness} from "../harness/PqcPrecompilesHarness.sol";

/// @dev External deploy helper: a constructor revert under `vm.expectRevert; new X()` silently ends a test (X-18).
contract K1Deployer {
    function deploy(address g, bytes32 h, address p, address a, uint256 c) external returns (address) {
        return address(new UpgradeLock(g, h, p, a, c));
    }
}

/// @notice Regression tests for the test gaps found by systematic mutation at K1 (findings K1-T01 and K1-T03,
///         docs/evidence/K1/systematic-mutation.md). The product code behaved correctly in every case; these tests
///         make sure a change that breaks it is caught. Numbers refer to that survivor table (T1, mocks).
contract K1RegressionTest is Test {
    address internal constant VERIFY = 0x0000000000000000000000000000000000000a01;
    address internal constant KEY_STATUS = 0x0000000000000000000000000000000000000a02;

    address internal guardian = makeAddr("guardian");
    address internal deployer = makeAddr("deployer");
    MockPqcPrecompile internal keyMock;
    bytes internal pk;
    address internal proxy;
    ProxyAdmin internal admin;
    UpgradeLock internal lock;
    K1Deployer internal factory;
    PqcPrecompilesHarness internal harness;

    function setUp() public {
        vm.chainId(9800);
        vm.warp(1_795_000_000);
        bytes memory code = address(new MockPqcPrecompile()).code;
        vm.etch(VERIFY, code);
        vm.etch(KEY_STATUS, code);
        keyMock = MockPqcPrecompile(KEY_STATUS);
        pk = new bytes(2592);
        pk[0] = 0x01;
        keyMock.setReturn(abi.encode(true, uint8(1), pk, true));
        address v1 = address(new DemoVaultV1());
        proxy =
            address(new TransparentUpgradeableProxy(v1, deployer, abi.encodeCall(DemoVaultV1.initialize, (deployer))));
        admin = ProxyAdmin(address(uint160(uint256(vm.load(proxy, ERC1967Utils.ADMIN_SLOT)))));
        lock = new UpgradeLock(guardian, keccak256(pk), proxy, address(admin), 9800);
        factory = new K1Deployer();
        harness = new PqcPrecompilesHarness();
    }

    function _deployReverts(bytes memory expected, bytes32 hash, uint256 chain) internal {
        (bool ok, bytes memory ret) =
            address(factory).call(abi.encodeCall(K1Deployer.deploy, (guardian, hash, proxy, address(admin), chain)));
        assertFalse(ok, "deployment must revert");
        assertEq(ret, expected, "revert reason");
    }

    // =============================================================================================
    // Constructor: both sides of each comparison (#5, #8; INV-19e)
    // =============================================================================================

    function test_Regression_K1T03_CtorChainMismatchBothDirections() public {
        uint256[3] memory wrong = [uint256(1), 9799, 9801];
        for (uint256 i; i < wrong.length; ++i) {
            _deployReverts(
                abi.encodeWithSelector(IUpgradeLock.WrongChain.selector, wrong[i], 9800), keccak256(pk), wrong[i]
            );
        }
    }

    function test_Regression_K1T03_CtorKeyPinMismatchBothOrderings() public {
        bytes32 actual = keccak256(pk);
        bytes32[2] memory pins = [bytes32(uint256(actual) + 1), bytes32(uint256(actual) - 1)];
        for (uint256 i; i < pins.length; ++i) {
            _deployReverts(
                abi.encodeWithSelector(IUpgradeLock.GuardianKeyMismatch.selector, pins[i], actual), pins[i], 9800
            );
        }
    }

    // =============================================================================================
    // status() diagnostics (#14, #25, #28-#30, #32; K1-T01)
    // =============================================================================================

    function test_Regression_K1T03_StatusReportsTheNonce() public {
        vm.record();
        lock.nonce();
        (bytes32[] memory reads,) = vm.accesses(address(lock));
        vm.store(address(lock), reads[0], bytes32(uint256(3)));
        assertEq(lock.nonce(), 3, "control: the nonce slot was found");
        (,,,,,,, uint256 reported) = lock.status();
        assertEq(reported, 3);
    }

    function test_Regression_K1T03_StatusKeyMatchesPinIsEqualityNotOrdering() public {
        bytes memory other = pk;
        for (uint8 i = 2; i < 40; ++i) {
            other[0] = bytes1(i);
            keyMock.setReturn(abi.encode(true, uint8(1), other, true));
            (,,,,,, bool matches,) = lock.status();
            assertFalse(matches);
        }
    }

    function _owned(UpgradeLock l) internal view returns (bool owned) {
        (owned,,,,,,,) = l.status();
    }

    function _mockOwner(bytes memory ret) internal {
        vm.mockCall(address(admin), abi.encodeWithSignature("owner()"), ret);
    }

    function test_Regression_K1T01_StatusOwnerReturnMustBeExactlyOneCleanWord() public {
        vm.mockCallRevert(address(admin), abi.encodeWithSignature("owner()"), abi.encode(address(lock)));
        assertFalse(_owned(lock), "failed call carrying the lock address");
        vm.clearMockedCalls();
        _mockOwner(abi.encode(address(lock), uint256(1)));
        assertFalse(_owned(lock), "two words");
        _mockOwner(abi.encodePacked(address(lock)));
        assertFalse(_owned(lock), "20 bytes");
        _mockOwner(abi.encode(address(lock)));
        assertTrue(_owned(lock), "control: the canonical word");
    }

    /// A 31-byte return is zero-padded on the right when read as a word, so only a lock whose address ends in a zero
    /// byte can expose a weakened length check (#30). Such a lock is placed deliberately.
    function test_Regression_K1T03_StatusShortOwnerReturnForAnAddressEndingInZero() public {
        address at = 0x1000000000000000000000000000000000000100;
        deployCodeTo("UpgradeLock.sol:UpgradeLock", abi.encode(guardian, keccak256(pk), proxy, admin, 9800), at);
        bytes memory word = abi.encode(at);
        assembly ("memory-safe") {
            mstore(word, 31)
        }
        _mockOwner(word);
        assertFalse(_owned(UpgradeLock(at)), "31 bytes");
        _mockOwner(abi.encode(at));
        assertTrue(_owned(UpgradeLock(at)), "control");
    }

    function test_Regression_K1T03_StatusOtherOwnersSmallerAndLarger() public {
        _mockOwner(abi.encode(address(1)));
        assertFalse(_owned(lock));
        _mockOwner(abi.encode(address(type(uint160).max)));
        assertFalse(_owned(lock));
    }

    // =============================================================================================
    // Views and library bounds (#26, #36)
    // =============================================================================================

    function test_Regression_K1T03_ViewsRejectALargerChainId() public {
        address impl = address(new DemoVaultV1());
        vm.chainId(9801);
        vm.expectRevert(abi.encodeWithSelector(IUpgradeLock.WrongChain.selector, 9800, 9801));
        lock.approvalMessage(impl, "", 0, block.timestamp);
    }

    function test_Regression_K1T03_LibraryRejectsOverlongPublicKey() public {
        vm.expectRevert(abi.encodeWithSelector(IUpgradeLock.GuardianKeyWrongLength.selector, 2593));
        harness.requireValidSignature(new bytes(2593), new bytes(4627), "m");
    }

    // =============================================================================================
    // Canonical decoder: two non-canonical head words at once (#44, #45; INV-08)
    // =============================================================================================

    function _corrupt(uint256 firstIndex, uint256 firstValue, uint256 secondIndex, uint256 secondValue)
        internal
        view
        returns (PqcPrecompiles.Status status)
    {
        bytes memory raw = abi.encode(true, uint8(1), pk, true);
        assembly ("memory-safe") {
            mstore(add(add(raw, 0x20), mul(firstIndex, 0x20)), firstValue)
            mstore(add(add(raw, 0x20), mul(secondIndex, 0x20)), secondValue)
        }
        (status,) = harness.decodeKeyStatus(raw);
    }

    /// Every pair of the four checked head words, both non-canonical together.
    function test_Regression_K1T03_DecoderRejectsAnyTwoDirtyHeadWords() public view {
        uint256[4] memory index = [uint256(0), 1, 2, 3];
        uint256[4] memory dirty = [uint256(2), 256, 0xa0, 2];
        for (uint256 i; i < 4; ++i) {
            for (uint256 j = i + 1; j < 4; ++j) {
                assertEq(
                    uint8(_corrupt(index[i], dirty[i], index[j], dirty[j])), uint8(PqcPrecompiles.Status.MALFORMED)
                );
            }
        }
        assertEq(uint8(_corrupt(0, 1, 3, 1)), uint8(PqcPrecompiles.Status.OK), "control: canonical words");
    }
}
