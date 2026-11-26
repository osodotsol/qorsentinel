// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.28;

import {console2} from "forge-std/console2.sol";
import {DemoVaultV1} from "../../src/demo/DemoVaultV1.sol";
import {LockFixture} from "../helpers/LockFixture.sol";
import {LockHandler} from "./LockHandler.sol";

/// @notice Shared setup and property checks for the stateful suites (T1: oracle precompile mocks).
abstract contract InvariantBase is LockFixture {
    LockHandler internal handler;
    bytes32 internal lockCodehash;

    function setUp() public virtual {
        _deployFixture();
        handler = new LockHandler(
            LockHandler.Env({
                lock: lock,
                admin: admin,
                proxy: address(proxy),
                v1: address(v1),
                v2: address(v2),
                v2b: address(v2b),
                mal: address(mal),
                reentrantImpl: address(reentrantImpl),
                relayerContract: address(relayerContract),
                verifyMock: verifyMock,
                keyMock: keyMock,
                guardianPk: guardianPk,
                deployer: deployer,
                guardian: guardian,
                relayerEoa: relayer,
                attacker: attacker,
                users: [alice, bob, carol]
            })
        );
        lockCodehash = address(lock).codehash;

        bytes4[] memory selectors = new bytes4[](13);
        selectors[0] = LockHandler.upgradeApproved.selector;
        selectors[1] = LockHandler.deposit.selector;
        selectors[2] = LockHandler.withdraw.selector;
        selectors[3] = LockHandler.warp.selector;
        selectors[4] = LockHandler.attackAdmin.selector;
        selectors[5] = LockHandler.attackProxy.selector;
        selectors[6] = LockHandler.attackForged.selector;
        selectors[7] = LockHandler.attackReplay.selector;
        selectors[8] = LockHandler.attackMutated.selector;
        selectors[9] = LockHandler.attackFutureNonce.selector;
        selectors[10] = LockHandler.attackExpired.selector;
        selectors[11] = LockHandler.attackFault.selector;
        selectors[12] = LockHandler.attackValue.selector;
        targetContract(address(handler));
        targetSelector(FuzzSelector({addr: address(handler), selectors: selectors}));
    }

    /// IV-01 (INV-01, INV-02, INV-11): the implementation is always the last authorised one.
    function _checkImplementation() internal view {
        assertEq(_implSlot(), handler.lastImpl(), "IV-01: implementation != last authorised upgrade");
        assertEq(_adminSlot(), address(admin), "IV-01: ERC-1967 admin slot changed");
        assertTrue(_implSlot() != address(mal), "IV-01: the malicious implementation was installed");
        assertTrue(_implSlot() != address(reentrantImpl), "IV-01: the re-entering implementation was installed");
        assertFalse(handler.attackSucceeded(), "an attack succeeded");
        assertFalse(handler.modelMismatch(), "outcome differs from the model (or a failed upgrade changed state)");
    }

    /// IV-02 (INV-03): the nonce counts exactly the successful upgrades and never decreases.
    function _checkNonce() internal view {
        assertEq(lock.nonce(), handler.successfulUpgrades(), "IV-02: nonce != number of successful upgrades");
        assertEq(handler.usedLength(), handler.successfulUpgrades(), "IV-02: ghost history out of step");
        assertFalse(handler.nonceRegressed(), "IV-02: nonce decreased");
        assertFalse(handler.nonceJumped(), "IV-02: nonce moved by more than one");
    }

    /// IV-03 (INV-02, INV-09, INV-10): the lock stays the only ProxyAdmin owner, immutable and without funds.
    function _checkOwnershipAndBindings() internal view {
        assertEq(admin.owner(), address(lock), "IV-03: ProxyAdmin owner is not the lock");
        assertEq(address(lock).balance, 0, "IV-03: the lock holds value");
        assertEq(address(lock).codehash, lockCodehash);
        assertEq(lock.guardian(), guardian);
        assertEq(lock.guardianKeyHash(), keccak256(guardianPk));
        assertEq(lock.proxy(), address(proxy));
        assertEq(lock.proxyAdmin(), address(admin));
        assertEq(lock.expectedChainId(), CHAIN);
    }

    /// IV-04 (INV-15): vault funds and storage survive every upgrade, rollback and failed attempt.
    function _checkVaultState() internal view {
        DemoVaultV1 vault = DemoVaultV1(address(proxy));
        assertEq(vault.owner(), deployer, "IV-04: vault owner changed");
        assertEq(vault.totalDeposits(), handler.ghostTotal(), "IV-04: totalDeposits drifted");
        assertEq(address(proxy).balance, handler.ghostTotal(), "IV-04: vault balance drifted");
        address[3] memory u = [alice, bob, carol];
        for (uint256 i; i < 3; ++i) {
            assertEq(vault.balanceOf(u[i]), handler.ghostBal(u[i]), "IV-04: a user balance drifted");
        }
    }
}

