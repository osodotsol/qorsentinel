# QorSentinel UpgradeLock — SG-2R technical and adversarial re-review

**Date:** 2026-11-27  
**Reviewer:** ChatGPT (static review and isolated extracted-code checks; not Gemini or Codex)  
**Scope:** Original SG-2 findings, remediation, new security-sensitive tooling, verification integrity, arming and deployment prerequisites.  
**Baseline:** `f83b521103cfdeaa8c8bbd460fffa0daab785fb0` plus the uncommitted remediation exported in `QorSentinel-SG2R-review-package.md`.  
**Export SHA-256:** `3d6e3ac83c68b6734c10a077d25e36bb887b4c6047ef56cf6b43f7cea97b8dba` (independently matched); 98 section markers, 1,142,734 bytes.

## 1. Verdict and instructions for remediation

**CONDITIONAL PASS for the reviewed scope; not release or irreversible arming clearance.** No new Critical/High defect or on-chain signature bypass was established in this scoped review. Four Medium findings/remaining concerns and two Low findings warrant local verification. Some are confirmed component-level defects, while others are deployment-proof obligations. Do not equate them with demonstrated on-chain exploitation.

For each item below, first reproduce against the current repository, identify whether it still applies, and classify CONFIRMED / REFUTED / ALREADY FIXED / DEFERRED INTEGRATION GATE. Supply evidence for every disposition. Fix confirmed defects within the narrowest reasonable scope, add targeted regressions, preserve security invariants, and return a reviewable diff. If a finding is refuted, explain why rather than changing working code. A check on a newer working tree is not proof that the earlier export was sound. No new dependencies or architecture changes without justification and approval.

| Original issue | Re-review disposition |
|---|---|
| SG2-M01 | Original hash mismatch addressed; malformed response handling remains incomplete (R-M01). |
| SG2-M02 | Nested structural check improved; semantic type limitations remain (R-M02). |
| SG2-M03 | Original exit-with-no-tests case fixed; additional classification weaknesses remain (R-M03). |
| SG2-M04 | Impossible rehearsal resolved in principle; actual arming binding and integration checks remain (R-M04). |
| SG2-L01 | Closed on static inspection and reported regression evidence; no independent full Foundry execution. |
| SG2-L02 | Signed fields and key fingerprint checks improved; guardian address is unauthenticated metadata (R-L01). |
| Unbounded reads | Improved; Request cancellation edge remains (R-L02). |

## 2. Findings

### R-M01 — Medium: malformed broadcast replies can lose structured outcome state

**Source:** S043, `tools/src/window/lifecycle.ts:218–328`, especially 302–328 (`send`). **INV-17 / T-31.**

The transport captures the locally computed hash and the actual endpoint response. A different response hash now yields `UnknownOutcomeError`, which is correct. However, `reply.answered` is dereferenced before a runtime object guard, and `typeof answered.code === "number"` accepts invalid numeric values. A failed matching-hash reply may be labeled `rejected-by-chain` without required delivery metadata. A successful matching-hash reply can return an undefined height.

**Independent extracted-code reproduction:** transpiled the exact `send`, error classes and hash function using TypeScript in Node 22.16.0, with substituted transport and signer and no network. `null` and `undefined` produce an unstructured TypeError without `state` or `txHash`; matching hash + `NaN` produces `rejected-by-chain`; matching hash + code 1 without height produces `rejected-by-chain`; matching hash + code 0 without height returns success with undefined height. A mismatching hash correctly produces `outcome-unknown` and preserves the local hash. These malformed shapes are synthetic; actual pinned SDK reachability and required receipt fields must be checked locally. NaN is not a valid JSON number, so this is a defensive boundary test, not a claim that ordinary JSON RPC returns NaN.

