# Dispositions of the external SG-2R review (ChatGPT, 2026-11-27)

**Review:** [2026-11-27-SG2R-ChatGPT-review.md](2026-11-27-SG2R-ChatGPT-review.md), done on the export `QorSentinel-SG2R-review-package.md` (SHA-256 `3d6e3ac8…8dba`). **Dispositions by:** the implementer (Claude Code), 2026-11-27. **These are not independent verifications.** **Updated 2026-11-27 (owner):** R-M04-B corrected, R-M03 limitations recorded, SG-2 closure recorded (last section). Each finding was reproduced against the current repository before any change. Evidence: [docs/evidence/SG2R-ChatGPT/](../evidence/SG2R-ChatGPT/README.md).

Classes: **CONFIRMED** (reproduced, fixed here), **REFUTED** (does not hold; reason given), **ALREADY FIXED**, **DEFERRED INTEGRATION GATE** (a correct obligation of the deployment orchestrator, which is not built; carried as a mandatory K2/D5 gate). No contract source changed. No dependency was added. No deployment, broadcast, commit or push.

## Summary

| Finding | Reviewer | Disposition | Change |
|---|---|---|---|
| R-M01 malformed broadcast replies | Medium | **CONFIRMED** (all four shapes reproduced) | `send()` validates the answer object, code and height; malformed → `outcome-unknown`, exit 3 |
| R-M02 enum / UDVT semantics | Medium | **CONFIRMED** (real solc layouts) | the layout gate fails closed on enums and user-defined value types |
| R-M03 runner verdicts | Medium | **CONFIRMED** for 3 sub-points; **REFUTED** for the fixture-failure point; time-out point not reachable here, hardened anyway | stricter KILLED and SURVIVED rules; self-test 53 → 65 checks; every custom-runner suite rerun |
| R-M04-A immutable proxy admin | Medium | **CONFIRMED** (local node) | ARM-4 reads the proxy's immutable admin from its code |
| R-M04-B rehearsal provenance | Medium | **CONFIRMED** gap (corrected; first recorded as refuted); **DEFERRED** to mandatory K2 gates | specification: K2-1…K2-9; no code |
| R-M04-C preflight, freshness, ARM-9d | Medium | **DEFERRED INTEGRATION GATE** (already specified); exact revert data **CONFIRMED** (spec deviation) | probes require the exact argument-free error |
| R-L01 guardian is metadata | Low | **CONFIRMED** (claim ambiguity; no signature bypass) | claims and docs corrected; limitation pinned by a test |
| R-L02 Request signal discarded | Low | **CONFIRMED** | both fetch wrappers keep a Request's own signal |
| §4 stale report hash and CI warning | — | **CONFIRMED** | manifest regenerated; superseded statements marked |

## R-M01 — CONFIRMED, fixed

**Reproduction (before the fix, the real `send()` through `broadcastOpen`, in-memory transport):** `null` and `undefined` → unstructured `TypeError` (the CLI maps any non-`BroadcastError` to exit 1, "nothing applied, plan again", the false certainty that SG2-M01 removed). Code `NaN`, `-1` or `1.5` → `rejected-by-chain`. Failure without height, or at height 0 → `rejected-by-chain`. Success without height → success with `height: undefined`. Success with height `"10"` → success. A plain number was already `outcome-unknown`. [r-m01-before.txt](../evidence/SG2R-ChatGPT/r-m01-before.txt).

**Fix (`tools/src/window/lifecycle.ts` `send`):** after the hand-over, a non-object answer, a code that is not a non-negative safe integer, or a height that is not a positive safe integer is `UnknownOutcomeError` (local hash kept, exit 3, "Do NOT resend"). This applies to failure and success alike. The pinned Stargate `DeliverTxResponse` declares `height: number` and `code: number`, so a legitimate answer is unaffected. A matching-hash failure remains the endpoint's claim, worded as such (T-31); at most one hand-over is unchanged.

**Tests:** `window.test.ts` "SG2R R-M01 …" (10 malformed shapes, each checked for state, hash, reason and one hand-over) and a control (a well-formed failure is still `rejected-by-chain`; a success still settles). Mutants M01R-a/b/c (new), and G-04, G-07 and G-13 (updated to the new code): all killed.

## R-M02 — CONFIRMED, fixed

**Reproduction (real solc 0.8.28 layouts of new probes):** `enum Mode {Open, Closed}` → `{Closed, Open}`, and `type Amount is uint128` → `int128`. `compare()` returned `[]` for both. The layout JSON gives only the label, encoding and size (`{"encoding":"inplace","label":"enum LayoutEnumOld.Mode","numberOfBytes":"1"}`): member order and the underlying type are not in it. [r-m02-before.txt](../evidence/SG2R-ChatGPT/r-m02-before.txt).

**Fix (conservative, as the reviewer suggested; no AST engine):** `check-storage-layout.mjs` marks `t_enum(…)` and `t_userDefinedValueType(…)` as unverifiable. Any existing variable whose type contains one, at any depth, is reported "manual review required", **even when unchanged**. The demo vaults use neither, and both demo pairs still pass.

