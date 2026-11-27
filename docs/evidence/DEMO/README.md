# Evidence: disposable demonstration-stack sender (run 2026-11-27)

The implementer's own runs. **Not independently reviewed. Nothing was sent to diana**: no key file opened, no broadcast, no ownership transfer, no commit of this work. Tiers: **T1** local anvil with mocked precompiles; **T3** only the read-only gas-price query below.

## What was built (uncommitted)

| Part | File |
|---|---|
| Plan and checks (read-only) | `tools/src/demo/plan.ts` |
| Execution with an injected signer and broadcaster; one-request broadcaster; journal | `tools/src/demo/execute.ts` |
| Build and the separate `MaliciousV2` pin | `tools/src/demo/build.ts`, `tools/pins/demo-pins.json` |
| Command line, **dry run only** (`budget`, `plan`, `check`); refuses `--broadcast`, `--key-file`, `--private-key`, `--send` | `tools/src/cli/demo.ts` |
| Tests; mutation set `demo` | `tools/test/e2e/demo.e2e.ts`; `docs/evidence/SG2R/mutation/tools-mutants.mjs` |

**Execution is not wired to the command line.** `executeDeploy` and `executeArm` run only from tests on a local node. The K2 gate, its pins and its record are unchanged; the K2 gate rejects the demonstration record.

## What is checked before every transaction

Network identity (chain 9800, the pinned diana anchor block, REST `qorechain-diana`); build pins (K2 pins plus `MaliciousV2`); the transaction re-derived from the pins (the plan file is not trusted); the signed bytes (fields, sender); plan expiry (300 s) and the plan block still canonical; account sequence = pending nonce = planned nonce; window scope (unscoped for creations; exactly the demo `ProxyAdmin` for arming), size (no more than one spare slot or one spare cost) and at least 60 blocks left; gas price ≤ fee cap; balance ≥ maximum cost; hard caps (300 gwei, 2 QOR). Arming adds: the record matches its creation transactions, the vault holds no value, preflight, ARM-1…ARM-8b, then ARM-10/11.

**Never resends:** the hash is journalled before one request; any error, other hash or missing receipt is "outcome-unknown" and stops the run; a partial run says earlier steps were sent; a journal file is never reused; the next run fails on the nonce.

## Results

| Check | Tier | Result |
|---|---|---|
| `demo.e2e.ts` | T1 | 12/12 |
| `demo` mutation set (20) | T1 | **20/20 killed**. The first run left 5 survivors (pins, expiry, redirect, other-hash reason, native balance): gaps in my tests; isolating tests added and the five rerun ([results](results/)). The usual limits apply: a transient failure can count as a kill |
| Typecheck, ESLint, Prettier | static | clean |
| diana `eth_gasPrice` / base fee (one read each, 2026-11-27) | T3 read-only | 112.5 gwei / 100 gwei |

Gas measurement script (local only): [measure-gas.mjs](measure-gas.mjs), output [results/local-gas-used.json](results/local-gas-used.json). File hashes: [manifest.txt](manifest.txt).

## Estimated cost (not measured on diana)

Gas used was measured on a **local node with mocked precompiles**; diana charges `max(used, limit / 2)` (Phase 0C receipts).

| Step | Gas used (local) | Gas limit | Window charge at 150 gwei (uqor) |
|---|---|---|---|
| DemoVaultV1 | 357,972 | 470,000 | 70,500 |
| DemoVaultV2 | 475,831 | 620,000 | 93,000 |
| MaliciousV2 | 392,141 | 510,000 | 76,500 |
| Proxy (+ProxyAdmin) | 655,496 | 860,000 | 129,000 |
| UpgradeLock | 1,789,535 | 2,350,000 | 352,500 |
| Arm (`transferOwnership`) | 28,621 | 60,000 | 9,000 |

- **Expected EVM fees:** about **0.42 QOR** (3,700,975 gas charged at 112.5 gwei).
- **Native window fees:** three transactions at 0.1 QOR (open unscoped, replace by scoped, close): **0.3 QOR**.
- **Expected total:** about **0.72 QOR**. **Upper bound** (fee caps): about **1.03 QOR** (window budgets 0.7215 + 0.009, plus 0.3).
- The lock's constructor gas on diana is unknown (A-06): the local mock reads its key from storage, so the real figure is likely lower, but unproven.

## Exact prerequisites for live execution

1. Owner approval to **enable live sending**: add deployer key-file loading and a `--broadcast` confirmation that calls `executeDeploy`/`executeArm` (not built), and approve each funded step.
2. ~~Owner confirmation that INV-20 does not apply to this disposable stack~~ (confirmed 2026-11-27; INVARIANTS.md).
3. A committed, clean tree containing the sender; `forge build`; `npm run k2 -- pins` matches.
4. Deployer ACC-D: PQ key registered (needed to open windows); funded (at least 1.1 QOR; about 94 QOR was last read on 2026-11-26).
5. Guardian ACC-G: registered and proven key; a **fingerprint file made by the guardian from their own key file** (`npm run fingerprint`), outside the repository.
6. Session, in order, each step watched:
   - `npm run demo -- budget --phase deploy`
   - open the **unscoped** window: `npm run window -- open --address <deployer> --unscoped-for-deployment --blocks 300 --max-fee-gwei 150 --tx 470000 --tx 620000 --tx 510000 --tx 860000 --tx 2350000` (dry run; add `--broadcast --key-file` only with approval)
   - `demo plan --phase deploy` **after** the window is open (the window transaction advances the nonce), then `demo check`, then execute within 300 s
   - replace it with a window scoped to the new `ProxyAdmin`: `window open --target <proxyAdmin> --blocks 300 --max-fee-gwei 150 --tx 60000 --replace`
   - `demo plan --phase arm --record <record>`, `demo check`, execute; **close the window**
7. **A-06:** if the lock creation fails, stop and ask; do not remove the constructor check.
8. Afterwards: record hashes and addresses; check them in the explorer (the single-operator assumption applies, ADR-22).

## Not covered

The demonstration scenarios themselves (an approved upgrade, the refused attempts) are **not** in this sender: the approval CLI exists, but nothing here submits or records those transactions on diana. A live receipt, log and window shape from the sender's point of view is unverified.
