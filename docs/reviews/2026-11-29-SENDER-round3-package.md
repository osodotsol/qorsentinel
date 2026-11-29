# Remediation package, round 3: two Medium findings and ARM latency (2026-11-29)

For Codex. Answers the NO-GO re-review of the [round-2 remediation](2026-11-28-SENDER-remediation-package.md), **as relayed by the owner**: its written report is not in the repository. Uncommitted on `068b66c`. By Claude Code (Opus 5.5): **not re-reviewed**. Diff of this round only (`tools/src`): [2026-11-29-SENDER-round3.diff](2026-11-29-SENDER-round3.diff). No Solidity, K2 or window code changed; `arming.ts` is unchanged.

## Medium 1: freshness of the opening checks

| Path | Change |
|---|---|
| Scenarios | The age of the checks the first send rests on starts **before** the opening stack, provenance and verification checks (`executeScenarios`: `openedAt`). It is passed to the first scenario and used by both the pre-signing and pre-hand-over guards. Later scenarios use their own per-send checks |
| LV-08 | The age starts before the provenance check (`executeLv08`), not after the per-send checks |
| Expiry | Opening reads are not retried past the plan's expiry (`openingCheck` in `execute.ts`) |
| State revalidation | Before every scenario send, on the state it will act on (`assertScenarioState`): still armed, marker unchanged, vault balance at most the opening's plus this run's own deposit. Before the first send, also still V1, lock nonce 0, no deposits, same implementation. LV-08 re-reads the marker after the provenance check |

Tests: "a slow scenario opening (provenance or verification)…", "opening reads are not retried past the plan's expiry", "value arriving after the scenario opening…" (your changed-state probe), "a slow LV-08 provenance check…; a changed marker…". Mutants M1-1…M1-6.

## Medium 2: messages are built safe, not trusted by class

- **New rule:** `DemoError`, `SafeError` and `ReadError` accept only a `SafeText`. The `msg` template (`demo/safe.ts`) produces it, so the type checker rejects any other text. `msg` keeps the template's literal text. As values it admits only numbers, hex data (capped at 200 characters), identifiers from a fixed list, lists of these, and other `SafeText`. **Any other string is printed as `[redacted]`**, whatever it looks like.
- **All 120 message sites** in `demo/*.ts` and `cli/demo.ts` were converted. `new SafeText(` appears only in `safe.ts` and in three fixed restatements in `plan.ts` (`windowProblem`); a test enforces this.
- **Your cases:** the network ID is no longer shown at all. No path is shown: `saveResult` names "the --out file". Window recipients that are not hex are redacted, and window problems are restated from their known forms.
- **Other modules' errors** become fixed text:
  - `ArmingError`: check ID and label only.
  - `K2Error`: gate ID only, except three listed network-identity messages.
  - `KeyFileError`: shown only if exactly listed. A test checks the list against the loaders' literals.
  - Anything else: error names, codes and HTTP status.
- **Endpoints:** only the three diana hosts and localhost are named; any other endpoint is named by role ("the --rpc endpoint").

Tests (`retry.test.ts` and `demo.e2e.ts`) cover a lowercase token, `password=hunter2`, a bearer token, POSIX and Windows key paths, near-identifiers, foreign errors of each class, a token as network ID, window recipients, and a token in the `--out` path. Mutants M2-1…M2-8.

## ARM latency

- **One snapshot** (`checkDemoStack`): the head is read once. The provenance, value, preflight and ARM-1…ARM-8b reads are made at that block, prefetched in parallel (at most 6 at a time, `demo/pinned.ts`) and answered once each (`pinnedReads`).
- **Order and canonicality:** the checks then run in their existing order, on those answers. Afterwards the block at that height must still have the same hash, otherwise nothing is sent.
- **Sharing rules:** only reads that name a block or a transaction hash are shared; the head is never shared. A failed read stays failed for the snapshot and fails its check.
- **Freshness:** the clock is not reset; the age still starts before the first arming check. `checkProvenance` also prefetches its ten reads, and now makes each once (it read the first transaction twice).

**Local benchmark** (anvil, latency added to every read; `checkDemoStack` sequential versus parallel, identical check records):

| Latency per read | Sequential | Parallel |
|---|---|---|
| 40 ms | 37 reads, 1.24 s | 35 reads, 0.40 s |
| 150 ms | 37 reads, 4.43 s | 35 reads, 1.40 s |
| 400 ms | 37 reads, 11.69 s | 35 reads, 3.65 s |

"Sequential" already includes the parallel provenance prefetch; the code you reviewed was fully sequential and made one more read. Not measured on diana. The per-send checks, the value check and signing still follow, inside the same 60 s.

## Please challenge

- The prefetch list (`armingReads`) duplicates knowledge of `arming.ts`'s reads. A missed read is still made, in order, so it is only slower.
- Sharing answers within a snapshot assumes reads at a fixed block, or of a mined transaction, do not change. The canonicality re-check covers a reorganisation at that height before the hand-over; per-send checks re-read the head.
- Diagnostics are thinner: K2 and arming failures no longer show their detail.
- `IDENTIFIERS` is a fixed list; a future message with a new identifier will show `[redacted]` until the list is extended.
- The K2 and window command lines are unchanged.
- Never run against diana.

## Results (T1)

| Check | Result |
|---|---|
| `demo.e2e.ts` | 54/54 (9 new) |
| Unit tests | 149/149 (7 new) |
| `approve`, `arming`, `k2` e2e | 1/1, 1/1, 22/22 |
| `demo` mutants, 108 | **108/108 killed** in one pass on the final source ([log](../evidence/DEMO/results/mutants-round3-2026-11-29.txt)). 19 definitions repointed to moved code. 5 per-site leak mutants (F3-3, F3-5, F3-12…14) replaced by mutants of the formatter itself (M2-1…3): with `msg`, text pasted into a template is redacted. **P-1 (no prefetch) is killed only by the timing assertion of the benchmark test** |
| Typecheck, ESLint, Prettier, build pins, all mutant definitions | clean; match |
| Other mutation sets, Foundry, Slither, diana | not run |

After the mutation run, the planted test tokens were rebuilt at run time with unchanged values (secret-scan false positives); tests rerun, mutants not.
