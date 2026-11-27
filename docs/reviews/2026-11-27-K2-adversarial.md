# K2 adversarial self-review (2026-11-27)

**Reviewer:** Claude Code (Opus 5.5), acting as a skeptical reviewer. **This is not an independent review:** K2 was written by the same agent family (Claude Code, Sonnet 5.5), in the same repository, earlier the same day. An independent review of K2 is still required ([review record](README.md)).

**Scope:** `tools/src/k2/*`, `tools/src/cli/k2.ts`, the parts of `tools/src/arming.ts` the gate calls, the pins, the K2 tests and mutation set, and the K2 specification (ARCHITECTURE §5.3, DEPLOYMENT §3c, INV-20). Base commit `cf8330d` plus uncommitted K2 work. No contract source changed.

**Method:** read the code against the specification; for every suspected defect write a regression test describing the secure behaviour and run it on the unchanged code; accept the finding only if that test failed for the stated reason ([before-fix.txt](../evidence/K2-review/before-fix.txt)); then fix and rerun. Read-only probes of diana's public endpoints for the single-provider question (SOURCES E-32, E-33). Severities follow ENGINEERING_STANDARDS §9.

**Result:** no Critical or High. Four Medium, ten Low (one of them introduced and fixed during this review), two Info; all Medium and Low fixed or mitigated, with regression tests and mutants. **The main blocker is unchanged: diana offers no independent second source**, and the gate still does not authenticate receipts, logs, state or call results, so its strength rests on two sources that do not share a backend.

## Findings

