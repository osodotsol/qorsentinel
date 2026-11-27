# SG-2 remediation: package for independent re-review

**For:** the independent reviewer (Codex), following AGENTS.md "Code review rules". **From:** the implementer (Claude Code), 2026-11-27. Nothing here is independently verified. Every classification and every claim below is open to challenge.

**Historical record.** Superseded in part on 2026-11-27: see the [SG-2R dispositions](2026-11-27-SG2R-ChatGPT-dispositions.md) (ADR-19 amendment accepted for the testnet MVP; K2 gates added).

## 1. What to review

- **Base:** commit `f83b521103cfdeaa8c8bbd460fffa0daab785fb0` (the commit reviewed in [SG-2](2026-11-27-SG2.md)), plus the **uncommitted** working tree. Review the exact files whose SHA-256 is listed in [docs/evidence/SG2R/remediation-manifest.txt](../evidence/SG2R/remediation-manifest.txt). If any hash differs, the package is stale.
- **Scope authorised by the owner:** remediate SG2-M01…M04, L01 and L02 with regression tests; an achievable arming rehearsal (keeping the constructor check and the owner pre-check); strict mutation runners and a scratch-path guard, with affected suites rerun; guardian-account and diagnostic-input tests; bounded SDK reads; accurate diagnostics; updated specs and release claims; full regression.
- **`contracts/src` is unchanged** since `f83b521` (hashes in [tree.txt](../evidence/SG2R/results/final/tree.txt)). Contract-side changes are confined to tests, mocks, layout probes and the layout script.
- **Evidence:** [docs/evidence/SG2R/README.md](../evidence/SG2R/README.md) (results and tiers), [systematic-mutation.md](../evidence/SG2R/systematic-mutation.md), raw output in [results/](../evidence/SG2R/results/).

## 2. Reproduce (WSL; Foundry 1.10.0, Node 22; `npm ci --ignore-scripts` in `tools/`)

```sh
cd contracts && forge build && forge test --fuzz-seed 1 && forge test --brutalize --fuzz-seed 7
node script/test-storage-layout-check.mjs && node script/check-storage-layout.mjs
cd ../tools && npm run typecheck && npm run lint && npm test && npm run test:e2e   # e2e needs anvil
# mutation, always on a throwaway copy (the script refuses the repository and unmarked non-empty directories):
bash docs/evidence/SG2R/mutation/run.sh selftest|controls|curated|survivors|h6|signing|arming
bash docs/evidence/SG2R/mutation/run.sh window '^R-'          # or split by regex; the whole set takes ~150 min
bash docs/evidence/SG2R/mutation/run.sh systematic            # ~70 min; or a file subset
```

`npm test` and the e2e tests create temporary **test** keys, as at K1R. They open no real key directory.

## 3. Findings and their remediation (please verify each)

