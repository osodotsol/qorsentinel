# SG-2 review package for independent review (revision 2, after K1 remediation)

Prepared 2026-11-26 by the implementing agent (Claude Code, Sonnet 5.5). **This is not a review and nothing here is independently verified.** The implementer wrote the code, the fixes, the tests and the survivor classifications. An independent reviewer (not the author) must confirm or refute each.

## 1. What to review

Review the local commit that contains this revision (branch `main`, no remote): `git log -1 --format=%H -- docs/reviews/2026-11-26-K1-review-package.md`. It holds K1 and its remediation, approved by the owner on 2026-11-27; its parent is `97792f5aa07199c42394419374a59291cdf11d30`, so `git diff 97792f5 HEAD` shows the whole change while that commit is `HEAD`. Owner approval is not independent review. SHA-256 of the changed and new files: [remediation-manifest.txt](../evidence/K1R/remediation-manifest.txt).

| Priority | Path | Role |
|---|---|---|
| 1 | `contracts/src/UpgradeLock.sol` (216 lines) | Security core: the only upgrade path. **Unchanged since `97792f5`** |
| 1 | `contracts/src/libraries/PqcPrecompiles.sol` (221), `ApprovalMessage.sol` (83) | Bounded canonical decoding (assembly, highest risk, R-38); signed bytes. Unchanged |
| 1 | `tools/src/window/lifecycle.ts`, `tools/src/cli/window.ts` | Broadcast path: **changed** (K1-F01) |
| 1 | `tools/src/approve.ts`, `tools/src/cli/approve.ts` | Signing path: **changed** (K1-F02, K1-F03) |
| 2 | `contracts/src/interfaces/*`, `contracts/src/demo/*` | Unchanged |
| 2 | `tools/src/{keyfile,fingerprint,chain,approval-message}.ts`, `tools/src/window/{policy,state,rejection,native,account}.ts` | Unchanged since `97792f5` |
| 3 | `contracts/test/`, `tools/test/`, `.gitleaksignore`, `.github/workflows/ci.yml`, `docs/evidence/K1R/mutation/` | Harness, exceptions, mutation definitions |

Read first: [INVARIANTS.md](../INVARIANTS.md), [THREAT_MODEL.md](../THREAT_MODEL.md) §5–6, [ARCHITECTURE.md](../ARCHITECTURE.md) §5–6, [ENGINEERING_STANDARDS.md](../ENGINEERING_STANDARDS.md) §9, `.agents/skills/security-review/SKILL.md`.

**Output:** `docs/reviews/<date>-SG2.md`. Each finding: file:line, exploit scenario, invariant broken, suggested fix, suggested regression test; an explicit "no finding" line per invariant checked. Do not fix without the owner's authorisation.

## 2. Reproduce

WSL Ubuntu, `export PATH=$HOME/node/bin:$HOME/.foundry/bin:$PATH` (Node 22.23.5, Foundry 1.10.0). `git submodule update --init` (forge-std `f3dae6e6`, OpenZeppelin `5fd1781b`); `npm ci --ignore-scripts` in `tools/`.

| What | Command |
|---|---|
| Solidity suite | `cd contracts && forge test` (also `--brutalize`) |
| Deep fuzz / invariants | `FOUNDRY_FUZZ_RUNS=100000 forge test --match-test "^testFuzz"`; `FOUNDRY_INVARIANT_RUNS=1024 FOUNDRY_INVARIANT_DEPTH=128 forge test --match-contract UpgradeLockInvariantsTest` |
| Coverage | `forge coverage --report summary --no-match-test "^test_Gas_UpgradeMessage"` |
| Tools | `cd tools && npm run typecheck && npm run lint && npm test && npm run test:e2e` |
| Mutation (throwaway copy) | `bash docs/evidence/K1R/mutation/run.sh curated\|systematic\|h6\|survivors\|signing\|window` (window takes about 100 min; pass a name regex to split it) |
| Secrets | `gitleaks git . --config .gitleaks.toml --redact` |

Results of the implementer's runs: [docs/evidence/K1R](../evidence/K1R/README.md) (after remediation) and [docs/evidence/K1](../evidence/K1/README.md) (before). Tiers: T1 mocked precompiles; T2 real ML-DSA-87 produced and verified by the SDK; T3 live diana. Foundry cannot verify ML-DSA; no `UpgradeLock` is deployed.

## 3. Findings and their remediation (please verify each)

