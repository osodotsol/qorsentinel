// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {ApprovalMessage} from "../../src/libraries/ApprovalMessage.sol";

/// @notice H3 tests for ApprovalMessage (T1): golden vectors from the independent TypeScript builder (FX-1,
///         TC-E01, TC-E03), a hand-written literal, the header/prefix (TC-E02), canonical form, injectivity via
///         parse-back, field sensitivity, boundary values (TC-B05/B06) and domain separation (INV-12, T-20).
contract ApprovalMessageTest is Test {
    string internal constant FIXED = "test/vectors/approval-v1.json";
    string internal constant RANDOM = "test/vectors/approval-v1-random.json";

    // Reserved QoreChain PQ domains (from @qorechain/qoresign 0.2.0 RESERVED_PQ_DOMAINS, SOURCES E-19).
    string[5] internal OTHER_DOMAINS = [
        "qorechain-pqc-hybrid-v2",
        "qorechain-pqc-pop-v1|",
        "qorechain:pqc:recovery:v1",
        "qorechain-svm-auth-v2",
        "qorechain-siwq-v1|"
    ];

    // =============================================================================================
    // Golden vectors (TC-E01, TC-E03)
    // =============================================================================================

    function test_GoldenVectors_Fixed() public view {
        uint256 n = _checkVectorFile(FIXED);
        assertEq(n, 7);
    }

    function test_GoldenVectors_Random200() public view {
        uint256 n = _checkVectorFile(RANDOM);
        assertEq(n, 200);
    }

    function test_GoldenVector_HandWrittenLiteral() public view {
        string memory json = vm.readFile(FIXED);
        ApprovalMessage.Upgrade memory a = _vectorAt(json, 0);
        bytes memory expected = bytes(
            "QorSentinel UpgradeLock v1\naction: upgrade\nevm-chain-id: 9800\n"
            "lock: 0x1111111111111111111111111111111111111111\n" "proxy: 0x2222222222222222222222222222222222222222\n"
            "implementation: 0x3333333333333333333333333333333333333333\n" "implementation-codehash: "
        );
        expected = bytes.concat(expected, bytes(vm.toLowercase(vm.toString(a.implementationCodehash))));
        expected = bytes.concat(
            expected,
            "\ncalldata-keccak256: 0xc5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470\n"
            "nonce: 0\ndeadline: 1795700000"
        );
        assertEq(ApprovalMessage.upgradeData(a), expected);
        assertEq(ApprovalMessage.upgradeMessage(a), bytes.concat("qorechain-msg-v1|qorechain-diana|", expected));
        // keccak("") really is the empty-calldata hash bound in this vector
        assertEq(a.calldataHash, keccak256(""));
    }

    // =============================================================================================
    // Prefix, header, domain separation (TC-E02, T-20)
    // =============================================================================================

    function test_PrefixAndHeader() public pure {
        bytes memory m = ApprovalMessage.upgradeMessage(_sample());
        bytes memory expectedStart =
            bytes("qorechain-msg-v1|qorechain-diana|QorSentinel UpgradeLock v1\naction: upgrade\nevm-chain-id: ");
        assertTrue(_startsWith(m, expectedStart));
        assertEq(ApprovalMessage.QORESIGN_PREFIX, bytes("qorechain-msg-v1|qorechain-diana|"));
        assertEq(ApprovalMessage.UPGRADE_HEADER, bytes("QorSentinel UpgradeLock v1\naction: upgrade\n"));
    }

    function test_MessageIsExactlyPrefixPlusData() public pure {
        ApprovalMessage.Upgrade memory a = _sample();
        assertEq(
            ApprovalMessage.upgradeMessage(a),
            bytes.concat(ApprovalMessage.QORESIGN_PREFIX, ApprovalMessage.upgradeData(a))
        );
    }

    function test_DomainSeparation_NoOtherReservedDomain() public view {
        ApprovalMessage.Upgrade memory a = _sample();
        bytes memory data = ApprovalMessage.upgradeData(a);
        bytes memory message = ApprovalMessage.upgradeMessage(a);
        for (uint256 i; i < OTHER_DOMAINS.length; ++i) {
            assertFalse(_startsWith(message, bytes(OTHER_DOMAINS[i])), "message starts with another domain");
            assertFalse(_startsWith(data, bytes(OTHER_DOMAINS[i])), "data starts with a reserved domain");
        }
        assertFalse(_startsWith(data, bytes("qorechain-msg-v1|")), "data must not carry its own envelope");
        // The signed bytes are never the raw abi-encoded fields (workshop style, rejected by ADR-05).
        assertTrue(keccak256(message) != keccak256(abi.encodePacked(a.lock, a.proxy, a.implementation, a.nonce)));
    }

    // =============================================================================================
    // Boundaries (TC-B05, TC-B06) and size limits
    // =============================================================================================

    function test_Boundaries_ZeroAndMaxValues() public pure {
        ApprovalMessage.Upgrade memory z;
        bytes memory dz = ApprovalMessage.upgradeData(z);
        _assertParsesTo(dz, z);
        assertTrue(_contains(dz, bytes("\nnonce: 0\ndeadline: 0")));
        assertTrue(_contains(dz, bytes("lock: 0x0000000000000000000000000000000000000000\n")));

        ApprovalMessage.Upgrade memory m = ApprovalMessage.Upgrade({
            evmChainId: type(uint256).max,
            lock: address(type(uint160).max),
            proxy: address(type(uint160).max),
            implementation: address(type(uint160).max),
            implementationCodehash: bytes32(type(uint256).max),
            calldataHash: bytes32(type(uint256).max),
            nonce: type(uint256).max,
            deadline: type(uint256).max
        });
        bytes memory dm = ApprovalMessage.upgradeData(m);
        _assertParsesTo(dm, m);
        assertTrue(
            _contains(
                dm, bytes("deadline: 115792089237316195423570985008687907853269984665640564039457584007913129639935")
            )
        );
        // QoreX signArbitrary accepts 1..4096 bytes of data (S-02); the maximum possible length is far below.
        assertLe(dm.length, 4096);
        assertGe(dz.length, 1);
    }

    function test_Boundaries_EmptyAndNonEmptyCalldataHashesDiffer() public pure {
        ApprovalMessage.Upgrade memory a = _sample();
        a.calldataHash = keccak256("");
        ApprovalMessage.Upgrade memory b = _sample();
        b.calldataHash = keccak256(abi.encodeWithSignature("initializeV2(uint256)", 42));
        assertTrue(keccak256(ApprovalMessage.upgradeMessage(a)) != keccak256(ApprovalMessage.upgradeMessage(b)));
    }

    function test_Boundaries_DecimalWidths() public pure {
        uint256[8] memory values = [uint256(0), 1, 9, 10, 99, 100, 1e18, type(uint64).max];
        for (uint256 i; i < values.length; ++i) {
            ApprovalMessage.Upgrade memory a = _sample();
            a.nonce = values[i];
            a.deadline = values[i];
            _assertParsesTo(ApprovalMessage.upgradeData(a), a);
        }
    }

    // =============================================================================================
    // Every bound field changes the bytes (INV-05)
    // =============================================================================================

    function test_EveryBoundFieldChangesTheMessage() public pure {
        ApprovalMessage.Upgrade memory a = _sample();
        bytes32 ref = keccak256(ApprovalMessage.upgradeMessage(a));
        for (uint256 f; f < 8; ++f) {
            ApprovalMessage.Upgrade memory b = _sample();
            if (f == 0) b.evmChainId += 1;
            if (f == 1) b.lock = address(uint160(b.lock) ^ 1);
            if (f == 2) b.proxy = address(uint160(b.proxy) ^ 1);
            if (f == 3) b.implementation = address(uint160(b.implementation) ^ 1);
            if (f == 4) b.implementationCodehash = b.implementationCodehash ^ bytes32(uint256(1));
            if (f == 5) b.calldataHash = b.calldataHash ^ bytes32(uint256(1));
            if (f == 6) b.nonce += 1;
            if (f == 7) b.deadline += 1;
            assertTrue(keccak256(ApprovalMessage.upgradeMessage(b)) != ref, "field not bound");
        }
        // Positional: swapping lock and proxy changes the bytes.
        ApprovalMessage.Upgrade memory s = _sample();
        (s.lock, s.proxy) = (s.proxy, s.lock);
        assertTrue(keccak256(ApprovalMessage.upgradeMessage(s)) != ref);
    }

    // =============================================================================================
    // Fuzz: parse-back round trip (injectivity), canonical form, pairwise distinctness
    // =============================================================================================

    function testFuzz_ParseBackRoundTrip(ApprovalMessage.Upgrade memory a) public pure {
        bytes memory d = ApprovalMessage.upgradeData(a);
        _assertParsesTo(d, a);
        _assertCanonicalForm(d);
    }

    function testFuzz_DistinctApprovalsGiveDistinctMessages(
        ApprovalMessage.Upgrade memory a,
        ApprovalMessage.Upgrade memory b
    ) public pure {
        bool same = a.evmChainId == b.evmChainId && a.lock == b.lock && a.proxy == b.proxy
            && a.implementation == b.implementation && a.implementationCodehash == b.implementationCodehash
            && a.calldataHash == b.calldataHash && a.nonce == b.nonce && a.deadline == b.deadline;
        bool equalBytes = keccak256(ApprovalMessage.upgradeMessage(a)) == keccak256(ApprovalMessage.upgradeMessage(b));
        assertEq(equalBytes, same);
    }

    function testFuzz_SingleFieldChange(ApprovalMessage.Upgrade memory a, uint8 field, uint256 delta) public pure {
        vm.assume(delta != 0);
        ApprovalMessage.Upgrade memory b = _copy(a);
        field = uint8(bound(field, 0, 7));
        if (field == 0) b.evmChainId = a.evmChainId ^ delta;
        if (field == 1) b.lock = address(uint160(a.lock) ^ uint160(delta | 1));
        if (field == 2) b.proxy = address(uint160(a.proxy) ^ uint160(delta | 1));
        if (field == 3) b.implementation = address(uint160(a.implementation) ^ uint160(delta | 1));
        if (field == 4) b.implementationCodehash = a.implementationCodehash ^ bytes32(delta);
        if (field == 5) b.calldataHash = a.calldataHash ^ bytes32(delta);
        if (field == 6) b.nonce = a.nonce ^ delta;
        if (field == 7) b.deadline = a.deadline ^ delta;
        assertTrue(keccak256(ApprovalMessage.upgradeMessage(a)) != keccak256(ApprovalMessage.upgradeMessage(b)));
    }

    // =============================================================================================
    // Gas (NFR-05 budget: the message build was estimated at 20–40k)
    // =============================================================================================

    function test_Gas_UpgradeMessage() public {
        ApprovalMessage.Upgrade memory a = _sample();
        uint256 g = gasleft();
        bytes memory m = ApprovalMessage.upgradeMessage(a);
        uint256 used = g - gasleft();
        emit log_named_uint("upgradeMessage gas (typical)", used);
        emit log_named_uint("message length", m.length);
        // Measured at H3: 74,389 gas for a 461-byte message (OZ Strings hex loops dominate). The earlier estimate
        // (20–40k, ADR-05) was low; NFR-05 (≤ 600k for executeUpgrade) still holds by projection. Regression ceiling:
        assertLt(used, 80_000);
    }

    // =============================================================================================
    // Helpers
    // =============================================================================================

    function _checkVectorFile(string memory path) internal view returns (uint256 count) {
        string memory json = vm.readFile(path);
        assertEq(vm.parseJsonString(json, ".prefix"), "qorechain-msg-v1|qorechain-diana|");
        while (vm.keyExistsJson(json, string.concat(".vectors[", vm.toString(count), "]"))) {
            string memory p = string.concat(".vectors[", vm.toString(count), "]");
            ApprovalMessage.Upgrade memory a = _vectorAt(json, count);
            bytes memory data = ApprovalMessage.upgradeData(a);
            bytes memory message = ApprovalMessage.upgradeMessage(a);
            assertEq(
                data,
                vm.parseJsonBytes(json, string.concat(p, ".dataHex")),
                vm.parseJsonString(json, string.concat(p, ".name"))
            );
            assertEq(message, vm.parseJsonBytes(json, string.concat(p, ".messageHex")));
            assertEq(keccak256(message), vm.parseJsonBytes32(json, string.concat(p, ".messageKeccak256")));
            ++count;
        }
    }

    function _vectorAt(string memory json, uint256 i) internal pure returns (ApprovalMessage.Upgrade memory a) {
        string memory p = string.concat(".vectors[", vm.toString(i), "]");
        a.evmChainId = vm.parseUint(vm.parseJsonString(json, string.concat(p, ".evmChainId")));
        a.lock = vm.parseJsonAddress(json, string.concat(p, ".lock"));
        a.proxy = vm.parseJsonAddress(json, string.concat(p, ".proxy"));
        a.implementation = vm.parseJsonAddress(json, string.concat(p, ".implementation"));
        a.implementationCodehash = vm.parseJsonBytes32(json, string.concat(p, ".implementationCodehash"));
        a.calldataHash = vm.parseJsonBytes32(json, string.concat(p, ".calldataHash"));
        a.nonce = vm.parseUint(vm.parseJsonString(json, string.concat(p, ".nonce")));
        a.deadline = vm.parseUint(vm.parseJsonString(json, string.concat(p, ".deadline")));
    }

    function _sample() internal pure returns (ApprovalMessage.Upgrade memory) {
        return ApprovalMessage.Upgrade({
            evmChainId: 9800,
            lock: address(0x1111111111111111111111111111111111111111),
            proxy: address(0x2222222222222222222222222222222222222222),
            implementation: address(0x3333333333333333333333333333333333333333),
            implementationCodehash: keccak256("runtime"),
            calldataHash: keccak256(""),
            nonce: 7,
            deadline: 1795700000
        });
    }

    function _copy(ApprovalMessage.Upgrade memory a) internal pure returns (ApprovalMessage.Upgrade memory) {
        return ApprovalMessage.Upgrade(
            a.evmChainId,
            a.lock,
            a.proxy,
            a.implementation,
            a.implementationCodehash,
            a.calldataHash,
            a.nonce,
            a.deadline
        );
    }

    // --- independent parser (proves the text determines every field, and the canonical form) ---

    function _assertParsesTo(bytes memory d, ApprovalMessage.Upgrade memory a) internal pure {
        bytes[10] memory lines = _splitLines(d);
        assertEq(lines[0], bytes("QorSentinel UpgradeLock v1"));
        assertEq(lines[1], bytes("action: upgrade"));
        assertEq(_parseDec(_value(lines[2], "evm-chain-id")), a.evmChainId);
        assertEq(address(uint160(_parseHex(_value(lines[3], "lock"), 20))), a.lock);
        assertEq(address(uint160(_parseHex(_value(lines[4], "proxy"), 20))), a.proxy);
        assertEq(address(uint160(_parseHex(_value(lines[5], "implementation"), 20))), a.implementation);
        assertEq(bytes32(_parseHex(_value(lines[6], "implementation-codehash"), 32)), a.implementationCodehash);
        assertEq(bytes32(_parseHex(_value(lines[7], "calldata-keccak256"), 32)), a.calldataHash);
        assertEq(_parseDec(_value(lines[8], "nonce")), a.nonce);
        assertEq(_parseDec(_value(lines[9], "deadline")), a.deadline);
    }

    function _assertCanonicalForm(bytes memory d) internal pure {
        assertTrue(d.length > 0 && d[d.length - 1] != 0x0a, "no trailing LF");
        for (uint256 i; i < d.length; ++i) {
            bytes1 c = d[i];
            assertTrue(c == 0x0a || (c >= 0x20 && c <= 0x7e), "printable ASCII + LF only");
            if (c == 0x20) assertTrue(i > 0 && d[i - 1] != 0x20, "no double spaces");
        }
    }

    function _splitLines(bytes memory d) internal pure returns (bytes[10] memory lines) {
        uint256 start;
        uint256 n;
        for (uint256 i; i <= d.length; ++i) {
            if (i == d.length || d[i] == 0x0a) {
                require(n < 10, "more than 10 lines");
                lines[n++] = _slice(d, start, i);
                start = i + 1;
            }
        }
        require(n == 10, "exactly 10 lines");
    }

    function _value(bytes memory line, string memory label) internal pure returns (bytes memory) {
        bytes memory prefix = bytes.concat(bytes(label), ": ");
        require(_startsWith(line, prefix), "label");
        return _slice(line, prefix.length, line.length);
    }

    function _parseDec(bytes memory s) internal pure returns (uint256 v) {
        require(s.length > 0 && (s.length == 1 || s[0] != "0"), "canonical decimal");
        for (uint256 i; i < s.length; ++i) {
            uint8 c = uint8(s[i]);
            require(c >= 0x30 && c <= 0x39, "digit");
            v = v * 10 + (c - 0x30);
        }
    }

    function _parseHex(bytes memory s, uint256 nBytes) internal pure returns (uint256 v) {
        require(s.length == 2 + 2 * nBytes && s[0] == "0" && s[1] == "x", "fixed-width 0x hex");
        for (uint256 i = 2; i < s.length; ++i) {
            uint8 c = uint8(s[i]);
            uint8 nib;
            if (c >= 0x30 && c <= 0x39) nib = c - 0x30;
            else if (c >= 0x61 && c <= 0x66) nib = c - 0x61 + 10;
            else revert("lowercase hex digit");
            v = (v << 4) | nib;
        }
    }

    function _slice(bytes memory d, uint256 from, uint256 to) internal pure returns (bytes memory out) {
        out = new bytes(to - from);
        for (uint256 i; i < out.length; ++i) {
            out[i] = d[from + i];
        }
    }

    function _startsWith(bytes memory s, bytes memory p) internal pure returns (bool) {
        if (s.length < p.length) return false;
        for (uint256 i; i < p.length; ++i) {
            if (s[i] != p[i]) return false;
        }
        return true;
    }

    function _contains(bytes memory s, bytes memory p) internal pure returns (bool) {
        if (p.length > s.length) return false;
        for (uint256 i; i + p.length <= s.length; ++i) {
            bool ok = true;
            for (uint256 j; j < p.length; ++j) {
                if (s[i + j] != p[j]) {
                    ok = false;
                    break;
                }
            }
            if (ok) return true;
        }
        return false;
    }
}
