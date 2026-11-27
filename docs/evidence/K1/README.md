# K1 evidence: integrated verification before independent review (2026-11-26)

All Solidity and mutation work ran on an isolated clone of commit `97792f5aa07199c42394419374a59291cdf11d30` (submodule commits equal the pins; `npm ci --ignore-scripts` from the unchanged lockfile, 0 vulnerabilities). No product source was changed. No transaction was sent.

## Regression and campaigns

| Tier | Check | Result |
|---|---|---|
| T1+T2 | `forge test` (162 T1, 14 T2) | 176/176 |
| T1+T2 | `forge test --brutalize` (dirty memory and upper bits) | 176/176 |
| T1 | Fuzz, 100,000 runs per property, 25 properties, seed 1001 | 25/25 |
| T1 | Invariants IV-01…04, 1024 runs × depth 128, seeds 7, 77, 777 | pass; 131,072 calls each, 0 reverts, 0 discards |
| T2 | `npm test` (0 skipped); `npm run test:e2e` | 71/71; 1/1 |
| — | forge fmt/build/lint, typecheck, eslint, prettier, layout gate and self-test | clean |
| — | Coverage, all suites | 174 pass, 1 skipped (by design), **1 fail**: `test_Gas_UpgradeMessage` 94,344 > 80,000 under coverage only |
| — | Coverage excluding that test | 100% lines, statements, branches, functions for all six `src` units |

## Gas (T1 estimates; live measurement is still a milestone L gate)

`upgradeMessage` 74,389; `executeUpgrade` execution ≈ 356,585, total transaction ≈ 453,165 (ceiling 600,000). `UpgradeLock` runtime 6,836 bytes; deployment 1,787,413 gas in the local gas report.

## Mutation

| Set | Result |
|---|---|
| Systematic (`forge test --mutate`) | 497 killed, 70 survived, 20 invalid; triage in [systematic-mutation.md](systematic-mutation.md): 34 equivalent, 15 gas-heuristic, 5 redundant early checks, 5 diagnostic probe, **11 genuine test gaps** |
| Curated integrated set (87) | 84 killed, 3 survived: [curated-mutation.txt](curated-mutation.txt) |
| H6 deep repeats outstanding | H6-12 and H6-13 killed by the random invariants at 256 × 64, seeds 7 and 77. With the 11/11 recorded at H6, the deep repeat is complete |
| Proposed tests for the gaps | 9 tests in [scripts/proposed-gap-tests.t.sol.txt](scripts/proposed-gap-tests.t.sol.txt): all pass on the real sources and kill all 11 gaps. **Not added to the build** |

The earlier per-milestone mutant lists (H2–H6) were not committed; the curated set is a reconstruction from their recorded categories, not a replay.

## The four preserved survivors

| Removal set | Full suite |
|---|---|
| M10; M14; U01a; U11 (each alone) | survives |
| M10+M14; U01a+U11; all four | survives |
| `DB` (decoder bound), `DV` (verify length), `DE` (exact size), `U01b`, `U11b` (each duplicate alone) | killed |
| M10+DB; M10+DV; M14+DE; U01a+U01b; U11+U11b | killed |

Differential, original against all four removed ([scripts/Differential.t.sol.txt](scripts/Differential.t.sol.txt)): decoders and precompile calls identical over three 20,000-run fuzz properties and nine boundary return sizes; lock authorisation identical in 192 of 192 combinations (1 success); revert reason differs in 78, all in the U01a (`WrongChain` → `ApprovalExpired`) and U11 (`BadSignatureLength` → `AdminNotOwnedByLock` / `PrecompileUnavailable` / `GuardianKeyNotRegistered`) classes.

## Static analysis and secrets

| Tool | Install verification | Result |
|---|---|---|
| Slither 0.11.6 | Hash-locked install ([slither-requirements.lock](slither-requirements.lock)), nothing newer than 2026-11-12; installed with uv 0.13.7 (release SHA-256 `c5221ff4…9d83`) | 82 findings, nothing suppressed ([slither-findings.json](slither-findings.json)); triage in the [review package](../../reviews/2026-11-26-K1-review-package.md) §6: no genuine defect |
| Gitleaks 8.30.1 | Release tarball SHA-256 `551f6fc8…70eb` equals GitHub's asset digest and the release checksum file | Canary of fake secrets: 4 detections. Git history (8 commits) and tracked tree: 5 findings, **all false positives** (4 public-key keccak hashes, 1 `EXPECTED_CHAIN_ID=9800` text), none equal to a real secret. Ignored files outside dependencies: none |

The checksum files come from the same release pages as the binaries: they prove integrity of the download, not independent authenticity.

## Test-harness and safeguard checks

- Every promise assertion in the Node tests is awaited; skips are limited to the Windows permission test and the coverage-only fixture check.
- The six bare `vm.expectRevert()` sites: pinned to specific reasons in a scratch copy, 176/176 still pass (the PqcPrecompiles fuzz case intentionally accepts any revert).
- Three issues in the signing and broadcast tools were reproduced with scratch tests (K1-F01…F03, review package §5). Not fixed.
