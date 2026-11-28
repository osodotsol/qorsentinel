# Evidence: disposable demonstration stack — sender and scenarios (runs 2026-11-27)

The implementer's own runs, plus a pre-deployment review by the same tool ([2026-11-28](../../reviews/2026-11-28-DEMO-live.md): no Medium or higher; DR-01…DR-04 fixed). **Not independently reviewed. Nothing was sent to diana**: no real key file opened, no broadcast, no ownership transfer. Tiers: **T1** local anvil with mocked precompiles (the guardian's ML-DSA-87 signature is genuine, made with a public test key and also verified offline); **T3** only the read-only gas-price query.

The dry-run sender is committed (`c3a8673`). Live sending, the scenarios and the evidence format are committed in the commit after `c3a8673` that adds the 2026-11-28 review (nothing was sent).

## What exists

| Part | File |
|---|---|
| Plans and checks (deploy, arm, scenarios, LV-08) | `tools/src/demo/plan.ts` |
| Sending, journal, one-request broadcaster, provenance and arming | `tools/src/demo/execute.ts` |
| Scenarios, LV-08, evidence file | `tools/src/demo/scenarios.ts` |
| Approval gates, deployer key loading | `tools/src/demo/live.ts` |
| Command line `budget`, `plan`, `check`, `send`, `evidence` | `tools/src/cli/demo.ts` |
| Build and `MaliciousV2` pin | `tools/src/demo/build.ts`, `tools/pins/demo-pins.json` |
| Tests; mutation set `demo` | `tools/test/e2e/demo.e2e.ts`; `docs/evidence/SG2R/mutation/tools-mutants.mjs` |
| Output format for the console | [SCHEMA.md](SCHEMA.md) |

The K2 gate, its pins and its record are unchanged except one **stricter** rule: the K2 plan now rejects the demonstration marker as a vault owner. `contracts/src` is unchanged.

## Safety rules

- **Gates of `send`** (before any key file is read): `--broadcast`, interactive terminal, clean tree, plan re-derived from the pins, typed phrase `SEND <phase> <digest>`.
- **Before every transaction:** chain 9800 and diana anchor block, REST `qorechain-diana`, build pins, plan expiry (300 s; scenarios 900 s) and plan block canonical, account sequence = pending nonce = planned nonce, window scope exact and size tight (at most one spare slot or cost) with ≥ 60 blocks left, gas price ≤ cap, balance ≥ maximum cost, signed bytes equal the plan. Caps: 300 gwei, 2 QOR per plan.
- **Budget:** each phase needs its own scoped window sized to exactly that phase (below). Windows are opened with the existing window tool, never by this sender.
- **Never resends:** hash journalled first, one request; any doubt stops. A run does not resume. The complete result is journalled before `--out` is written; a deployment that stops after a hand-over writes a partial record (not a demonstration record).
- **Value-free arming:** the vault must be empty at the arming checks, at the latest block before the transfer and at the arming block (otherwise the stack is reported unusable).
- **Isolation:** demo proxy owner = marker `0x00000000000000000000000000000000de300001`; arm, scenarios and LV-08 require the marker and creation transactions matching the record; scenarios require the armed stack, fresh V1 and a vault holding at most 0.01 test QOR.
- **Scenarios:** simulated first and sent only if the simulation gives the expected result; receipt, revert reason (replayed) and state before/after compared; first mismatch stops.

## Scenarios (T1 result: all matched)

| ID | Action | Expected and observed locally | Gas used (local mock) |
|---|---|---|---|
| LV-01 | `pqcVerify` true; false with one bit flipped (`eth_call`) | as expected | – |
| D0 | Deposit 0.01 | success | 72,090 |
| LV-03 | Classical key → `ProxyAdmin.upgradeAndCall` | `OwnableUnauthorizedAccount` | 24,983 |
| LV-04 | Forged signature | `InvalidPqcSignature` | 407,151 |
| LV-05 | Genuine approval, malicious implementation | `InvalidPqcSignature` | 407,473 |
| LV-06 | Genuine approval, changed calldata | `InvalidPqcSignature` | 407,485 |
| LV-02 | Genuine approval | upgrade to V2, nonce 1, deposits preserved | 472,017 |
| LV-10 | Direct `initializeV2` | `InvalidInitialization` | 28,854 |
| LV-07 | Replay | `InvalidPqcSignature` | 407,473 |
| LV-08 | Transfer outside the window | refused (local **stand-in** error text modelled on Phase 0C), nonce unchanged | not mined |
| LV-09 | Final status, owner, version | green | – |

The window, the REST answers and the LV-08 refusal are stand-ins: anvil has no windows. The mock registry costs far more gas than the real one and the mock verifier far less, so diana gas will differ.

## Results