**Tests:** probes `LayoutEnumOld/Reordered`, `LayoutUdvtOld/Signed`, `LayoutEnumNested` (enum as a mapping value). The self-test is now 7 accepted / 24 rejected (was 7 / 19), CLI exit codes included.

## R-M03 — CONFIRMED in part, fixed; evidence reconciled by rerun

Reproduced with the actual classifier ([r-m03-classifier.txt](../evidence/SG2R-ChatGPT/r-m03-classifier.txt)):

| Sub-point | Before | Disposition | After |
|---|---|---|---|
| forge named failure, no final summary | KILLED | CONFIRMED | BROKEN |
| forge pass with 192 of 193 skipped | SURVIVED | CONFIRMED (the runners compared only the total) | BROKEN: total, passed and skipped must equal the baseline |
| node pass with fewer tests, or a skip | SURVIVED (no baseline compared) | CONFIRMED | BROKEN: tests, skipped and todo must equal the baseline |
| node named failure, no summary | KILLED | CONFIRMED | BROKEN |
| forge `[FAIL: timeout]` | KILLED | Not reachable here (`foundry.toml` sets no test, fuzz or invariant timeout; our child time limit is already TIMEOUT); hardened anyway | TIMEOUT |
| node failure caused by a missing fixture (ENOENT) | KILLED | **REFUTED.** The reviewer's reproduction had no baseline. Every runner first runs the unmutated suite, which must pass, or the runner stops (`INCOMPLETE`). A missing fixture fails the baseline. A failure that appears only with the mutant, in a deterministic suite, is caused by the mutant, which is a detection. | unchanged; documented in `runner.mjs` |

Forge kill details now carry the counts of that run (e.g. `[192 passed, 1 failed, 0 skipped]`); node kill details do not.

**Limitations that remain (the mutation evidence is retained, qualified by them):**
1. **Transient failures.** The baseline runs once, before the mutants. A flaky or environmental failure during a mutant run that surfaces as a named test failure is counted as a kill. Kills were not repeated and the baseline was not rerun afterwards. The refutation of the missing-fixture case above covers faults that are present from the start, not transient ones.
2. **Incomplete failure runs.** A kill requires a summary and a named failing test, but its counts are not compared with the baseline. The curated runner uses `forge test --fail-fast`, so its kill summaries are **partial** (for example `[1 passed, 1 failed, 0 skipped]` of 193 tests); elsewhere a failing `setUp` or a cancelled test can also shorten a run. A kill shows that at least one named test failed with the mutant applied, not that the whole suite ran. The wording "ran to its final summary" in the `runner.mjs` header overstates this; the file was left unchanged so that it matches the evidence it produced. Survivals are not affected: they must reproduce the baseline counts.

**Reconciliation:** the old per-mutant child output was never stored, so historical kills could not be re-checked from logs. All custom-runner suites were therefore **rerun under the new rules** on a fresh copy of the current tree ([results](../evidence/SG2R-ChatGPT/results/)): self-test 65 checks; controls OK; curated 88/90 (L25, L28 survive); preserved 10 killed / 7 survived; H6 13/13; replay 52 survive; signing 32/32; window 62/62; arming 24/24 (after the A-02 isolating test). No TIMEOUT, BROKEN or INVALID run. **No earlier verdict changed** under the stricter rules (subject to the limitations above). Forge's native systematic results are not produced by this classifier and `contracts/src` is unchanged, so they were not rerun (20 invalid stay invalid).

## R-M04 — A CONFIRMED and fixed; B CONFIRMED gap, DEFERRED to K2 gates (corrected); C DEFERRED, exact-revert CONFIRMED

**A. Reproduction (anvil, `arming.e2e.ts`):** a fresh proxy whose ERC-1967 admin slot was rewritten (`anvil_setStorageAt`, standing in for an earlier incompatible implementation) to name a second, deployer-owned ProxyAdmin, with a lock bound to that decoy: `checkBeforeTransfer` **passed** ("Missing expected rejection"). Arming would have transferred the decoy while the proxy's immutable admin, still deployer-owned, kept control. [r-m04a-before.txt](../evidence/SG2R-ChatGPT/r-m04a-before.txt). **Fix:** `immutableValues()` reads each immutable from on-chain code at the build's `immutableReferences`. Every reference must hold the same 32-byte word, or the check fails closed. ARM-4 requires exactly one proxy immutable (the pinned OZ build has one, at byte 16) and requires that it equals `proxyAdmin`. The slot check is kept, with its own isolating test. **Tests:** the decoy case (refused with "immutable admin is …"); slot rewritten but immutable correct (refused with "admin slot holds …"); `immutableValues` unit tests. Mutants A-22, A-23 (new) and A-17 (updated) are killed. A-02 (slot check removed) **survived** the campaign, because the new immutable check pre-empted the only slot test; the isolating case was then added, and the rerun killed all 24/24.