| Finding | What changed | What to check | Tests |
|---|---|---|---|
| **SG2-M01** | `tools/src/window/lifecycle.ts` `send()`: an error or a nonzero code is a rejection **only** if the endpoint's answer carries exactly the local hash H. A missing, malformed or different hash, a thrown error or an odd answer gives `outcome-unknown` (exit 3). H is kept, and the reported hash is recorded separately (`endpointReportedHash`). CheckTx refusals are worded as the endpoint's claim. Nothing is resent | Your reproduction (H accepted, H2 reported as failed) now yields unknown and exit 3; the matching-hash failure still yields `rejected-by-chain`; there is exactly one hand-over | `window.test.ts`: 3 "SG2-M01 …" tests, the matching-hash control, and the CLI hash-recording case |
| **SG2-M02** | `contracts/script/check-storage-layout.mjs` builds a recursive structural shape (encoding, mapping key and value, array base and length, struct member label, slot, offset and type). It never compares type IDs. It keeps the byte-overlap and namespace checks | Your struct-reorder probe now fails; compatible nested layouts and both demo pairs pass | `contracts/test/layout/LayoutProbes.sol` + self-test: 7 accepted, 19 rejected, CLI exit codes checked |
| **SG2-M03** | New kit `docs/evidence/SG2R/mutation/` (`runner.mjs` shared by every runner). A KILLED verdict needs a named failing test. BROKEN, TIMEOUT and INVALID are never kills and make the runner exit non-zero. Each run checks a baseline and the baseline's test count. Sources are restored also on a signal. H6 children are bounded. `run.sh` guards `MUTATION_WORK`. The K1R kit is untouched (historical) | Your dummy `forge` that exits 23 must give BROKEN and a non-zero exit; a real assertion failure must stay attributed to its test; the guard must refuse the repository, its parents and children, `/`, `$HOME` and unmarked non-empty directories | `runner-selftest.mjs` (53 checks: fake forge and npx, signals, timeouts, guard); real-forge controls |
| **SG2-M04** | ARM-9 redesigned (ARCHITECTURE §5.3, DEPLOYMENT §3b, ADR-19 amendment **Proposed**). ARM-8b: the real lock `L`, unarmed, answers exactly `AdminNotOwnedByLock`. ARM-9 and ARM-9c: a twin `R` (same build, guardian, pin, chain) on a throwaway proxy, armed, refuses junk at `pqcVerify` and executes one genuine approval bound to `R`. ARM-9d: live public-fixture probes. ARM-11 after the transfer. `armingGate` in `tools/src/arming.ts` runs ARM-1…9c for `L` and `R` at one pinned block | Whether this is an acceptable replacement for INV-20's intent. **It does not prove before the transfer that `L` itself reaches `pqcVerify`.** `L` and `R` differ only in address and the `proxy`/`proxyAdmin` immutables; ARM-11 closes the gap only after the irreversible step (stated in §5.3). Whether the twin can share anything with the real stack (A-14, A-21 kill that) | `arming.test.ts`; `e2e/arming.e2e.ts` runs the whole sequence on anvil in the real owner states, including every pre-transfer abort |
| **SG2-L01** | `MockPqcPrecompile` BY_INPUT mode: the answer is keyed on the full calldata, and any other input reverts. Guardian, zero, deployer and another account get different tuples | Your three wrong-account mutants (constructor, execution, `status()`) are killed for the intended reason, and the probe-key survivors K1R #16–20 are now killed | `SG2Regression.t.sol` (7 tests) |
| **SG2-L02** | `checkApprovalRecord` (`tools/src/approve.ts`) checks the schema and field ranges, rebuilds the canonical message from the displayed fields, checks `calldataHash` and `guardianKeyHash`, then verifies the signature. `verifySignedApproval` returns true only if all of that passes | Your altered-display FX-2 record now fails; changing each displayed field fails; the original passes | `fixtures.test.ts` "SG2-L02 …" |
| SG-2 residual (bounded reads) | `boundedFetch`, `boundGlobalFetch` and `readTimeoutMs` (`tools/src/window/native.ts`), used by the window CLI. The environment can only shorten the deadline | A stalled endpoint ends the command and nothing is signed or sent | `reads.test.ts`, `window.test.ts` |

## 4. Mutation results and how the campaign was resumed (please challenge the reuse argument)

| Set | Result |
|---|---|
| Systematic, 587 | **514 killed, 53 survived, 20 invalid**; 0 broken or timeout (K1R: 509 / 58 / 20) |
| Curated, 90 | 88 killed; L25, L28 survive (P17 now killed) |
| H6, 13 | 13/13 |
| Preserved survivors, 17 | 10 killed, 7 survived (M10, M14, U01a, U11 alone and together) |
| Signing 32 / window 58 / arming 21 | 32/32, 58/58, 21/21 killed; 0 timeout, broken or invalid |
| Runner self-test; real-forge controls | 53 checks pass; CONTROLS OK |

The campaign ran first on a **frozen** copy. Three kinds of test gap found by the strict runner were then fixed: R-1/2/3/5 (`reads.test.ts`), A-02/06/10 (`arming.e2e.ts`), and P17 (one new contract test). WSL then shut down mid-way through the systematic run. What was rerun on the **final** tree: selftest, controls, curated, survivors, arming, window `^R-`, the systematic demo files, and a byte-exact replay of all 52 frozen systematic survivors in `UpgradeLock.sol` and `PqcPrecompiles.sol` (`contracts-systematic-replay.mjs`).

