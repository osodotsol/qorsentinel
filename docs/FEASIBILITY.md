# Feasibility Evidence and Phase 0C Gates

Purpose: what is already proven, and the bounded live checks (Phase 0C, milestone C) that must pass before the architecture is approved and contract implementation starts. **Phase 0C has not been executed.** It needs owner approval because it creates testnet keys and accounts, uses the faucet and sends transactions.

## 1. Completed feasibility (see SOURCES.md §2)

| Phase | Result | Evidence |
|---|---|---|
| 0A Environment | PASS | E-01 |
| 0A remediation (Foundry in WSL) | PASS | E-02 |
| 0B Workshop compatibility | PASS with limitations: tests mocked; SDK offline ML-DSA-87 genuine | E-03…E-06 |

## 2. Phase 0C rules

- Testnet only; fresh test accounts that have never held mainnet funds.
- Keys are generated and stored **outside the repository** (for example `~/qorsentinel-keys/` in WSL, mode 600). Only addresses and public keys are recorded.
- Read-only gates (G0C-00…08, 16 (partly), 18, 19, 20) need no account and can run first.
- **Bounded investigation:** each gate gets at most **2 attempts or 45 minutes**, whichever comes first. Then stop, record the evidence, and escalate with options. Do not loop.
- Every gate writes `docs/evidence/0C/<gate>.md` with commands (secrets redacted), raw outputs, the date and the endpoint.
- Scripts used for 0C live in a scratch directory outside the repo (`~/scratch0c`), unless the owner approves keeping them as tooling.

## 3. Gates

Accounts: **ACC-G** guardian (registered + PoP key), **ACC-D** deployer/relayer (also plays the leaked-classical-key attacker in demos, D-09), **ACC-X** optional attacker with its own registered key (for TC-N02 live).

