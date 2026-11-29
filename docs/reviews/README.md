# Review record

What has been reviewed, by whom, and what has not. **None of this is an audit.** Last updated 2026-11-29.

## Independent security review: SG-2

| | |
|---|---|
| Reviewer | Codex, a different agent from the implementer (Claude Code) |
| Date, target | 2026-11-27, commit `f83b521103cfdeaa8c8bbd460fffa0daab785fb0` |
| Scope and method | Contracts, tools, tests and verification tooling against INVARIANTS.md and THREAT_MODEL.md; isolated runs, key-free probes, one read-only diana registry check (T3, no transaction) |
| Report | [2026-11-27-SG2.md](2026-11-27-SG2.md). The report records an owner-directed redaction of a synthetic scanner canary |
| Result | Conditional. **No Critical or High** in the contracts under the documented assumptions. Four Medium (SG2-M01 broadcast hash handling, M02 layout checker, M03 mutation runners, M04 unreachable rehearsal), two Low (L01 test mocks, L02 record verification) |
| Not covered | Tests needing private keys, live product behaviour (nothing is deployed), full mutation reruns, Slither rerun |
| Disposition | Remediated ([remediation package](2026-11-27-SG2R-remediation-package.md), [evidence](../evidence/SG2R/README.md)) |

## External review of the remediation: SG-2R

| | |
|---|---|
| Reviewer | ChatGPT, on an exported package; static review plus small checks of extracted code. No repository, build or chain access |
| Report | [2026-11-27-SG2R-ChatGPT-review.md](2026-11-27-SG2R-ChatGPT-review.md) |
| Result | Conditional pass: four Medium, two Low |
| Disposition | [Implementer's dispositions](2026-11-27-SG2R-ChatGPT-dispositions.md): seven defects confirmed and fixed; part of R-M03 refuted; R-M04-B corrected to a confirmed gap, resolved by the K2 gates; [evidence](../evidence/SG2R-ChatGPT/README.md) |
| Closure | Owner, 2026-11-27: **SG-2 closed in a limited scope for the testnet MVP** (terms at the end of the dispositions) |

## Follow-up external review of the SG-2R fixes

| | |
|---|---|
| Reviewer | ChatGPT, on the compact export `QorSentinel-final-security-review.md` (SHA-256 `3d69f30f84bcd5c3a9d90eae1c4bb7dc28410bc9d18ed99fbea1581483863b62`) |
| Source of this record | **Reported by the owner on 2026-11-27.** The reviewer's written report is not in this repository |
| Result as reported | The scoped remediation is accepted; R-M04-B stays a mandatory K2 gate; the mutation limitations are retained; **no live clearance** |
| Does not cover | The K2 gate, preflight, orchestration and evidence code, written afterwards |

## K2 adversarial self-review

| | |
|---|---|
| Reviewer | Claude Code (Opus 5.5). **Not independent:** K2 was written by the same agent family the same day |
| Report | [2026-11-27-K2-adversarial.md](2026-11-27-K2-adversarial.md) |
| Result | No Critical or High; four Medium, ten Low, two Info; Medium and Low fixed with regression tests ([evidence](../evidence/K2-review/README.md)) |

## Demonstration live sending: pre-deployment self-review

| | |
|---|---|
| Reviewer | Claude Code (Opus 5.5). **Not independent:** same tool as the implementer (Claude Code, Sonnet 5.5) |
| Report | [2026-11-28-DEMO-live.md](2026-11-28-DEMO-live.md) |
| Result | No Critical, High or Medium; three Low (DR-01…DR-03) fixed with regression tests shown failing first, one evidence Low (DR-04) fixed; four Info ([evidence](../evidence/DEMO/results/review-2026-11-28.txt)). Round 2: DR-05, DR-07 fixed, DR-06 confirmed Low and fixed, DR-08 accepted by the owner; 8/8 targeted mutants killed ([evidence](../evidence/DEMO/results/review-2026-11-28-round2.txt)) |

## Demonstration sender read retries and review rounds 2–4: passed (Codex, round 4)

| | |
|---|---|
| Reviewer | Codex, independent of the implementer. **Verdict relayed by the owner, 2026-11-29; the written report is not in this repository** |
| Target | The uncommitted round-4 tree on `068b66c` (retry, remediation, round-3 and round-4 diffs), committed afterwards unchanged |
| Result | **Passed.** Both remaining Medium findings closed (hex credentials in errors; snapshot canonicality A→B→A). The freshness Medium was closed in round 3 |
| Approval (owner, 2026-11-29) | Approved for the **disposable testnet demonstration only** (ADR-22, INV-20 scope). Not a clearance for a real stack or for K2 |
| Accepted limitations (owner, demonstration only) | Round-4 package challenges 1–7: `requireCanonical` sent but not relied on; the support probe is one negative test and the single endpoint stays trusted for what it answers; only the arming snapshot is hash-bound (scenario snapshots, LV-08 and K2 read by number); evidence state fields are recorded as the endpoint returns them; the digest is 8 bytes of keccak256 (unsafe only for low-entropy secrets); in-flight prefetch reads are discarded after an early failure; the `ours` test checks argument expressions, not provenance |
| Open, non-blocking | **Info:** `httpStatus` reads any numeric `status` 100–599 on an error as HTTP, so a failed `git` call (exit 128) is shown as `Error (HTTP 128)` (pre-existing; not fixed) |

History: [package](2026-11-28-SENDER-retry-review-package.md) and [source diff](2026-11-28-SENDER-retry.diff), prepared 2026-11-28 after attempt 1 stopped on a failed read. The owner relayed four independent review findings (the written report is not in this repository). Remediation: [package](2026-11-28-SENDER-remediation-package.md), [diff](2026-11-28-SENDER-remediation.diff). Codex re-review (relayed by the owner, 2026-11-29): NO-GO, two Medium; round 3: [package](2026-11-29-SENDER-round3-package.md), [diff](2026-11-29-SENDER-round3.diff). Codex review of round 3 (relayed by the owner, 2026-11-29): NO-GO, freshness Medium closed, two Medium remaining (hex credential in errors; snapshot canonicality A→B→A). Round 4: [package](2026-11-29-SENDER-round4-package.md), [diff](2026-11-29-SENDER-round4.diff); Codex review passed (above).

## Other checks

[docs/evidence/SG2R-independent](../evidence/SG2R-independent/summary.txt): a targeted rerun by another reviewer session on the tree before the SG-2R fixes (final pass: all nine checks exit 0). It has logs only, **no written report**, and is corroboration, not a review.

## Not independently reviewed

- **The K2 gate, preflight, orchestration and evidence code** ([K2 evidence](../evidence/K2/README.md)). It is the control in front of the irreversible transfer and should be reviewed before any diana use.
- **The demonstration live sender as a whole** (`tools/src/demo`, `tools/src/cli/demo.ts`) and the review fixes DR-01…DR-07. Codex reviewed the four sender diffs above (read retries through round 4); the record does not show a full independent review of the base sender from `6837b94`.
- All mutation-survivor classifications since SG-2.

## Still required

QCAI two-stage audit (not run; G0C-15), an independent review of the items above, CI on a remote, and live acceptance on diana.
