// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.28;

/// @title IUpgradeLock
/// @notice Post-quantum upgrade-authorisation controller for one OpenZeppelin v5 TransparentUpgradeableProxy.
///         The lock is the sole owner of the proxy's ProxyAdmin and performs an upgrade only with an ML-DSA-87
///         approval of exactly that upgrade by the guardian's pinned, registered and possession-proven key,
///         verified on chain by QoreChain's `pqcVerify` precompile (docs/ARCHITECTURE.md §5).
/// @dev Scope (ADR-17, INV-01/02): the path through ProxyAdmin is guarded unconditionally; the implementation
///      slot as a whole only for compatible implementations (INVARIANTS CI-1…CI-7).
///      Terms (INVARIANTS): the guardian *authorises*; anyone may *submit* an authorisation (ADR-04).
interface IUpgradeLock {
    // ---------------------------------------------------------------------------------------------
    // Events
    // ---------------------------------------------------------------------------------------------

    /// @notice Emitted once per successful authorised upgrade (FR-10).
    /// @param nonce The nonce consumed by this upgrade (INV-03).
    /// @param implementation The new implementation address.
    /// @param codehash `EXTCODEHASH(implementation)` that was signed and installed (INV-05).
    /// @param dataHash `keccak256(data)` of the init calldata that was signed and executed (INV-05).
    /// @param submitter `msg.sender`; any account may submit an authorisation (permitted submission, FR-07).
    event UpgradeExecuted(
        uint256 indexed nonce,
        address indexed implementation,
        bytes32 codehash,
        bytes32 dataHash,
        address indexed submitter
    );

    // ---------------------------------------------------------------------------------------------
    // Errors (every rejection is fail-closed and leaves all state unchanged, INV-11)
    // ---------------------------------------------------------------------------------------------

    /// @notice `block.chainid` differs from the bound EVM chain id (INV-05, T-08).
    error WrongChain(uint256 expected, uint256 actual);
    /// @notice A constructor address argument is zero (FR-01).
    error ZeroAddress();
    /// @notice The constructor key fingerprint is zero (FR-01, INV-19e).
    error ZeroGuardianKeyHash();
    /// @notice The constructor was given the same address as proxy and ProxyAdmin (FR-01).
    error ProxyIsProxyAdmin();
    /// @notice `block.timestamp > deadline` (INV-04).
    error ApprovalExpired(uint256 deadline, uint256 nowTs);
    /// @notice The address has no code (implementation, or a constructor binding).
    error NotAContract(address account);
    /// @notice The ML-DSA-87 signature is not exactly 4627 bytes (INV-07).
    error BadSignatureLength(uint256 length);
    /// @notice A precompile call failed, returned nothing (inactive precompile) or had too little gas (INV-08).
    error PrecompileUnavailable(address precompile);
    /// @notice A precompile returned data that is not the canonical encoding or exceeds the bound (INV-08).
    error MalformedPrecompileResponse(address precompile);
    /// @notice `pqcKeyStatus(guardian).registered == false` (INV-07).
    error GuardianKeyNotRegistered();
    /// @notice The guardian key's algorithm is not ML-DSA-87 (id 1) (INV-07).
    error GuardianKeyWrongAlgorithm(uint8 algorithmId);
    /// @notice The guardian key has no verified proof of possession (INV-07).
    error GuardianKeyNotProven();
    /// @notice The guardian public key is not exactly 2592 bytes (INV-07).
    error GuardianKeyWrongLength(uint256 length);
    /// @notice The registered guardian key differs from the pinned fingerprint (INV-06, D-10).
    error GuardianKeyMismatch(bytes32 pinned, bytes32 actual);
    /// @notice `pqcVerify` returned a canonical `false` (INV-01).
    error InvalidPqcSignature();
    /// @notice The ProxyAdmin is not owned by this lock.
    error AdminNotOwnedByLock();

    // ---------------------------------------------------------------------------------------------
    // Immutable bindings (INV-09; no setters, no rotation path in the MVP, D-05)
    // ---------------------------------------------------------------------------------------------

    /// @notice The guardian's QoreChain account (EVM form) whose key is read from `pqcKeyStatus`.
    function guardian() external view returns (address);

    /// @notice `keccak256` of the guardian's 2592-byte ML-DSA-87 public key, pinned at construction (D-10).
    function guardianKeyHash() external view returns (bytes32);

    /// @notice The protected TransparentUpgradeableProxy.
    function proxy() external view returns (address);

    /// @notice The proxy's ProxyAdmin, owned by this lock once armed (INV-20).
    function proxyAdmin() external view returns (address);

    /// @notice The EVM chain id this lock accepts (9800 on diana).
    function expectedChainId() external view returns (uint256);

    /// @notice The next approval nonce; starts at 0 and increases by 1 per upgrade (INV-03).
    function nonce() external view returns (uint256);

    // ---------------------------------------------------------------------------------------------
    // Approval construction (single source of truth for signers, FR-09)
    // ---------------------------------------------------------------------------------------------

    /// @notice The canonical v1 approval text (the QoreSign `data` part), using the implementation's current code.
    function approvalData(address implementation, bytes calldata data, uint256 nonce_, uint256 deadline)
        external
        view
        returns (bytes memory);

    /// @notice The full signed bytes: `"qorechain-msg-v1|qorechain-diana|" ‖ approvalData(...)` (INV-12).
    function approvalMessage(address implementation, bytes calldata data, uint256 nonce_, uint256 deadline)
        external
        view
        returns (bytes memory);

    // ---------------------------------------------------------------------------------------------
    // The only upgrade path (INV-01a)
    // ---------------------------------------------------------------------------------------------

    /// @notice Upgrades the proxy to `implementation` and runs `data`, if and only if `mldsaSignature` is the
    ///         guardian's ML-DSA-87 signature over `approvalMessage(implementation, data, nonce(), deadline)`.
    /// @dev Non-payable. Permissionless submission: the caller's identity never affects the verdict (FR-07).
    function executeUpgrade(
        address implementation,
        bytes calldata data,
        uint256 deadline,
        bytes calldata mldsaSignature
    ) external;

    // ---------------------------------------------------------------------------------------------
    // Diagnostics (no security decision depends on it; never reverts, FR-12)
    // ---------------------------------------------------------------------------------------------

    /// @notice The lock's own view of its readiness. Uses the same precompile decoder as `executeUpgrade`.
    ///         It cannot show whether `proxyAdmin` really administers `proxy` (that is ARM-4, off chain).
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
        );
}
