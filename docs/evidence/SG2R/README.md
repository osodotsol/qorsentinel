# SG-2 remediation evidence (run 2026-11-27)

Implementer's own runs (Claude Code). **Not an independent review**: the re-review package for Codex is [docs/reviews/2026-11-27-SG2R-remediation-package.md](../../reviews/2026-11-27-SG2R-remediation-package.md). Base commit `f83b521`, plus the uncommitted remediation; file hashes are in [remediation-manifest.txt](remediation-manifest.txt). Findings being remediated: [SG-2 report](../../reviews/2026-11-27-SG2.md). Tiers: **T1** mocked precompiles; **T2** real ML-DSA-87 produced and verified by the SDK; **T3** live diana (**not run**).

There was no deployment, broadcast, transaction, key generation, dependency install, commit or push. `contracts/src` is byte-identical to `f83b521` ([hashes](results/final/tree.txt)). Lockfiles are unchanged.

**Update 2026-11-27 (owner):** the ADR-19 amendment, shown as *Proposed* below, is accepted for the testnet MVP with the K2 pre-transfer gates; SG-2 is closed in a limited scope ([dispositions](../../reviews/2026-11-27-SG2R-ChatGPT-dispositions.md)).

## Changes

| Finding | Change | Regression tests |
|---|---|---|
| SG2-M01 | `send()` (`tools/src/window/lifecycle.ts`) classifies a failure as a chain rejection only when the endpoint's answer names **exactly** the locally computed hash (`responseHash`, `endpointReportedHash`). A missing, malformed or different hash, or a thrown or odd answer, gives an unknown outcome (exit 3), keeps the local hash and records the reported one separately. A CheckTx refusal is described as the endpoint's claim. Nothing is resent | `tools/test/window.test.ts` "SG2-M01 …" (matching-hash rejection control included) |
| SG2-M02 | `contracts/script/check-storage-layout.mjs` compares type structure recursively: encoding, mapping key and value, array base and length, struct members' slot, offset and type, and ERC-7201 namespaces. It never compares compiler type IDs. The self-test runs on real compiled probes | `contracts/test/layout/LayoutProbes.sol`, `script/test-storage-layout-check.mjs` (7 accepted, 19 rejected) |
| SG2-M03 | New strict mutation kit [mutation/](mutation/). A KILLED verdict needs a named failing test. BROKEN, TIMEOUT and INVALID are never kills and make the runner exit non-zero. Every run starts with a baseline. Sources are restored also on a signal. The H6 runner is bounded. `run.sh` guards the scratch path. The K1R kit is left untouched | `mutation/runner-selftest.mjs` (53 checks), real-forge controls |
| SG2-M04 | ARM-9 replaced by an achievable sequence: ARM-8b (the real lock, unarmed, answers `AdminNotOwnedByLock`), ARM-9 and ARM-9c on a rehearsal twin bound to a throwaway proxy, ARM-9d public-fixture live probes, and ARM-11 after the transfer. The constructor check and the owner pre-check are kept. Implemented in `tools/src/arming.ts`; spec in ARCHITECTURE §5.3 and DEPLOYMENT §3b; ADR-19 amendment *Proposed* | `tools/test/arming.test.ts`, `tools/test/e2e/arming.e2e.ts` (local anvil, real owner states, every pre-transfer abort) |
| SG2-L01 | `MockPqcPrecompile` BY_INPUT mode: answers depend on the queried account and input. Constructor, execution and `status()` are tested with different tuples for the guardian, zero, the deployer and another account | `contracts/test/regression/SG2Regression.t.sol` (7 tests) |
| SG2-L02 | `checkApprovalRecord` (`tools/src/approve.ts`) rebuilds the canonical message and calldata hash from the displayed fields, checks the schema, field ranges and the key hash, then verifies. `verifySignedApproval` now returns true only if the record passes `checkApprovalRecord`. **`guardian` is unauthenticated display metadata** (not signed, not bound to the key offline; SG2R R-L01) | `tools/test/fixtures.test.ts` "SG2-L02 …" (each displayed field altered fails) |
| SG-2 residual | Bounded SDK and REST reads (`boundedFetch`, `boundGlobalFetch`, `readTimeoutMs` in `tools/src/window/native.ts`), used by the window CLI. The environment can only shorten the deadline | `tools/test/reads.test.ts` |

Documentation updated: ARCHITECTURE §5.3, DEPLOYMENT §3/§3b, TESTING_STRATEGY (TC-I04, runner integrity), PRODUCT_REQUIREMENTS FR-24/28, DECISIONS (ADR-19 amendment, *Proposed*), SOURCES E-29…E-31, THREAT_MODEL §8, README, SECURITY.

## Regression (fresh WSL copy of the final working tree; logs in [results/final/regression/](results/final/regression/))