| ID | Sev. | Finding | Reproduced before the fix | Fix | Residual |
|---|---|---|---|---|---|
| K2-R1 | Medium | **Source independence was a string check.** The command line refused only identical URL origins; the library refused only the same object. `evm-testnet.qore.host` with `evm-ws-testnet.qore.host`, a trailing-dot host, another port or another path was accepted (T-31) | yes: `k2-review.test.ts` R1 | `independenceProblem` (shared by library and CLI): refuses the same URL and two remote endpoints under one registrable domain; every source must name its endpoint | **Necessary, not sufficient**: two domains can lead to one backend (CNAME, reseller, shared upstream). Independence remains an operator attestation. Multi-part public suffixes (`co.uk`) are over-refused (fail closed) |
| K2-R2 | Medium | **A lagging source could hide recent blocks.** The gate pinned the lower head, bounded only by 120 s of clock skew (about 90 blocks), so an upgrade of the real proxy in the newest blocks was invisible to the history checks, in the gate and again before the transfer | yes: R2 | heads more than 10 blocks apart abort (K2-F) | the 10-block window itself; the time between the call and D5 (ARCHITECTURE §5.3) |
| K2-R4 | Medium | **The orchestrator sent before checking anything.** `deployStack` checked neither the chain id nor the pins: against an endpoint reporting chain 1 it **sent its first transaction**, then crashed | yes: R4 (the first `send` happened; the crash was an unrelated API mismatch) | chain 9800 and the pinned build (creation, runtime, immutables) are required before any send; `submitRehearsal` also checks the chain | chain id is not chain identity (see R14); no live sender exists |
| K2-R8 | Medium | **The V1 snapshot was attested, not verified.** The orchestrator's record was trusted for the pre-rehearsal state; `totalDeposits` and `balance` were corroborated by nothing, so "owner and balances preserved" (K2-8) could rest on a false record | yes: e2e R8 (a deposit after the rehearsal plus a record claiming it was there before: the gate passed) | every snapshot field is re-read from both sources **at the snapshot block** and must match | needs historical state at that block on both sources (worked 100,000 blocks back on 2026-11-27; documentation says old state is pruned) |
| K2-R3 | Low | No block-hash binding: a transaction or receipt from a non-canonical block was accepted; blocks were compared by number and time | yes: e2e R3 | creation and rehearsal transaction and receipt must carry the canonical block's hash; the gate block's hash is recorded | — |
| K2-R13 | Low | No check that the gate block stayed canonical while the gate ran | no pre-fix test (added with the fix) | the gate re-reads its block hash at the end; `prepareTransfer` re-checks it | — |
| K2-R5 | Low | Pins covered bytecode but not the immutable positions the runtime comparison masks (read from unpinned `contracts/out`) | yes: R5 | `immutableReferencesKeccak256` pinned per contract; pin file regenerated (all bytecode hashes unchanged) | — |
| K2-R6 | Low | HTTP redirects were followed, so a "second" endpoint could silently become the first | yes: R6 | `redirect: "error"` in the K2 and arming readers | a malicious second endpoint can still proxy to the first (R1 residual) |
| K2-R7 | Low | Misleading evidence: a live run with one local source (a self-run node plus a public RPC) was labelled T1. **My earlier unit test asserted the wrong behaviour** | yes: R7 | T1 only if every source is local | — |
| K2-R9 | Low | The returned evidence was mutable: changing `evidence.gateBlockTime` revived a stale result for `prepareTransfer` | yes: e2e R9 | `prepareTransfer` uses values kept privately by the gate | in-process code is trusted anyway |
| K2-R10 | Low | The unsigned transfer call carried no chain binding and no expiry once returned or printed | yes: e2e R10 | the call carries `chainId`, `gateBlockHash` and `notAfter` (gate time + 300 s) | **enforcement is the future sender's job** (DEPLOYMENT §3c lists its duties); the sender is not built |
| K2-R12 | Low (hardening) | Transaction contents were taken from the sources unauthenticated | not as a gate pass (with honest sources every forged field is caught by another check; a forged pass needs colluding sources, outside the model) | every transaction is rebuilt from its fields; its keccak must be its hash and its signature must recover its sender (types 0, 1, 2; other types fail closed). Verified on a real diana transaction (E-32) | receipts, logs, state and call results remain unauthenticated |
| K2-R14 | Low | Chain id 9800 is not chain identity (anvil uses it): two remote sources on another "9800" chain would produce a record labelled live diana | by reasoning (every T1 test passes on a 9800 anvil); no pre-fix test | a live (T3) run must find diana block 10,752,329 with hash `0x422f29e9…bf30` | the anchor block may be pruned some day (fails closed; update the anchor) |
| K2-R16 | Low | **Introduced by this review's own K2-R12 fix:** `r` and `s` were parsed as fixed-width bytes, but nodes return them as quantities with leading zeros stripped, so about one transaction in four would have failed authentication at random (fail closed, but it would block a live gate). Caught when a mutation baseline failed on one test | yes: a genuine signature with a leading zero nibble fails with the old parsing ([before-fix.txt](../evidence/K2-review/before-fix.txt)) | quantities padded to 32 bytes; regression test; mutant K-45 | — |
| K2-R11 | Info | The two `UpgradeExecuted` count checks had no negative test (they are also redundant with the `Upgraded` history checks) | the tests passed before the fix: no defect | tests and mutants added | — |
| K2-R15 | Info | **The preflight misses** an arbitrary storage write (which can overwrite the ERC-1967 slots, CI-2) and a caller-chosen call with value (CI-7 class). "Preflight clean" overstates it | yes: R15 (both pass) | claims corrected; the false negatives are pinned by a test | the real assurance for V1/V2 is that their bytecode is pinned to the reviewed build, not the preflight |

## Earlier findings challenged