**Action:** validate the object and numeric result code before classifying; verify required receipt metadata against pinned SDK/Stargate types and actual response behavior. When evidence is insufficient, retain local hash, unknown outcome and exit 3. Do not treat matching hash alone as proof of honest endpoint reporting. Keep at-most-one handover and independent reconciliation before retry. Add targeted tests covering malformed/missing response, invalid code, valid failure and valid success controls. If the SDK permits a missing height legitimately, document that rather than imposing an incompatible requirement. No contract changes.

### R-M02 — Medium: storage-layout type equivalence cannot establish enum semantics

**Source:** S030, `contracts/script/check-storage-layout.mjs:28–58,85–131` (`typeShape`, `compare`). **INV-15 / CI-6 / T-25.**

The recursive shape includes encoding, bytes, mapping key/value, array element/length and member slot/offset/type. This closes the original nested struct omission. For elementary types it includes the unqualified label, not enum member definitions or underlying user-defined value-type information. An enum with unchanged name and size but reordered members can reinterpret stored values while producing the same shape.

**Independent check:** invoked the actual extracted `compare()` with representative old/new enum metadata (same label after qualification removal, one-byte inplace encoding, different compiler IDs). Result: `[]` (compatible). This confirms the metadata limitation, not a fresh Solidity compilation. A real before/after enum reorder should be compiled locally to validate the scenario with the pinned compiler. Check UDVTs and recursive/unknown types where metadata is insufficient; do not assert a specific unsupported UDVT bypass without reproduction.

**Action:** Prefer a conservative supported-type policy for this MVP: refuse unsupported enum/UDVT cases unless semantic AST evidence proves compatibility, or explicitly scope the automated gate and require manual review for them. Add real compiled enum-reorder probes and positive controls for existing demo layouts. Preserve the nested/namespace tests. No evidence that the current V1/V2 demo pair is incompatible. Do not build a universal upgrade-analysis engine.

### R-M03 — Medium: custom mutation verdicts still accept incomplete or unrelated test failures

**Source:** S062, `docs/evidence/SG2R/mutation/runner.mjs:45–106,167+`, all custom runner consumers and S063 self-test. **INV-18 / verification integrity.**

Original dummy Forge exit 23 without a named failure now returns BROKEN. `forgeVerdict`, however, accepts any named failure on nonzero exit regardless of final summary or reason. On success it compares total count but not expected pass/skip counts. `nodeVerdict` identifies non-timeout named TAP failures without checking whether the failure is a property violation, unrelated missing fixture or incomplete suite.

**Independent checks with the actual extracted classifier:**

- `{status:23,out:""}` => BROKEN (correct).
- `{status:1,out:"[FAIL: assertion] testExample()"}` without final summary => KILLED (cannot establish completion from this transcript alone).
- `{status:1,out:"[FAIL: timeout] testExample()"}` => KILLED (timeout-like output not distinguished; synthetic Forge transcript, validate real runner format locally).
- `{status:0,out:"1 tests passed, 0 failed, 192 skipped (193 total tests)"}`, baseline 193 => SURVIVED, despite 192 skipped.
- An actual small `node --test` test calling `fs.readFileSync()` on a nonexistent fixture => KILLED from `nodeVerdict`. The failure is ENOENT, not a mutation-detecting assertion in the reproduction.

A named assertion or expected contract revert can legitimately detect a mutant even if the mutation itself causes an error. Do not blindly require only a specific assertion error class or insist on a full suite when a deliberately supported early-exit mode establishes a genuine kill. The goal is a reliable attribution, not suppressing real detections.

**Action:** distinguish process/fixture/test timeout/cancellation from property-detecting failures, require consistent summaries and baseline pass/skip/test counts for clean survival, validate failed-run completeness or explicitly supported genuine early termination, and fail closed on ambiguous evidence. Extend runner self-tests using realistic Forge/TAP output and actual child-process controls. Reconcile affected historical results against raw logs and failure reasons; rerun only ambiguous cases or sets materially affected by the fix. Do not relabel historical results as newly executed. Native Forge systematic results are a separate evidence source, not automatically invalidated by a custom runner problem. Preserve 20 noncompiling native mutants as invalid rather than killed.