| Check | Tier | Result |
|---|---|---|
| `forge build --sizes` / `fmt --check` / `lint` | static | pass; no warnings, no lint output |
| `forge test --fuzz-seed 1`; `--brutalize --fuzz-seed 7` | T1 + T2 | **193/193; 193/193** (K1R: 186) |
| Fuzz `^testFuzz`, 100,000 runs, seed 1001 | T1 | **25/25** |
| Invariants 1024 runs × depth 128, seeds 1, 7, 77 | T1 | pass; 131,072 calls per seed (393,216 in total), **0 reverts** |
| Coverage (`--no-match-test test_Gas_UpgradeMessage`, K1-I01) | T1 + T2 | **100%** lines, statements, branches and functions of all six `src` units (ApprovalMessage has no branches); 191 pass, 1 skipped by design (the T2 runtime-match test skips under coverage) |
| Gas | T1 | `executeUpgrade` derived total about **453,165** (estimate from mock stand-ins, not live; unchanged from K1R) |
| Storage-layout self-test; gate | T1 | **7 accepted / 19 rejected** as expected (CLI exit codes checked); both demo pairs ok |
| Typecheck, ESLint, Prettier | static | pass |
| `npm test` | T1 + T2 | **99/99**, 0 skipped (K1R: 85) |
| `npm run test:e2e` (local anvil) | T1 | **2/2** (approve; arming rehearsal) |
| `npm audit --omit=dev --audit-level=high` | metadata | 0 vulnerabilities |
| Gitleaks 8.30.1 history (9 commits) | static | **no leaks** |
| Gitleaks on the 67 changed and untracked files | static | **2 findings, both public text, neither a secret**: (1) `docs/DEPLOYMENT.md:12`, the known K1-F04 false positive #5 (line unchanged; commit-pinned, so history scans skip it); (2) `docs/reviews/2026-11-27-SG2.md:318`, the reviewer's synthetic public canary quoted in prose. **(2) will fail the CI history scan if that report is committed as is** (owner decision; see the package §7). **Superseded 2026-11-27:** the literal canary was removed from the report (owner-directed redaction); see [SG2R-ChatGPT](../SG2R-ChatGPT/README.md) |
| Gitleaks synthetic canary (throwaway directory) | static | detected, exit 1 |
| Slither | — | **not rerun**: `contracts/src` unchanged since the K1 run |
| Live diana | T3 | **not run** |

## Mutation (kit: [mutation/](mutation/); raw output: [results/](results/))

```
bash docs/evidence/SG2R/mutation/run.sh curated|controls|systematic [files…]|replay <cache>|h6|survivors|signing|window [regex]|arming|selftest
```

The campaign ran in two parts. The **frozen** part ([results/frozen/](results/frozen/)) ran on a copy taken before the last test fixes. The **final** part ([results/final/](results/final/)) ran on a fresh copy of the final tree: every suite whose tests changed after the freeze, the interrupted systematic files, and the controls. The only test changes after the freeze were: one added contract test (additive); `reads.test.ts` (a `within()` helper that fails by name on a hang, and a long deadline in the caller-abort test); and `arming.e2e.ts` (isolating cases for ARM-4, ARM-6 and ARM-8). A frozen result is reused only where its tests are unchanged, or changed only by addition.

| Set | Run on | Result | Survivors |
|---|---|---|---|
| Runner self-test | final | **53 checks pass** | — |
| Real-forge controls | final | baseline 193; C1 survives, C2 INVALID, C3 killed by a named test: **CONTROLS OK** | — |
| Systematic, 587 mutants | frozen (UpgradeLock, PqcPrecompiles) + replay of their 52 survivors on final + demo files on final | **514 killed, 53 survived, 20 invalid** (K1R: 509 / 58 / 20); 0 broken or timeout | [table](systematic-mutation.md): K1R #16–20 now killed; **no new survivor** |
| Curated, 90 | final | **88 killed** | L25, L28 (P17 now killed by `test_Regression_SG2_KeyStatusShorterThanTheHeadIsMalformed`) |
| H6 fuzz and invariant set, 13 | frozen (fuzz and invariant tests unchanged) | **13/13 killed** | none |
| M10, M14, U01a, U11 and duplicates, 17 | final | 10 killed, 7 survived | the four alone and together, as at K1R; every pair with its duplicate is killed |
| Signing tools, 32 | frozen (tests unchanged) | **32/32 killed** | none |
| Window tools, 58 | 50 frozen (each killed by a `window.test.ts` test, which is unchanged) + the 8 bounded-read mutants R-1…R-8 on final | **58/58 killed**, 0 timeout, 0 broken | none (the frozen run had R-1, R-2, R-5 BROKEN and R-3 surviving: test gaps, fixed) |
| Arming checks, 21 | final | **21/21 killed** | none (the frozen run had A-02, A-06, A-10 surviving: test gaps, fixed) |

**Interruption and resumption.** WSL shut down while the frozen systematic run was mutating `DemoVaultV1.sol`. Forge had already written complete result files for `UpgradeLock.sol` and `PqcPrecompiles.sol` (each with as many results as mutants). Those were kept. The `Alive` records were rerun against the final suite with [`contracts-systematic-replay.mjs`](mutation/contracts-systematic-replay.mjs), which applies each mutant at its recorded byte span and refuses a span that no longer holds the recorded expression. The demo files were mutated afresh. Details: [systematic-mutation.md](systematic-mutation.md). `run.sh` gained a `replay` suite and an optional file list for `systematic`. The runner self-test was run after that change.

**Survivor classes, the implementer's view, all open to independent review:** 33 equivalent, 15 gas pre-check heuristic, 5 redundant early check (systematic); L25 and L28 (curated); M10, M14, U01a, U11 (preserved).

## Not done or not verified

- No independent re-review yet (Codex, using the package).
- T3: the changed broadcast-classification code and the arming checks have never run against diana. ARM-9/9c/9d/11 are tested only on anvil with mocked precompiles. A-06 (a precompile call inside a mined deployment) is still unproven live.
- CI has never run (no remote). Gitleaks finding (2) above no longer applies (the line was redacted).
- **Follow-up:** the external SG-2R review ([ChatGPT](../../reviews/2026-11-27-SG2R-ChatGPT-review.md)) and its dispositions and fixes: [docs/evidence/SG2R-ChatGPT](../SG2R-ChatGPT/README.md). Runner verdicts were tightened after this campaign (R-M03), and the affected suites were rerun there.
- QCAI (G0C-15) and QoreX signing (G0C-17) not run.
