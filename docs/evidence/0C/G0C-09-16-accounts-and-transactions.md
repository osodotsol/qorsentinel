# G0C-09 … G0C-16: accounts, registration, windows and transactions (live, diana testnet)

Date: 2026-11-25, 22:08–22:15 UTC · Network: `qorechain-diana`, EVM chain 9800 · Run by Claude Code (Sonnet 5.5) with explicit owner approval for key generation, faucet funding and the listed broadcasts. Raw machine-readable records: [accounts/](accounts/) (one JSON per step; **public data only**, secrets scan: 11 files, 0 leaks, checked against the real key and recovery-code values).

## 1. Accounts (dedicated, testnet-only, D-09)

| Role | qor1 | 0x |
|---|---|---|
| **Guardian** (ACC-G) | `qor1nc4u7muz7ew2ee9x3d02hamyms25hxy7psngkm` | `0x9E2BCF6f82F65CaCe4A68B5EabF764dC154B989e` |
| **Deployer / relayer** (ACC-D) | `qor1dqr6jyya65yjjf4x7eahklggh8cujh0cx53jdy` | `0x6807A9109DD5092926a6F67b7B7d08b9F1c95Df8` |

Workflow (official SDK, `@qorechain/sdk` 0.14.0): a random 32-byte secp256k1 seed plus an **independent `QRC1-…` recovery code** from `generatePqcRecoveryCode()`, combined with `unifiedAccountFromSeed(seed, { recoveryCode })`. No mnemonic exists. The ML-DSA-87 key is derived from the recovery code and the address, so the classical key says nothing about it (T-38 satisfied). Verified at creation: the EVM address derived by viem from the private key equals the SDK's `evm`; re-deriving the PQ key from the recovery code reproduces the same public key. Secrets are stored only in `~/qorsentinel-keys/{guardian,deployer}.json` (directory 700, files 600, outside the repository); nothing secret is printed or recorded. **These are scratch accounts; do not reuse them for the final deployment** (FEASIBILITY §2 and ADR-16 call for fresh product accounts, or an explicit owner decision to reuse).

## 2. Transactions

All fees are in uqor (1 QOR = 10^6 uqor). Explorer: `https://explore.qore.network` (Testnet).

| # | Step | Tx hash | Height | Result | Gas used | Fee |
|---|---|---|---|---|---|---|
| 1 | Faucet → deployer (owner-reported) | `E3CE4C957CBBFE9D581FC434C62F0081BD2B06038ADA8382B52028EC56869093` | 10752140 | `MsgSend` 100 QOR, code 0 (verified by us) | 182,101 | faucet |
| 2 | Register deployer key (`MsgRegisterPQCKeyV2`, PoP, classical-signed) | `F776F4AFCD206BA9CFFE885F5F3CBE879E86EE34671244C946CA160363A3E2B8` | 10752266 | code 0 | 297,147 | 100,000 |
| 3 | Deployer → guardian 5 QOR (`MsgSend`, **hybrid-signed**) | `F9CFDD61139CB88413124E96CE8BAC8CA7F307FB80191E82D56BDEEBF30D79A9` | 10752282 | code 0 | 200,839 | 100,000 |
| 4 | Register guardian key (PoP, classical-signed) | `776188A225B4E225E3D1047EFB8BD3815B9E72872A0CF4BF6CD1761D3D7034FE` | 10752299 | code 0 | 297,111 | 100,000 (paid by guardian) |
| 5 | Open **unscoped** window (300 blocks, 3 txs, 3,000,000 uqor) | `CD0012F936FA1E5FB5A6845C9F9106C5C65CEC8E7B0ED6969EE6BB0E56AAD5CD` | 10752316 | code 0 | 186,782 | 100,000 |
| 6 | **Deploy `Probe0C`** (EVM creation, nonce 3) | `0xc979b61e3d00fa844a23bc6d8d1d376c9348f36af38ac623ac0be93db6ea39aa` | 10752329 | status success; contract `0x55368af1c12589083a036d8f9b85d7b89da369bf` | 750,000 (see §5) | 84,375 |
| 7 | Open **scoped** window (`allowed_targets=[probe]`, 300 blocks, 5 txs, 2,000,000 uqor) | `87729B6FE6C9C14816BED89219402843844B4340EBD45575B9884A751E12B817` | 10752342 | code 0; replaced the unscoped window | 189,224 | 100,000 |
| 8 | **Permitted** `ping()` (nonce 5) | `0x3f68248d69c33caeb5d4e8071773e45dd5452b0ed5aaad8f0772e100b5d44961` | 10752354 | success, 1 log | 150,000 (see §5) | 16,875 |
| 9 | **Deliberate revert** `boom()` (gas limit 100k, nonce 6) | `0x56f40b6dc7009acbf6441a748f03e04c9d082fb9fa924ff2f72dc573fa4be3e0` | 10752358 | **mined, status `reverted`** | 50,000 | 5,625 |
| 10 | Close window | `DA6B42351E1480E4F3DC61627A23F67ED714B2A99B2413DB5950357C20FBEBE8` | 10752376 | code 0; `found:false` afterwards | 170,160 | 100,000 |

