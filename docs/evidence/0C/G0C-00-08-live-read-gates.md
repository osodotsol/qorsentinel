# G0C-00 … G0C-08: live read-only gates

Date: 2026-11-25 ~21:02–21:15 UTC · Endpoint: `https://evm-testnet.qore.host` (EVM), `https://api-testnet.qore.host` (REST). All calls are `eth_call`, `eth_estimateGas` or GET. No transaction was sent.

## 1. G0C-00 testnet and precompiles

```
GET /cosmos/evm/vm/v1/params → active_static_precompiles:
  ["0x…0901","0x…0C01","0x…0a01","0x…0a02"]        (testnet)
  []                                                (mainnet api.qore.host)
eth_chainId → 0x2648 (9800)      eth_blockNumber → 0xa405a9 (≈10,749,353)
GET /qorechain/pqc/v1/params → pqc_primary:true, allow_classical_fallback:false,
  min_security_level:5, default_signature_algo:1 ("dilithium5"),
  hybrid_signature_mode:2 ("required")
```

PASS. Note: the PQC params show hybrid signatures are **required** with **no classical fallback** (relevant to G0C-18).

## 2. G0C-01 selectors / ABI

`cast sig "pqcVerify(bytes,bytes,bytes)"` → `0xf52bde0a`; `cast sig "pqcKeyStatus(address)"` → `0x850dfe51`. The live precompile decoded calldata built with these selectors and the standard ABI encoding. Argument order on the precompile: `(pubkey, signature, message)`; SDK `pqcVerify(publicKey, message, signature)` is different (unchanged from E-05). PASS.

## 3. G0C-02…05 `pqcVerify` live

Test keypair: fresh `generatePqcKeypair()` per run, in memory only (never persisted or registered). Message = `UTF-8("qorechain-msg-v1|qorechain-diana|") ‖ "QorSentinel UpgradeLock v1\naction: upgrade\nevm-chain-id: 9800\nnonce: 0"` (103 bytes). Call: raw `eth_call` to `0x…0a01` with `abi.encodeWithSelector(0xf52bde0a, pk, sig, msg)`.

| Case | SDK offline verdict | Live return |
|---|---|---|
| valid (pk 2592 B, sig 4627 B) | true | **32 B, `…01` (true)** |
| message byte 5 flipped | false | `…00` |
| message last byte flipped | false | `…00` |
| unprefixed message (raw text) | false | `…00` |
| other keypair's public key | false | `…00` |
| signature byte 0 / byte 2000 / last byte flipped | false | `…00` (×3) |
| pk 2591 B / 2593 B | false | `…00` |
| sig 4626 B / 4628 B | false | `…00` |
| empty message / empty pk / everything empty | false | `…00` |

The live verifier agrees with the SDK on all 14 well-formed inputs; invalid ⇒ `false`, not a revert. **Length errors return `false`** (so our explicit 2592/4627 checks are defence in depth). The SDK's `pqcSign` (deterministic, ctx = "") produces signatures the live precompile accepts: **A-01 CONFIRMED for the offline signing path.** PASS.

## 4. G0C-06 `pqcKeyStatus` live

| Account | Return (ABI-decoded) | Raw length |
|---|---|---|
| `0x0000…0001` (no key) | `(false, 0, 0x, false)` | 160 B (head 4 words + empty bytes length word); `bytes` offset word = `0x80` |
| `0x24bf5471b96f233f5d9a4eccbdf2c5abd0a9b7d0` (`qor1yjl4…wrxd6`, a public account that appeared in an on-chain `MsgOpenEVMWindow`, hence key-registered) | `(true, 1, pk[2592], true)` | **2752 B** = 4×32 head + 32 length + 2592 (already 32-aligned) |

Takeaways: the fourth output `possessionProven` is live; the returned layout is canonical ABI; the registered key is exactly 2592 bytes with algorithm id 1. The REST account record for the same address agrees (`found:true`, base64 public key). PASS.

## 5. G0C-07 return-data and failure behaviour

Direct `eth_call` to the precompile:

| Input | Result |
|---|---|
| well-formed, any content | success, 32-byte word 0 or 1 |
| selector only; selector + 32 garbage bytes | RPC error: `input is not canonically ABI-encoded: head out of bounds` |
| selector + `ff`×96 (bad offsets) | RPC error: `…not canonically ABI-encoded: offset at 0` |
| empty calldata | RPC error: `unknown method (no selector)` |
| inactive precompile `0x…0b01` | success, **empty return** `0x` |

