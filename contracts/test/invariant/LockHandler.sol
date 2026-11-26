// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.28;

import {CommonBase} from "forge-std/Base.sol";
import {StdCheats} from "forge-std/StdCheats.sol";
import {StdUtils} from "forge-std/StdUtils.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ProxyAdmin} from "@openzeppelin/contracts/proxy/transparent/ProxyAdmin.sol";
import {ITransparentUpgradeableProxy} from "@openzeppelin/contracts/proxy/transparent/TransparentUpgradeableProxy.sol";
import {UpgradeLock} from "../../src/UpgradeLock.sol";
import {IUpgradeLock} from "../../src/interfaces/IUpgradeLock.sol";
import {IQorePQC} from "../../src/interfaces/IQorePQC.sol";
import {DemoVaultV1} from "../../src/demo/DemoVaultV1.sol";
import {DemoVaultV2} from "../../src/demo/DemoVaultV2.sol";
import {MockPqcPrecompile} from "../mocks/MockPqcPrecompile.sol";
import {LockTestReentrantInit, LockTestRelayer} from "../mocks/LockTestImplementations.sol";

/// @notice Stateful handler for IV-01…IV-04 (T1). It plays the guardian (signing exact approvals through the oracle
///         mock) and every adversary of THREAT_MODEL §6: the former classical admin, strangers, relayers, replays,
///         mutated approvals, future-nonce and expired approvals, forged signatures, precompile faults, a
///         re-entering initialiser and value sends. Users also deposit to and withdraw from the vault, so state
///         preservation across upgrades and rollbacks is checked with real funds.
/// @dev The ghost model is deliberately independent of the lock: it predicts, from the approval it signed and from
///      the vault's initialiser semantics, whether an upgrade must succeed. Any disagreement sets `modelMismatch`.
///      Handler functions never revert; a failed expectation is recorded in a flag that the invariants assert.
contract LockHandler is CommonBase, StdCheats, StdUtils {
    struct Env {
        UpgradeLock lock;
        ProxyAdmin admin;
        address proxy;
        address v1;
        address v2;
        address v2b;
        address mal;
        address reentrantImpl;
        address relayerContract;
        MockPqcPrecompile verifyMock;
        MockPqcPrecompile keyMock;
        bytes guardianPk;
        address deployer;
        address guardian;
        address relayerEoa;
        address attacker;
        address[3] users;
    }

    struct Plan {
        address impl;
        bytes data;
        bool expectOk;
        bool reenter;
        bool initCall;
        uint256 capVal;
        // filled in by upgradeApproved
        uint256 nonceBefore;
        uint256 deadline;
        bytes sig;
        address implBefore;
        bool viaContract;
    }

    struct Used {
        address impl;
        bytes data;
        uint256 deadline;
        bytes sig;
    }

    // ---- counters (indices) --------------------------------------------------------------------
    uint256 internal constant UPGRADE_OK = 0;
    uint256 internal constant ROLLBACK_OK = 1;
    uint256 internal constant UPGRADE_BOUNDARY_OK = 2;
    uint256 internal constant UPGRADE_VIA_CONTRACT_OK = 3;
    uint256 internal constant INIT_REVERT_ATOMIC = 4;
    uint256 internal constant REENTRANT_BLOCKED = 5;
    uint256 internal constant V2_INIT_APPLIED = 6;
    uint256 internal constant UPGRADE_AFTER_ROLLBACK = 7;
    uint256 internal constant ATTACK_ADMIN = 8;
    uint256 internal constant ATTACK_PROXY = 9;
    uint256 internal constant ATTACK_FORGED = 10;
    uint256 internal constant ATTACK_REPLAY = 11;
    uint256 internal constant ATTACK_MUTATED = 12;
    uint256 internal constant ATTACK_FUTURE_NONCE = 13;
    uint256 internal constant ATTACK_EXPIRED = 14;
    uint256 internal constant ATTACK_FAULT = 15;
    uint256 internal constant ATTACK_VALUE = 16;
    uint256 internal constant DEPOSIT_OK = 17;
    uint256 internal constant DEPOSIT_BLOCKED = 18;
    uint256 internal constant WITHDRAW_OK = 19;
    uint256 internal constant WITHDRAW_REJECTED = 20;
    uint256 internal constant WARPS = 21;
    uint256 internal constant REPLAY_UNEXPIRED = 22;
    uint256 internal constant GENERAL_COUNTERS = 23;
    uint256 public constant FAULT_TYPES = 17;
    uint256 internal constant FAULT_ROTATED_KEY_SIGNS = 16;
    uint256 internal constant GAS = 5_000_000;

    UpgradeLock public immutable lock;
    ProxyAdmin public immutable admin;
    address public immutable proxy;
    address public immutable v1;
    address public immutable v2;
    address public immutable v2b;
    address public immutable mal;
    address public immutable reentrantImpl;
    address public immutable relayerContract;
    MockPqcPrecompile public immutable verifyMock;
    MockPqcPrecompile public immutable keyMock;
    address public immutable deployer;
    address public immutable guardian;
    address public immutable relayerEoa;
    address public immutable attacker;
    bytes internal guardianPk;
    address[3] internal users;

    // ---- ghost state -------------------------------------------------------------------------
    address public lastImpl;
    uint256 public successfulUpgrades;
    uint256 public prevNonce;
    bool public nonceRegressed;
    bool public nonceJumped;
    bool public attackSucceeded;
    bool public modelMismatch;
    bool public v2Initialised;
    bool public rolledBack;
    uint256 public cap;
    uint256 public ghostTotal;
    mapping(address account => uint256 balance) public ghostBal;

    uint256[] internal counts;
    Used[] internal used;

    constructor(Env memory e) {
        lock = e.lock;
        admin = e.admin;
        proxy = e.proxy;
        v1 = e.v1;
        v2 = e.v2;
        v2b = e.v2b;
        mal = e.mal;
        reentrantImpl = e.reentrantImpl;
        relayerContract = e.relayerContract;
        verifyMock = e.verifyMock;
        keyMock = e.keyMock;
        guardianPk = e.guardianPk;
        deployer = e.deployer;
        guardian = e.guardian;
        relayerEoa = e.relayerEoa;
        attacker = e.attacker;
        users = e.users;
        lastImpl = e.v1;
        for (uint256 i; i < GENERAL_COUNTERS + FAULT_TYPES; ++i) {
            counts.push(0);
        }
        for (uint256 i; i < 3; ++i) {
            vm.deal(e.users[i], 1_000_000 ether);
        }
        // every possible caller is funded, so value-bearing attacks fail for the right reason, not for lack of funds
        vm.deal(e.attacker, 1_000_000 ether);
        vm.deal(e.deployer, 1_000_000 ether);
        vm.deal(e.guardian, 1_000_000 ether);
        vm.deal(e.relayerEoa, 1_000_000 ether);
    }

    // =============================================================================================
    // Views for the invariants and the statistics
    // =============================================================================================

    function stats() external view returns (uint256[] memory) {
        return counts;
    }

    function usedLength() external view returns (uint256) {
        return used.length;
    }

    function names() external pure returns (string[] memory n) {
        n = new string[](GENERAL_COUNTERS);
        n[UPGRADE_OK] = "upgrade approved: executed";
        n[ROLLBACK_OK] = "upgrade approved: rollback to V1";
        n[UPGRADE_BOUNDARY_OK] = "upgrade approved: deadline == now accepted";
        n[UPGRADE_VIA_CONTRACT_OK] = "upgrade approved: submitted by a contract";
        n[INIT_REVERT_ATOMIC] = "approved but initialiser reverted: nothing changed";
        n[REENTRANT_BLOCKED] = "re-entering initialiser blocked";
        n[V2_INIT_APPLIED] = "initializeV2 applied by an approval";
        n[UPGRADE_AFTER_ROLLBACK] = "upgrade to V2 after a rollback";
        n[ATTACK_ADMIN] = "attack: former admin / strangers on ProxyAdmin";
        n[ATTACK_PROXY] = "attack: direct proxy / implementation calls";
        n[ATTACK_FORGED] = "attack: forged or wrong-length signature";
        n[ATTACK_REPLAY] = "attack: replay of an executed approval";
        n[ATTACK_MUTATED] = "attack: signed approval with a mutated field";
        n[ATTACK_FUTURE_NONCE] = "attack: approval for a future nonce";
        n[ATTACK_EXPIRED] = "attack: expired approval";
        n[ATTACK_FAULT] = "attack: precompile fault or wrong key";
        n[ATTACK_VALUE] = "attack: value sent to the lock";
        n[DEPOSIT_OK] = "vault: deposit accepted";
        n[DEPOSIT_BLOCKED] = "vault: deposit refused (V2 gate or cap)";
        n[WITHDRAW_OK] = "vault: withdrawal paid";
        n[WITHDRAW_REJECTED] = "vault: over-withdrawal refused";
        n[WARPS] = "time advanced";
        n[REPLAY_UNEXPIRED] = "replay with an unexpired deadline (nonce is the only defence)";
    }

    function distinctFaultTypesHit() external view returns (uint256 n) {
        for (uint256 i; i < FAULT_TYPES; ++i) {
            if (counts[GENERAL_COUNTERS + i] != 0) ++n;
        }
    }

    // =============================================================================================
    // Guardian-approved upgrades (the model predicts the outcome)
    // =============================================================================================

    /// @param seed selects the target (V1 rollback, V2 with or without the bound initialiser, a second V2, a
    ///        re-entering initialiser) and the initialiser cap.
    /// @param who selects the submitter (strangers, relayers, the former admin, a contract).
    /// @param dlSeed selects the deadline (a quarter of the time exactly `block.timestamp`).
    function upgradeApproved(uint256 seed, uint256 who, uint256 dlSeed) external {
        Plan memory p = _plan(seed);
        p.nonceBefore = lock.nonce();
        p.deadline = block.timestamp + (dlSeed % 4 == 0 ? 0 : (dlSeed >> 2) % (2 hours + 1));
        if (p.reenter) p.data = _reentrantData(p.nonceBefore + 1, p.deadline);
        p.sig = _sign(p.impl, p.data, p.nonceBefore, p.deadline);
        p.implBefore = lastImpl;
        p.viaContract = _submitter(who) == relayerContract;
        _settleUpgrade(p, _submit(who, p.impl, p.data, p.deadline, p.sig));
        _post();
    }

    /// @dev Initialiser that re-enters the lock with a second, fully valid approval (back to V1 at the next nonce).
    function _reentrantData(uint256 innerNonce, uint256 dl) internal returns (bytes memory) {
        bytes memory innerSig = _sign(v1, "", innerNonce, dl);
        return abi.encodeCall(LockTestReentrantInit.initializeReenter, (address(lock), v1, "", dl, innerSig));
    }

    function _plan(uint256 seed) internal view returns (Plan memory p) {
        uint256 choice = seed % 6;
        uint256 capVal = ((seed >> 8) % 200 + 1) * 1 ether;
        if (choice == 0) {
            p.impl = v1;
            p.expectOk = true;
        } else if (choice == 1 || choice == 4) {
            p.impl = choice == 1 ? v2 : v2b;
            p.data = abi.encodeCall(DemoVaultV2.initializeV2, (capVal));
            p.initCall = true;
            p.expectOk = !v2Initialised; // reinitializer(2): a second initialisation reverts the whole upgrade
            p.capVal = capVal;
        } else if (choice == 2) {
            p.impl = v2;
            p.expectOk = true;
        } else if (choice == 3) {
            p.impl = v2b;
            p.expectOk = true;
        } else {
            p.impl = reentrantImpl;
            p.reenter = true; // expectOk stays false: nonReentrant must stop the inner call, undoing everything
        }
    }

    function _settleUpgrade(Plan memory p, bool ok) internal {
        if (ok) {
            if (!p.expectOk) modelMismatch = true;
            lastImpl = p.impl;
            ++successfulUpgrades;
            ++counts[UPGRADE_OK];
            used.push(Used({impl: p.impl, data: p.data, deadline: p.deadline, sig: p.sig}));
            if (p.initCall) {
                v2Initialised = true;
                cap = p.capVal;
                ++counts[V2_INIT_APPLIED];
            }
            if (p.impl == v1 && p.implBefore != v1) {
                rolledBack = true;
                ++counts[ROLLBACK_OK];
            } else if (p.impl != v1 && rolledBack) {
                ++counts[UPGRADE_AFTER_ROLLBACK];
            }
            if (p.deadline == block.timestamp) ++counts[UPGRADE_BOUNDARY_OK];
            if (p.viaContract) ++counts[UPGRADE_VIA_CONTRACT_OK];
        } else {
            if (p.expectOk) modelMismatch = true;
            else if (p.reenter) ++counts[REENTRANT_BLOCKED];
            else ++counts[INIT_REVERT_ATOMIC];
            // atomicity (INV-11): a failed upgrade leaves the nonce and the implementation exactly as they were
            if (lock.nonce() != p.nonceBefore || _impl() != lastImpl) modelMismatch = true;
        }
    }

    // =============================================================================================
    // Users: the vault must keep working, and keep its funds, through every upgrade and rollback
    // =============================================================================================

    function deposit(uint256 userSeed, uint256 amountSeed) external {
        address u = users[userSeed % 3];
        uint256 amt = amountSeed % 40 ether;
        bool expectOk = lastImpl == v1 || (v2Initialised && ghostTotal + amt <= cap);
        vm.prank(u);
        (bool ok,) = proxy.call{value: amt}(abi.encodeCall(DemoVaultV1.deposit, ()));
        if (ok != expectOk) modelMismatch = true;
        if (ok) {
            ghostBal[u] += amt;
            ghostTotal += amt;
            ++counts[DEPOSIT_OK];
        } else {
            ++counts[DEPOSIT_BLOCKED];
        }
        _post();
    }

    function withdraw(uint256 userSeed, uint256 amountSeed) external {
        address u = users[userSeed % 3];
        uint256 amt = amountSeed % (ghostBal[u] + 2 ether);
        bool expectOk = amt <= ghostBal[u];
        vm.prank(u);
        (bool ok,) = proxy.call(abi.encodeCall(DemoVaultV1.withdraw, (amt)));
        if (ok != expectOk) modelMismatch = true;
        if (ok) {
            ghostBal[u] -= amt;
            ghostTotal -= amt;
            ++counts[WITHDRAW_OK];
        } else {
            ++counts[WITHDRAW_REJECTED];
        }
        _post();
    }

    function warp(uint256 dt) external {
        // small steps: most approvals stay unexpired for a while, so replays test the nonce and not only the deadline
        vm.warp(block.timestamp + dt % 20 minutes);
        ++counts[WARPS];
        _post();
    }

    // =============================================================================================
    // Adversaries: every one of these must fail, and nothing may change
    // =============================================================================================

    /// The former classical admin and strangers drive the ProxyAdmin directly (INV-02).
    function attackAdmin(uint256 seed) external {
        address caller = _outsider(seed);
        uint256 op = (seed >> 8) % 5;
        bytes memory cd;
        if (op == 0) {
            cd = abi.encodeCall(ProxyAdmin.upgradeAndCall, (ITransparentUpgradeableProxy(proxy), mal, ""));
        } else if (op == 1) {
            cd = abi.encodeCall(
                ProxyAdmin.upgradeAndCall,
                (ITransparentUpgradeableProxy(proxy), v2, abi.encodeCall(DemoVaultV2.initializeV2, (seed)))
            );
        } else if (op == 2) {
            cd = abi.encodeCall(Ownable.transferOwnership, (caller));
        } else if (op == 3) {
            cd = abi.encodeCall(Ownable.renounceOwnership, ());
        } else {
            cd = abi.encodeCall(ProxyAdmin.upgradeAndCall, (ITransparentUpgradeableProxy(proxy), v1, ""));
        }
        vm.prank(caller);
        (bool ok,) = address(admin).call{gas: GAS}(cd);
        if (ok) attackSucceeded = true;
        ++counts[ATTACK_ADMIN];
        _post();
    }

    /// Direct calls on the proxy and on the bare implementations (INV-01, INV-14).
    function attackProxy(uint256 seed) external {
        address caller = _outsider(seed);
        uint256 op = (seed >> 8) % 8;
        address target = proxy;
        bytes memory cd;
        uint256 value;
        if (op == 0) {
            cd = abi.encodeWithSignature("upgradeToAndCall(address,bytes)", mal, bytes(""));
        } else if (op == 1) {
            cd = abi.encodeCall(DemoVaultV2.initializeV2, (seed));
        } else if (op == 2) {
            cd = abi.encodeCall(DemoVaultV1.initialize, (caller));
        } else if (op == 3) {
            cd = abi.encodeWithSignature("drain(address)", caller);
        } else if (op == 4) {
            target = v1;
            cd = abi.encodeCall(DemoVaultV1.initialize, (caller));
        } else if (op == 5) {
            target = v2;
            cd = abi.encodeCall(DemoVaultV2.initializeV2, (seed));
        } else if (op == 6) {
            target = v2b;
            cd = abi.encodeCall(DemoVaultV1.initialize, (caller));
        } else {
            value = 1 wei; // a donation: the vault has no receive function
        }
        vm.prank(caller);
        (bool ok,) = target.call{value: value, gas: GAS}(cd);
        if (ok) attackSucceeded = true;
        ++counts[ATTACK_PROXY];
        _post();
    }

    /// Forged signatures (right length or not) for any implementation, including the malicious one (INV-01, INV-07).
    function attackForged(uint256 seed, uint256 who) external {
        address[4] memory pool = [mal, v2, v1, v2b];
        address impl = pool[seed % 4];
        bytes memory data = (seed >> 2) % 2 == 0 ? bytes("") : abi.encodeCall(DemoVaultV2.initializeV2, (seed));
        uint256 len = (seed >> 4) % 3 == 0 ? (seed >> 8) % 6000 : 4627;
        bytes memory sig = new bytes(len);
        for (uint256 i; i < len; ++i) {
            sig[i] = keccak256(abi.encode(seed, i / 32))[i % 32];
        }
        bool ok = _submit(who, impl, data, block.timestamp + 1 hours, sig);
        if (ok) attackSucceeded = true;
        ++counts[ATTACK_FORGED];
        _post();
    }

    /// Replays an approval that already executed (INV-03): half the time the newest one (most likely unexpired, so
    /// the nonce is the only thing that stops it), otherwise any earlier one.
    function attackReplay(uint256 seed, uint256 who) external {
        if (used.length == 0) return;
        Used memory u = used[seed % 2 == 0 ? used.length - 1 : (seed >> 1) % used.length];
        bool ok = _submit(who, u.impl, u.data, u.deadline, u.sig);
        if (ok) attackSucceeded = true;
        ++counts[ATTACK_REPLAY];
        if (u.deadline >= block.timestamp) ++counts[REPLAY_UNEXPIRED];
        _post();
    }

    /// A valid approval signed for the current nonce, submitted with one field, or one signature bit, changed (INV-05).
    function attackMutated(uint256 seed, uint256 who) external {
        Plan memory p = _plan(seed % 5); // never the re-entering plan here
        uint256 n = lock.nonce();
        uint256 dl = block.timestamp + 1 hours;
        bytes memory sig = _sign(p.impl, p.data, n, dl);
        uint256 m = (seed >> 8) % 4;
        address impl = p.impl;
        bytes memory data = p.data;
        if (m == 0) {
            impl = p.impl == v1 ? v2 : (p.impl == mal ? v1 : mal);
        } else if (m == 1) {
            data = bytes.concat(data, hex"00");
        } else if (m == 2) {
            dl += 1 + (seed >> 16) % 1000;
        } else {
            sig[(seed >> 16) % sig.length] ^= bytes1(uint8(1 << ((seed >> 40) % 8)));
        }
        bool ok = _submit(who, impl, data, dl, sig);
        if (ok) attackSucceeded = true;
        ++counts[ATTACK_MUTATED];
        _post();
    }

    /// An otherwise valid approval for a nonce that is not the lock's current one (INV-03).
    function attackFutureNonce(uint256 seed, uint256 who) external {
        uint256 n = lock.nonce();
        uint256 dl = block.timestamp + 1 hours;
        bytes memory sig = _sign(v2b, "", n + 1 + seed % 3, dl);
        bool ok = _submit(who, v2b, "", dl, sig);
        if (ok) attackSucceeded = true;
        ++counts[ATTACK_FUTURE_NONCE];
        _post();
    }

    /// A valid approval submitted after its deadline (INV-04). Time stays advanced afterwards.
    function attackExpired(uint256 seed, uint256 who) external {
        uint256 n = lock.nonce();
        uint256 dl = vm.getBlockTimestamp() + seed % 600;
        bytes memory sig = _sign(v2b, "", n, dl);
        vm.warp(dl + 1 + (seed >> 8) % 600);
        bool ok = _submit(who, v2b, "", dl, sig);
        if (ok) attackSucceeded = true;
        ++counts[ATTACK_EXPIRED];
        _post();
    }

    /// A valid approval while the key registry or the verifier misbehaves, or reports another key (INV-06/07/08).
    function attackFault(uint256 seed, uint256 who) external {
        uint256 n = lock.nonce();
        uint256 dl = block.timestamp + 1 hours;
        bytes memory sig = _sign(v2b, "", n, dl);
        uint256 fault = seed % FAULT_TYPES;
        if (fault == FAULT_ROTATED_KEY_SIGNS) _rotateKeyAndSign(sig, lock.approvalMessage(v2b, "", n, dl));
        else _applyFault(fault, seed >> 8);
        bool ok = _submit(who, v2b, "", dl, sig);
        if (ok) attackSucceeded = true;
        keyMock.setReturn(abi.encode(true, uint8(1), guardianPk, true));
        verifyMock.setOracle();
        ++counts[ATTACK_FAULT];
        ++counts[GENERAL_COUNTERS + fault];
        _post();
    }

    /// @dev The registry now reports another well-formed, proven ML-DSA-87 key and its holder really signs this exact
    ///      approval (the verifier accepts it). Only the immutable key pin (INV-19, D-10) can stop this one.
    function _rotateKeyAndSign(bytes memory sig, bytes memory message) internal {
        bytes memory rotated = guardianPk;
        rotated[0] ^= 0x01;
        keyMock.setReturn(abi.encode(true, uint8(1), rotated, true));
        verifyMock.accept(abi.encodeCall(IQorePQC.pqcVerify, (rotated, sig, message)));
    }

    function _applyFault(uint256 fault, uint256 s) internal {
        bytes memory pk = guardianPk;
        if (fault == 0) {
            keyMock.setReturn(abi.encode(false, uint8(0), bytes(""), false));
        } else if (fault == 1) {
            keyMock.setReturn(abi.encode(true, uint8(1), pk, false));
        } else if (fault == 2) {
            keyMock.setReturn(abi.encode(true, uint8(2), pk, true));
        } else if (fault == 3) {
            pk[s % pk.length] ^= bytes1(uint8(1 << (s % 8)));
            keyMock.setReturn(abi.encode(true, uint8(1), pk, true));
        } else if (fault == 4) {
            bytes memory raw = abi.encode(true, uint8(1), pk, true);
            assembly ("memory-safe") {
                mstore(raw, sub(mload(raw), 1))
            }
            keyMock.setReturn(raw);
        } else if (fault == 5) {
            keyMock.setRevert("boom");
        } else if (fault == 6) {
            keyMock.setConsumeAllGas();
        } else if (fault == 7) {
            keyMock.setReturn(bytes.concat(abi.encode(true, uint8(1), pk, true), new bytes(32)));
        } else if (fault == 8) {
            verifyMock.setReturn(abi.encode(false));
        } else if (fault == 9) {
            verifyMock.setReturn("");
        } else if (fault == 10) {
            verifyMock.setReturn(abi.encode(true, true));
        } else if (fault == 11) {
            verifyMock.setReturn(abi.encode(uint256(2)));
        } else if (fault == 12) {
            verifyMock.setRevert("boom");
        } else if (fault == 13) {
            verifyMock.setConsumeAllGas();
        } else if (fault == 14) {
            verifyMock.setReturnSize(5000);
        } else {
            bytes memory shorter = new bytes(pk.length - 1);
            for (uint256 i; i < shorter.length; ++i) {
                shorter[i] = pk[i];
            }
            keyMock.setReturn(abi.encode(true, uint8(1), shorter, true));
        }
    }

    /// Value sent to the lock, with and without a valid approval: it has no payable path (INV-10).
    function attackValue(uint256 seed, uint256 who) external {
        uint256 n = lock.nonce();
        uint256 dl = block.timestamp + 1 hours;
        bytes memory sig = _sign(v2b, "", n, dl);
        address s = _submitter(who);
        if (s == relayerContract) s = attacker;
        bytes memory cd = abi.encodeCall(IUpgradeLock.executeUpgrade, (v2b, "", dl, sig));
        vm.prank(s);
        (bool ok1,) = address(lock).call{value: 1 + seed % 1 ether, gas: GAS}(cd);
        vm.prank(s);
        (bool ok2,) = address(lock).call{value: 1 + seed % 1 ether, gas: GAS}("");
        if (ok1 || ok2) attackSucceeded = true;
        ++counts[ATTACK_VALUE];
        _post();
    }

    // =============================================================================================
    // Internals
    // =============================================================================================

    /// @dev Eight slots: the relaying contract holds three, so contract submissions are frequent.
    function _submitter(uint256 who) internal view returns (address) {
        uint256 i = who % 8;
        if (i == 0) return users[0];
        if (i == 1) return users[1];
        if (i == 2) return attacker;
        if (i == 3) return deployer;
        if (i == 4) return relayerEoa;
        return relayerContract;
    }

    /// @dev A caller that is never the lock, the ProxyAdmin or the proxy: those are not adversaries.
    function _outsider(uint256 seed) internal view returns (address) {
        uint256 i = seed % 6;
        if (i == 0) return deployer;
        if (i == 1) return attacker;
        if (i == 2) return guardian;
        if (i == 3) return relayerEoa;
        if (i == 4) return users[0];
        return users[1];
    }

    function _submit(uint256 who, address impl, bytes memory data, uint256 dl, bytes memory sig)
        internal
        returns (bool ok)
    {
        address s = _submitter(who);
        if (s == relayerContract) {
            (ok,) = s.call{gas: GAS}(abi.encodeCall(LockTestRelayer.relay, (address(lock), impl, data, dl, sig)));
        } else {
            bytes memory cd = abi.encodeCall(IUpgradeLock.executeUpgrade, (impl, data, dl, sig));
            vm.prank(s);
            (ok,) = address(lock).call{gas: GAS}(cd);
        }
    }

    /// @dev The guardian signs exactly this approval: the oracle accepts this (key, signature, message) triple only.
    function _sign(address impl, bytes memory data, uint256 n, uint256 dl) internal returns (bytes memory sig) {
        bytes memory message = lock.approvalMessage(impl, data, n, dl);
        sig = new bytes(4627);
        bytes32 seed = keccak256(message);
        for (uint256 i; i < sig.length; ++i) {
            sig[i] = seed[i % 32];
        }
        verifyMock.accept(abi.encodeCall(IQorePQC.pqcVerify, (guardianPk, sig, message)));
    }

    function _impl() internal view returns (address) {
        return
            address(
                uint160(uint256(vm.load(proxy, 0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc)))
            );
    }

    /// @dev Nonce bookkeeping after every action: it never decreases and never moves by more than one.
    function _post() internal {
        uint256 n = lock.nonce();
        if (n < prevNonce) nonceRegressed = true;
        if (n > prevNonce + 1) nonceJumped = true;
        prevNonce = n;
    }
}