**Reused from the frozen run:** the systematic Dead and Invalid verdicts for those two files, H6, signing, and the 50 non-R window kills. **The argument:** the contract tests changed only by addition (`diff` is two imports and one new test), and `window.test.ts`, the signing tests and the fuzz and invariant tests are unchanged. Each of the 50 reused window kills names a `window.test.ts` test. So each reused kill still has its failing test, and each reused survivor has been rerun. **Questions:** is this argument sound? Should any reused set be rerun in full on the final tree? A full systematic rerun takes about 70 minutes.

## 5. Surviving mutants: all classifications are open to challenge

- **Systematic, 53** ([table](../evidence/SG2R/systematic-mutation.md)): 33 equivalent, 15 gas pre-check heuristic, 5 redundant early check. Each is a K1R survivor at the same location with the same mutation; K1R #16–20 are killed; there is no new survivor. You reviewed all 58 at SG-2; the remaining 53 keep their K1R classes. Your note that the gas and probe mutants are not general behavioural equivalences stands.
- **Curated:** L25 (variant of U11) and L28 (chain check forces equality).
- **Preserved:** M10, M14, U01a, U11 (U01a and U11 are not strictly equivalent; the revert reason differs).

## 6. Regression on a fresh copy of the final tree

`forge test` 193/193; `--brutalize` 193/193; fuzz 100,000 runs 25/25; invariants 1024 × 128 at seeds 1, 7 and 77: 393,216 calls, 0 reverts; coverage 100% of all six `src` units (K1-I01 exclusion; one T2 test skips under coverage); derived `executeUpgrade` gas about 453,165 (mock estimate); layout self-test 7 accepted / 19 rejected, gate ok; build, fmt and lint clean; typecheck, ESLint and Prettier clean; `npm test` 99/99; e2e 2/2; `npm audit --omit=dev` 0; Gitleaks history clean (9 commits); canary detected. Slither was not rerun because `src` is unchanged. Logs: [results/final/regression/](../evidence/SG2R/results/final/regression/).

## 7. Open items, residual risks and owner decisions

1. **(Superseded 2026-11-27: the owner had the literal canary removed from the report.)** **Gitleaks and the SG-2 report itself:** `docs/reviews/2026-11-27-SG2.md:318` quotes the synthetic public recovery-code canary verbatim. It is not a secret, but it matches the `assigned-recovery-env` rule, so **committing the report as is will fail the CI history scan**. Options for the owner: reword that line (the reviewer's document), or approve a commit-pinned `.gitleaksignore` entry. No change was made.
2. The **ADR-19 amendment** (ARM-9 redesign) is *Proposed*. INV-20's wording is unchanged. Owner approval is needed.
3. **ARM-9 residual:** before the transfer, it is not proven that `L` itself reaches `pqcVerify`. If ARM-11 or the first real upgrade fails after the transfer, the proxy is permanently not upgradable (no exit; FR-15, D-12).
4. **T3 not run:** the M01 classification, the bounded reads and the arming gate have never run against diana. A-06 (a precompile call inside a mined deployment) is first exercised by the twin's deployment (D4r).
5. Carried from K1R: F02 trusts the local clock; F03 is procedural; there is no automatic hash lookup after `outcome-unknown`; after a failed broadcast the CLI can take up to 60 s to exit (upstream timer).
6. CI has never run (no remote). G0C-15 (QCAI) and G0C-17 (QoreX) are not run. No deployment script exists yet for TC-D01…D05 beyond the arming checks.

## 8. Questions for the reviewer

1. Do the M01 changes close K1-F01 and SG2-M01 for every response shape the SDK and Stargate can produce, including a thrown error with no hash and a result object with a nonzero code?
2. Does the recursive layout comparison have any remaining blind spot (for example user-defined value types, enums, bytes and string encoding, inplace versus dynamic arrays, or inheritance-order changes)?
3. Is the twin-based ARM-9 an acceptable, honestly described substitute? Is anything in the twin's set-up able to pass while `L` would fail, beyond what §5.3 lists?
4. Is the frozen/final reuse argument in §4 sufficient evidence, or should any set be rerun in full?
5. Do any of the 53 systematic survivors, L25/L28 or the four preserved survivors deserve a test rather than a classification?

Please write findings to `docs/reviews/<date>-SG2R.md` using the ENGINEERING_STANDARDS §9 severities.
