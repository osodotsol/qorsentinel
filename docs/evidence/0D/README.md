# Evidence 0D — foundation-review remediation checks (2026-11-26)

Scope: read-only source reading and one local compile-and-test experiment. **No transactions, no accounts, no keys, no repository dependencies installed, no product code.** Tier: T2-class local evidence (not live).

## E-16 — OpenZeppelin v5.6.1 source read

Fetched `ProxyAdmin.sol`, `TransparentUpgradeableProxy.sol`, `ERC1967Utils.sol`, `Initializable.sol` and `Ownable.sol` from the public repository tag `v5.6.1` into a scratch directory (outside this repository) and read them. Findings (line references are to that tag):

| Fact | Where | Used by |
|---|---|---|
| `ProxyAdmin is Ownable`; `upgradeAndCall` is `public payable onlyOwner` | ProxyAdmin.sol 13, 38 | INV-10, ARM-4 |
| `Ownable.transferOwnership` / `renounceOwnership` take effect immediately (single step) | Ownable.sol 76, 84 | INV-20, ADR-19 |
| The proxy constructor does `_admin = address(new ProxyAdmin(initialOwner))` (immutable) and writes it to the ERC-1967 admin slot | TransparentUpgradeableProxy.sol 80–82 | ARM-4 |
| Calls from the admin: only `upgradeToAndCall` is dispatched, anything else reverts `ProxyDeniedAdminAccess` | same, 96–100 | ADR-18 |
| Other senders (including a non-admin call to `upgradeToAndCall`) are delegated to the implementation | same, 102–103 | TC-A03 |
| `reinitializer(version)` reverts only if `_initializing` or `_initialized >= version`; no caller check | Initializable.sol 152–160 | ADR-18, T-41 |
| Initializable storage slot `0xf0c57e16840df040f15088dc2f81fe391c3923bec73e23a9662efc9c229c6a00`; `_disableInitializers` sets `type(uint64).max` | Initializable.sol 77, 192–201 | ARM-6 |
| ERC-1967 implementation slot `0x360894a1…2bbc`, admin slot `0xb5312768…6103` | ERC1967Utils.sol 21, 83 | ARM-4, ARM-5 |

## E-17 — `abi.decode` leniency experiment

File: [AbiDecodeLeniency.t.sol](AbiDecodeLeniency.t.sol). Run with `forge test --offline` (Foundry 1.10.0, solc 0.8.28, no libraries) in a scratch project outside the repository. Result: **7 passed, 0 failed**.

| Input to `abi.decode(raw, (bool, uint8, bytes, bool))` | Decoder |
|---|---|
| Canonical unregistered shape (160 B) | accepted |
| Canonical + 32 trailing bytes | **accepted** |
| Offset word `0xa0` with a junk word at `0x80` | **accepted** |
| Length 3, non-zero padding bytes | **accepted** |
| bool word = 2 | rejected |
| `uint8` word = 256 | rejected |
| Truncated by 32 bytes | rejected |

Conclusion: a plain `abi.decode` is not a canonical-form check. The lock uses a dedicated canonical-only bounded decoder (ARCHITECTURE §5.2, INV-08, TC-F10…F13). This experiment does not test the planned decoder; that is milestone H.

## Not done / still unverified

- Whether a precompile call inside a contract **constructor** in a deployment transaction works (A-06).
- SELFDESTRUCT semantics on diana (A-07).
- Real `executeUpgrade` gas, G0C-15 (QCAI), G0C-17 (QoreX signing), a live refusal of classical-only key rotation.
