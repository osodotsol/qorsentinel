// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {PqcPrecompiles} from "../../src/libraries/PqcPrecompiles.sol";
import {IQorePQC} from "../../src/interfaces/IQorePQC.sol";
import {IUpgradeLock} from "../../src/interfaces/IUpgradeLock.sol";
import {MockPqcPrecompile} from "../mocks/MockPqcPrecompile.sol";
import {PqcPrecompilesHarness} from "../harness/PqcPrecompilesHarness.sol";

/// @notice H2 unit, malformed-response, boundary, fuzz and regression tests for PqcPrecompiles (all T1, mocked).
///         IDs refer to docs/TESTING_STRATEGY.md. Lock-level parts of TC-F08/F14 and TC-G* follow in H4.
contract PqcPrecompilesTest is Test {
    address internal constant VERIFY = 0x0000000000000000000000000000000000000a01;
    address internal constant KEY_STATUS = 0x0000000000000000000000000000000000000a02;
    address internal constant GUARDIAN = address(0x9000);

    uint8 internal constant OK = uint8(PqcPrecompiles.Status.OK);
    uint8 internal constant UNAVAILABLE = uint8(PqcPrecompiles.Status.UNAVAILABLE);
    uint8 internal constant MALFORMED = uint8(PqcPrecompiles.Status.MALFORMED);

    PqcPrecompilesHarness internal h;
    MockPqcPrecompile internal verifyMock;
    MockPqcPrecompile internal keyMock;

    bytes internal pk;
    bytes internal sig;
    bytes internal message;

    function setUp() public {
        h = new PqcPrecompilesHarness();
        bytes memory code = address(new MockPqcPrecompile()).code;
        vm.etch(VERIFY, code);
        vm.etch(KEY_STATUS, code);
        verifyMock = MockPqcPrecompile(VERIFY);
        keyMock = MockPqcPrecompile(KEY_STATUS);
        pk = _bytesOf(2592, 0x11);
        sig = _bytesOf(4627, 0x22);
        message = bytes("qorechain-msg-v1|qorechain-diana|QorSentinel UpgradeLock v1\naction: upgrade");
    }

    // =============================================================================================
    // Constants (G0C-01, S-02)
    // =============================================================================================

    function test_Constants_SelectorsMatchLiveAbi() public pure {
        assertEq(IQorePQC.pqcVerify.selector, bytes4(0xf52bde0a));
        assertEq(IQorePQC.pqcKeyStatus.selector, bytes4(0x850dfe51));
    }

    function test_Constants_AddressesAndSizes() public pure {
        assertEq(PqcPrecompiles.PQC_VERIFY, VERIFY);
        assertEq(PqcPrecompiles.PQC_KEY_STATUS, KEY_STATUS);
        assertEq(PqcPrecompiles.ML_DSA_87_PUBKEY_LENGTH, 2592);
        assertEq(PqcPrecompiles.ML_DSA_87_SIGNATURE_LENGTH, 4627);
        assertEq(PqcPrecompiles.ALGORITHM_ML_DSA_87, 1);
        assertEq(PqcPrecompiles.VERIFY_RETURN_BOUND, 32);
        assertEq(PqcPrecompiles.KEY_STATUS_RETURN_BOUND, 4096);
    }

    // =============================================================================================
    // Argument order and encoding of the calls
    // =============================================================================================

    function test_Verify_UsesPrecompileArgumentOrder() public {
        verifyMock.setExpectedInput(abi.encodeWithSelector(bytes4(0xf52bde0a), pk, sig, message));
        verifyMock.setReturn(abi.encode(true));
        (PqcPrecompiles.Status st, bool valid) = h.tryVerify(pk, sig, message);
        assertEq(uint8(st), OK);
        assertTrue(valid);
        h.requireValidSignature(pk, sig, message);
    }

    function test_Verify_NeverUsesSdkArgumentOrder() public {
        // The SDK order (publicKey, message, signature) must never be what we send.
        verifyMock.setExpectedInput(abi.encodeWithSelector(bytes4(0xf52bde0a), pk, message, sig));
        verifyMock.setReturn(abi.encode(true));
        (PqcPrecompiles.Status st, bool valid) = h.tryVerify(pk, sig, message);
        assertEq(uint8(st), UNAVAILABLE);
        assertFalse(valid);
    }

    function test_KeyStatus_EncodesAccountArgument() public {
        keyMock.setExpectedInput(abi.encodeWithSelector(bytes4(0x850dfe51), GUARDIAN));
        keyMock.setReturn(abi.encode(true, uint8(1), pk, true));
        assertEq(keccak256(h.requireGuardianKey(GUARDIAN)), keccak256(pk));
    }

    // =============================================================================================
    // TC-F01 inactive precompile (no code → success with empty data) and empty returns
    // =============================================================================================

    function test_RevertWhen_VerifyPrecompileInactive() public {
        vm.etch(VERIFY, "");
        (PqcPrecompiles.Status st,) = h.tryVerify(pk, sig, message);
        assertEq(uint8(st), UNAVAILABLE);
        vm.expectRevert(abi.encodeWithSelector(IUpgradeLock.PrecompileUnavailable.selector, VERIFY));
        h.requireValidSignature(pk, sig, message);
    }

    function test_RevertWhen_KeyStatusPrecompileInactive() public {
        vm.etch(KEY_STATUS, "");
        (PqcPrecompiles.Status st,) = h.tryKeyStatus(GUARDIAN);
        assertEq(uint8(st), UNAVAILABLE);
        vm.expectRevert(abi.encodeWithSelector(IUpgradeLock.PrecompileUnavailable.selector, KEY_STATUS));
        h.requireGuardianKey(GUARDIAN);
    }

    function test_RevertWhen_PrecompilesReturnEmptyData() public {
        verifyMock.setReturn("");
        keyMock.setReturn("");
        vm.expectRevert(abi.encodeWithSelector(IUpgradeLock.PrecompileUnavailable.selector, VERIFY));
        h.requireValidSignature(pk, sig, message);
        vm.expectRevert(abi.encodeWithSelector(IUpgradeLock.PrecompileUnavailable.selector, KEY_STATUS));
        h.requireGuardianKey(GUARDIAN);
    }

    // =============================================================================================
    // TC-F02 / TC-F06 pqcVerify return shapes
    // =============================================================================================

    function test_Verify_CanonicalTrueAndFalse() public {
        verifyMock.setReturn(abi.encode(true));
        (PqcPrecompiles.Status st, bool valid) = h.tryVerify(pk, sig, message);
        assertEq(uint8(st), OK);
        assertTrue(valid);
        verifyMock.setReturn(abi.encode(false));
        (st, valid) = h.tryVerify(pk, sig, message);
        assertEq(uint8(st), OK);
        assertFalse(valid);
    }

    function test_RevertWhen_VerifyReturnsFalse() public {
        // TC-F05
        verifyMock.setReturn(abi.encode(false));
        vm.expectRevert(IUpgradeLock.InvalidPqcSignature.selector);
        h.requireValidSignature(pk, sig, message);
    }

    function test_RevertWhen_VerifyReturnHasWrongLength() public {
        bytes[5] memory shapes = [
            _bytesOf(31, 0x00),
            bytes.concat(abi.encode(true), hex"00"), // 33 bytes (TC-F06)
            bytes.concat(abi.encode(true), abi.encode(true)), // 64 bytes (TC-F06)
            bytes.concat(abi.encode(true), new bytes(31)),
            bytes(hex"01")
        ];
        for (uint256 i; i < shapes.length; ++i) {
            verifyMock.setReturn(shapes[i]);
            (PqcPrecompiles.Status st, bool valid) = h.tryVerify(pk, sig, message);
            assertEq(uint8(st), MALFORMED, "shape must be malformed");
            assertFalse(valid);
            vm.expectRevert(abi.encodeWithSelector(IUpgradeLock.MalformedPrecompileResponse.selector, VERIFY));
            h.requireValidSignature(pk, sig, message);
        }
    }

    function test_RevertWhen_VerifyWordIsNotBoolean() public {
        uint256[4] memory words = [uint256(2), 0x100, 1 << 255, type(uint256).max];
        for (uint256 i; i < words.length; ++i) {
            verifyMock.setReturn(abi.encode(words[i]));
            vm.expectRevert(abi.encodeWithSelector(IUpgradeLock.MalformedPrecompileResponse.selector, VERIFY));
            h.requireValidSignature(pk, sig, message);
        }
    }

    // =============================================================================================
    // TC-F04 / TC-F08 failed calls, gas exhaustion and the gas pre-check
    // =============================================================================================

    function test_RevertWhen_PrecompileReverts() public {
        verifyMock.setRevert("");
        vm.expectRevert(abi.encodeWithSelector(IUpgradeLock.PrecompileUnavailable.selector, VERIFY));
        h.requireValidSignature(pk, sig, message);
        // Revert data that looks like a valid `true` must still be treated as a failure.
        verifyMock.setRevert(abi.encode(true));
        vm.expectRevert(abi.encodeWithSelector(IUpgradeLock.PrecompileUnavailable.selector, VERIFY));
        h.requireValidSignature(pk, sig, message);
        keyMock.setRevert(abi.encode(true, uint8(1), pk, true));
        vm.expectRevert(abi.encodeWithSelector(IUpgradeLock.PrecompileUnavailable.selector, KEY_STATUS));
        h.requireGuardianKey(GUARDIAN);
    }

    function test_RevertWhen_PrecompileConsumesAllGas() public {
        verifyMock.setConsumeAllGas();
        keyMock.setConsumeAllGas();
        vm.expectRevert(abi.encodeWithSelector(IUpgradeLock.PrecompileUnavailable.selector, VERIFY));
        h.requireValidSignature{gas: 2_000_000}(pk, sig, message);
        vm.expectRevert(abi.encodeWithSelector(IUpgradeLock.PrecompileUnavailable.selector, KEY_STATUS));
        h.requireGuardianKey{gas: 2_000_000}(GUARDIAN);
    }

    function test_RevertWhen_GasBelowVerifyPrecheck() public {
        verifyMock.setReturn(abi.encode(true));
        // Documented cost for this ~7.9 KB input is ≈ 88k; 80k total cannot satisfy the pre-check.
        vm.expectRevert(abi.encodeWithSelector(IUpgradeLock.PrecompileUnavailable.selector, VERIFY));
        h.requireValidSignature{gas: 80_000}(pk, sig, message);
    }

    function test_Verify_SucceedsWithRealisticGas() public {
        verifyMock.setReturn(abi.encode(true));
        // Generous but bounded: 250k covers the documented ≈ 88k precompile cost plus our own work.
        h.requireValidSignature{gas: 250_000}(pk, sig, message);
    }

    function test_VerifyPrecheck_MatchesDocumentedCost() public pure {
        bytes memory input =
            abi.encodeCall(IQorePQC.pqcVerify, (_bytesOfPure(2592), _bytesOfPure(4627), _bytesOfPure(420)));
        uint256 inner = PqcPrecompiles.VERIFY_BASE_GAS + PqcPrecompiles.VERIFY_GAS_PER_INPUT_BYTE * input.length;
        // Live observation (E-10): ≈ 80–90k inner gas for this size. The formula must sit in that band.
        assertGe(inner, 80_000);
        assertLe(inner, 95_000);
    }

    // =============================================================================================
    // TC-B03 length checks before the call
    // =============================================================================================

    function test_RevertWhen_SignatureLengthWrong() public {
        verifyMock.setReturn(abi.encode(true));
        uint256[3] memory lens = [uint256(4626), 4628, 0];
        for (uint256 i; i < lens.length; ++i) {
            vm.expectRevert(abi.encodeWithSelector(IUpgradeLock.BadSignatureLength.selector, lens[i]));
            h.requireValidSignature(pk, _bytesOf(lens[i], 0x22), message);
        }
    }

    function test_RevertWhen_VerifyPubkeyLengthWrong() public {
        verifyMock.setReturn(abi.encode(true));
        vm.expectRevert(abi.encodeWithSelector(IUpgradeLock.GuardianKeyWrongLength.selector, uint256(2591)));
        h.requireValidSignature(_bytesOf(2591, 0x11), sig, message);
    }

    // =============================================================================================
    // TC-K01…K04 key flags (INV-07)
    // =============================================================================================

    function test_GuardianKey_AcceptedWhenAllFlagsHold() public {
        keyMock.setReturn(abi.encode(true, uint8(1), pk, true));
        assertEq(keccak256(h.requireGuardianKey(GUARDIAN)), keccak256(pk));
    }

    function test_RevertWhen_KeyNotRegistered() public {
        keyMock.setReturn(abi.encode(false, uint8(0), bytes(""), false)); // live unregistered shape (160 B)
        vm.expectRevert(IUpgradeLock.GuardianKeyNotRegistered.selector);
        h.requireGuardianKey(GUARDIAN);
        // Not registered dominates even if the other fields look valid.
        keyMock.setReturn(abi.encode(false, uint8(1), pk, true));
        vm.expectRevert(IUpgradeLock.GuardianKeyNotRegistered.selector);
        h.requireGuardianKey(GUARDIAN);
    }

    function test_RevertWhen_KeyWrongAlgorithm() public {
        uint8[3] memory algs = [uint8(0), 2, 255];
        for (uint256 i; i < algs.length; ++i) {
            keyMock.setReturn(abi.encode(true, algs[i], pk, true));
            vm.expectRevert(abi.encodeWithSelector(IUpgradeLock.GuardianKeyWrongAlgorithm.selector, algs[i]));
            h.requireGuardianKey(GUARDIAN);
        }
    }

    function test_RevertWhen_KeyNotProven() public {
        keyMock.setReturn(abi.encode(true, uint8(1), pk, false));
        vm.expectRevert(IUpgradeLock.GuardianKeyNotProven.selector);
        h.requireGuardianKey(GUARDIAN);
    }

    function test_RevertWhen_KeyWrongLength() public {
        uint256[4] memory lens = [uint256(0), 2591, 2593, 3936];
        for (uint256 i; i < lens.length; ++i) {
            keyMock.setReturn(abi.encode(true, uint8(1), _bytesOf(lens[i], 0x11), true));
            vm.expectRevert(abi.encodeWithSelector(IUpgradeLock.GuardianKeyWrongLength.selector, lens[i]));
            h.requireGuardianKey(GUARDIAN);
        }
    }

    // =============================================================================================
    // TC-F07 / TC-F10 canonical shapes
    // =============================================================================================

    function test_KeyStatus_ObservedLiveShapesAccepted() public view {
        bytes memory unregistered = abi.encode(false, uint8(0), bytes(""), false);
        bytes memory registered = abi.encode(true, uint8(1), pk, true);
        assertEq(unregistered.length, 160);
        assertEq(registered.length, 2752);
        (PqcPrecompiles.Status st, PqcPrecompiles.KeyStatus memory ks) = h.decodeKeyStatus(unregistered);
        assertEq(uint8(st), OK);
        assertFalse(ks.registered);
        assertEq(ks.pubkey.length, 0);
        (st, ks) = h.decodeKeyStatus(registered);
        assertEq(uint8(st), OK);
        assertTrue(ks.registered);
        assertEq(ks.algorithmId, 1);
        assertTrue(ks.possessionProven);
        assertEq(keccak256(ks.pubkey), keccak256(pk));
    }

    function test_KeyStatus_MaximumKeyWithinBoundAccepted() public view {
        bytes memory raw = abi.encode(true, uint8(1), _bytesOfView(3936, 0x33), true);
        assertEq(raw.length, 4096);
        (PqcPrecompiles.Status st,) = h.decodeKeyStatus(raw);
        assertEq(uint8(st), OK);
    }

    function test_KeyStatus_CanonicalEncodingAboveBoundRejected() public view {
        // The decoder enforces the 4096-byte bound itself, not only the bounded call (mutation M24).
        uint256[3] memory lens = [uint256(3937), 3968, 4000];
        for (uint256 i; i < lens.length; ++i) {
            bytes memory raw = abi.encode(true, uint8(1), _bytesOfView(lens[i], 0x33), true);
            assertGt(raw.length, 4096);
            (PqcPrecompiles.Status st,) = h.decodeKeyStatus(raw);
            assertEq(uint8(st), MALFORMED);
        }
    }

    function test_DecodeVerify_RejectsWrongLengthDirectly() public view {
        // The pure decoder enforces exactly 32 bytes itself, not only the bounded call (mutation M07).
        bytes[4] memory shapes = [
            bytes.concat(abi.encode(true), hex"00"),
            bytes.concat(abi.encode(true), abi.encode(true)),
            _bytesOfView(31, 0x00),
            bytes("")
        ];
        for (uint256 i; i < shapes.length; ++i) {
            (PqcPrecompiles.Status st, bool valid) = h.decodeVerify(shapes[i]);
            assertEq(uint8(st), MALFORMED);
            assertFalse(valid);
        }
    }

    function test_KeyStatus_UnalignedKeyWithZeroPaddingAccepted() public view {
        bytes memory raw = abi.encode(true, uint8(1), _bytesOfView(3, 0xaa), true);
        (PqcPrecompiles.Status st, PqcPrecompiles.KeyStatus memory ks) = h.decodeKeyStatus(raw);
        assertEq(uint8(st), OK);
        assertEq(ks.pubkey, hex"aaabac"); // _bytesOf fills fill, fill+1, fill+2, ...
    }

    function test_KeyStatus_LegacyThreeOutputShapeRejected() public {
        // @qorechain/evm 0.14.0 ABI (ADR-15): (bool, uint8, bytes) — no possessionProven.
        bytes memory legacy = abi.encode(true, uint8(1), pk);
        _assertKeyStatusMalformed(legacy);
    }

    // =============================================================================================
    // TC-F03 / TC-F11 non-canonical matrix
    // =============================================================================================

    function test_KeyStatus_NonCanonicalMatrixRejected() public {
        bytes memory canonical = abi.encode(true, uint8(1), pk, true);

        // trailing bytes (+32, +1)
        _assertKeyStatusMalformed(bytes.concat(canonical, new bytes(32)));
        _assertKeyStatusMalformed(bytes.concat(canonical, hex"00"));
        // truncated (−32, −1)
        _assertKeyStatusMalformed(_slice(canonical, canonical.length - 32));
        _assertKeyStatusMalformed(_slice(canonical, canonical.length - 1));
        // non-canonical offset: 0xa0 with a junk word inserted at 0x80
        _assertKeyStatusMalformed(
            bytes.concat(abi.encode(uint256(1), uint256(1), uint256(0xa0), uint256(1)), bytes32(uint256(7)), _tail(pk))
        );
        // offset pointing anywhere else
        _assertKeyStatusMalformed(_withWord(canonical, 2, 0x60));
        _assertKeyStatusMalformed(_withWord(canonical, 2, 0));
        // booleans other than 0/1, algorithm > 255
        _assertKeyStatusMalformed(_withWord(canonical, 0, 2));
        _assertKeyStatusMalformed(_withWord(canonical, 3, 2));
        _assertKeyStatusMalformed(_withWord(canonical, 0, type(uint256).max));
        _assertKeyStatusMalformed(_withWord(canonical, 1, 256));
        // declared key length larger than the remaining data, or inconsistent with the size
        _assertKeyStatusMalformed(_withWord(canonical, 4, 2593));
        _assertKeyStatusMalformed(_withWord(canonical, 4, 2560));
        _assertKeyStatusMalformed(_withWord(canonical, 4, type(uint256).max));
        // lengths whose ceil32 would overflow: must be MALFORMED, never a panic (mutation M16)
        _assertKeyStatusMalformed(_withWord(canonical, 4, type(uint256).max - 1));
        _assertKeyStatusMalformed(_withWord(canonical, 4, type(uint256).max - 30));
        _assertKeyStatusMalformed(_withWord(canonical, 4, 1 << 255));
        // size below the head, and not a multiple of 32
        _assertKeyStatusMalformed(new bytes(128));
        _assertKeyStatusMalformed(new bytes(159));
        _assertKeyStatusMalformed(new bytes(161));
    }

    function test_KeyStatus_DirtyPaddingRejected() public {
        bytes memory raw = abi.encode(true, uint8(1), hex"aabbcc", true);
        raw[160 + 3] = 0x01; // first padding byte after the 3 key bytes
        _assertKeyStatusMalformed(raw);
        raw = abi.encode(true, uint8(1), hex"aabbcc", true);
        raw[raw.length - 1] = 0x01; // last padding byte
        _assertKeyStatusMalformed(raw);
    }

    // =============================================================================================
    // TC-F12 over-bound returns (return bombs)
    // =============================================================================================

    function test_RevertWhen_ReturnExceedsBound() public {
        keyMock.setReturnSize(4097);
        _assertTryKeyStatus(MALFORMED);
        keyMock.setReturnSize(65_536);
        _assertTryKeyStatus(MALFORMED);
        vm.expectRevert(abi.encodeWithSelector(IUpgradeLock.MalformedPrecompileResponse.selector, KEY_STATUS));
        h.requireGuardianKey(GUARDIAN);

        verifyMock.setReturnSize(33);
        vm.expectRevert(abi.encodeWithSelector(IUpgradeLock.MalformedPrecompileResponse.selector, VERIFY));
        h.requireValidSignature(pk, sig, message);
        verifyMock.setReturnSize(65_536);
        vm.expectRevert(abi.encodeWithSelector(IUpgradeLock.MalformedPrecompileResponse.selector, VERIFY));
        h.requireValidSignature(pk, sig, message);
    }

    function test_OverBoundReturn_NothingIsDecoded() public {
        // The caller copies at most the bound (STATICCALL out-size); nothing of an over-bound return is decoded.
        keyMock.setReturnSize(65_536);
        (PqcPrecompiles.Status st, PqcPrecompiles.KeyStatus memory ks) = h.tryKeyStatus(GUARDIAN);
        assertEq(uint8(st), MALFORMED);
        assertEq(ks.pubkey.length, 0);
    }

    // =============================================================================================
    // TC-F14 (library part): the try* functions never revert on any precompile behaviour
    // =============================================================================================

    function test_TryFunctions_NeverRevertOnAnyBehaviour() public {
        keyMock.setReturn("");
        _assertTryKeyStatus(UNAVAILABLE);
        keyMock.setRevert("boom");
        _assertTryKeyStatus(UNAVAILABLE);
        keyMock.setConsumeAllGas();
        _assertTryKeyStatus(UNAVAILABLE);
        keyMock.setReturnSize(5000);
        _assertTryKeyStatus(MALFORMED);
        keyMock.setReturn(bytes.concat(abi.encode(true, uint8(1), pk, true), new bytes(32)));
        _assertTryKeyStatus(MALFORMED);
        vm.etch(KEY_STATUS, "");
        _assertTryKeyStatus(UNAVAILABLE);

        verifyMock.setRevert("");
        (PqcPrecompiles.Status st,) = h.tryVerify(pk, sig, message);
        assertEq(uint8(st), UNAVAILABLE);
        verifyMock.setConsumeAllGas();
        (st,) = h.tryVerify(pk, sig, message);
        assertEq(uint8(st), UNAVAILABLE);
        verifyMock.setReturn(abi.encode(uint256(2)));
        (st,) = h.tryVerify(pk, sig, message);
        assertEq(uint8(st), MALFORMED);
    }

    // =============================================================================================
    // Regression QS-F05: shapes a plain abi.decode accepts must be rejected (E-17)
    // =============================================================================================

    function test_Regression_QSF05_LenientShapesRejectedThatAbiDecodeAccepts() public {
        bytes memory canonical = abi.encode(true, uint8(1), pk, true);
        bytes[3] memory lenient = [
            bytes.concat(canonical, new bytes(32)), // trailing bytes
            bytes.concat(abi.encode(uint256(1), uint256(1), uint256(0xa0), uint256(1)), bytes32(0), _tail(pk)), // offset
            _dirtyPaddingRegisteredShape() // valid-looking fields, non-zero padding
        ];
        for (uint256 i; i < lenient.length; ++i) {
            // The high-level decoder accepts it and reports registered/ML-DSA-87/proven ...
            (bool registered, uint8 alg,, bool proven) = h.plainAbiDecode(lenient[i]);
            assertTrue(registered && alg == 1 && proven, "abi.decode accepted the lenient shape");
            // ... our decoder rejects it, and the reverting path fails closed.
            _assertKeyStatusMalformed(lenient[i]);
        }
    }

    // =============================================================================================
    // Fuzz: TC-F13 round trip, completeness, mutation; FZ-03
    // =============================================================================================

    /// Any accepted input is exactly the canonical encoding of what was decoded.
    function testFuzz_DecodeKeyStatus_AcceptedImpliesCanonical(bytes memory raw) public view {
        (PqcPrecompiles.Status st, PqcPrecompiles.KeyStatus memory ks) = h.decodeKeyStatus(raw);
        if (st == PqcPrecompiles.Status.OK) {
            assertEq(abi.encode(ks.registered, ks.algorithmId, ks.pubkey, ks.possessionProven), raw);
        } else {
            assertEq(uint8(st), MALFORMED);
        }
    }

    /// Every canonical encoding within the bound is accepted with the same fields.
    function testFuzz_DecodeKeyStatus_AcceptsEveryCanonicalEncoding(
        bool registered,
        uint8 algorithmId,
        uint256 keyLength,
        uint8 fill,
        bool proven
    ) public view {
        keyLength = bound(keyLength, 0, 3936);
        bytes memory key = _bytesOfView(keyLength, fill);
        bytes memory raw = abi.encode(registered, algorithmId, key, proven);
        (PqcPrecompiles.Status st, PqcPrecompiles.KeyStatus memory ks) = h.decodeKeyStatus(raw);
        assertEq(uint8(st), OK);
        assertEq(ks.registered, registered);
        assertEq(ks.algorithmId, algorithmId);
        assertEq(ks.pubkey, key);
        assertEq(ks.possessionProven, proven);
    }

    /// A single-byte mutation of a canonical encoding is either rejected or still exactly canonical.
    function testFuzz_DecodeKeyStatus_SingleByteMutation(uint256 keyLength, uint256 index, uint8 value, uint8 fill)
        public
        view
    {
        keyLength = bound(keyLength, 0, 3936);
        bytes memory raw = abi.encode(true, uint8(1), _bytesOfView(keyLength, fill), true);
        index = bound(index, 0, raw.length - 1);
        raw[index] = bytes1(value);
        (PqcPrecompiles.Status st, PqcPrecompiles.KeyStatus memory ks) = h.decodeKeyStatus(raw);
        if (st == PqcPrecompiles.Status.OK) {
            assertEq(abi.encode(ks.registered, ks.algorithmId, ks.pubkey, ks.possessionProven), raw);
        }
    }

    /// Appending or removing any number of bytes from a canonical encoding is always rejected.
    function testFuzz_DecodeKeyStatus_LengthChangeRejected(uint256 keyLength, uint256 delta, bool grow) public view {
        keyLength = bound(keyLength, 0, 3936);
        bytes memory raw = abi.encode(true, uint8(1), _bytesOfView(keyLength, 0x5a), true);
        delta = grow ? bound(delta, 1, 256) : bound(delta, 1, raw.length);
        bytes memory changed = grow ? bytes.concat(raw, new bytes(delta)) : _slice(raw, raw.length - delta);
        (PqcPrecompiles.Status st,) = h.decodeKeyStatus(changed);
        assertEq(uint8(st), MALFORMED);
    }

    /// FZ-03 (decoder): only exactly 32 bytes holding 0/1 are accepted; only abi.encode(true) is valid.
    function testFuzz_DecodeVerify(bytes memory raw) public view {
        (PqcPrecompiles.Status st, bool valid) = h.decodeVerify(raw);
        if (st == PqcPrecompiles.Status.OK) {
            assertEq(raw.length, 32);
            assertEq(abi.encode(valid), raw);
        } else {
            assertFalse(valid);
        }
        if (valid) assertEq(raw, abi.encode(true));
    }

    /// FZ-03 (end to end through the mock): arbitrary precompile output never authorises unless it is `true`.
    function testFuzz_RequireValidSignature_ArbitraryReturn(bytes memory raw) public {
        verifyMock.setReturn(raw);
        bool canonicalTrue = keccak256(raw) == keccak256(abi.encode(true));
        if (canonicalTrue) {
            h.requireValidSignature(pk, sig, message);
        } else {
            // the exact reason follows from the shape of the return
            bytes memory expected = raw.length == 0
                ? abi.encodeWithSelector(IUpgradeLock.PrecompileUnavailable.selector, VERIFY)
                : keccak256(raw) == keccak256(abi.encode(false))
                    ? abi.encodeWithSelector(IUpgradeLock.InvalidPqcSignature.selector)
                    : abi.encodeWithSelector(IUpgradeLock.MalformedPrecompileResponse.selector, VERIFY);
            vm.expectRevert(expected);
            h.requireValidSignature(pk, sig, message);
        }
    }

    /// FZ-03 for pqcKeyStatus through the mock: accepted ⇒ canonical; empty ⇒ unavailable; over-bound ⇒ malformed.
    function testFuzz_TryKeyStatus_ArbitraryReturn(bytes memory raw) public {
        keyMock.setReturn(raw);
        (PqcPrecompiles.Status st, PqcPrecompiles.KeyStatus memory ks) = h.tryKeyStatus(GUARDIAN);
        if (raw.length == 0) {
            assertEq(uint8(st), UNAVAILABLE);
        } else if (raw.length > 4096) {
            assertEq(uint8(st), MALFORMED);
        } else if (st == PqcPrecompiles.Status.OK) {
            assertEq(abi.encode(ks.registered, ks.algorithmId, ks.pubkey, ks.possessionProven), raw);
        } else {
            assertEq(uint8(st), MALFORMED);
        }
    }

    // =============================================================================================
    // Helpers
    // =============================================================================================

    function _assertKeyStatusMalformed(bytes memory raw) internal {
        (PqcPrecompiles.Status st, PqcPrecompiles.KeyStatus memory ks) = h.decodeKeyStatus(raw);
        assertEq(uint8(st), MALFORMED, "decoder must reject");
        assertFalse(ks.registered);
        assertEq(ks.pubkey.length, 0);
        keyMock.setReturn(raw);
        _assertTryKeyStatus(MALFORMED);
        vm.expectRevert(abi.encodeWithSelector(IUpgradeLock.MalformedPrecompileResponse.selector, KEY_STATUS));
        h.requireGuardianKey(GUARDIAN);
    }

    function _assertTryKeyStatus(uint8 expected) internal view {
        (PqcPrecompiles.Status st, PqcPrecompiles.KeyStatus memory ks) = h.tryKeyStatus(GUARDIAN);
        assertEq(uint8(st), expected);
        if (expected != OK) {
            assertFalse(ks.registered);
            assertEq(ks.pubkey.length, 0);
        }
    }

    function _dirtyPaddingRegisteredShape() internal pure returns (bytes memory raw) {
        // Registered, ML-DSA-87, proven, but a 2591-byte key whose padding byte is non-zero.
        raw = abi.encode(true, uint8(1), _bytesOfPure(2591), true);
        raw[raw.length - 1] = 0xff;
    }

    /// The ABI tail (length word + padded data) of `data`.
    function _tail(bytes memory data) internal pure returns (bytes memory) {
        bytes memory full = abi.encode(data); // offset word, then the tail
        return _sliceFrom(full, 32);
    }

    function _withWord(bytes memory raw, uint256 wordIndex, uint256 value) internal pure returns (bytes memory out) {
        out = bytes.concat(raw); // copy
        assembly ("memory-safe") {
            mstore(add(add(out, 0x20), mul(wordIndex, 0x20)), value)
        }
    }

    function _slice(bytes memory raw, uint256 length) internal pure returns (bytes memory out) {
        out = new bytes(length);
        for (uint256 i; i < length; ++i) {
            out[i] = raw[i];
        }
    }

    function _sliceFrom(bytes memory raw, uint256 start) internal pure returns (bytes memory out) {
        out = new bytes(raw.length - start);
        for (uint256 i; i < out.length; ++i) {
            out[i] = raw[start + i];
        }
    }

    function _bytesOf(uint256 length, uint8 fill) internal pure returns (bytes memory out) {
        out = new bytes(length);
        for (uint256 i; i < length; ++i) {
            out[i] = bytes1(uint8((uint256(fill) + i) & 0xff));
        }
    }

    function _bytesOfView(uint256 length, uint8 fill) internal pure returns (bytes memory) {
        return _bytesOf(length, fill);
    }

    function _bytesOfPure(uint256 length) internal pure returns (bytes memory) {
        return _bytesOf(length, 0x44);
    }
}
