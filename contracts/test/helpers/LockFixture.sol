// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {ERC1967Utils} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Utils.sol";
import {ProxyAdmin} from "@openzeppelin/contracts/proxy/transparent/ProxyAdmin.sol";
import {TransparentUpgradeableProxy} from "@openzeppelin/contracts/proxy/transparent/TransparentUpgradeableProxy.sol";
import {UpgradeLock} from "../../src/UpgradeLock.sol";
import {IQorePQC} from "../../src/interfaces/IQorePQC.sol";
import {DemoVaultV1} from "../../src/demo/DemoVaultV1.sol";
import {DemoVaultV2} from "../../src/demo/DemoVaultV2.sol";
import {MaliciousV2} from "../../src/demo/MaliciousV2.sol";
import {MockPqcPrecompile} from "../mocks/MockPqcPrecompile.sol";
import {LockTestReentrantInit, LockTestRelayer} from "../mocks/LockTestImplementations.sol";

/// @notice Shared T1 fixture for the H6 fuzz and invariant suites: the real UpgradeLock armed over a real
///         TransparentUpgradeableProxy + ProxyAdmin running the real demo vault, with oracle precompile mocks.
///         The oracle accepts only exact (pubkey, signature, message) triples that were explicitly "signed", so a
///         passing test never depends on the mock being lenient (TESTING_STRATEGY §3.4).
abstract contract LockFixture is Test {
    address internal constant VERIFY = 0x0000000000000000000000000000000000000a01;
    address internal constant KEY_STATUS = 0x0000000000000000000000000000000000000a02;
    uint256 internal constant CHAIN = 9800;
    uint256 internal constant T0 = 1_795_000_000;
    uint256 internal constant SIG_LEN = 4627;
    uint256 internal constant KEY_LEN = 2592;

    address internal guardian = makeAddr("guardian");
    address internal deployer = makeAddr("deployer (former classical admin)");
    address internal relayer = makeAddr("relayer");
    address internal alice = makeAddr("alice");
    address internal bob = makeAddr("bob");
    address internal carol = makeAddr("carol");
    address internal attacker = makeAddr("attacker");

    MockPqcPrecompile internal verifyMock;
    MockPqcPrecompile internal keyMock;
    bytes internal guardianPk;

    DemoVaultV1 internal v1;
    DemoVaultV2 internal v2;
    DemoVaultV2 internal v2b; // a second, distinct, compatible V2 deployment
    MaliciousV2 internal mal;
    LockTestReentrantInit internal reentrantImpl;
    LockTestRelayer internal relayerContract;
    TransparentUpgradeableProxy internal proxy;
    ProxyAdmin internal admin;
    UpgradeLock internal lock;
    uint256 internal deadline;
    bytes internal initV2;

    function _deployFixture() internal {
        vm.chainId(CHAIN);
        vm.warp(T0);
        deadline = T0 + 1 hours;
        bytes memory code = address(new MockPqcPrecompile()).code;
        vm.etch(VERIFY, code);
        vm.etch(KEY_STATUS, code);
        verifyMock = MockPqcPrecompile(VERIFY);
        keyMock = MockPqcPrecompile(KEY_STATUS);
        verifyMock.setOracle();
        guardianPk = _bytesOf(KEY_LEN, 0x11);
        keyMock.setReturn(_canonicalKey(guardianPk));

        v1 = new DemoVaultV1();
        v2 = new DemoVaultV2();
        v2b = new DemoVaultV2();
        mal = new MaliciousV2();
        reentrantImpl = new LockTestReentrantInit();
        relayerContract = new LockTestRelayer();
        vm.prank(deployer);
        proxy =
            new TransparentUpgradeableProxy(address(v1), deployer, abi.encodeCall(DemoVaultV1.initialize, (deployer)));
        admin = ProxyAdmin(address(uint160(uint256(vm.load(address(proxy), ERC1967Utils.ADMIN_SLOT)))));
        lock = new UpgradeLock(guardian, keccak256(guardianPk), address(proxy), address(admin), CHAIN);
        vm.prank(deployer);
        admin.transferOwnership(address(lock)); // arming (D5)
        initV2 = abi.encodeCall(DemoVaultV2.initializeV2, (100 ether));
    }

    function _canonicalKey(bytes memory pk) internal pure returns (bytes memory) {
        return abi.encode(true, uint8(1), pk, true);
    }

    function _implSlot() internal view returns (address) {
        return address(uint160(uint256(vm.load(address(proxy), ERC1967Utils.IMPLEMENTATION_SLOT))));
    }

    function _adminSlot() internal view returns (address) {
        return address(uint160(uint256(vm.load(address(proxy), ERC1967Utils.ADMIN_SLOT))));
    }

    /// @dev Deterministic pseudo-signature bound to the message; registered with the oracle as "signed".
    function _signMessage(bytes memory message) internal returns (bytes memory sig) {
        sig = _pseudoSig(message);
        verifyMock.accept(abi.encodeCall(IQorePQC.pqcVerify, (guardianPk, sig, message)));
    }

    function _sign(address impl, bytes memory data, uint256 nonce_, uint256 dl) internal returns (bytes memory) {
        return _signMessage(lock.approvalMessage(impl, data, nonce_, dl));
    }

    function _pseudoSig(bytes memory message) internal pure returns (bytes memory sig) {
        sig = new bytes(SIG_LEN);
        bytes32 seed = keccak256(message);
        for (uint256 i; i < SIG_LEN; ++i) {
            sig[i] = seed[i % 32];
        }
    }

    function _bytesOf(uint256 length, uint8 fill) internal pure returns (bytes memory out) {
        out = new bytes(length);
        for (uint256 i; i < length; ++i) {
            out[i] = bytes1(uint8((uint256(fill) + i) & 0xff));
        }
    }
}