/// @notice IV-01…IV-04 as separate invariants (64 runs × depth 32 by default, foundry.toml).
/// forge-config: default.invariant.show-metrics = true
contract UpgradeLockInvariantsTest is InvariantBase {
    function invariant_IV01_ImplementationIsAlwaysTheLastAuthorisedUpgrade() public view {
        _checkImplementation();
    }

    function invariant_IV02_NonceCountsExactlyTheSuccessfulUpgrades() public view {
        _checkNonce();
    }

    function invariant_IV03_ProxyAdminOwnerIsAlwaysTheLock() public view {
        _checkOwnershipAndBindings();
    }

    function invariant_IV04_VaultStateSurvivesUpgradesAndRollbacks() public view {
        _checkVaultState();
    }
}

/// @notice Proof that the handler is not vacuous. Both parts are deterministic and run in ordinary tests, so their
///         counters are exact: (1) a scripted sequence drives every action and every precompile fault; (2) seeded
///         pseudo-random campaigns call the same handler, check every property after every action, and require every
///         counter to be non-zero.
/// @dev Counters are deliberately NOT aggregated across invariant runs: Foundry 1.10 snapshot fuzzing lets a run
///      resume from a state reached by an earlier run, so per-run ghost counters include inherited history and
///      summing them double counts (docs/SOURCES.md X-19). The state-based invariants above are unaffected.
contract UpgradeLockHandlerActivityTest is InvariantBase {
    uint256 internal constant STEPS = 400;
    uint256 internal constant MIN_FAULT_TYPES = 12;

    function test_Handler_SeededRandomCampaign_1() public {
        _campaign(1);
    }

    function test_Handler_SeededRandomCampaign_2() public {
        _campaign(2);
    }

    function test_Handler_SeededRandomCampaign_3() public {
        _campaign(3);
    }

    function test_Handler_SeededRandomCampaign_4() public {
        _campaign(4);
    }

    function _campaign(uint256 campaignSeed) internal {
        uint256 faultCalls;
        uint256 faultTypeCount = handler.FAULT_TYPES();
        for (uint256 step; step < STEPS; ++step) {
            uint256 action = uint256(keccak256(abi.encode(campaignSeed, step, "action"))) % 13;
            uint256 x = uint256(keccak256(abi.encode(campaignSeed, step, "x")));
            uint256 y = uint256(keccak256(abi.encode(campaignSeed, step, "y")));
            // fault types are cycled (seed % FAULT_TYPES), the rest of the seed stays random
            if (action == 11) x = (x % 2 ** 200) * faultTypeCount + (faultCalls++ % faultTypeCount);
            _act(action, x, y);
            _checkAll();
        }

        uint256[] memory s = handler.stats();
        string[] memory names = handler.names();
        console2.log("campaign seed / actions:", campaignSeed, STEPS);
        for (uint256 i; i < names.length; ++i) {
            console2.log(s[i], names[i]);
        }
        console2.log(handler.distinctFaultTypesHit(), "distinct precompile fault types (of 17)");
        for (uint256 i; i < names.length; ++i) {
            assertGt(s[i], 0, string.concat("never exercised: ", names[i]));
        }
        assertGe(handler.distinctFaultTypesHit(), MIN_FAULT_TYPES, "too few precompile fault types exercised");
    }

    function _act(uint256 action, uint256 x, uint256 y) internal {
        if (action == 0) handler.upgradeApproved(x, y, uint256(keccak256(abi.encode(x, y))));
        else if (action == 1) handler.deposit(x, y);
        else if (action == 2) handler.withdraw(x, y);
        else if (action == 3) handler.warp(x);
        else if (action == 4) handler.attackAdmin(x);
        else if (action == 5) handler.attackProxy(x);
        else if (action == 6) handler.attackForged(x, y);
        else if (action == 7) handler.attackReplay(x, y);
        else if (action == 8) handler.attackMutated(x, y);
        else if (action == 9) handler.attackFutureNonce(x, y);
        else if (action == 10) handler.attackExpired(x, y);
        else if (action == 11) handler.attackFault(x, y);
        else handler.attackValue(x, y);
    }

    function _checkAll() internal view {
        _checkImplementation();
        _checkNonce();
        _checkOwnershipAndBindings();
        _checkVaultState();
    }

    /// Deterministic: every action and every fault type runs at least once with the expected outcome.
    function test_Handler_ScriptedAdversarialSequenceExercisesEverything() public {
        // users deposit under V1
        handler.deposit(0, 5 ether);
        handler.deposit(1, 3 ether);
        // approved upgrade to V2 with the bound initialiser (cap 1 ether), by a contract, deadline == now
        handler.upgradeApproved(1, 5, 0);
        _assertStep(address(v2), 1);
        handler.deposit(2, 1 ether); // refused: cap exceeded
        handler.withdraw(0, 2 ether); // funds are never stuck
        handler.withdraw(0, 100 ether - 1); // over-withdrawal refused (modulo bound)
        // rollback to V1, then a second initialisation attempt that must revert atomically
        handler.upgradeApproved(0, 0, 7201);
        _assertStep(address(v1), 2);
        handler.deposit(2, 1 ether); // V1 accepts again
        handler.upgradeApproved(1, 1, 7201);
        _assertStep(address(v1), 2);
        // re-entering initialiser
        handler.upgradeApproved(5, 2, 7201);
        _assertStep(address(v1), 2);
        // forward again after the rollback, without and with other compatible implementations
        handler.upgradeApproved(3, 3, 7201);
        _assertStep(address(v2b), 3);
        handler.upgradeApproved(2, 6, 7201);
        _assertStep(address(v2), 4);
        // replays while the original deadline is still in the future: only the nonce can stop them
        handler.attackReplay(0, 5);
        handler.warp(1199);
        handler.warp(1199);
        handler.attackReplay(0, 0); // and the same one after its deadline

        // every adversary
        for (uint256 i; i < 5; ++i) {
            handler.attackAdmin(i | (i << 8));
        }
        for (uint256 i; i < 8; ++i) {
            handler.attackProxy(1 | (i << 8));
        }
        for (uint256 i; i < 4; ++i) {
            handler.attackForged(i, i);
            handler.attackMutated(2 | (i << 8), i);
        }
        handler.attackFutureNonce(0, 0);
        handler.attackExpired(0, 0);
        for (uint256 i; i < 17; ++i) {
            handler.attackFault(i, i);
        }
        handler.attackValue(7, 3);

        _assertStep(address(v2), 4);
        assertEq(handler.distinctFaultTypesHit(), 17);
        uint256[] memory s = handler.stats();
        string[] memory names = handler.names();
        for (uint256 i; i < names.length; ++i) {
            assertGt(s[i], 0, string.concat("scripted sequence never exercised: ", names[i]));
        }
        // control: after all the faults the honest path still works (no mock was left broken)
        handler.upgradeApproved(0, 0, 7201);
        _assertStep(address(v1), 5);
    }

    function _assertStep(address impl, uint256 nonce_) internal view {
        assertEq(_implSlot(), impl, "unexpected implementation");
        assertEq(lock.nonce(), nonce_, "unexpected nonce");
        _checkAll();
    }
}