| Earlier item | Verdict |
|---|---|
| 3.1 independence | Confirmed (R1), Medium |
| 3.2 no block hash | Confirmed, but **Low**, not Medium: both sources must already agree on every read; the hash matters for reorganisations and for a single-provider mode (R3) |
| 3.3 lower head | Confirmed (R2) |
| 3.4 orchestrator | Confirmed and worse than stated: it actually sent (R4) |
| 3.5 immutables | Confirmed, Low (R5) |
| 3.6 partial recheck | **Partly refuted:** re-checking the twin is unnecessary (its later state cannot affect the real transfer). The expiry gap was real (R10) |
| 3.7 mutable evidence | Confirmed (R9) |
| 3.8 untested checks | Confirmed as a test gap (R11) |
| 3.9 attested snapshot | Confirmed, raised to Medium (R8): it backed a claim |
| 3.10 transaction authentication | Implemented (R12) |
| 3.11 live shapes | Still open |
| 3.12 overwritten log | Still an evidence gap |

**Candidates rejected:** a reorganisation risk beyond R3/R13 (diana finalises each block; the hash checks are cheap insurance); a race in the in-process result store (results are only usable by the process that produced them); `prepareTransfer` re-running the live probes (the real lock's ARM-7/ARM-8 run again; probes only guard the twin evidence).

## Can a testnet-only single-provider mode be defended?

**Facts (read-only, E-32/E-33):**
- Every documented public testnet interface is one operator behind one edge.
- The consensus RPC's node differs from the published seed node, which is still the same operator.
- The 4 bonded validators are monikered `graviton`, `lepton`, `quark` and `planck`. Their ownership is unverified.
- The EVM block hash equals the CometBFT block hash, and the EVM `stateRoot` equals the CometBFT `app_hash` at the same height.
- `last_results_hash` of the next block commits to the transaction's result data (1,971 bytes for the probe deployment, which in Cosmos EVM carries the EVM response including its logs). **This decoding is not verified.**
- REST serves contract code and storage. REST `eth_call` is refused (documented).

**Assessment.** Two endpoints of one operator are **not independent**, and are never presented as such. A single-operator mode is defensible **for the testnet only**, and only if all of the following hold:
1. It is labelled as single-operator in every record, README and console claim.
2. The owner accepts its residual risks in an ADR.
3. It uses verification that does not depend on that operator's honesty.

| Level | What it adds | Defends against | Does not defend against | State |
|---|---|---|---|---|
| a. Transaction authentication | own transactions cannot be altered | a lying endpoint about what was sent | lies about receipts, logs, state, calls | **implemented** (R12) |
| b. Cross-interface consistency | EVM JSON-RPC vs the CometBFT RPC and REST stack of the same operator: block hash, state root, transaction result, code, storage | one faulty or lagging node; some software faults | a compromised edge answering consistently on both stacks; the operator | proposed |
| c. CometBFT light client | verify ≥ 2/3 validator signatures for the relevant heights; transaction inclusion (`data_hash`), results and logs (`last_results_hash`), storage (ICS23 proofs against `app_hash`) | a compromised RPC node, edge or network path | the validator set (that is, the operator, already a platform-trust assumption) | proposed; trust root and diana encodings unverified |

**Recommendation.**
1. **For the submission:** do **not** weaken the gate. Deploy live, rehearse live on the twin, and run the gate as information in single-operator mode if the owner approves (a+b, labelled). **Do not transfer the real ProxyAdmin.** The armed twin is a real, PQ-protected deployment for the live demonstrations, disclosed as a throwaway stack that was not gated by K2.
2. **For a gated real transfer:** two genuinely independent sources (a self-run node is the documented route), or a+b+c with an owner-accepted ADR ([ADR-21, Proposed](../DECISIONS.md)).

## Verification after the fixes

See [docs/evidence/K2-review](../evidence/K2-review/README.md).

## Remaining blockers

1. No independent second source.
2. No live sender (it must enforce `chainId`, `gateBlockHash` and `notAfter`).
3. Diana's receipt, log, revert and historical-state behaviour is unverified against the gate (3.11, R8).
4. A-06 unproven.
5. K2 has no **independent** review (this review does not count).
6. QCAI not run; CI never run.
7. The owner has not accepted the D5 residual risks.