### R-M04 — Medium: arming architecture is sound in principle but actual binding/proof obligations remain

**Source:** S047, `tools/src/arming.ts:178–194,249–267,289–358,403–549`; S011 ARCHITECTURE §5.3; S012 DEPLOYMENT §3b; S013 ADR-19; S059 e2e. **INV-20 / T-42.**

The twin-based rehearsal is an achievable substitute for the impossible old ARM-9. It preserves constructor key validation and the owner pre-check. It cannot establish that the real lock's own verifier path works until after the irreversible transfer; that residual risk is honestly documented. I recommend the ADR direction in principle, pending explicit owner acceptance and local verification of the following points.

**A. Actual immutable proxy admin.** `bindings()` checks the ERC-1967 admin slot and masked runtime equality. `maskedRuntimeEqual()` excludes immutable positions. OZ v5 uses an immutable effective admin, which can differ from the storage slot if an earlier implementation altered that slot. Under correct fresh deployment and the compatible demo pair this divergence should not arise; the concern is misconfiguration / earlier incompatible state, not an established attack on the current demo. Verify effective admin from the pinned build's immutable references or trusted deployment provenance, not only the storage slot. Add a mismatch test using local fixtures if applicable. Also validate trusted artifact provenance and immutables rather than treating arbitrary caller-provided artifacts as proof.

**B. Positive rehearsal provenance.** `checkRehearsal()` verifies nonce 1 and current planned implementation. Under genuine lock code, correct binding and honest chain reads, nonce 1 supports one successful authorized execution. It does not independently establish that the expected V1→V2 transition occurred, as opposed to a different authorized operation, nor does the gate consume the mined receipt/event proving the exact rehearsal. Verify the trusted deployment record and expected before/after state, transaction receipt and event. Distinguish evidence of an authorization path from evidence of the precise demo transition. This is an integration obligation if intentionally delegated to the deployment orchestrator.

**C. Preflight, freshness and genuine live verification.** `plan.preflight?.passed === true` is an attestation consumed by this read-only component; it is not the compatibility scan itself. Architecture explicitly says preflight is not yet built. ARM-9d is also outside `armingGate`. Ensure the real orchestrator cannot authorize D5 with a fabricated/stale pass flag, absent same-session live probe evidence or stale state. Bind preflight to the exact artifact/configuration; independently cross-check intended lock/admin/key/code and chain state immediately before transfer. Record actual receipt/slots and run ARM-10/11 plus the first genuine real-lock approval. Consider exact revert data rather than only a selector prefix where the specification requires an exact no-argument error. Fail closed on missing/mismatching evidence. Do not bypass or weaken checks to make arming pass.

**Disposition:** these are code-grounded review concerns, not independently executed live or local-anvil reproductions. Verify whether the intended deployment design already addresses them. If not, add the smallest missing check or explicitly carry it as a mandatory K2/D5 integration gate. Do not delay all unrelated work merely because a known deployment component is not implemented. No ownership transfer before the complete approved gate and owner authorization.

### R-L01 — Low: approval record guardian address is unauthenticated metadata

**Source:** S046, `tools/src/approve.ts:289–349` (`checkApprovalRecord`, `verifySignedApproval`); S057, `tools/test/fixtures.test.ts:151–229`. **INV-17 / T-26.**

The actual signed message is reconstructed from chain, lock, proxy, implementation, codehash, calldata hash, nonce and deadline. Guardian is checked only as a syntactically valid address. A different valid guardian address leaves the reconstructed message and public-key hash unchanged. The test's title promises every displayed field fails when altered, but the mutation list omits replacement of guardian with a different valid address (it tests removal). Documentation correctly notes that offline verification cannot establish registry/lock binding. Thus this is an API/claim ambiguity, not a signature bypass. Source-based finding; genuine fixture reproduction must occur locally.

**Action:** add the alternate valid guardian test. Distinguish signed fields and locally verified key fingerprint from unverified guardian metadata, or require independently trusted expected guardian/lock/key binding when asserting full identity validation. Rename/document the helper and adjust UI/test claims as necessary. Do not change on-chain canonical messages merely to authenticate offline display metadata.

