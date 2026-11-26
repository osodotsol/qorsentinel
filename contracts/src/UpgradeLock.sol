// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.28;

import {ProxyAdmin} from "@openzeppelin/contracts/proxy/transparent/ProxyAdmin.sol";
import {ITransparentUpgradeableProxy} from "@openzeppelin/contracts/proxy/transparent/TransparentUpgradeableProxy.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IUpgradeLock} from "./interfaces/IUpgradeLock.sol";
import {ApprovalMessage} from "./libraries/ApprovalMessage.sol";
import {PqcPrecompiles} from "./libraries/PqcPrecompiles.sol";

/// @title QorSentinel UpgradeLock
/// @notice Sole owner of one OpenZeppelin v5 ProxyAdmin. Upgrades the bound TransparentUpgradeableProxy only with the
///         guardian's ML-DSA-87 approval of exactly that upgrade, verified on chain by QoreChain's `pqcVerify`
///         against the guardian key read from `pqcKeyStatus` and pinned by hash at construction.
/// @dev Invariants upheld here (docs/INVARIANTS.md): INV-01a (the only ProxyAdmin path), INV-02 (no classical key
///      suffices), INV-03 (nonce), INV-04 (deadline), INV-05 (every bound field), INV-06 (key from the registry and
///      equal to the pin), INV-07 (key flags and lengths), INV-08 (fail closed, via PqcPrecompiles), INV-09
///      (immutable bindings), INV-10 (no other external call, no value, no delegatecall), INV-11 (atomic), INV-12
///      (canonical message, via ApprovalMessage). Scope: compatible implementations only (ADR-17).
///      Non-upgradeable, ownerless, no setters, one mutating function (NFR-04, ADR-10).
contract UpgradeLock is IUpgradeLock, ReentrancyGuard {
    /// @inheritdoc IUpgradeLock
    address public immutable guardian;
    /// @inheritdoc IUpgradeLock
    bytes32 public immutable guardianKeyHash;
    /// @inheritdoc IUpgradeLock
    address public immutable proxy;
    /// @inheritdoc IUpgradeLock
    address public immutable proxyAdmin;
    /// @inheritdoc IUpgradeLock
    uint256 public immutable expectedChainId;
    /// @inheritdoc IUpgradeLock
    uint256 public nonce;

    /// @dev Inputs for the liveness probe in `status()`: a canonical `false` proves `pqcVerify` answers correctly.
    bytes private constant STATUS_PROBE_MESSAGE = "qorechain-msg-v1|qorechain-diana|QorSentinel status probe";

    /// @param guardian_ The guardian's account; its ML-DSA-87 key must already be registered and proven (INV-19a).
    /// @param guardianKeyHash_ `keccak256` of the guardian's 2592-byte public key, computed by the guardian from its
    ///        own key file (INV-19e). The constructor requires the registry to report exactly this key (D-10).
    /// @param proxy_ The protected TransparentUpgradeableProxy.
    /// @param proxyAdmin_ The proxy's ProxyAdmin (verified off chain against the proxy's admin slot, ARM-4).
    /// @param expectedChainId_ The EVM chain id this lock accepts (9800 on diana).
    constructor(
        address guardian_,
        bytes32 guardianKeyHash_,
        address proxy_,
        address proxyAdmin_,
        uint256 expectedChainId_
    ) {
        if (guardian_ == address(0) || proxy_ == address(0) || proxyAdmin_ == address(0)) {
            revert ZeroAddress();
        }
        if (guardianKeyHash_ == bytes32(0)) revert ZeroGuardianKeyHash();
        if (block.chainid != expectedChainId_) revert WrongChain(expectedChainId_, block.chainid);
        if (proxy_ == proxyAdmin_) revert ProxyIsProxyAdmin();
        if (proxy_.code.length == 0) revert NotAContract(proxy_);
        if (proxyAdmin_.code.length == 0) revert NotAContract(proxyAdmin_);
        // INV-19a/e on chain (A-06): the guardian key must be registered, proven and equal to the pin right now.
        bytes32 registered = keccak256(PqcPrecompiles.requireGuardianKey(guardian_));
        if (registered != guardianKeyHash_) revert GuardianKeyMismatch(guardianKeyHash_, registered);

        guardian = guardian_;
        guardianKeyHash = guardianKeyHash_;
        proxy = proxy_;
        proxyAdmin = proxyAdmin_;
        expectedChainId = expectedChainId_;
    }

    // ---------------------------------------------------------------------------------------------
    // Approval construction (FR-09)
    // ---------------------------------------------------------------------------------------------

    /// @inheritdoc IUpgradeLock
    function approvalData(address implementation, bytes calldata data, uint256 nonce_, uint256 deadline)
        external
        view
        returns (bytes memory)
    {
        return ApprovalMessage.upgradeData(_approvalFields(implementation, keccak256(data), nonce_, deadline));
    }

    /// @inheritdoc IUpgradeLock
    function approvalMessage(address implementation, bytes calldata data, uint256 nonce_, uint256 deadline)
        external
        view
        returns (bytes memory)
    {
        return ApprovalMessage.upgradeMessage(_approvalFields(implementation, keccak256(data), nonce_, deadline));
    }

    // ---------------------------------------------------------------------------------------------
    // The only upgrade path (ARCHITECTURE §5 check order)
    // ---------------------------------------------------------------------------------------------

    /// @inheritdoc IUpgradeLock
    function executeUpgrade(
        address implementation,
        bytes calldata data,
        uint256 deadline,
        bytes calldata mldsaSignature
    ) external nonReentrant {
        // 1. chain (INV-05, T-08)
        if (block.chainid != expectedChainId) revert WrongChain(expectedChainId, block.chainid);
        // 2. expiry (INV-04). Timestamp by design (ADR-06): validator skew of seconds is irrelevant to deadlines
        //    of minutes to hours, and a skewed clock can only shorten or lengthen an already-authorised window.
        // forge-lint: disable-next-line(block-timestamp)
        if (block.timestamp > deadline) revert ApprovalExpired(deadline, block.timestamp);
        // 3. implementation has code; code hash and calldata hash derived on chain (INV-05, ADR-07)
        uint256 usedNonce = nonce;
        ApprovalMessage.Upgrade memory a = _approvalFields(implementation, keccak256(data), usedNonce, deadline);
        // 4. signature length before any precompile call (INV-07)
        if (mldsaSignature.length != PqcPrecompiles.ML_DSA_87_SIGNATURE_LENGTH) {
            revert BadSignatureLength(mldsaSignature.length);
        }
        // Clear error before spending on the precompiles; the ProxyAdmin is a bound, trusted OZ contract.
        if (ProxyAdmin(proxyAdmin).owner() != address(this)) revert AdminNotOwnedByLock();

        // 5. guardian key from the registry (INV-06/07), equal to the pin (D-10)
        bytes memory pubkey = PqcPrecompiles.requireGuardianKey(guardian);
        bytes32 actual = keccak256(pubkey);
        if (actual != guardianKeyHash) revert GuardianKeyMismatch(guardianKeyHash, actual);

        // 6.–7. canonical message (INV-12) and an explicit canonical `true` from pqcVerify (INV-01, INV-08)
        PqcPrecompiles.requireValidSignature(pubkey, mldsaSignature, ApprovalMessage.upgradeMessage(a));

        // 8. effects before the interaction (INV-03, T-35)
        nonce = usedNonce + 1;
        emit UpgradeExecuted(usedNonce, implementation, a.implementationCodehash, a.calldataHash, msg.sender);

        // 9. the single external call to the ProxyAdmin, value 0 (INV-10); a revert undoes everything (INV-11)
        ProxyAdmin(proxyAdmin).upgradeAndCall(ITransparentUpgradeableProxy(proxy), implementation, data);
    }

    // ---------------------------------------------------------------------------------------------
    // Diagnostics (FR-12): never reverts; no security decision depends on it
    // ---------------------------------------------------------------------------------------------

    /// @inheritdoc IUpgradeLock
    /// @dev `precompileLive` is true only if BOTH precompiles answer canonically: `pqcKeyStatus` decodes, and
    ///      `pqcVerify` returns a canonical `false` for an all-zero signature (a verifier accepting it is not live).
    ///      Uses the same PqcPrecompiles routines as `executeUpgrade` (TC-F14).
    function status()
        external
        view
        returns (
            bool adminOwnedByLock,
            bool precompileLive,
            bool keyRegistered,
            uint8 algorithmId,
            bool keyProven,
            uint256 keyLength,
            bool keyMatchesPin,
            uint256 currentNonce
        )
    {
        adminOwnedByLock = _adminOwnedByLock();
        currentNonce = nonce;

        (PqcPrecompiles.Status keyStatus, PqcPrecompiles.KeyStatus memory ks) = PqcPrecompiles.tryKeyStatus(guardian);
        if (keyStatus != PqcPrecompiles.Status.OK) {
            return (adminOwnedByLock, false, false, 0, false, 0, false, currentNonce);
        }

        bytes memory probeKey = ks.pubkey.length == PqcPrecompiles.ML_DSA_87_PUBKEY_LENGTH
            ? ks.pubkey
            : new bytes(PqcPrecompiles.ML_DSA_87_PUBKEY_LENGTH);
        (PqcPrecompiles.Status verifyStatus, bool probeAccepted) = PqcPrecompiles.tryVerify(
            probeKey, new bytes(PqcPrecompiles.ML_DSA_87_SIGNATURE_LENGTH), STATUS_PROBE_MESSAGE
        );
        precompileLive = verifyStatus == PqcPrecompiles.Status.OK && !probeAccepted;

        keyRegistered = ks.registered;
        algorithmId = ks.algorithmId;
        keyProven = ks.possessionProven;
        keyLength = ks.pubkey.length;
        keyMatchesPin = ks.pubkey.length != 0 && keccak256(ks.pubkey) == guardianKeyHash;
    }

    // ---------------------------------------------------------------------------------------------
    // Internals
    // ---------------------------------------------------------------------------------------------

    /// @dev Steps 1 and 3: chain check and code check; derives the bound fields the lock computes itself (INV-05).
    function _approvalFields(address implementation, bytes32 calldataHash, uint256 nonce_, uint256 deadline)
        private
        view
        returns (ApprovalMessage.Upgrade memory)
    {
        if (block.chainid != expectedChainId) revert WrongChain(expectedChainId, block.chainid);
        if (implementation.code.length == 0) revert NotAContract(implementation);
        return ApprovalMessage.Upgrade({
            evmChainId: block.chainid,
            lock: address(this),
            proxy: proxy,
            implementation: implementation,
            implementationCodehash: implementation.codehash,
            calldataHash: calldataHash,
            nonce: nonce_,
            deadline: deadline
        });
    }

    /// @dev Never reverts: a failed, short or non-address return is reported as `false`.
    function _adminOwnedByLock() private view returns (bool) {
        (bool ok, bytes memory ret) = proxyAdmin.staticcall(abi.encodeWithSignature("owner()"));
        if (!ok || ret.length != 32) return false;
        // casting to 'bytes32' is safe because ret.length == 32 was checked above
        // forge-lint: disable-next-line(unsafe-typecast)
        uint256 word = uint256(bytes32(ret));
        if (word >> 160 != 0) return false;
        // casting to 'uint160' is safe because the upper 96 bits were checked to be zero
        // forge-lint: disable-next-line(unsafe-typecast)
        return address(uint160(word)) == address(this);
    }
}
