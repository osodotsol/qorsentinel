# Deployment and Release Strategy (testnet only)

Status: **PROPOSED**; executed in milestones L and R. Every funded step needs owner approval at execution time. **Never mainnet** (ADR-14).

## 1. Prerequisites

| ID | Prerequisite | Verified by |
|---|---|---|
| PR-1 | Phase 0C passed (FEASIBILITY §4) | evidence/0C |
| PR-2 | Accounts: **ACC-G** guardian (ML-DSA-87 registered + PoP), **ACC-D** deployer/relayer (PQ key registered so it can open windows), both funded | `pqcKeyStatus`, balances |
| PR-3 | Reviewed commit tagged; K/Q tests green; Codex SG-2 done | CI run link |
| PR-4 | `.env` (outside git) with RPC URLs, key file paths, `EXPECTED_CHAIN_ID=9800` | script preflight |
| PR-5 | `docs/evidence/` writable; git working tree clean (evidence records the commit) | script |

Endpoints (S-07): EVM `https://evm-testnet.qore.host`, REST `https://api-testnet.qore.host`, RPC `https://rpc-testnet.qore.host`, explorer `https://explore.qore.network` (Testnet).

## 2. Environment configuration (`.env.example`, placeholders only)

```
QORE_EVM_RPC=https://evm-testnet.qore.host
QORE_REST=https://api-testnet.qore.host
QORE_RPC=https://rpc-testnet.qore.host
QORE_CHAIN_ID=qorechain-diana
EXPECTED_EVM_CHAIN_ID=9800
DEPLOYER_KEY_FILE=/home/<user>/qorsentinel-keys/deployer.json   # outside the repo
GUARDIAN_KEY_FILE=/home/<user>/qorsentinel-keys/guardian.json   # outside the repo
GUARDIAN_ADDRESS=0x0000000000000000000000000000000000000000
```

## 3. Deployment order