Contract-originated calls (a throwaway probe contract compiled with solc 0.8.28 / cancun whose *constructor* performs the `staticcall` and returns `(ok, ret)`; executed as a creation `eth_call` with no `to`, so nothing is deployed):

| Inner call | `ok` | return length | content |
|---|---|---|---|
| `pqcVerify` valid | true | 32 | `1` |
| `pqcKeyStatus` (registered) | true | 2752 | as §4 |
| `pqcKeyStatus` (unregistered) | true | 160 | `(false,0,0x,false)` |
| `0x…0c01` (active PRISM, control) | true | 128 | 4 words |
| `0x…0b01` (inactive, control) | true | **0** | empty |
| `pqcVerify` with inner gas cap 20k / 50k / 80k | **false** | 0 | out of gas |
| `pqcVerify` with inner gas cap 90k / 100k / 150k | true | 32 | `1` (so ≈ 80–90k needed, consistent with 25,000 + 8/byte × ~7.8 KB calldata) |
| `pqcKeyStatus` with inner gas cap 2000 / 2500 | **false** | 0 | out of gas |
| `pqcKeyStatus` with inner gas cap ≥ 3000 | true | 2752 | as §4 |

Conclusions that feed ADR-08: (a) a failed precompile call (out of gas, malformed input) is `ok == false` with empty return data, so `require(ok)` and exact-length checks fail closed. (b) An inactive precompile looks like success with empty data, so the length check is mandatory. (c) `pqcVerify` on a valid call returns exactly one 32-byte word. (d) A caller who supplies less than ≈ 90k gas to the inner call makes it fail closed (griefing is possible but never harmful; the nonce is untouched because the whole tx reverts).

**Important method finding (new X-07).** The same probe run as a *state-override* `eth_call` (`{to: P, data}, "latest", {P: {code}}`) returned `ok = true` with **empty** data for both precompiles, i.e. it behaves as if the precompiles were inactive for inner calls. Precompile dispatch is evidently not applied to contract-originated calls under state overrides. So state-override simulations are **not valid** for any logic involving 0xa01/0xa02. Valid ways to simulate: a call to an actually deployed contract, or a creation-context `eth_call`. The console's Attack lab must use deployed contracts.

## 6. G0C-08 package compatibility

| Package | Finding |
|---|---|
| `@qorechain/sdk` 0.14.0 | Works on Node 22; 16 deps; no install scripts; exports verified (E-06). |
| `@qorechain/qoresign` 0.2.0 (Apache-2.0; deps `@noble/*`, `@scure/*`, `@qorechain/pqc`; no install scripts) | `MESSAGE_PQ_DOMAIN = "qorechain-msg-v1|"`; `messagePqSignBytes(chainId, data) = utf8("qorechain-msg-v1|" + chainId + "|") ‖ data` — **byte-identical to our envelope** (checked on a 103-byte message). Its `pqSign` (deterministic and `hedged: true`) and the SDK's `pqcSign` both produce 4,627-byte signatures that verify under `qs.pqVerify`, `sdk.pqcVerify` **and the live precompile**. A signature over raw (unprefixed) text is rejected by the live precompile for the prefixed message; a signature for chain id `qorechain-vladi` is rejected for `qorechain-diana`: **domain separation holds live.** `RESERVED_PQ_DOMAINS` lists the 6 reserved prefixes (as S-09). |
| `@qorechain/evm` 0.14.0 (Apache-2.0; peer `viem`) | Exports `pqcVerify`, `pqcKeyStatus`, `IQORE_PQC_ABI`, `PRECOMPILE_ADDRESSES`, window helpers (`openEvmWindowMessage`, `evmWindowStatus`, `classifyEvmWindowRejection`, `checkOpenEvmWindowParams`, `evmWindowCost`), `QORECHAIN_REST_ENDPOINTS`. **Discrepancy:** its `IQORE_PQC_ABI.pqcKeyStatus` has **3 outputs** `(registered, algorithmId, pubkey)` and its `pqcKeyStatus()` helper drops `possessionProven`, though the live precompile returns 4 values (since v3.2.4, S-05). Precompile addresses are **mixed-case** (`…A01`), which Solidity rejects as a bad checksum. **Decision: do not use `@qorechain/evm` precompile helpers or ABI; keep our own ABI.** The package is not otherwise needed for the MVP. |
| qoresign `signMessage` | Produces the QoreX-style hybrid message signature `{signatureType, classical, pq}` with `pq.signature` over `messagePqSignBytes`; this is the same structure `signArbitrary` is documented to return (S-02/S-09). A **wallet-produced** (QoreX) signature has still not been observed (G0C-17 needs an account and the extension). |

PASS with findings (X-07, X-08).