| ID | Sev. (as found) | Problem | Implementer's remediation | Regression tests | Please challenge |
|---|---|---|---|---|---|
| K1-F01 | Medium | A read failure after a successful broadcast printed a bare error: no hash, no "sent" notice | `lifecycle.ts:206-280`: the hash is SHA-256 of the signed bytes, taken as they are handed to the node (formula checked against diana, SOURCES E-28), announced before the node answers (`cli/window.ts:115`); every later failure is a `BroadcastError` with a state (`lifecycle.ts:40`); confirming reads are retried and never lose the hash (`:281-327`); one hand-over per call; CLI prints a JSON report, exit 3 when the chain must be checked (`cli/window.ts:285-293`) | `tools/test/window.test.ts`: "K1-F01 …" (unit, real SDK signer, command line with a fake node) | Is any failure after submission still reported as "not sent" or without the hash? Is process death between hand-over and answer covered by the pre-announcement? |
| K1-F02 | Medium | Deadline computed from the RPC's block time; a lying RPC defeated the 7-day cap | `approve.ts:36-39, 175-189`: the signing machine's clock decides; refuse if block time differs by more than 120 s (no override); deadline must be future for both; cap measured locally | `tools/test/approve.test.ts`: "K1-F02 regression" | The local clock is now trusted. Is 120 s right? |
| K1-F03 | Medium | Nonce taken from the RPC | `approve.ts:148-157`; `--expect-nonce` mandatory (`cli/approve.ts:70`); refused before the key is opened on mismatch; procedure in DEPLOYMENT §3a | "K1-F03 regression" | The protection is procedural: it fails if the guardian copies the nonce from the same RPC |
| K1-F04 | Low | 5 Gitleaks false positives would fail CI | `.gitleaksignore`: 3 commit-pinned fingerprints covering exactly those 5 (two files have two hits on one line); owner-approved | History scan: 0 findings; planted fake secrets still detected, including on the same lines in a new commit | Re-verify that all 5 are public data |
| K1-T01, T03 | Low | 11 test gaps (and survivor #30) | `contracts/test/regression/K1Regression.t.sol` (10 tests) | Systematic rerun: exactly those 12 now killed, no new survivor | Are the tests meaningful, not tailored to the mutant? |
| K1-T02 | Info | Bare `expectRevert()` | All pinned to exact reasons (including the arbitrary-return fuzz case); loose Node assertions tightened | Suite green | — |
| K1-I01 | Info | `test_Gas_UpgradeMessage` fails under coverage only | **Not changed** (not authorised) | — | — |

No contract source changed, and no contract defect has been found by the implementer.

## 4. New files

`.gitleaksignore`; `contracts/test/regression/K1Regression.t.sol`; `docs/evidence/K1/` and `docs/evidence/K1R/`; this file.

## 5. Surviving mutants: all classifications are open to challenge

- **Systematic:** 58 survive of 567 viable (509 killed, 20 invalid). Implementer's classes: 33 equivalent, 15 gas pre-check heuristic, 5 redundant early check, 5 `status()` probe-key choice. Full table: [systematic-mutation.md](../evidence/K1R/systematic-mutation.md). Please check especially the 15 gas-heuristic ones (the pre-check at `PqcPrecompiles.sol:205`, and constants at lines 33 and 35) and the 5 probe-key ones.
- **Curated (87):** 85 killed; L25 (a variant of U11) and L28 (equivalent: the chain check forces equality) survive.
- **The four preserved survivors:** M10, M14, U01a, U11 survive alone and together; every pair with its duplicate is killed. M10 is behaviour-identical but guards memory safety (keep it). U01a and U11 change revert data, not authorisation (K1 differential: 192 combinations, identical authorisation, 78 different reasons): [K1 evidence](../evidence/K1/README.md).

## 6. Static analysis (K1; `src/` unchanged since)

Slither 0.11.6, nothing suppressed, 82 results, 10 touching `src/`: intentional drain in `MaliciousV2` (High `arbitrary-send-eth`, Low `missing-zero-check`), by-design deadline `timestamp`, documented `assembly` ×3 in `PqcPrecompiles` (**please review by hand**), checked low-level calls ×3, `pragma`. The 72 dependency results are OpenZeppelin constructs (XOR in `Math.mulDiv`, assembly return in the proxy, `msg.value` guard, `divide-before-multiply`, ignored delegatecall returns). Data: [slither-findings.json](../evidence/K1/slither-findings.json).

## 7. Questions for the reviewer

1. Is there any path to `upgradeAndCall` or an ownership change that does not pass `requireValidSignature`?
2. Can any return from `0xa01`/`0xa02` other than the canonical `true`/tuple be accepted, or force unbounded memory or gas?
3. Is every field that determines the effect of an upgrade inside the signed bytes?
4. Are the demo implementations within CI-1…CI-7, with claim wording scoped to them?
5. Do the F01–F03 fixes close the issues, and do they introduce new ones (for example in error handling around key destruction or the transport wrapper)?
6. Are the residual items below acceptable?

## 8. Residual items and not verified

Residual (implementer's view, none fixed):
- F02 trusts the signing machine's clock; F03 depends on where the guardian gets the nonce.
- The window tool does not itself look the hash up after `outcome-unknown`; the operator must.
- `tools/src/window/native.ts`: the SDK's `fetchEvmWindow` has no request timeout.
- The sign-bytes form comes from `--rest`; a wrong form should be refused by the chain (not tested live).
- `close --broadcast` does not show the window before the confirmation prompt.
- After a refused or failed broadcast the command line prints its report at once but can take up to 60 s to exit: `@cosmjs/stargate` 0.39.0 `broadcastTx` starts a 60 s timer that it clears only when the node accepts the transaction. Interrupting then loses the exit code, not the printed report. Not changed. It also makes one test take about 2 minutes.
- `UpgradeLock`'s constructor cannot verify that `proxyAdmin` is the proxy's real admin (arming checks ARM-4, no script yet).

Not verified: no deployment; no on-chain acceptance by `UpgradeLock`; no live `executeUpgrade` gas; A-06; the changed broadcast code has **not** run against diana; QoreX signing (G0C-17); QCAI audit; CI has never run; LV-01…LV-10; arming checks; preflight.