| Gate | Check | Method | Acceptance criterion | Needs | If it fails (bounded fallback) |
|---|---|---|---|---|---|
| **G0C-00** | Testnet reachable; precompiles listed | `GET api-testnet…/cosmos/evm/vm/v1/params`; `eth_chainId` | `active_static_precompiles` contains `0x…0a01` and `0x…0a02`; chain id `0x2648` | — | Retry once later. If still absent → **STOP the project plan** (mandatory feature missing); escalate to the owner and the Discord. |
| **G0C-01** | Exact ABI encoding of `pqcVerify` | `cast calldata "pqcVerify(bytes,bytes,bytes)"`; compare the selector and layout with the docs | Selector/encoding as in the docs | — | Use the documented selector; record the discrepancy. |
| **G0C-02** | Valid signature accepted live | Offline SDK keypair; message = QoreSign prefix ‖ sample text; `cast call 0x…0a01 "pqcVerify(bytes,bytes,bytes)(bool)" pk sig msg` | Returns `true` (32-byte word = 1) | — | Check argument order (S-05 vs SDK E-05); check the prefix. If still false → test raw (unprefixed) bytes to isolate; escalate. |
| **G0C-03** | Altered message rejected | Flip one byte of the message | `false` | — | If it returns true → **critical platform finding**; stop and report. |
| **G0C-04** | Wrong public key rejected | Another keypair's pk | `false` | — | As G0C-03. |
| **G0C-05** | Altered signature rejected | Flip one byte of the signature | `false` | — | As G0C-03. |
| **G0C-06** | `pqcKeyStatus` for an unregistered address | `cast call 0x…0a02 "pqcKeyStatus(address)(bool,uint8,bytes,bool)" 0x…01` | `false, 0, 0x, false` | — | Record the actual tuple; adapt decoding. |
| **G0C-07** | Return-data behaviour | Raw `eth_call` hex for: valid, invalid, wrong-length pk (2591), wrong-length sig, empty input; for 0xa02 raw length | Record exact return bytes (length, value) or revert data per case | — | This defines the strict decoding in ADR-08; any surprising case becomes a T1 mock case. |
| **G0C-08** | SDK/EVM package compatibility | In scratch: install `@qorechain/sdk@0.14.0` (done), `@qorechain/qoresign@0.2.0`, evaluate `@qorechain/evm@0.14.0` (exports, README) | Imports resolve on Node 22; `qoresign` builds the same envelope bytes as our builder | — | Use the SDK only; build the envelope manually (spec S-09). |
| **G0C-09** | Account creation + faucet (ACC-G, ACC-D) | SDK derive (or QoreX); convert `0x`↔`qor1`; dashboard faucet | Both accounts funded with test QOR | Owner approval; faucet (1/24 h/account) | Ask in Discord; reduce to one funded account plus a guardian funded by transfer. |
| **G0C-10** | PQ key registration with proof of possession (ACC-G) | `buildRegisterPqcKeyMsg` + `signProofOfPossession` (SDK) or Dashboard/QoreX | `pqcKeyStatus(ACC-G)` → `(true, 1, pk[2592], true)` live | G0C-09 | Use the Dashboard/QoreX flow; if PoP cannot be proven → **STOP** (INV-07 depends on it). |
| **G0C-11** | Scoped EVM window (ACC-D) | `openEvmWindowMsg({blocks:300,maxTxs:3,maxValue:…,allowedTargets:[<scratch contract>]})`, then `fetchEvmWindow` | Code 0; read-back `live:true` with `allowed_targets`; an off-target tx refused; close works | G0C-09; ACC-D key registered | Use the CLI `qorechaind tx pqc open-evm-window --allowed-targets` (release binary only; S-06) or the Dashboard. |
| **G0C-12** | Correct EVM tx signing workflow | Open an unscoped short window → deploy a trivial scratch contract with `forge create`/viem → then open the scoped window → call it | Deploy and call succeed; nonce handling after the window open understood (S-06: open advances the nonce) | G0C-11 | Use explicit `--nonce`/gas; follow the workshop `window.ts` pattern. |
| **G0C-13** | Faucet/token sufficiency | Track balance across 0C | Enough test QOR for ≈ 25 txs (deploys, windows, demo) | G0C-09 | Request extra on Discord; batch demo txs. |
| **G0C-14** | Reverted tx is mined (A-05) | Send a tx that reverts (explicit gas limit) to the scratch contract | Receipt status 0, visible in the explorer | G0C-12 | Evidence attack refusals with `eth_call` revert data + explanation (weaker; disclose). |
| **G0C-15** | QCAI access and workflow | Owner signs in at `dashboard.qorechain.io/audit`; runs the free daily audit on the workshop vault or a scratch contract with the "Ethereum (EVM/Solidity)" setting; exports a PDF | Report produced, PDF exported, paste size limit known | Owner (sign-in) | Note the limits; plan flattening; if the dashboard is down, retry the next UTC day (consumes schedule; R-07). |
| **G0C-16** | Practical calldata and gas of a PQ call | Estimate with `cast estimate` for a contract calling `pqcVerify` (scratch contract) + record calldata size | Fits NFR-05 (≤ 600k); fee fits the window budget | G0C-12 | Raise `max_value`; optimise message building. |
| **G0C-17** | **QoreX signature compatibility** (A-02) | Test page or QoreX dApp browser: `signArbitrary("qorechain-diana", addr, data)`; extract `pq.signature`; verify with SDK `pqcVerify(pk, prefix‖data, sig)` and live `pqcVerify` | Valid for exactly `"qorechain-msg-v1|qorechain-diana|" ‖ data` under the registered key | QoreX extension with ACC-G imported; owner operates the wallet | Keep the CLI signing path (D-02 b); the console uses paste-signature. The message format stays. |
| **G0C-18** | Key rotation/recovery rules (A-03) | Read docs `developer-guide/post-quantum-signing`, SDK `rotatePqcKeyMsg`/`rotationSignBytes`/`migratePqcKey*` source | Documented: rotation requires a signature by the current PQ key (or a stated alternative) | — | If a classical-only rotation exists → threat T-17 becomes Critical; escalate (D-01 re-scope / mitigation such as pinning `keccak(pubkey)` in the lock). |
| **G0C-19** | EVM version support (A-04) | Deploy a scratch contract compiled with solc 0.8.28 `evm_version=cancun` using `PUSH0`/`MCOPY`/`TSTORE` | Deploys and runs | G0C-12 | Pin `evm_version = "shanghai"` or `"paris"`; use classic ReentrancyGuard. |
| **G0C-20** | Browser access to the public RPC (CORS) and `eth_getLogs` range | `fetch` from a local page to `evm-testnet.qore.host`; `eth_getLogs` over 10k blocks | Works, or limits documented | — | Read from events in small ranges; drop history (FR-34). |

