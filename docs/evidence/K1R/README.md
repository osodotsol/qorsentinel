# K1 remediation evidence (run 2026-11-26 to 2026-11-27)

Implementer's own runs (Claude Code, Sonnet 5.5). **Not an independent review.** Base commit `97792f5` plus the uncommitted remediation; file hashes: [remediation-manifest.txt](remediation-manifest.txt). Earlier state: [K1 evidence](../K1/README.md). Tiers: **T1** mocked precompiles; **T2** real ML-DSA-87 produced and verified by the SDK; **T3** live diana (**not run** here).

No deployment, broadcast, key generation or dependency install. One read-only diana lookup supports the hash formula (SOURCES E-28). `contracts/src` and all lockfiles are unchanged.

## Changes

| ID | Change | Regression tests |
|---|---|---|
| K1-F01 | Broadcast errors carry a state and the transaction hash (SHA-256 of the signed bytes, captured at hand-over and announced before the node answers); read failures after sending are retried and never lose the hash; exit 3 when the chain must be checked | `tools/test/window.test.ts`, "K1-F01 …" |
| K1-F02 | The signing machine's clock sets the deadline; block time differing by more than 120 s is refused | `tools/test/approve.test.ts`, "K1-F02 regression" |
| K1-F03 | `--expect-nonce` is mandatory; a mismatch is refused before the key is opened | "K1-F03 regression" |
| K1-F04 | `.gitleaksignore`: 3 commit-pinned fingerprints covering exactly the 5 verified false positives | history scan and canary below |
| K1-T01, T03 | 10 tests in `contracts/test/regression/K1Regression.t.sol` | systematic and curated mutation below |
| K1-T02 | Bare `expectRevert()` pinned to exact reasons; loose Node assertions tightened | full suite |
| K1-I01 | Not changed (not authorised) | — |

## Regression (fresh copy of the working tree)

| Check | Result |
|---|---|
| `forge build` / `fmt --check` / `lint` | pass; 0 warnings, 0 lint findings |
| `forge test`; with `--brutalize` | 186/186; 186/186 |
| Fuzz, 100,000 runs | 25/25 |
| Invariants 1024 × 128, seeds 1, 7, 77 | pass; 393,216 calls, 0 reverts |
| Coverage | 100% lines, statements, branches and functions of the six `src` units; excludes `test_Gas_UpgradeMessage` (K1-I01); one T2 bytecode-match test skips itself under coverage |
| Gas | `executeUpgrade` execution 356,585; total transaction about 453k (derived estimate, not live) |
| Storage-layout gate | self-test 3 accepted / 8 rejected as expected; both demo pairs ok |
| Typecheck, ESLint, Prettier | pass |
| `npm test` (T1 + T2) | 85/85, 0 skipped |
| `npm run test:e2e` (local anvil) | 1/1 |
| Gitleaks 8.30.1 history, 8 commits | no leaks |
| Gitleaks canary (throwaway clone) | detected, exit 1 |
| Slither | **not rerun**: `contracts/src` unchanged since the [K1 run](../K1/slither-findings.json) |

`gitleaks dir` over the whole tree still reports the five false positives: fingerprints are commit-pinned. CI scans history.

## Mutation

Definitions and runner: [mutation/](mutation/). Raw output: [results/](results/). Run from the repository root on a throwaway copy:

```
bash docs/evidence/K1R/mutation/run.sh curated|systematic|h6|survivors|signing|window [name-regex]
```

| Set | Result | Survivors |
|---|---|---|
| Systematic (`forge test --mutate`) | 509 killed, **58 survived**, 20 invalid (89.8%; K1: 497 / 70 / 20) | [table](systematic-mutation.md) |
| Curated contract set (87) | 85 killed | L25, L28 |
| H6 fuzz/invariant set (13) | 13 killed | none |
| M10, M14, U01a, U11 | each survives alone and all together; every pair with its duplicate is killed | the four |
| Signing tools (24) | 24 killed, 0 timeout, 0 broken, 0 invalid | none |
| Window tools (40, run in three parts) | 40 killed, 0 timeout, 0 broken, 0 invalid | none |

The 12 systematic mutants newly killed are numbers 5, 8, 14, 25, 26, 28, 29, 30, 32, 36, 44 and 45 (the 11 K1 test gaps plus #30); no new survivor.

**Survivor classes, the implementer's view, all open to independent review:** 33 equivalent, 15 gas pre-check heuristic, 5 redundant early check, 5 `status()` probe-key choice. L28 is classed equivalent (the chain check forces equality); L25 is a variant of U11.

### Harness defect found and fixed during this run

The first tool-mutation runner counted any non-zero or missing exit status as a kill, so a hang, time-out or load error would have passed as a detected mutant. It now reports KILLED only when a named test fails, with separate TIMEOUT, BROKEN and INVALID verdicts. The four non-invalid verdicts were exercised with a real kill, a harmless edit (survived), a syntax error (broken) and a left-open timer (timeout). Only the strict results are kept in `results/`. The contract runners' kills were checked: each names a failing test and none hides a compile error. **The tool-mutation counts reported at milestones I and J (including the endpoint set) used the weaker rule.** The rerun above covers the same mutant names against the current code under the strict rule; the earlier counts should not be cited on their own.

## Residual items and limits

See §8 of the [review package](../../reviews/2026-11-26-K1-review-package.md). In short: F02 trusts the local clock; F03 is procedural; the tool does not look a hash up itself; the CLI can take up to 60 s to exit after a failed broadcast (upstream timer); the changed broadcast code has never run against diana; CI has never run.
