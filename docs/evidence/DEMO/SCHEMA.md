# Demonstration evidence file (`qorsentinel.demo-evidence/v1`)

The one file the console reads for the Attack lab and Security & Evidence sections. Built by `npm run demo -- evidence` from the demonstration record and the outputs of `demo send`. **The live diana file is [demo-evidence-diana-2026-11-30.json](demo-evidence-diana-2026-11-30.json)** (T3, 9 of 9 matched, 2026-11-30, public fields only). The shape is exercised by `tools/test/e2e/demo.e2e.ts` on a local node only.

## Top level

| Field | Meaning |
|---|---|
| `schema` | `qorsentinel.demo-evidence/v1` |
| `label`, `trust` | Disposable stack, not K2-gated, single-operator trust assumption. **Display both next to any result** |
| `tier` | `T3` live diana, `T1` local node with mocked precompiles. Never present `T1` as live |
| `source` | RPC origin every fact came from |
| `commit`, `utc`, `chainId` | Code that sent, time the file was built, `"9800"` |
| `stack` | `deployer`, `guardian`, `guardianKeyHash`, `proxy`, `proxyAdmin`, `lock`, `implementations{v1,v2,malicious}`, `creationTxs` |
| `arming` | `txHash`, `checksBefore[]`, `checksAfter[]` (absent if the arm result was not supplied) |
| `calls[]` | Read-only checks (below) |
| `scenarios[]` | One entry per scenario that ran (below) |
| `finalState` | State snapshot after the last operations scenario |
| `summary` | `total`, `matched`, `notRun[]` (scenario ids), `result`: `passed` \| `failed` \| `incomplete` |

Integers that can exceed 2^53 are decimal **strings**.

## `calls[]`

`{ id, title, expected, actual, matches, block }` for `LV-01-offline` (SDK verification), `LV-01`, `LV-01-negative` (chain `pqcVerify`) and `LV-09` (final status). These are `eth_call` or local checks: **they have no transaction hash**.

## `scenarios[]`

| Field | Meaning |
|---|---|
| `id`, `title`, `actor` | `D0`, `LV-02`…`LV-08`, `LV-10` |
| `expected` | `outcome`: `success` \| `reverted` \| `refused-by-window`; `errorName` for reverts |
| `actual.outcome` | The same values, or `accepted-by-window` (the window failed to refuse) |
| `actual.errorName`, `actual.revertData` | The revert, obtained by **replaying the call** on the previous block (a receipt carries no reason). `revertData` is recorded only when it equals the expected revert, bytes the tool knew beforehand |
| `actual.revertDataDigest` | Any other revert data (it came from the endpoint and could carry anything, INV-16): `[N bytes, keccak256 0x<first 8 bytes>…]`, never the bytes (review round 4) |
| `actual.txHash`, `block`, `gasLimit`, `gasUsed`, `effectiveGasPriceWei`, `feeWei` | Receipt facts. `LV-08` has a hash of a transaction that was **refused and never mined**: no block, gas or explorer page; do not link it |
| `actual.endpointMessage` | `LV-08` only: a description rebuilt from the recognised window refusal and the fixed recipient, **not** the endpoint's own text (the endpoint's wording is never stored). The recognition rests on that untrusted endpoint's answer |
| `simulation` | The `eth_call` made before sending |
| `stateBefore`, `stateAfter` | `implementation`, `implementationCodehash`, `version`, `initializedVersion`, `lockNonce`, `proxyAdminOwner`, `vaultOwner`, `totalDeposits`, `vaultBalanceWei`, `depositCap` (`null` on V1) |
| `changed[]` | Names of the state fields that differ |
| `matches` | Outcome, revert data and the set of changed fields all equal the expectation |

`LV-02` is a **permitted submission** by an account that is not the guardian: show submitter and guardian separately.

## Display rules

1. A scenario in `summary.notRun` is shown as **not run**, never as passed.
2. `matches: false` is shown as a failure with the actual values. A run stops at its first failure.
3. Say "refused by the lock" only for entries with `outcome: reverted` and `matches: true`; say "refused by the chain's window" only for `LV-08`.
4. No badge or wording that implies an audit or independent verification (UX_DESIGN FR-37).
