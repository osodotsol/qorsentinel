// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {VmSafe} from "forge-std/Vm.sol";
import {ERC1967Utils} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Utils.sol";
import {ProxyAdmin} from "@openzeppelin/contracts/proxy/transparent/ProxyAdmin.sol";
import {UpgradeLock} from "../../src/UpgradeLock.sol";
import {IUpgradeLock} from "../../src/interfaces/IUpgradeLock.sol";
import {IQorePQC} from "../../src/interfaces/IQorePQC.sol";
import {DemoVaultV1} from "../../src/demo/DemoVaultV1.sol";
import {DemoVaultV2} from "../../src/demo/DemoVaultV2.sol";
import {FixturePqcVerifier} from "../mocks/FixturePqcVerifier.sol";
import {MockPqcPrecompile} from "../mocks/MockPqcPrecompile.sol";

/// @notice T2: genuine ML-DSA-87 signatures (FX-2) against the real UpgradeLock. The signatures were produced and
///         verified in Node by the QoreChain SDK; Foundry cannot verify ML-DSA, so the verifier here accepts only the
///         exact triples the SDK verified. What this tier proves: the bytes the contract builds are the bytes that
///         were signed, and every altered submission makes the contract ask the verifier about bytes the SDK rejects
///         (or never reach it). The verifier itself is proven on chain (T3, docs/evidence/I).
contract GenuineSignaturesTest is Test {
    address internal constant VERIFY = 0x0000000000000000000000000000000000000a01;
    address internal constant KEY_STATUS = 0x0000000000000000000000000000000000000a02;
    address internal constant LOCK = 0x1000000000000000000000000000000000000001;
    address internal constant PROXY = 0x1000000000000000000000000000000000000002;
    address internal constant IMPL_V1 = 0x1000000000000000000000000000000000000003;
    address internal constant IMPL_V2 = 0x1000000000000000000000000000000000000004;
    address internal constant GUARDIAN = 0x100000000000000000000000000000000000000A;
    address internal constant DEPLOYER = 0x100000000000000000000000000000000000000d;

    string internal json;
    bytes internal guardianPk;
    bytes internal attackerPk;
    bytes internal initV2;
    uint256 internal deadline;
    UpgradeLock internal lock;
    ProxyAdmin internal admin;
    MockPqcPrecompile internal keyMock;
    address internal relayer = makeAddr("relayer");

    struct Triple {
        bytes publicKey;
        bytes message;
        bytes signature;
        bool valid;
    }

    function setUp() public {
        json = vm.readFile("test/vectors/sigs/upgrade-v1.json");
        assertEq(vm.parseJsonString(json, ".schema"), "qorsentinel.fx2/v1");
        // the fixture addresses must be the ones this test places the contracts at
        assertEq(vm.parseJsonAddress(json, ".addresses.lock"), LOCK);
        assertEq(vm.parseJsonAddress(json, ".addresses.proxy"), PROXY);
        assertEq(vm.parseJsonAddress(json, ".addresses.implementationV1"), IMPL_V1);
        assertEq(vm.parseJsonAddress(json, ".addresses.implementationV2"), IMPL_V2);
        assertEq(vm.parseJsonAddress(json, ".addresses.guardian"), GUARDIAN);
        assertEq(vm.parseJsonAddress(json, ".addresses.deployer"), DEPLOYER);

        vm.chainId(9800);
        vm.warp(vm.parseUint(vm.parseJsonString(json, ".now")));
        deadline = vm.parseUint(vm.parseJsonString(json, ".deadline"));
        guardianPk = vm.parseJsonBytes(json, ".guardianPublicKey");
        attackerPk = vm.parseJsonBytes(json, ".attackerPublicKey");
        initV2 = vm.parseJsonBytes(json, ".initV2Calldata");
        assertEq(initV2, abi.encodeCall(DemoVaultV2.initializeV2, (100 ether)));

        // verifier: only SDK-verified triples
        vm.etch(VERIFY, address(new FixturePqcVerifier()).code);
        string[] memory names = _names();
        for (uint256 i; i < names.length; ++i) {
            Triple memory t = _triple(names[i]);
            if (t.valid) FixturePqcVerifier(VERIFY).allow(t.publicKey, t.signature, t.message);
        }
        // key registry: the guardian's genuine public key
        vm.etch(KEY_STATUS, address(new MockPqcPrecompile()).code);
        keyMock = MockPqcPrecompile(KEY_STATUS);
        keyMock.setReturn(abi.encode(true, uint8(1), guardianPk, true));

        // implementations at fixed addresses with the exact runtime whose code hash was signed
        vm.etch(IMPL_V1, vm.parseJsonBytes(json, ".runtime.v1"));
        vm.etch(IMPL_V2, vm.parseJsonBytes(json, ".runtime.v2"));
        deployCodeTo(
            "TransparentUpgradeableProxy.sol:TransparentUpgradeableProxy",
            abi.encode(IMPL_V1, DEPLOYER, abi.encodeCall(DemoVaultV1.initialize, (DEPLOYER))),
            PROXY
        );
        admin = ProxyAdmin(address(uint160(uint256(vm.load(PROXY, ERC1967Utils.ADMIN_SLOT)))));
        deployCodeTo(
            "UpgradeLock.sol:UpgradeLock",
            abi.encode(GUARDIAN, keccak256(guardianPk), PROXY, address(admin), uint256(9800)),
            LOCK
        );
        lock = UpgradeLock(LOCK);
        vm.prank(DEPLOYER);
        admin.transferOwnership(LOCK);

        vm.deal(relayer, 10 ether);
        vm.prank(relayer);
        DemoVaultV1(PROXY).deposit{value: 3 ether}();
    }

    // ---------------------------------------------------------------------------------------------
    // helpers
    // ---------------------------------------------------------------------------------------------

    function _names() internal view returns (string[] memory) {
        return vm.parseJsonStringArray(json, ".tripleNames");
    }

    function _triple(string memory name) internal view returns (Triple memory t) {
        string memory base = string.concat(".triples.", name);
        t.publicKey = vm.parseJsonBytes(json, string.concat(base, ".publicKey"));
        t.message = vm.parseJsonBytes(json, string.concat(base, ".message"));
        t.signature = vm.parseJsonBytes(json, string.concat(base, ".signature"));
        t.valid = vm.parseJsonBool(json, string.concat(base, ".valid"));
    }

    function _impl() internal view returns (address) {
        return address(uint160(uint256(vm.load(PROXY, ERC1967Utils.IMPLEMENTATION_SLOT))));
    }

    function _execute(address impl, bytes memory data, uint256 dl, bytes memory sig) internal {
        vm.prank(relayer);
        lock.executeUpgrade(impl, data, dl, sig);
    }

    /// @dev The submission must fail with `InvalidPqcSignature` and change nothing, AND the verifier must have been
    ///      asked about exactly the triple whose SDK verdict is `false` (so the rejection is backed by real ML-DSA).
    function _assertRejectedAsSdkRejects(
        string memory name,
        address impl,
        bytes memory data,
        uint256 dl,
        bytes memory signature
    ) internal {
        Triple memory t = _triple(name);
        assertFalse(t.valid, "fixture must be an SDK-rejected triple");
        assertEq(t.signature, signature, "signature under test is the fixture's");
        address implBefore = _impl();
        uint256 nonceBefore = lock.nonce();

        vm.expectCall(VERIFY, abi.encodeCall(IQorePQC.pqcVerify, (t.publicKey, signature, t.message)));
        vm.expectRevert(IUpgradeLock.InvalidPqcSignature.selector);
        _execute(impl, data, dl, signature);

        assertEq(_impl(), implBefore);
        assertEq(lock.nonce(), nonceBefore);
        assertEq(admin.owner(), LOCK);
    }

    // ---------------------------------------------------------------------------------------------
    // exact message agreement
    // ---------------------------------------------------------------------------------------------

    /// The contract builds, byte for byte, the messages the SDK signed (TS builder vs Solidity library).
    function test_T2_ContractMessagesEqualSignedMessages() public view {
        assertEq(lock.approvalMessage(IMPL_V2, initV2, 0, deadline), _triple("upgrade").message);
        assertEq(lock.approvalMessage(IMPL_V1, "", 1, deadline), _triple("rollback").message);
        assertEq(lock.approvalMessage(IMPL_V1, initV2, 0, deadline), _triple("otherImplementation").message);
        assertEq(
            lock.approvalMessage(IMPL_V2, abi.encodeCall(DemoVaultV2.initializeV2, (100 ether + 1)), 0, deadline),
            _triple("otherCalldata").message
        );
        assertEq(lock.approvalMessage(IMPL_V2, initV2, 1, deadline), _triple("otherNonce").message);
        assertEq(lock.approvalMessage(IMPL_V2, initV2, 0, deadline + 1), _triple("otherDeadline").message);
        assertEq(_triple("upgrade").message.length, 461);
        assertEq(_triple("upgrade").signature.length, 4627);
        assertEq(_triple("upgrade").publicKey.length, 2592);
    }

    /// The fixture verifier answers `true` exactly for the SDK-valid triples.
    function test_T2_VerifierAcceptsExactlyTheSdkValidTriples() public view {
        string[] memory names = _names();
        uint256 valid;
        for (uint256 i; i < names.length; ++i) {
            Triple memory t = _triple(names[i]);
            assertEq(IQorePQC(VERIFY).pqcVerify(t.publicKey, t.signature, t.message), t.valid, names[i]);
            if (t.valid) ++valid;
        }
        assertEq(names.length, 19);
        assertEq(valid, 5);
    }

    /// The committed runtimes are the current build. Skipped under coverage, which compiles without the optimizer.
    function test_T2_FixtureRuntimesMatchTheBuild() public {
        if (vm.isContext(VmSafe.ForgeContext.Coverage)) vm.skip(true);
        assertEq(IMPL_V1.code, vm.getDeployedCode("DemoVaultV1.sol:DemoVaultV1"), "stale fixture: npm run fixtures");
        assertEq(IMPL_V2.code, vm.getDeployedCode("DemoVaultV2.sol:DemoVaultV2"), "stale fixture: npm run fixtures");
    }

    // ---------------------------------------------------------------------------------------------
    // TC-P04: genuine signatures execute
    // ---------------------------------------------------------------------------------------------

    function test_TCP04_GenuineApprovalExecutesThenGenuineRollback() public {
        _execute(IMPL_V2, initV2, deadline, _triple("upgrade").signature);
        assertEq(_impl(), IMPL_V2);
        assertEq(DemoVaultV2(PROXY).version(), "2");
        assertEq(DemoVaultV2(PROXY).depositCap(), 100 ether);
        assertEq(DemoVaultV2(PROXY).balanceOf(relayer), 3 ether);
        assertEq(lock.nonce(), 1);

        _execute(IMPL_V1, "", deadline, _triple("rollback").signature);
        assertEq(_impl(), IMPL_V1);
        assertEq(lock.nonce(), 2);
        assertEq(DemoVaultV1(PROXY).totalDeposits(), 3 ether);
    }

    /// Hedged and deterministic ML-DSA signatures differ as bytes; both are accepted (nonce stops replay).
    function test_TCP04_DeterministicSignatureAlsoAccepted() public {
        assertTrue(
            keccak256(_triple("upgrade").signature) != keccak256(_triple("upgradeDeterministic").signature),
            "two distinct signatures over one message"
        );
        _execute(IMPL_V2, initV2, deadline, _triple("upgradeDeterministic").signature);
        assertEq(lock.nonce(), 1);

        // the other signature over the same approval is now a replay
        vm.expectRevert(IUpgradeLock.InvalidPqcSignature.selector);
        _execute(IMPL_V2, initV2, deadline, _triple("upgrade").signature);
        assertEq(lock.nonce(), 1);
    }

    // ---------------------------------------------------------------------------------------------
    // TC-N02, TC-N10 and tampered message / key
    // ---------------------------------------------------------------------------------------------

    function test_TCN02_AttackerKeySignatureRejected() public {
        _assertRejectedAsSdkRejects(
            "attackerSignatureUnderGuardianKey",
            IMPL_V2,
            initV2,
            deadline,
            _triple("attackerSignatureUnderGuardianKey").signature
        );
    }

    /// The registry switches to the attacker's key, under which the attacker's signature is genuine (TC-G02, T2).
    function test_TCG02_GenuineSignatureOfAnotherRegisteredKeyRejectedByPin() public {
        Triple memory t = _triple("attackerUnderAttackerKey");
        assertTrue(t.valid, "genuine under the attacker's own key");
        keyMock.setReturn(abi.encode(true, uint8(1), attackerPk, true));
        vm.expectRevert(
            abi.encodeWithSelector(
                IUpgradeLock.GuardianKeyMismatch.selector, keccak256(guardianPk), keccak256(attackerPk)
            )
        );
        _execute(IMPL_V2, initV2, deadline, t.signature);
        assertEq(_impl(), IMPL_V1);
        assertEq(lock.nonce(), 0);
    }

    function test_TCN10_BitFlippedGenuineSignaturesRejected() public {
        string[3] memory names = ["sigFlipFirstByte", "sigFlipResponse", "sigFlipLastByte"];
        for (uint256 i; i < 3; ++i) {
            _assertRejectedAsSdkRejects(names[i], IMPL_V2, initV2, deadline, _triple(names[i]).signature);
        }
    }

    /// A tampered registry key (one bit) never reaches the verifier: the pin rejects it.
    function test_T2_TamperedPublicKeyRejected() public {
        string[2] memory names = ["keyFlipFirstByte", "keyFlipLastByte"];
        for (uint256 i; i < 2; ++i) {
            Triple memory t = _triple(names[i]);
            assertFalse(t.valid, "the SDK rejects the genuine signature under a flipped key");
            keyMock.setReturn(abi.encode(true, uint8(1), t.publicKey, true));
            vm.expectRevert(
                abi.encodeWithSelector(
                    IUpgradeLock.GuardianKeyMismatch.selector, keccak256(guardianPk), keccak256(t.publicKey)
                )
            );
            _execute(IMPL_V2, initV2, deadline, t.signature);
        }
        assertEq(lock.nonce(), 0);
    }

    function test_TCN03_GenuineSignatureForAnotherImplementationRejected() public {
        _assertRejectedAsSdkRejects("otherImplementation", IMPL_V1, initV2, deadline, _triple("upgrade").signature);
    }

    function test_TCN05_GenuineSignatureWithModifiedCalldataRejected() public {
        _assertRejectedAsSdkRejects(
            "otherCalldata",
            IMPL_V2,
            abi.encodeCall(DemoVaultV2.initializeV2, (100 ether + 1)),
            deadline,
            _triple("upgrade").signature
        );
    }

    function test_T2_ModifiedDeadlineRejected() public {
        _assertRejectedAsSdkRejects("otherDeadline", IMPL_V2, initV2, deadline + 1, _triple("upgrade").signature);
    }

    function test_T2_ReplayAfterExecutionRejectedAsSdkRejects() public {
        _execute(IMPL_V2, initV2, deadline, _triple("upgrade").signature);
        _assertRejectedAsSdkRejects("otherNonce", IMPL_V2, initV2, deadline, _triple("upgrade").signature);
    }

    /// Genuine signatures over the un-prefixed text, or over another chain's envelope, never authorise (T-20).
    function test_T2_DomainSeparation() public {
        _assertRejectedAsSdkRejectsEnvelope("rawSignatureUnderEnvelope");
        _assertRejectedAsSdkRejectsEnvelope("wrongChainEnvelope");
        assertTrue(_triple("rawBytesUnderRawMessage").valid, "control: it is a genuine signature over raw bytes");
    }

    /// @dev For these the signed bytes differ, so the triple's message is what the lock rebuilds (the honest one)
    ///      except for wrongChainEnvelope, whose recorded message is the honest one too.
    function _assertRejectedAsSdkRejectsEnvelope(string memory name) internal {
        Triple memory t = _triple(name);
        assertEq(t.message, _triple("upgrade").message, "verdict was computed against the honest message");
        _assertRejectedAsSdkRejects(name, IMPL_V2, initV2, deadline, t.signature);
    }
}