**Refused by the chain (no tx hash exists; rejected at broadcast, nothing consumed):**

| Attempt | Chain response (verbatim excerpt) |
|---|---|
| 1 wei transfer to the guardian, under the scoped window | `the EVM authorisation window … does not admit this transaction: the window does not list 0x9E2B…989e as an allowed recipient` |
| Contract creation under the scoped window | `… does not admit this transaction: the window admits listed recipients only, not contract creation` |
| `ping()` after the window was closed | `account qor1dqr… has no open EVM authorisation window; open one with MsgOpenEVMWindow, signed on the Cosmos lane with the account's post-quantum key` |

### Costs (free faucet QOR only)

Faucet received 100 QOR. Fees spent: 5 native transactions on the deployer × 0.1 = 0.5 QOR plus EVM fees 0.106875 QOR = **0.606875 QOR**; guardian registration 0.1 QOR. **Total ≈ 0.707 QOR**, plus 5 QOR moved to the guardian. Final balances: deployer 94.393125 QOR, guardian 4.9 QOR (checked at 22:14 UTC).

## 3. Gate results

| Gate | Result | Evidence |
|---|---|---|
| G0C-09 accounts + faucet | **PASS** | Accounts created via the official recovery-code workflow; faucet tx verified on chain (100 QOR; faucet limit is 100 QOR per 24 h per address) |
| G0C-10 PQ registration with PoP | **PASS** | Tx 2 and 4. After each: REST `registered: true, possessionProven: true`; precompile `pqcKeyStatus` = `(true, 1, 2592 B, true)` (2752-byte return); `keccak256(registered key)` **equals** `keccak256(locally derived key)` for both accounts (exact registered-key matching); SDK `isRegisteredPqcKey` = true |
| G0C-11 scoped window | **PASS** | Tx 7: read-back `allowed_targets=[probe]`; permitted call admitted; off-target transfer and creation refused with explicit reasons; window replaced the earlier one |
| G0C-12 EVM tx signing / deployment authorisation | **PASS** | Tx 6: deployment needs a key-registered account **and** an open window without `allowed_targets`; runtime code equals the local build (`0xd869fbc5…b6b9a`). Native sequence = EVM nonce confirmed: nonces 0 register, 1 fund, 2 open, **3 deploy**, 4 open, 5 ping, 6 boom |
| G0C-13 token sufficiency | **PASS** | One faucet claim (100 QOR) covered the whole run with 94 QOR left |
| G0C-14 mined revert (**A-05**) | **PASS** | Tx 9 status `reverted`, mined, with an explicit gas limit. Reverted txs still count against the window (`usedTxs` 2 = ping + boom) |
| G0C-16 PQ calldata and gas | **PASS (estimates)** | See §4 |
| window closure | **PASS** | Tx 10; afterwards `found:false`; a new EVM tx is refused |
| contract-originated precompile calls | **PASS** | Tx 8: `Probe0C.ping()` read `pqcKeyStatus(msg.sender)` inside a **mined transaction** and stored `registered=true, algorithm=1, keyLength=2592, proven=true`. `eth_call` to the deployed contract's `verify()`: valid → `(true, 32, 1)`, altered signature → `(true, 32, 0)` (supersedes the state-override caveat X-07 for deployed contracts) |
| G0C-15 QCAI access | **Not run** (owner deferred) | |
| G0C-17 QoreX `signArbitrary` | **Not run** (owner deferred) | |

