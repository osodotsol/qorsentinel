---
name: solidity-upgrades
description: Use when writing or changing QorSentinel Solidity - UpgradeLock, PqcPrecompiles, ApprovalMessage, demo vault implementations, OZ TransparentUpgradeableProxy/ProxyAdmin wiring, initializers, storage layout, foundry.toml. Not for test strategy details (contract-testing) or message bytes (pq-authorization).
---

# Solidity and upgradeable contracts

**Purpose / boundaries:** implement milestone H/I contract units to the spec with minimal surface. No design changes without an ADR.

**Activation:** any edit under `contracts/src/` or `contracts/script/`, or `foundry.toml`.

**Required inputs:** docs/ARCHITECTURE.md §5 (interface + check order), §6, §11; docs/INVARIANTS.md; docs/DECISIONS.md ADR-01…ADR-10; docs/ENGINEERING_STANDARDS.md §3.

## Project rules
- `pragma solidity 0.8.28;` exact; `evm_version` per G0C-19; optimizer as committed in `foundry.toml`.
- OZ **v5.6.1** `TransparentUpgradeableProxy` and `ProxyAdmin`, unmodified. In v5 the proxy deploys its own ProxyAdmin (`initialOwner`); the admin is immutable; `ProxyAdmin.upgradeAndCall(proxy, impl, data)` is `onlyOwner` and payable (always send value 0).
- UpgradeLock: immutable `guardian`, **`guardianKeyHash` (keccak256 of the 2592-byte key; require `keccak256(pubkey) == guardianKeyHash` after the INV-07 flags, error `GuardianKeyMismatch`; D-10)**, `proxy`, `proxyAdmin`, `expectedChainId`; constructor rejects zero values, wrong chain, no code, `proxyAdmin == proxy`, and (if A-06 holds) a non-matching registered key; `status()` includes `keyMatchesPin`; `nonce` storage; exactly one mutating function `executeUpgrade` (cancel and guardian rotation are deferred by D-05); **non-payable, no owner, no delegatecall, no selfdestruct, no generic call**; classic `ReentrancyGuard` unless G0C-19 confirms TSTORE.
- The check order is exactly ARCHITECTURE §5 steps 1–10 (CEI: nonce++ before `upgradeAndCall`).
- `PqcPrecompiles`: low-level `staticcall` with a **bounded output buffer** (32 B for `pqcVerify`; ≤ 4096 B for `pqcKeyStatus`, observed 160 or 2752); `pqcVerify` requires `ok && ret.length == 32` and a word ∈ {0,1}, and must be 1; `pqcKeyStatus` uses a full 4-tuple `abi.decode` after `ok && ret.length >= 128`; lengths checked first (pk 2592, sig 4627); `algorithmId == 1`; `possessionProven`; never forward a fixed gas stipend (≈ 90k needed for `pqcVerify`). Do not use `@qorechain/evm` ABIs (ADR-15).
- Precompile addresses in lowercase. Custom errors from the interface list.
- **Strict decoding (ADR-08 as corrected, INV-08):** ONE routine for `executeUpgrade` and `status()`. Do **not** use plain `abi.decode` on precompile returns: it accepts trailing bytes, non-canonical offsets and dirty padding (E-17). Bounded assembly `staticcall`; `pqcKeyStatus` canonical rules in ARCHITECTURE §5.2 (offset exactly `0x80`, length `0xa0 + ceil32(L)`, zero padding, bools 0/1, algorithm ≤ 255); the round-trip property must hold; `status()` never reverts.
- Demo implementations: `Initializable`, `_disableInitializers()` in the constructor, append-only storage, `version()` string, **no** UUPS functions; every reinitialiser is `onlyProxyAdmin` (`msg.sender == ERC1967Utils.getAdmin()`, a read) **plus** `reinitializer(n)` (ADR-18, INV-14); V2 state functions revert `NotInitializedV2`; `MaliciousV2`/`BackdoorV2` exist only as attack/limit targets.
- **Claims scope (ADR-17):** NatSpec and comments say "for compatible implementations"; never write that the lock makes upgrades impossible without qualification.
- Size target: UpgradeLock ≲ 200 lines (NFR-04); NatSpec states the invariants each function upholds.

## Workflow
1. Implement one unit (H1…H6 in SDLC §6) at a time.
2. `forge build --sizes`; zero warnings in `src/`.
3. Write/execute the matching tests (contract-testing skill) before the next unit.
4. Self-check the diff against INVARIANTS.md; list which INV each change touches in PROGRESS.md.

## Constraints
No new dependencies. No assembly except the bounded precompile call and decoder (INV-08 requires it; document it and cover it with TC-F10…F13 and a mutation table). No custom proxy. No storage of the 2,592-byte public key.

## Verification
Build + the H test gate (TESTING_STRATEGY §5). Selector inventory test (TC-S01).

## Failure handling
Compiler/OZ API mismatch → check the installed OZ source under `lib/`; do not guess signatures. Two attempts → report.

## Expected outputs
Contract units, passing tests, PROGRESS entry.

## Stop conditions
Any change to bound fields, invariants, roles or the external interface beyond ARCHITECTURE §5 → stop and propose an ADR.

## Security
Treat every external input as hostile (TB-2). Fail closed. Never weaken a check to make a test pass.
