# G0C-19 EVM version support · G0C-20 browser access and log limits

Date: 2026-11-25 ~21:05–21:15 UTC · all via `eth_call` / `eth_estimateGas` / GET / curl. No transactions.

## 1. G0C-19 opcodes (A-04)

A scratch contract compiled with **solc 0.8.28, `evm_version = "cancun"`** (runtime contains PUSH0, MCOPY, TSTORE, TLOAD), executed as runtime code through a state-override `eth_call` (valid for pure opcode logic, **not** for precompile calls; see live-read-gates §5):

| Probe | Result |
|---|---|
| `PUSH0` (any 0.8.20+ output) | executes (`0`) |
| `MCOPY` | `0x112233` copied correctly |
| `TSTORE` / `TLOAD` | `7` → `7` |
| `block.chainid` | `9800` |
| `block.timestamp` | `1795640724` (Unix seconds) |
| `codehash` of precompile `0xa01` / empty address | `0x00…00` (no code) |
| `codehash` of a deployed contract | non-zero hash |

The creation-context `eth_call` (initcode of the same compiler/EVM settings, including a constructor that does ABI encoding, `staticcall` and `return`) also executed successfully. Both are accurate EVM execution but are not an on-chain deployment; the real deploy transaction is G0C-12 (account needed). **Result: PASS (execution); deploy-by-tx residual.**

Decisions supported: `evm_version = "cancun"` is usable; `ReentrancyGuardTransient` (TSTORE) is available. We still prefer the classic storage `ReentrancyGuard` unless gas is a problem, because it is the more widely reviewed variant (ADR note).

Note: precompile address `0x…0a01` has no code, so `Address.isContract`-style checks must never be applied to it.

## 2. G0C-20 CORS

| Endpoint | Request | Response |
|---|---|---|
| `https://evm-testnet.qore.host` | `OPTIONS` with `Origin`, `Access-Control-Request-Method: POST`, `…-Headers: content-type` | `204`, `access-control-allow-origin: *`, `allow-methods: POST`, `allow-headers: content-type` |
| `https://evm-testnet.qore.host` | `POST` JSON-RPC with `Origin` | `200`, `access-control-allow-origin: *` |
| `https://api-testnet.qore.host/qorechain/pqc/v1/params` | `GET` with `Origin` | `200`, **no `access-control-*` headers** |
| `https://api-testnet.qore.host/…` | `OPTIONS` with `Origin`, `Access-Control-Request-Method: GET` | **`501`** |

**Finding X-08:** a static browser app on another origin can use the EVM JSON-RPC, but **cannot read the Cosmos REST endpoint** (no CORS). Consequences: the console cannot read the EVM window status (`/qorechain/pqc/v1/evm_window/…`), the PQC params or REST account records directly. Window status and params must be captured by the CLI into evidence JSON and shown as *recorded* data, labelled with the block. (A CORS proxy is a backend and is excluded by ADR-12.) Live in-browser reads stay on the EVM RPC: `eth_call`, `eth_getStorageAt`, logs.

## 3. G0C-20 `eth_getLogs` and storage reads

| Call | Result |
|---|---|
| `eth_getLogs`, address-filtered, 100 blocks | ok, 0 logs |
| address-filtered, 1,000 blocks | ok, 11 logs |
| address-filtered, 10,000 blocks | **error `maximum [from, to] blocks distance: 10000`** (the call used `head − 10000`, i.e. a span of 10,001 blocks) |
| address-filtered, 50,000 blocks | same error |
| no address, 5 blocks | ok, 0 logs |
| `eth_getStorageAt` (ERC-1967 implementation slot) | works |

**Limit: the `from`→`to` distance must be ≤ 10,000 blocks.** At ≈ 1.3 s/block that is ≈ 3.6 h. The History screen (FR-34) must therefore page backwards in ≤ 10,000-block chunks from the lock's deployment block (recorded in `deployments.json`), or be dropped. It stays Should.

## 4. Gas figures (informational; for G0C-16 pre-work, no tx)

Contract-originated `pqcVerify` needs ≈ 80–90k of inner gas for a ~7.8 KB call (matches the documented 25,000 + 8/byte). `pqcKeyStatus` needs ≈ 2.5–3k inner gas. `eth_estimateGas` figures for creation transactions (≈ 350k / ≈ 640k) include initcode and ABI-copy overhead and are **not** an `executeUpgrade` estimate; NFR-05 stays an estimate until G0C-16 / milestone H.
