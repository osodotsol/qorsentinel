---
name: qorechain-integration
description: Use for anything touching QoreChain diana specifics in QorSentinel - pqcVerify/pqcKeyStatus precompiles, PQ key registration and proof of possession, scoped EVM windows, testnet endpoints, faucet, qor1/0x addresses, @qorechain/sdk usage, QoreX wallet capabilities, and Phase 0C gates. Not for generic Solidity or UI work.
---

# QoreChain integration

**Purpose / boundaries:** correct, verified use of QoreChain platform features. This skill does not cover contract design (`solidity-upgrades`) or message format (`pq-authorization`).

**Activation:** precompile calls; window open/read/close; key registration/PoP; RPC/REST endpoints; SDK imports; QoreX `window.qorex`; Phase 0C (milestone C); deployment network steps.

**Required inputs:** the active milestone scope; docs/SOURCES.md (S-05, S-06, S-07, S-02, E-05, E-06); docs/FEASIBILITY.md.

## Verified facts (do not re-research; re-verify only if the docs are older than the milestone)
- diana: EVM chain id **9800**; cosmos chain id `qorechain-diana`; EVM `https://evm-testnet.qore.host`; REST `https://api-testnet.qore.host`; RPC `https://rpc-testnet.qore.host`; explorer `https://explore.qore.network` (Testnet). Mainnet (9801) has **no** active precompiles.
- `pqcVerify(bytes pubkey, bytes signature, bytes message) → bool` at `0x0000000000000000000000000000000000000a01`; gas 25,000 + 8/byte of input.
- `pqcKeyStatus(address) → (bool registered, uint8 algorithmId, bytes pubkey, bool possessionProven)` at `0x0000000000000000000000000000000000000a02`; gas 2,500; unknown account → `false,0,0x,false`; `algorithmId 1 = ML-DSA-87`.
- An inactive precompile **returns success with empty data**: always check the return length. Write the addresses in lowercase in Solidity. Never send value to them.
- Live precompile list: `GET {REST}/cosmos/evm/vm/v1/params` → `active_static_precompiles`.
- Windows: `openEvmWindowMsg`, `closeEvmWindowMsg`, `fetchEvmWindow`, `classifyEvmWindowRejection` (SDK 0.14.0). Blocks 1–17,280; `MAX_EVM_WINDOW_TXS`=1000; `maxValue` = value **plus max fee** per tx (uqor); `allowedTargets` ≤ 16 and **refuses contract creation**; opening **replaces** the window and **advances the nonce** (read the nonce after opening). Calls *from* a contract to 0xa01/0xa02 are not checked against `allowedTargets`. `eth_call` needs no window. Read: `GET {REST}/qorechain/pqc/v1/evm_window/{qor1}`.
- `0x`↔`qor1`: same 20 bytes; bech32 with prefix `qor` (`@scure/base`).
- Faucet: once per 24 h per account (qor1 address).
- SDK: `pqcVerify(publicKey, message, signature)`. **Argument order differs from the precompile.**
- QoreX: `window.qorex.native`; check `capabilities.includes("signArbitrary")`; `signArbitrary("qorechain-diana", bech32, data)` signs `"qorechain-msg-v1|qorechain-diana|" ‖ data` (1–4096 B).

## Workflow
1. Identify which fact you depend on. Phase 0C is complete except G0C-15 (QCAI) and G0C-17 (QoreX-produced signature) and assumptions A-06/A-07 (docs/PRODUCT_REQUIREMENTS §11); only facts still marked ⚠ need a gate run. Everything else cites docs/evidence/0C and 0D.
2. Read-only first (`eth_call`, REST GET). Funded actions only with owner approval, one step at a time.
3. Write gate evidence to `docs/evidence/0C/<gate>.md` (commands with secrets redacted, raw outputs, date, endpoint).
4. Update SOURCES.md and FEASIBILITY.md with results; propose ADR status changes.

## Constraints
Testnet only. Keys outside the repo. Scripts for live work run from WSL with `$HOME/node/bin` first on PATH. Bounded investigation: 2 attempts or 45 min per gate.

## Verification
Every platform claim cites an S-/E- ID or a fresh evidence file.

## Failure handling
Refused window tx → it is a **broadcast error with no tx hash**; parse the message text (`classifyEvmWindowRejection` labels scope refusals "exhausted", X-15; use it only for the no-window case). Precompile surprise → record the raw return hex and stop (FEASIBILITY §4 hard stops).

## Expected outputs
Evidence files; updated SOURCES/FEASIBILITY; scripts in an approved location.

## Stop conditions
Hard-stop gates (G0C-00, 03, 04, 05, 10, 11); any need for funds/keys without approval.

## Security
Never log mnemonics, private keys or ML-DSA secret keys; allow-list evidence fields. Use fresh test accounts that have never held mainnet funds.

## Phase 0C findings (verified 2026-11-25; evidence in docs/evidence/0C/)
- `pqcVerify` live: valid → 32-byte `1`; tampered message/key/signature, wrong lengths, unprefixed or wrong-chain messages → `0` (no revert). Malformed ABI → RPC error. Inactive address (0b01) → success with empty data. Out-of-gas inner call → `ok=false`, empty data.
- `pqcKeyStatus` live: unregistered → 160 B `(false,0,0x,false)`; registered → 2752 B `(true,1,pk[2592],true)`. Inner gas ≈ 3k; `pqcVerify` inner gas ≈ 80–90k.
- **Simulation method:** state-override `eth_call` does NOT dispatch precompiles for contract-originated calls (false "inactive" result). Use a deployed contract or a creation-context `eth_call` (no `to`, initcode whose constructor performs the call).
- **Browser limits:** EVM JSON-RPC has CORS `*`; **Cosmos REST has no CORS** (OPTIONS 501), so the console cannot read window status or params. `eth_getLogs` distance ≤ 10,000 blocks.
- **`@qorechain/evm` 0.14.0 precompile ABI is stale (3 outputs) and mixed-case:** do not use it (ADR-15). Use the SDK for windows and our own ABI.
- Key rules (G0C-18): rotation needs the old PQ key (dual-signed, root-key-only); first registration may be classical-only; the standard PQ key derives from the mnemonic; QoreX social recovery = holders of the seed. Guardian preconditions: ADR-16.
- Node from WSL: run with `--dns-result-order=ipv4first --no-network-family-autoselection`.