| Check | Tier | Result |
|---|---|---|
| `demo.e2e.ts` | T1 | 25/25 ([summary](results/demo-e2e-summary.txt)); after the 2026-11-28 review fixes **26/26** ([review run](results/review-2026-11-28.txt)); after round 2 **29/29** ([round 2](results/review-2026-11-28-round2.txt)) |
| `demo` mutation set (40; 47 defined since the review) | T1 | Round 2: S-19 (retargeted) and S-41…S-47 **8/8 killed** by a targeted script ([script](targeted-mutants-2026-11-28.mjs); the SG2R runner's 300 s file limit no longer fits this file here). Before the review fixes, **40/40 killed**: full run of 39 gave 36 killed, 3 survivors ([first run](results/mutants-scenarios-first.txt)); they were gaps in my tests; tests added, the 3 and 1 new mutant rerun, 4/4 killed ([rerun](results/mutants-scenarios-rerun.txt)). The full per-mutant log of the first run was overwritten by the rerun. A transient failure can count as a kill |
| Unit tests; `k2`, `approve`, `arming` e2e | T1/T2 | 129/129; 22/22, 1/1, 1/1 |
| Typecheck, ESLint, Prettier (`src`, `test`), build pins | static | clean / match |
| `k2` mutation set (45) after the marker rule | T1 | patterns still match; full set **not rerun**. Review 2026-11-28: K-30 and the new K-46 (marker rule) 2/2 killed |
| Foundry tests | T1 | **not rerun** (no contract change) |
| diana `eth_gasPrice` / base fee (one read each) | T3 read-only | 112.5 gwei / 100 gwei |

**Reproducing:** the e2e test deploys from `contracts/out`; run `forge build` first. A stale build (a mock precompile older than `cf8330d`) makes 22 of the tests fail with "pqcKeyStatus gave no answer" (review [DR-04](../../reviews/2026-11-28-DEMO-live.md)).

Earlier dry-run-only results: `results/mutants-first-run.txt`, `results/mutants-rerun-survivors.txt`. Deployment gas script: [measure-gas.mjs](measure-gas.mjs), [output](results/local-gas-used.json). File hashes: [manifest.txt](manifest.txt).

## Cost of the complete demonstration (estimate, not measured on diana)

diana charges `max(gas used, gas limit / 2)`; a mined revert is charged the same way. Gas used is the local figure; price 112.5 gwei; each window transaction costs 0.1 QOR.

| Item | Expected | Upper bound at 150 gwei |
|---|---|---|
| Deploy (5 creations) + arm | 0.416 QOR (3.70 M gas) | 0.731 QOR |
| Scenarios (8 transactions, 5 of them deliberate reverts) | 0.258 QOR (2.29 M gas) | 0.519 QOR |
| Deposit left in the demo vault | 0.010 QOR | 0.010 QOR |
| LV-08 (refused, not mined) | 0 | 0.005 QOR |
| Window transactions: open, 3 replacements, close | 0.500 QOR | 0.500 QOR |
| **One clean run** | **≈ 1.18 QOR** | **≈ 1.77 QOR** |
| Lock creation fails (A-06), extra | ≈ 0.54 QOR | ≈ 0.9 QOR |
| A stop during the scenarios, then a whole new stack | ≈ +1.2 QOR | ≈ +1.8 QOR |

**Budget two full runs: ≈ 2.4 QOR expected, ≈ 3.6 QOR at the caps.** About 94 QOR was last read on the deployer (2026-11-26). Not included: any account or key registration still needed. If the real verification is cheaper than the mock (planning figure about 300–450k per `executeUpgrade`), the scenarios cost slightly less.

## Prerequisites and live session

1. Owner approval for **each funded step** (and for reading the deployer key file).
2. Commit this work; clean tree; `forge build`; `npm run k2 -- pins` matches; clock synchronised.
3. Deployer: PQ key registered, funded. Guardian: registered, proven key; **fingerprint file made by the guardian** (`npm run fingerprint`), outside the repository. Records, plans, journals and results also stay **outside the repository** until reviewed (an untracked file makes the tree dirty and `send` refuses).
4. For each phase: open the window → `demo plan` (after the window, which uses a nonce) → `demo check` → `demo send --broadcast --key-file …`. `<w>` below is `npm run window --`; every window command is a dry run until `--broadcast --key-file` is added.

| Phase | Window command |
|---|---|
| deploy | `<w> open --address <deployer> --unscoped-for-deployment --blocks 300 --max-fee-gwei 150 --tx 470000 --tx 620000 --tx 510000 --tx 860000 --tx 2350000` |
| arm | `<w> open --address <deployer> --target <proxyAdmin> --blocks 300 --max-fee-gwei 150 --tx 60000 --replace` |
| scenarios | `<w> open --address <deployer> --target <lock> --target <proxyAdmin> --target <proxy> --blocks 900 --max-fee-gwei 150 --tx 120000:10000000000000000 --tx 120000 --tx 600000 --tx 600000 --tx 600000 --tx 700000 --tx 120000 --tx 600000 --replace` |
| lv08 | `<w> open --address <deployer> --target <lock> --blocks 300 --max-fee-gwei 150 --tx 30000:1 --replace` |
| end | `<w> close --address <deployer>` |

5. Before the scenarios the **guardian** signs, on their own machine, with a lifetime well above 30 minutes: `npm run approve -- --lock <lock> --proxy <proxy> --implementation <v2> --data <initializeV2(cap), e.g. cap = 1e18> --ttl 14400 --expect-codehash <keccak of V2 runtime from their own build> --expect-nonce 0 --key-file … --out approval.json --rpc <url>`. The cap must be at least 0.01 QOR. Then `demo plan --phase scenarios --record … --approval approval.json …`.
6. **A-06:** if the lock creation fails, stop and ask; do not remove the constructor check.
7. Afterwards: `demo evidence --record … --arm … --scenarios … --lv08 … --out …`; check hashes in the explorer; commit the evidence file.

## Limits

- Single operator (ADR-22): every chain fact, including revert reasons and the LV-08 text, is that operator's claim.
- Never run on diana: real window behaviour from this sender, historic `eth_call` for revert reasons, receipt shapes, real `executeUpgrade` gas and the 600k/700k limits are unproven there.
- No resume after a part-way stop.
- LV-05 publishes the genuine signature before LV-02; anyone could then submit the approved upgrade first. It would be the approved upgrade, and LV-02 would stop on its simulation.
- The LV-08 signed transaction (1 wei) stays valid until its nonce is used.
- The evidence builder trusts the result files it is given; it checks stack, tier and source, not their contents.
