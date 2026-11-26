// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.28;

import {IUpgradeLock} from "../../src/interfaces/IUpgradeLock.sol";
import {IQorePQC} from "../../src/interfaces/IQorePQC.sol";
import {DemoVaultV1} from "../../src/demo/DemoVaultV1.sol";
import {LockFixture} from "../helpers/LockFixture.sol";

/// @notice FZ-01…FZ-03 at lock level (T1, oracle mocks): the real UpgradeLock behind a real proxy.
///         Every property is "success if and only if", so a passing run proves both the safe and the live side.
contract UpgradeLockFuzzTest is LockFixture {
    bytes internal honestSig;
    bytes internal honestMessage;

    function setUp() public {
        _deployFixture();
        vm.deal(alice, 10 ether);
        vm.prank(alice);
        DemoVaultV1(address(proxy)).deposit{value: 3 ether}();
        honestMessage = lock.approvalMessage(address(v2), initV2, 0, deadline);
        honestSig = _signMessage(honestMessage);
    }

    // ---------------------------------------------------------------------------------------------
    // helpers
    // ---------------------------------------------------------------------------------------------

    function _fingerprint() internal view returns (bytes32) {
        return keccak256(
            abi.encode(
                lock.nonce(),
                _implSlot(),
                _adminSlot(),
                admin.owner(),
                address(proxy).balance,
                DemoVaultV1(address(proxy)).totalDeposits(),
                DemoVaultV1(address(proxy)).balanceOf(alice),
                vm.load(address(proxy), bytes32(uint256(0))),
                vm.load(address(proxy), bytes32(uint256(1)))
            )
        );
    }

    function _submit(address impl, bytes memory data, uint256 dl, bytes memory sig) internal returns (bool ok) {
        vm.prank(relayer);
        (ok,) = address(lock).call{gas: 5_000_000}(abi.encodeCall(IUpgradeLock.executeUpgrade, (impl, data, dl, sig)));
    }

    function _assertUpgraded() internal view {
        assertEq(_implSlot(), address(v2));
        assertEq(lock.nonce(), 1);
        assertEq(admin.owner(), address(lock));
        assertEq(DemoVaultV1(address(proxy)).totalDeposits(), 3 ether);
    }

    // =============================================================================================
    // FZ-01: only the exact approved tuple upgrades (INV-01, INV-05)
    // =============================================================================================

    /// Each of the four submitted fields is independently honest or fuzzed. The oracle accepts exactly one
    /// (implementation, data, deadline, signature) tuple, so the upgrade must succeed if and only if all four equal it.
    function testFuzz_FZ01_OnlyTheExactApprovedTupleUpgrades(
        uint8 mask,
        address fuzzImpl,
        bytes calldata fuzzData,
        uint256 fuzzDeadline,
        bytes calldata fuzzSig
    ) public {
        address impl = mask & 1 != 0 ? fuzzImpl : address(v2);
        bytes memory data = initV2;
        if (mask & 2 != 0) data = fuzzData;
        uint256 dl = mask & 4 != 0 ? fuzzDeadline : deadline;
        bytes memory sig = honestSig;
        if (mask & 8 != 0) sig = fuzzSig;

        bool exact = impl == address(v2) && keccak256(data) == keccak256(initV2) && dl == deadline
            && keccak256(sig) == keccak256(honestSig);
        bytes32 before = _fingerprint();

        bool ok = _submit(impl, data, dl, sig);

        assertEq(ok, exact, "success iff the exact approved tuple");
        if (exact) {
            _assertUpgraded();
        } else {
            assertEq(_fingerprint(), before, "any rejected submission leaves every observable unchanged");
            assertEq(lock.nonce(), 0);
        }
    }

    /// A signature of any content and length, with every other field honest, never upgrades.
    function testFuzz_FZ01_ArbitrarySignatureNeverUpgrades(bytes calldata sig) public {
        bytes32 before = _fingerprint();
        bool ok = _submit(address(v2), initV2, deadline, sig);
        assertEq(ok, keccak256(sig) == keccak256(honestSig));
        if (!ok) assertEq(_fingerprint(), before);
    }

    /// A guardian approval that is otherwise perfectly valid (any implementation, any unexpired deadline) executes
    /// if and only if it was signed for the lock's current nonce. A past or future nonce never upgrades.
    function testFuzz_FZ01_ApprovalForAnotherNonceNeverUpgrades(
        uint256 signedNonce,
        uint256 signedDeadline,
        bool useV2b
    ) public {
        signedDeadline = bound(signedDeadline, block.timestamp, type(uint64).max);
        address impl = useV2b ? address(v2b) : address(v2);
        bytes memory sig = _sign(impl, initV2, signedNonce, signedDeadline);
        bytes32 before = _fingerprint();
        bool ok = _submit(impl, initV2, signedDeadline, sig);
        assertEq(ok, signedNonce == 0, "executes only at the current nonce (0)");
        if (!ok) {
            assertEq(_fingerprint(), before);
        } else {
            assertEq(lock.nonce(), 1);
        }
    }

    // =============================================================================================
    // FZ-02: any single-byte change of the message is rejected (INV-05, INV-12)
    // =============================================================================================

    /// The oracle knows only a signature over a message that differs from the honest one in exactly one byte.
    /// Submitting that signature for the honest approval must fail; the honest signature must still work.
    function testFuzz_FZ02_SingleByteMutatedMessageSignatureRejected(uint256 index, uint8 xorMask) public {
        xorMask = xorMask == 0 ? 1 : xorMask;
        bytes memory mutated = honestMessage;
        uint256 i = index % mutated.length;
        mutated[i] = bytes1(uint8(mutated[i]) ^ xorMask);
        bytes memory sigOverMutated = _signMessage(mutated);
        assertTrue(keccak256(sigOverMutated) != keccak256(honestSig), "distinct messages give distinct test signatures");

        bytes32 before = _fingerprint();
        assertFalse(_submit(address(v2), initV2, deadline, sigOverMutated));
        assertEq(_fingerprint(), before);

        assertTrue(_submit(address(v2), initV2, deadline, honestSig), "control: the honest signature is accepted");
        _assertUpgraded();
    }

    /// Exhaustive: every byte position of the 461-byte message, two different flips each. Each case runs in its own
    /// call frame (memory is released between cases); the range is split in four to stay under the test gas limit.
    function test_FZ02_EveryByteOfTheMessageIsBound_Part1() public {
        _everyByteInRange(0, 116);
    }

    function test_FZ02_EveryByteOfTheMessageIsBound_Part2() public {
        _everyByteInRange(116, 232);
    }

    function test_FZ02_EveryByteOfTheMessageIsBound_Part3() public {
        _everyByteInRange(232, 348);
    }

    function test_FZ02_EveryByteOfTheMessageIsBound_Part4() public {
        assertEq(honestMessage.length, 461, "the canonical v1 message of this fixture is 461 bytes");
        _everyByteInRange(348, 461);
    }

    function _everyByteInRange(uint256 from, uint256 to) internal {
        bytes32 before = _fingerprint();
        for (uint256 i = from; i < to; ++i) {
            assertFalse(this.submitMutated(i, 0x01), "mutated-message signature accepted (flip 0x01)");
            assertFalse(this.submitMutated(i, 0x80), "mutated-message signature accepted (flip 0x80)");
        }
        assertEq(_fingerprint(), before);
        assertTrue(_submit(address(v2), initV2, deadline, honestSig), "control: the honest signature is accepted");
        _assertUpgraded();
    }

    /// External so that every case has a fresh memory frame; not a test.
    function submitMutated(uint256 index, uint8 xorMask) external returns (bool) {
        bytes memory mutated = honestMessage;
        mutated[index] = bytes1(uint8(mutated[index]) ^ xorMask);
        return _submit(address(v2), initV2, deadline, _signMessage(mutated));
    }

    /// A signature over the message truncated or extended by arbitrary bytes is rejected.
    function testFuzz_FZ02_TruncatedOrExtendedMessageRejected(uint256 cut, bytes calldata extra, bool extend) public {
        bytes memory other;
        if (extend && extra.length != 0) {
            other = bytes.concat(honestMessage, extra);
        } else {
            other = new bytes(honestMessage.length - 1 - (cut % (honestMessage.length - 1)));
            for (uint256 i; i < other.length; ++i) {
                other[i] = honestMessage[i];
            }
        }
        bytes memory sig = _signMessage(other);
        bytes32 before = _fingerprint();
        assertFalse(_submit(address(v2), initV2, deadline, sig));
        assertEq(_fingerprint(), before);
    }

    /// A one-byte change of the registered key (or its length) is rejected by the pin, even with a valid oracle triple.
    function testFuzz_FZ02_MutatedRegisteredKeyRejectedByPin(uint256 index, uint8 xorMask, bool changeLength) public {
        xorMask = xorMask == 0 ? 1 : xorMask;
        bytes memory pk = guardianPk;
        if (changeLength) {
            bytes memory shorter = new bytes(pk.length - 1);
            for (uint256 i; i < shorter.length; ++i) {
                shorter[i] = pk[i];
            }
            pk = shorter;
        } else {
            pk[index % pk.length] = bytes1(uint8(pk[index % pk.length]) ^ xorMask);
        }
        keyMock.setReturn(_canonicalKey(pk));
        // even if the verifier would accept this key's signature, the pin must stop it first
        verifyMock.accept(abi.encodeCall(IQorePQC.pqcVerify, (pk, honestSig, honestMessage)));
        bytes32 before = _fingerprint();
        assertFalse(_submit(address(v2), initV2, deadline, honestSig));
        assertEq(_fingerprint(), before);
    }

    // =============================================================================================
    // FZ-03: malformed precompile returns never succeed (INV-07, INV-08)
    // =============================================================================================

    /// `pqcVerify` returning arbitrary bytes: success iff the bytes are exactly the canonical word for `true`.
    function testFuzz_FZ03_ArbitraryVerifyReturnSucceedsOnlyForCanonicalTrue(bytes calldata raw) public {
        verifyMock.setReturn(raw);
        bool canonicalTrue = keccak256(raw) == keccak256(abi.encode(true));
        bytes32 before = _fingerprint();
        bool ok = _submit(address(v2), initV2, deadline, honestSig);
        assertEq(ok, canonicalTrue);
        if (!ok) assertEq(_fingerprint(), before);
    }

    /// A single 32-byte word: only the value 1 is `true`; every other word (including a dirty bool) fails.
    function testFuzz_FZ03_VerifyWordOnlyOneIsTrue(uint256 word) public {
        verifyMock.setReturn(abi.encode(word));
        bytes32 before = _fingerprint();
        bool ok = _submit(address(v2), initV2, deadline, honestSig);
        assertEq(ok, word == 1);
        if (!ok) assertEq(_fingerprint(), before);
    }

    /// A canonical `true` with trailing or leading junk, or the wrong size, never succeeds.
    function testFuzz_FZ03_VerifyTrueWithJunkRejected(bytes calldata junk, bool leading) public {
        vm.assume(junk.length != 0);
        verifyMock.setReturn(leading ? bytes.concat(junk, abi.encode(true)) : bytes.concat(abi.encode(true), junk));
        bytes32 before = _fingerprint();
        assertFalse(_submit(address(v2), initV2, deadline, honestSig));
        assertEq(_fingerprint(), before);
    }

    /// An oversized zero return (a return bomb) on `pqcVerify` never succeeds and never exhausts the lock.
    function testFuzz_FZ03_VerifyReturnBombRejected(uint256 size) public {
        size = bound(size, 0, 200_000);
        verifyMock.setReturnSize(size);
        bytes32 before = _fingerprint();
        assertFalse(_submit(address(v2), initV2, deadline, honestSig));
        assertEq(_fingerprint(), before);
    }

    /// `pqcKeyStatus` returning arbitrary bytes: success iff they are exactly the canonical encoding of the pinned key.
    function testFuzz_FZ03_ArbitraryKeyStatusReturnSucceedsOnlyForCanonicalPinnedKey(bytes calldata raw) public {
        keyMock.setReturn(raw);
        bool canonical = keccak256(raw) == keccak256(_canonicalKey(guardianPk));
        bytes32 before = _fingerprint();
        bool ok = _submit(address(v2), initV2, deadline, honestSig);
        assertEq(ok, canonical);
        if (!ok) assertEq(_fingerprint(), before);
    }

    /// Canonically encoded key status with fuzzed fields: success iff registered, algorithm 1, proven and the exact
    /// pinned key. Every other combination is rejected.
    function testFuzz_FZ03_KeyStatusFlagsAndKeyMustAllMatch(
        bool registered,
        uint8 algorithmId,
        bool proven,
        uint8 keyChoice,
        bytes calldata otherKey
    ) public {
        bytes memory pk;
        if (keyChoice % 3 == 0) pk = guardianPk;
        else if (keyChoice % 3 == 1) pk = otherKey;
        keyMock.setReturn(abi.encode(registered, algorithmId, pk, proven));
        bool expected = registered && algorithmId == 1 && proven && keccak256(pk) == keccak256(guardianPk);
        bytes32 before = _fingerprint();
        bool ok = _submit(address(v2), initV2, deadline, honestSig);
        assertEq(ok, expected);
        if (!ok) assertEq(_fingerprint(), before);
    }

    /// Both precompiles faulty at once (any of 6 behaviours each): the only success is the all-canonical case.
    function testFuzz_FZ03_EveryFaultCombinationFailsClosed(uint8 verifyFault, uint8 keyFault) public {
        verifyFault = verifyFault % 6;
        keyFault = keyFault % 6;
        if (verifyFault == 1) verifyMock.setReturn("");
        if (verifyFault == 2) verifyMock.setRevert("boom");
        if (verifyFault == 3) verifyMock.setConsumeAllGas();
        if (verifyFault == 4) verifyMock.setReturn(abi.encode(false));
        if (verifyFault == 5) verifyMock.setReturnSize(5000);
        if (keyFault == 1) keyMock.setReturn("");
        if (keyFault == 2) keyMock.setRevert("boom");
        if (keyFault == 3) keyMock.setConsumeAllGas();
        if (keyFault == 4) keyMock.setReturn(abi.encode(true, uint8(2), guardianPk, true));
        if (keyFault == 5) keyMock.setReturnSize(5000);
        bytes32 before = _fingerprint();
        bool ok = _submit(address(v2), initV2, deadline, honestSig);
        assertEq(ok, verifyFault == 0 && keyFault == 0);
        if (!ok) assertEq(_fingerprint(), before);
    }
}
