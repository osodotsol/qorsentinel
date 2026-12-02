# Evidence: dispositions of the external SG-2R review (run 2026-11-27)

The implementer's own runs (Claude Code). **Not an independent review.** Findings: [ChatGPT review](../../reviews/2026-11-27-SG2R-ChatGPT-review.md). Dispositions: [2026-11-27-SG2R-ChatGPT-dispositions.md](../../reviews/2026-11-27-SG2R-ChatGPT-dispositions.md). Base: `f83b521` plus the uncommitted SG-2 remediation and these fixes; hashes: [SG2R manifest](../SG2R/remediation-manifest.txt) (regenerated). Tiers: **T1** mocked precompiles, local node; **T2** real ML-DSA-87 verified offline; **T3** live diana, **not run**. No contract source changed; no deployment, broadcast, key access, dependency install, commit or push.

**Update 2026-11-27 (owner):** R-M04-B was corrected to a confirmed gap deferred to mandatory K2 gates, and the mutation results below are **qualified** by two limitations (transient failures; incomplete failure runs, including the curated runner's `--fail-fast`). See the [dispositions](../../reviews/2026-11-27-SG2R-ChatGPT-dispositions.md).

## Reproductions before any fix

| File | Shows |
|---|---|
| [r-m01-before.txt](r-m01-before.txt) | 9 of 10 malformed answers to `send()` misclassified (crash, `rejected-by-chain` or success) |
| [r-m02-before.txt](r-m02-before.txt) | real solc layouts: reordered enum and changed UDVT accepted by `compare()` |
| [r-m03-classifier.txt](r-m03-classifier.txt) | the actual classifier, before and after, on the reviewer's transcripts plus real-shape controls |
| [r-m04a-before.txt](r-m04a-before.txt) | anvil: the gate passed a proxy whose admin slot named a decoy ProxyAdmin |
| [r-l02-before.txt](r-l02-before.txt) | a pre-aborted Request through `boundedFetch` still pending after 1 s |

R-L01 was reproduced by the pinned assertion in `tools/test/fixtures.test.ts`: a different valid guardian passes.

## Mutation, rerun under the stricter verdicts ([results/](results/))

A fresh copy of the tree after all fixes except the A-02 isolating test (`results/tree.txt` has its hashes). The three parallel window parts and the forge chain ran at the same time; no run was TIMEOUT, BROKEN or INVALID (except the C2 control, by design).

| Set | Result |
|---|---|
| Runner self-test | **65 checks pass** (was 53: no-summary, skipped-test and time-out modes for each of the four runners) |
| Real-forge controls | baseline 193; CONTROLS OK |
| Curated 90 | **88 killed**; L25, L28 survive (as before) |
| Preserved survivors 17 | 10 killed, 7 survived (as before) |
| H6 13 | **13/13** |
| Systematic replay 52 | **52 survive** (as before; every pass reproduced the baseline's 193 passed / 0 skipped) |
| Signing 32 | **32/32** |
| Window 62 | **62/62** (parts A–E: 12 + 12 + 16 + 13 + 9), including the new M01R-a/b/c and L02R-a and the updated G-04/07/13 and R-2/3/4 |
| Arming 24 | campaign: 23 killed, **A-02 survived** (the new immutable-admin check pre-empted the only slot test). An isolating case was added (slot rewritten, immutable admin correct). Rerun: **24/24** (`regression/arming-mutants.log`; this log was not retained in the repository) |

`node tools-mutants.mjs check`: all 118 definitions match their source exactly once.

## Targeted regression after all fixes (the `regression/` logs were not retained in the repository; results as recorded at the time)

| Check | Result |
|---|---|
| `forge build --sizes`, `fmt --check`, `lint` | pass |
| `forge test --fuzz-seed 1` | **193/193** (`contracts/src` unchanged; only layout probes were added under `test/`) |
| Layout self-test; gate | **7 accepted / 24 rejected**; both demo pairs ok |
| Typecheck, ESLint, Prettier | pass |
| `npm test`; `npm run test:e2e` | **105/105**; **2/2** |
| `npm audit --omit=dev` | 0 vulnerabilities |
| Gitleaks history (9 commits) | no leaks |
| Gitleaks on the 132 changed and untracked files | 1 finding: `docs/DEPLOYMENT.md:12`, the known K1-F04 #5 false positive (`EXPECTED_CHAIN_ID=9800`, commit-pinned) |
| Fuzz 100k, invariants, coverage, Slither, native systematic | **not rerun**: no contract source change since they ran ([SG2R](../SG2R/README.md)) |

## Reused, and why

- The native `forge test --mutate` results (514 / 53 / 20) do not use the custom classifier, and `contracts/src` is byte-identical.
- The deep fuzz, invariant and coverage runs of the [SG2R regression](../SG2R/README.md): no source or fuzz/invariant test change.
- The [independent targeted rerun](../SG2R-independent/summary.txt) predates these fixes; it is corroboration of the earlier tree only.