## 3a. Gate status (updated 2026-11-25; evidence in [evidence/0C/README.md](evidence/0C/README.md))

| Gate | Status | Note |
|---|---|---|
| G0C-00 | **PASS** | Precompiles 0a01/0a02 active on diana; mainnet list empty |
| G0C-01 | **PASS** | Selectors `0xf52bde0a`, `0x850dfe51` |
| G0C-02 | **PASS** | SDK and QoreSign signatures accepted live (A-01 confirmed offline-sign → live-verify) |
| G0C-03 | **PASS** | Altered/unprefixed message → false |
| G0C-04 | **PASS** | Wrong key → false |
| G0C-05 | **PASS** | Altered signature → false |
| G0C-06 | **PASS** | Unregistered `(false,0,0x,false)`; registered `(true,1,2592 B,true)` |
| G0C-07 | **PASS** | Shapes, failure modes and gas recorded; X-07 method finding |
| G0C-08 | **PASS with findings** | QoreSign identical; `@qorechain/evm` ABI stale (ADR-15) |
| G0C-09 | **PASS** (2026-11-25) | Dedicated accounts, recovery-code workflow, faucet verified |
| G0C-10 | **PASS** | Both keys registered with PoP; exact registered-key match |
| G0C-11 | **PASS** | Scoped window: permitted call, refusals, replace, close |
| G0C-12 | **PASS** | Unscoped window + registered key deploys; native sequence = EVM nonce |
| G0C-13 | **PASS** | ≈ 0.71 QOR spent of 100 |
| G0C-14 | **PASS** | A-05 confirmed: reverted tx mined (status 0) |
| G0C-15 | Not run | QCAI access: owner sign-in (deferred by the owner) |
| G0C-16 | **PASS (T3 `eth_estimateGas` estimates, not measured execution)** | `verify` ≈ 327k incl. 7.8 KB calldata; real `executeUpgrade` gas **not measured**; to be measured at milestone L |
| G0C-17 | Not run | QoreX-produced signature unobserved (deferred by the owner); library-level compatibility passed |
| G0C-18 | **PASS (documentation level)** | A-03 holds once the key is registered; T-37, T-38 added; recovery-domain semantics unverified |
| G0C-19 | **PASS** | Execution via `eth_call`; deployed by tx (cancun, solc 0.8.28) in G0C-12 and ran PUSH0/ABI code live |
| G0C-20 | **PASS with limits** | EVM RPC CORS ok; REST no CORS; logs ≤ 10,000 blocks |

Hard-stop gates triggered: none. Phase 0C is complete except the two owner-run gates G0C-15 (QCAI) and G0C-17 (QoreX), both deferred by the owner.

## 4. Exit criteria for Phase 0C

**PASS:** G0C-00, 02, 03, 04, 05, 06, 07, 09, 10, 11, 12, 18 and 19 pass. G0C-14, 15, 16 and 20 pass or have an accepted fallback. G0C-17 has a result, whether pass or fallback.

**FAIL (stop and escalate):** any of G0C-00 (precompiles absent), G0C-03/04/05 (verifier accepts bad input), G0C-10 (no PoP possible) or G0C-11 (no scoped window) fails after bounded investigation. A fallback that removes a mandatory category feature (pqcVerify, scoped window, QCAI, Foundry tests) is **not** a successful outcome.

## 5. Estimated effort

Read-only gates take about 1.5 h. Account, registration and window gates take about 2–3 h (faucet and wallet friction dominate). QoreX compatibility takes about 1 h. QCAI access takes about 0.5 h of owner time. Realistic total: **½ day**, pessimistic: 1 day.