### R-L02 — Low: Request-level cancellation can be discarded by bounded fetch

**Source:** S044, `tools/src/window/native.ts:59–81` (`boundedFetch`, `boundGlobalFetch`).

Both wrappers combine a supplied `init.signal` with the deadline, but when passed a `Request` carrying an existing signal with no explicit `init.signal`, they override that signal with the deadline. Independent extracted-code test using an already-aborted Request and a capture-only fetch: original signal aborted=true, effective signal aborted=false for both wrappers. Deadline still exists; no indefinite hang shown. Actual SDK use of Request inputs is unverified.

**Action:** preserve the effective caller cancellation signal (respect normal fetch precedence for explicit init.signal), combine with deadline, add tests for pre-aborted Request, explicit signal and timeout. Keep the fix small.

## 3. Evidence reuse and survivors

Export sections S091/S092 and S073 report 495 frozen records (423 Dead, 52 Alive, 20 Invalid), 92 fresh demo records (91 Dead, 1 Alive), and 52 replayed frozen survivors. Aggregate 514 killed / 53 survived / 20 invalid (90.7% of 567 compilable). These are recorded results, not independent execution. The frozen-to-final diff reports only additive contract regression changes plus limited tool-test changes and runner extensions. Conditionally accept reuse if source/build identity, raw results and test-failure provenance check out. Do not repeat all 587 mutants solely because a custom classifier was fixed. Inspect raw native result metadata and reconcile targeted custom evidence affected by R-M03. The external package omits raw native result JSON and some full logs, so it cannot establish every original kill independently.

The survivor classification (33 equivalent under stated assumptions, 5 redundant early checks, 15 gas/threshold changes) is reasonable in the documented scope. Retain M10/M14/U01a/U11 and L25/L28 defenses. Do not call gas/diagnostic or different-error-order variants generally equivalent. Live gas and representative boundary checks are higher value than artificially pursuing a perfect score. L01's account-sensitive mock and diagnostic regression address the original wrong-account/probe-input gap on static inspection; no additional contract change recommended.

## 4. Remaining gates and stop conditions

- Check the current repository and any existing `docs/evidence/SG2R-independent/` evidence before doing duplicate work; attribute conclusions correctly.
- Refresh stale report hash after the documented synthetic-canary redaction; update superseded CI warning, manifest and provenance. Scan current staged/unstaged changes as appropriate. Do not introduce broad scanner ignores.
- Record the proposed ADR-19 amendment and residual irreversible-transfer risk for owner approval. Carry deployment integration gates explicitly; never mark absent functionality as verified.
- A-06 mined constructor/precompile case, A-07 where applicable, live Diana changed window tooling, actual deployment/arming, positive PQ upgrade and attack/gas evidence, mandatory QCAI stages, remote CI, frontend and final acceptance remain separate tasks. QoreX can be deferred if optional and not shipped.
- Run targeted regression and normal final baseline checks for the changed paths. Deep Solidity fuzz/invariant/systematic reruns are not requested unless a concrete source or evidence defect justifies them. If a mandatory gate requires a rerun, explain why and preserve it rather than silently skipping it.
- Return each finding's disposition, local reproduction evidence, changed files, test results, evidence reuse decisions and residual blockers. No commits, pushes, funded transactions, deployments or real key access. Stop at the owner approval gate; do not self-certify SG-2.

## 5. Reviewer limitations

I inspected the supplied export and ran isolated extracted-code checks (Node 22.16.0, TypeScript transpilation and synthetic in-memory inputs). I did not independently compile the example Solidity layout, run the full Foundry/Node project, inspect omitted dependency sources/fixtures/raw result files, access WSL or perform live Diana tests. No independent Gemini/Hark report is represented here. The severity judgments are scoped to the observed code and the project's documented assumptions; conditional findings must be reproduced against the pinned local environment before changing product behavior.