## 4. Gas (G0C-16)

`eth_estimateGas` from the deployer against the deployed probe (execution plus intrinsic calldata cost):

| Call | Estimate |
|---|---|
| `ping()`: `pqcKeyStatus` + 5 storage writes + event | **40,943** |
| `verify(pk 2592 B, sig 4627 B, msg ≈ 420 B)` → `pqcVerify`, calldata 7,844 B | **326,840** (≈ 125k of it intrinsic calldata cost, ≈ 90k the precompile) |

An `executeUpgrade` carries a 4,627-byte signature, a ~420-byte message built on chain and an upgrade call, so a reasonable planning estimate is **≈ 400–450k gas**, under the NFR-05 ceiling of 600k. At the observed 112.5 gwei gas price this is ≈ 0.05 QOR. To be re-measured on the real contract.

## 5. Findings from the live run

| ID | Finding | Consequence |
|---|---|---|
| F-1 | **Minimum gas charge:** `gasUsed` in the receipts is exactly **50% of the gas limit** for all three EVM txs (1.5M → 750,000; 300k → 150,000; 100k → 50,000), matching a 0.5 minimum-gas multiplier. Reported EVM gas therefore overstates real execution for these calls. | Set **tight explicit gas limits** (cost ≥ 50% of the limit). Use `eth_estimateGas` for real execution cost; do not read it from receipts. |
| F-2 | **Window budget counts the maximum fee, not the actual fee:** deploy consumed 382,500 uqor (= 1.5M gas limit × 255 gwei fee cap); ping 76,500 and boom 25,500 (sum 102,000 uqor consumed in the scoped window). Rejected attempts consume nothing. | Size `maxValue` as Σ(gasLimit × maxFeePerGas) over planned txs. The viem default fee cap was 255 gwei (≈ 2.3× the 112.5 gwei price). |
| F-3 | A scope rejection is reported by the chain under the "window exhausted" error class: `classifyEvmWindowRejection` returned **`exhausted`** for both "not an allowed recipient" and "no contract creation" (the wrapped message ends with "EVM authorisation window exhausted"). Only the *post-close* case classified correctly (`no-window`). | The CLI/console must parse the specific message text ("does not list … as an allowed recipient", "listed recipients only, not contract creation"), not rely on the SDK class. |
| F-4 | Rejections happen at **broadcast** (the RPC returns an error); there is no tx hash for out-of-scope or no-window attempts. Only in-scope txs that revert are mined (status 0). | Evidence for "attack rejected" is the RPC error text plus an unchanged on-chain state read, not a tx hash. For the *mined* revert evidence (SM-2) the attack must be an **in-scope** call (to the lock) that reverts. This fits our plan: classical-key attacks on UpgradeLock/ProxyAdmin/Proxy need those addresses in `allowed_targets` (the D8 operations window). |
| F-5 | Registration (first key) is classical-signed and costs 297k gas; later key-holder transactions are hybrid-signed (first used for the 5 QOR transfer). Fees on the native lane were a flat 100,000 uqor in our tool (we set it; gas wanted 800k, used 170–297k). | Native fee 0.1 QOR/tx is an upper bound we chose; real minimum not probed. |
| F-6 | Opening a window **replaces** the previous one at once (tx 7 replaced tx 5's) and advances the nonce. | As documented (S-06); confirmed live. |
| F-7 | The window's `allowedTargets` read-back is lowercase, as sent. | Compare case-insensitively. |
| F-8 | Faucet receipt shows 100 QOR (`100000000` uqor) per claim; the `gasUsed` of the faucet send was 182,101. | Matches the docs (S-faucet). |

## 6. Still unverified (do not claim)

QoreX `signArbitrary` output (G0C-17); QCAI access (G0C-15); a live **refusal of classical-only key rotation** (documentation-level only, G0C-18 — not part of the approved broadcast list); the `qorechain:pqc:recovery:v1` semantics; whether a *contract-originated* `pqcVerify` inside a *mined* tx behaves the same as under `eth_call` (the mined `ping` proves `pqcKeyStatus`; `pqcVerify` is proven via `eth_call` from the deployed contract only); real `executeUpgrade` gas; behaviour under high load.