**B. CONFIRMED gap; DEFERRED to mandatory K2 gates.** *Correction:* this was first recorded as "refuted for the security property", on the argument that `nonce() == 1` can only follow a verified `executeUpgrade`. **That argument was wrong.** `nonce` is ordinary storage, and creation code can write it and still return the genuine runtime code; ARM-3 compares runtime code only. So the claim holds only if the twin was created with the genuine creation bytecode and arguments, which `armingGate` does not check. Nor does the gate require a V1→V2 transition: ARM-5 compares the twin's proxy with whatever implementation the caller's `twin` plan names (the earlier "equals the V2 build" was true only of that plan). Exploiting this needs a hostile or compromised deploying party or orchestrator. **Resolution (owner):** creation bytecode, constructor arguments, deployment provenance, initial V1 state, genuine V1→V2 approval, receipt, events and resulting V2 state are mandatory K2 pre-transfer gates (ARCHITECTURE §5.3, K2-1…K2-8). Not built; no transfer is authorised until they are.

**C. DEFERRED INTEGRATION GATE**, already specified. ARCHITECTURE §5.3: "Preflight (ARM-5b) is not built, so the gate cannot pass today; supplying a passing preflight record by hand would defeat INV-20". ARM-9d runs in the same session (orchestrator). Freshness: the gate reads at one pinned block, and ARM-10 requires a later block and unchanged slots. Carried as mandatory K2/D5 gates (PROGRESS). **Exact revert data CONFIRMED (spec deviation):** the spec says "reverts with exactly"; the code compared only the first 4 bytes. Both errors are argument-free, so ARM-8b, ARM-9 and ARM-11 now require the bare selector (`isExactError`). Mutant A-24 (prefix-only) is killed.

## R-L01 — CONFIRMED (claim ambiguity), fixed by narrowing the claim

On the public FX-2 fixture, a record naming a different valid guardian address passes `checkApprovalRecord` (`fixtures.test.ts`). `guardian` is not in the signed message, and the key is checked against `guardianKeyHash`, not against an address. **Not a signature or chain bypass:** the chain binds the guardian through `pqcKeyStatus(guardian)` and the pinned key hash. The canonical message was not changed (reviewer's advice). **Fix:** the test title and both doc comments now say exactly which fields are authenticated, and that `guardian` is unauthenticated display metadata that must never be presented as verified. The substitution is asserted as passing, so the limitation is pinned. The repository has no production consumer of this helper.

## R-L02 — CONFIRMED, fixed

**Reproduction:** a pre-aborted `Request` through `boundedFetch(60 s)` was still pending after 1 s ([r-l02-before.txt](../evidence/SG2R-ChatGPT/r-l02-before.txt)). **Fix:** one helper `withDeadline` used by both wrappers. It takes an explicit `init.signal` if given (WebIDL: `undefined` is absent and `null` means none), otherwise the Request's own signal, and combines it with the deadline. **Tests:** a pre-aborted Request, a later abort, an explicit signal overriding, the deadline still applying, and controls, for both wrappers. Mutant L02R-a (new) and the updated R-2, R-3 and R-4 are killed.

## §4 stale hash and superseded CI warning — CONFIRMED, fixed

The SG-2 report was redacted (owner-directed) after the manifest was generated. The SG2R manifest is regenerated. The superseded statements in the SG2R README and remediation package are marked. The 132 changed and untracked files were rescanned: one finding, the known commit-pinned false positive `docs/DEPLOYMENT.md:12`. The history scan (9 commits) is clean.

## Evidence reuse

The reviewer's conditional acceptance is kept: native systematic results are reused (no source change). Every custom-runner suite was rerun under the stricter verdicts ([results](../evidence/SG2R-ChatGPT/README.md)). The [independent targeted rerun](../evidence/SG2R-independent/summary.txt) found in the repository (forge, layout, key-free Node tests, arming e2e, runner self-test and controls, all exit 0 on its second pass) predates these fixes; it corroborates the earlier tree only and is not counted here.

## Not done / remaining

No T3 run of any changed tooling. A-06 is still unproven live. The orchestrator gates (ARM-5b preflight, ARM-9d, receipt evidence, freshness) are not built. CI has never run. QCAI and QoreX are not run. The K2 gates (ARCHITECTURE §5.3) are not built.

## Follow-up review (reported by the owner, 2026-11-27)

ChatGPT reviewed the follow-up fixes: scoped remediation accepted; R-M04-B remains a mandatory K2 gate; the mutation limitations are retained; no live clearance. Its written report is not in this repository ([review record](README.md)). The closure text below was written before this.

## SG-2 closure (owner, 2026-11-27)

The owner approved a **scoped closure of SG-2 for the testnet MVP** and the amended ADR-19. Scope: SG2-M01, M02, M03, L01, L02 and the SG-2R follow-up fixes are closed as implemented and locally tested (T1/T2); SG2-M04 is closed as a design, with its enforcement open as the K2 gates. Qualifications: no T3 run; the mutation limitations above; the follow-up fixes and these dispositions have no independent verification recorded in this repository; it is not an audit (QCAI has not run) and not a release or deployment clearance.