| Step | Action | Window | Check (abort if it fails) |
|---|---|---|---|
| D0 | Script preflight: `eth_chainId == 9800`; precompiles listed; ACC-G key `(true,1,len 2592,true)`; **`keccak256(pubkey)` equals the fingerprint file the guardian computed from its own key file (`tools fingerprint`, INV-19e, FR-29)**; balances; **guardian hygiene attestation (ADR-16, T-37/T-38): registered by its owner before any exposure of its classical key; PQ secret independent of the classical secret; ACC-G ≠ ACC-D; no outside social-recovery guardians** | none (reads) | all true; attestation and `guardianKeyHash` written to `deployments.json` |
| D1 | ACC-D opens a **short unscoped** window (contract creation is refused under `allowed_targets`, S-02): about 300 blocks, `maxTxs` = 8 (seven creations: D2 ×3, D3, D4, D4r ×2), value cap sized to fees | open | `fetchEvmWindow.live` |
| D2 | Deploy `DemoVaultV1`, `DemoVaultV2`, `MaliciousV2` implementations | — | code present; `_disableInitializers` (TC-I02 behaviour live via `eth_call`) |
| D3 | Deploy `TransparentUpgradeableProxy(V1, initialOwner = ACC-D, initData)`; read the ProxyAdmin from the ERC-1967 admin slot | — | admin slot ≠ 0; `PA.owner()==ACC-D` |
| D4 | Deploy `UpgradeLock(ACC-G, guardianKeyHash, proxy, PA, 9800)`. Its constructor reads the registry (A-06: the first mined use is the twin below; if the twin's deployment fails, stop) | — | getters match the **plan** (not only each other) |
| **D4r** | **Rehearsal twin (SG2-M04, ARM-9):** deploy a **throwaway** `TransparentUpgradeableProxy(V1, ACC-D, initData)` (`P_t`, its admin `PA_t`) and `R = UpgradeLock(ACC-G, guardianKeyHash, P_t, PA_t, 9800)` from the same build. In a **scoped** window `[PA_t, R, PA]` (three calls): `PA_t.transferOwnership(R)` (irreversible, but only for the throwaway); the guardian signs a rehearsal approval **for R** (`npm run approve -- --lock R --proxy P_t --implementation V2 --data initializeV2(…) --expect-nonce 0 …`) and ACC-D submits it to `R` | open (scoped) | the twin is armed and `R.nonce() == 1`; never use the real proxy or ProxyAdmin. **Record for K2:** every creation transaction hash (D2–D4r), the V1 state of `P_t` and `R.nonce() == 0` **before** submitting, the signed record, the rehearsal transaction hash, receipt and logs, and the V2 state after |
| **D4a** | **Arming gate ARM-1…ARM-9** (ARCHITECTURE §5.3, INV-20), `tools/src/arming.ts` `armingGate`: for the real lock ARM-1…ARM-8 and **ARM-8b** (it is unarmed and stops at its owner pre-check), for the twin ARM-1…ARM-8 armed, **ARM-9** (a junk approval reaches `pqcVerify` and is refused) and **ARM-9c** (the genuine approval ran). Both at **one pinned block**. Includes the preflight scan of the **current** implementation (ARM-5b; preflight is not built yet, so the gate cannot pass today). Also run `npm run live:verify` (19 public triples against the live `pqcVerify`, ARM-9d) in the same session. Block numbers recorded. **All of D4a is run by `npm run k2 -- gate` (§3c), which also enforces K2-1…K2-9 (ARCHITECTURE §5.3). Implemented and tested locally; not yet run on diana** | — | **any failure aborts; do not run D5**; redeploy the lock (cheap before D5) |
| D5 | `PA.transferOwnership(UpgradeLock)` (**migration**; closes the deployment gap T-29; irreversible, single-step `Ownable`), sent in the D4r scoped window. The lock address is read from the script's deployment record, never typed | — | ARM-10: `PA.owner()==lock`; slots unchanged; `lock.status()` all green and armed. **ARM-11:** a junk approval to the real lock is refused by `pqcVerify` (`InvalidPqcSignature`). A failure here is after the irreversible step: see ARCHITECTURE §5.3 *Residual risks* |
| D6 | Close the window (or let it expire); record the addresses to `docs/evidence/deployments.json` and `app/src/config/diana.json` | close | `found:false` or `live:false` |
| D7 | Bytecode match: `cast code` vs local `deployedBytecode` for each contract | — | match (immutables masked) |
| D8 | Open the **scoped operations window** just in time for the demos: `allowed_targets=[UpgradeLock, ProxyAdmin, Proxy]` (the realistic "operator window" a leaked key could abuse), small `maxTxs`, capped value | open | read-back shows the scope |

D4r, D4a and D5 run immediately after D4 in the same session, so the registry, the precompiles and the bindings cannot drift between the gate and the transfer (the residual gap is the time between the gate's block and D5's block; it is recorded). Until D5, ACC-D (a classical key) can upgrade; the docs say so plainly. The twin stays on chain as evidence; its proxy is not part of the product.

### 3a. Guardian approval signing (deployment rehearsals and demos)

`npm run approve` **requires `--expect-codehash`** (owner decision, 2026-11-26). The guardian computes it from their own build of the reviewed commit, not from any RPC or from the deployer:

```
forge build   # at the reviewed commit, committed foundry.toml
cast keccak $(forge inspect DemoVaultV2 deployedBytecode)
```

This equals `EXTCODEHASH` only for implementations without immutables (true for the demo vaults); for others compute it from a verified deployment of the same build.

It **also requires `--expect-nonce`** (K1-F03): the number of upgrades this lock has executed according to the guardian's **own record** (0 for the first upgrade; add one for each approval that was executed, including rollbacks). Do not take it from the RPC used for signing. To rebuild a lost record, count the lock's `UpgradeExecuted` events in the explorer or through a second, independent RPC.

**Time comes from the signing machine** (K1-F02): keep its clock synchronised. The deadline is this machine's time plus `--ttl` (at most 7 days), and signing is refused if the RPC's latest block time differs by more than 120 seconds. A refusal means a wrong clock, a stale or lying RPC, or a halted chain: find out which before retrying; there is no option to override it.

Then run `npm run approve -- --rpc … --lock … --proxy … --implementation … --data … --ttl … --expect-codehash 0x… --expect-nonce N --key-file …`, read the printed text, and type `APPROVE`.

### 3b. Window tooling (milestone J)

`cd tools && npm run window -- <command>`. **Every command is read-only or a dry run unless `--broadcast` is given**; a broadcast also needs `--key-file` (never the guardian's) and typing `BROADCAST`, sends at most one Native-lane transaction and pays 0.1 QOR.

| Step | Command |
|---|---|
| State | `status --address <relayer>` |
| D1 (deployment) | `open --address … --unscoped-for-deployment --blocks 300 --max-fee-gwei 255 --tx <gas> …` (one `--tx` per creation) |
| D8 (demos) | `open --address … --target <lock> --target <proxyAdmin> --target <proxy> --blocks … --max-fee-gwei … --tx <gas> … [--replace]` |
| LV-08 | `open --address … --target <lock> … --replace` |
| Before sending | `check --address … --target … --max-fee-gwei … --tx …` (exit 0 only if ready) |
| After | `close --address …` |
| A refusal | `classify --message "<chain error text>"` |

Rules the tool enforces: diana only; no empty recipient list without `--unscoped-for-deployment`; targets must have code; ≤ 1800 blocks and ≤ 20 txs (unscoped: ≤ 300 and ≤ 8); ≤ 5 QOR budget; budget = Σ ceil(value + gas × fee cap) per planned tx; the account's sequence must equal its pending EVM nonce; the read-back must equal the request; an unknown broadcast outcome is never resent. Send follow-up EVM transactions with gas limits and fee caps no higher than planned, starting at the printed `nextNonce`.

**If a broadcast fails** (K1-F01, SG2-M01): the hash is printed (`SUBMITTING tx …`) before the node answers, and a JSON report on stdout gives `state` and `txHash` (SHA-256 of the exact bytes sent, computed locally). If the endpoint answered with a **different** hash it is reported separately as `endpointReportedHash` and never replaces `txHash`. Every state except `not-sent` rests on what one untrusted endpoint said (T-31).

| `state` | Exit | Meaning | What to do |
|---|---|---|---|
| `not-sent` | 1 | Nothing was handed to the endpoint | Plan again |
| `refused-before-execution` | 1 | The endpoint **says** it refused the transaction at its first check | Before planning again, confirm **from an independent source** (explorer or a second RPC) that the account sequence is unchanged and no window changed |
| `rejected-by-chain` | 1 | The endpoint reported a failed execution **for exactly our hash** | Read the reason; confirm the sequence from an independent source; then plan again (a mined failure consumes the nonce) |
| `outcome-unknown` | **3** | No trustworthy answer: none, a timeout, a thrown error, or an answer about another, missing or malformed hash | **Do not resend.** Look up `txHash` (and `endpointReportedHash`, if any) in the explorer, then `window status` and the account sequence from an independent source; close the window if its scope is wrong |
| `applied-unconfirmed` | **3** | Success was reported for our hash, but reading it back failed or did not match | Same as `outcome-unknown` |

All reads are bounded (60 s; SG-2): a stalled endpoint ends the command with an error instead of hanging it. After a failed broadcast the process can still wait up to 60 s for an upstream poll timer before exiting; the report is printed first.

### 3c. K2 orchestration and gate (`tools/src/k2`)

**Orchestration** (`orchestrate.ts`): `deployStack` runs D2…D4 and D4r with an injected sender, journals each hash before waiting, and sends exactly one ownership transfer, that of the **throwaway** twin's ProxyAdmin. `snapshotTwinV1` records the twin's V1 state; the guardian signs the rehearsal approval out of band (§3a, `--lock` = twin); `submitRehearsal` checks that record before sending it. **A live diana sender (deployer key file, scoped window) is not built.**

**Gate** (read-only; no key, nothing sent; there is no `--lock` option):

```
cd tools
npm run k2 -- pins                       # the local build must equal the committed pins
npm run k2 -- preflight --rpc <url> --address <implementation>
npm run k2 -- gate --plan plan.json --record record.json --fingerprint guardian.json \
    --rpc <url> --second-rpc <independent url> --out docs/evidence/<date>-k2.json
```

`plan.json` is the owner's intent (`qorsentinel.k2-plan/v1`: deployer, guardian, vaultOwner, depositCap); `record.json` is the orchestrator's output (`qorsentinel.k2-record/v1`). The gate refuses a dirty working tree, writes an evidence file for a pass or a failure (never overwriting one) and prints the unsigned transfer call without sending it. A run whose sources are all local is recorded as T1; a live (T3) run must also find the pinned diana anchor block (K2-R14).

**Duties of the D5 sender (not built).** Send the printed call only if: its own endpoint reports chain 9800 **and** `gateBlockHash` at `gateBlock`; its clock and the chain head are before `notAfter`; `from` is the deployer key and its pending nonce is the next one; `to` and `data` are sent byte for byte with value 0. Otherwise run the gate again. After sending: ARM-10/11 (`checkAfterTransfer`).

**Disposable demonstration stack (ADR-22):** deployed by the scoped demo sender, not by the K2 flow above (§3d). It is not K2-gated and the K2 gate rejects its record.

**Single-operator mode of K2:** not available. Proposed only ([ADR-21](DECISIONS.md)); it needs owner approval, and same-operator endpoints are never treated as independent.

### 3d. Demonstration-stack sender (`tools/src/demo`, ADR-22)

`npm run demo -- budget | plan | check | send | evidence`. `budget`, `plan`, `check` and `evidence` open no key file and send nothing. **Live sending exists but has never been run on diana; each funded step needs the owner's approval.** Checks, cost estimate and the live session steps: [docs/evidence/DEMO](evidence/DEMO/README.md); output format: [SCHEMA](evidence/DEMO/SCHEMA.md).

| Gate of `send` | Rule |
|---|---|
| Explicit | `--broadcast`, an interactive terminal and the typed phrase `SEND <phase> <digest>` bound to that exact plan; there is no `--yes`, `--send` or key argument |
| Code | Clean working tree; the plan's transactions, window need and expiry are re-derived from the pinned build |
| Key | Read only after those gates, from a file outside the repository (0600, diana, not the guardian's, address equal to the planned deployer) |
| Chain, before every transaction | Identity (9800 and anchor block), expiry (300 s; scenarios 900 s), sequence = nonce, window scope exact and size tight, gas price and balance within caps |
| Never resend | Hash journalled before one request; any doubt is outcome-unknown and stops; a mined or unclear step is never repeated. The full result is journalled before `--out` is written; a stopped deployment writes a partial record |
| Read retries (`retry.ts`) | Read-only requests only, and only on connection failures, timeouts and HTTP 429/502/503/504: at most 3 attempts, none starting after 30 s or, before a hand-over, past the plan's expiry. An answer from the node, a redirect or a certificate error is never retried. Signing and broadcasting are never retried. Expiry is checked again, and checks older than 60 s are refused, immediately before signing and again immediately before every hand-over; the age starts at the first check the send rests on: the first arming check, the scenarios' opening checks (stack, provenance, verification calls) for the first scenario, and LV-08's provenance check. Before every scenario the armed state, the marker and the vault balance (at most the opening's plus this run's deposit) are checked again; LV-08 re-reads the marker. Arming reads at the pinned block run in parallel (at most 6) and are made once each; the block's hash is checked again afterwards. The budget and expiry are checked again after each retry wait. Every message is built by an allow-list template (`demo/safe.ts`): values are admitted only as numbers, hex, listed identifiers or already-safe text; any other string, including a path or a token, is shown as `[redacted]`. Errors of other modules become fixed texts, error names, codes and HTTP status. Endpoints other than the known diana hosts are named only by role; journal URLs are cut to their origin. Failed reads are logged (method, endpoint origin, error names and codes) to stderr and the send journal. A failure before the hand-over is `not-sent`; after it, `outcome-unknown`. The window tool (`npm run window`) has no retries |
| Value-free arming | The vault is empty at the arming checks, just before the transfer and at the arming block; otherwise the transfer is refused, or the armed stack is reported unusable |

**Isolation.** The sender creates the demo proxy with the owner `0x…de300001` (demonstration marker) and refuses to arm, operate or narrow a window for any stack that lacks the marker or was not created by exactly the transactions its record derives. The K2 plan rejects the marker. The vault may hold at most the 0.01 test QOR the demonstration deposits.

**Stops are final for the stack.** The operations run needs a freshly armed V1 and has no resume: after a stop part-way, record what happened and, if the demonstration must be repeated, deploy a new stack.

## 4. Smoke and security acceptance tests (milestone L)

Run by `tools/demo` scripts; each writes `docs/evidence/<date>-<id>.json` (tx hash, block, status, gasUsed, implementation slot before/after, RPC, commit).

| ID | Scenario | Expected |
|---|---|---|
| LV-01 | `eth_call pqcVerify` with a valid prefixed message | `true` |
| LV-03 | ACC-D (simulating the leaked classical admin key) → `PA.upgradeAndCall(proxy, MaliciousV2, 0x)` | mined, status 0 (`OwnableUnauthorizedAccount`); implementation unchanged |
| LV-04 | ACC-D → `lock.executeUpgrade(MaliciousV2, 0x, d, randomSig)` | status 0 `InvalidPqcSignature` |
| LV-05 | Genuine guardian approval for V2, submitted with MaliciousV2 | status 0 |
| LV-06 | Genuine approval for V2 + `initializeV2(42)`, submitted with modified calldata | status 0 |
| LV-02 | Genuine approval submitted correctly (by ACC-D as relayer). This is a **permitted submission** by an account that is not the guardian (QS-F06); the evidence states the submitter and the guardian separately | status 1; implementation == V2; `version()=="2"` (reinitialiser ran through the approved calldata); nonce 1 |
| LV-10 | In the D8 window, ACC-D calls `initializeV2` directly through the proxy after LV-02 | mined, status 0 (`InvalidInitialization`: the `reinitializer(2)` modifier runs before the caller check); state unchanged (ADR-18) |
| LV-07 | Same approval resubmitted | status 0 |
| LV-08 | Switch to a window scoped to `[UpgradeLock]` only; ACC-D sends 1 wei to another address | refused by the chain (the demonstration sender records the recognised refusal kind and recipient, not the RPC's own text) |
| LV-09 | Final `lock.status()`, slots, owner | all green |

If a reverting tx cannot be mined (G0C-14 fallback), record the `eth_call` revert at the current block plus the explanation, and label it as a simulation.

## 5. Frontend configuration and hosting

`app/src/config/diana.json` (generated by D6, committed: public addresses only). Build with `npm run build`. Deploy to GitHub Pages from CI on tag (D-06). Verify the hosted page reads the same addresses as the evidence.

## 6. Verifying that the deployment matches reviewed code

1. The release tag points to the commit that was reviewed (CI + Codex).
2. `forge build` at that tag, with the committed `foundry.toml`, reproduces `deployedBytecode` and equals `cast code` (immutables masked), recorded in evidence (D7).
3. The constructor arguments recorded in evidence equal the getters.
4. README lists the addresses, tag and evidence links. QCAI Stage 2 ran on the same source (flattened at the tag).

## 7. Failure handling and redeployment

| Failure | Action |
|---|---|
| Any D-step check fails | Stop; do not continue to the next step; record it; diagnose (2 attempts max) |
| Window refused | Parse the RPC error text (the SDK class mislabels scope refusals, X-15); re-open with corrected bounds |
| Guardian key rotated, lost or mis-pinned after D5 | The lock is permanently inert; there is no in-MVP recovery (ARCHITECTURE §5.4, D-12). Redeploy the whole demo set with a new guardian and mark the old set **superseded** |
| Wrong binding in the lock | Deploy a new lock **before** D5 (cheap; D4a exists to catch it). After D5 the lock owns PA; recovery needs a PQ-approved exit (FR-15, Could) → otherwise redeploy the whole demo set and mark the old set **superseded** in deployments.json |
| Remediation after L changes contracts | Redeploy the full set (D0–D8), rerun the LV scripts, mark the old addresses superseded; README shows only the current set + history |

## 8. Evidence collection

`docs/evidence/` holds `deployments.json`, `<date>-<scenario>.json`, `0C/*.md`, and screenshots without secrets. Every file includes `commit`, `rpc`, `chainId`, `blockNumber`, and `timestamp`. Agents may only write values returned by the chain or tools in the same run (INV-18).

## 9. Not production readiness

A successful testnet demonstration does not imply production readiness: no independent audit, no multi-guardian recovery, no exit path (FR-15), precompiles inactive on mainnet. SECURITY.md lists these.

## 10. Phase 0C live lessons that change this procedure (2026-11-25)

Source: [evidence/0C/G0C-09-16-accounts-and-transactions.md](evidence/0C/G0C-09-16-accounts-and-transactions.md).

1. **Evidence for refusals.** The chain refuses out-of-scope and no-window EVM txs *at broadcast*; no tx hash exists. A **mined** refusal exists only for an in-scope call that reverts. Therefore the classical-key attack scenarios (LV-03…LV-07) must target addresses that are in `allowed_targets` (the D8 operations window already lists UpgradeLock, ProxyAdmin and Proxy); they are mined with status 0 and carry a hash. LV-08 (off-target) is evidenced by the RPC error text, the window read-back and an unchanged state read.
2. **Gas limits.** Receipts show `gasUsed` = 50% of the gas limit. Set tight explicit limits from `eth_estimateGas` (+ ~20% margin) for every tx; never use generous round numbers.
3. **Window budget.** `maxValue` must cover Σ(gasLimit × maxFeePerGas) of every planned tx (≈ 255 gwei fee cap observed from viem). Rejected txs do not consume budget; mined reverts do (and count towards `maxTxs`).
4. **Nonce discipline.** Native sequence = EVM nonce. Every window open/close and registration advances it; read the pending nonce after each native tx.
5. **Replacing windows.** D1 (unscoped, for creation) must be replaced by D8 (scoped); the unscoped window must not be left open.
6. **Account hygiene.** The Phase 0C accounts were scratch accounts. Product accounts are created fresh, with the ADR-16 attestation recorded in `deployments.json` (INV-19 proposal pending owner review).
7. **Rejection parsing.** Parse the chain's message text; the SDK class `exhausted` also covers scope refusals.
