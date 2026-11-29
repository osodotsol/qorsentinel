# Remediation package: four findings on the sender read retries (2026-11-28)

For Codex. Remediation of four findings on the [read-retry package](2026-11-28-SENDER-retry-review-package.md), **as relayed by the owner**; the written report is not in the repository, so check each fix against your own wording. Uncommitted on `068b66c`. By Claude Code (Sonnet 5.5): **not yet re-reviewed**. Diff of this round only (`tools/src`): [2026-11-28-SENDER-remediation.diff](2026-11-28-SENDER-remediation.diff). No Solidity, K2 or window code changed.

## Findings and fixes

| # | Finding | Fix | Tests (`tools/test`) | Mutants |
|---|---|---|---|---|
| 1 | Every ARM safety check in freshness accounting | The age now starts before the first arming check (`executeArm`, `execute.ts:671`) and is passed to `sendOnce`; arming and value-check reads are not retried past `notAfter` | "delayed arming reads count towards the age…"; "after the arming transfer the expiry no longer limits…" | F1-1…F1-3 |
| 2 | Recheck immediately before every hand-over, including LV-08 | `assertFreshForHandOver` (`execute.ts:229`), synchronous, directly before `sendRaw` in `sendOnce` and `executeLv08`; after signing and the journal write. A refusal is `not-sent` and journals `not-handed-over` with the hash | "time spent after the checks…"; "arming also checks again…"; "a scenario checks again…"; LV-08 test | F2-1…F2-3 |
| 3 | Sanitize every error output and journal sink | New `demo/safe.ts`: only this tool's own error classes keep a message; all else becomes allow-listed names, codes and HTTP status. Used by messages, partial records, scenario results, check reports, CLI and uncaught errors; journal strings have URLs cut to origin; endpoint network id, window recipients and refusal text are not repeated; CLI file and address errors are labelled without quoting; git stderr is captured | `retry.test.ts` (formatter, journal); "no library or endpoint text…"; "the command line never echoes…"; LV-08 test | F3-1…F3-14, R-10, R-17 |
| 4 | Recheck the retry-start budget after waking | Expiry and budget are both checked after the wait (`retry.ts:117`) | "a wait that ends late starts no further attempt" (30,000 ms starts, 30,001 does not) | F4-1, F4-2 |

Broadcasts are still never retried; every earlier check is kept.

## Behaviour changes to judge

- **Arming may now be refused on a slow connection.** A local count shows 50 dependency reads before the arming hand-over, all inside 60 s. diana reads from this machine took about 0.4–10 s.
- LV-08 evidence holds a rebuilt refusal description, not the endpoint's text (`SCHEMA.md`, `DEPLOYMENT.md` §4 updated).
- A failed broadcast no longer shows the node's reason, only a recognised window refusal kind and error names.
- Foreign errors lose their message everywhere, which makes diagnosis harder; failed reads still log method and endpoint origin.

## Not covered; please challenge

- The 60 s age includes the arming checks only for arming. LV-08's provenance check and the scenarios' initial stack and verification calls run before the per-send checks and are not counted.
- The hand-over recheck uses this machine's clock; it does not re-read the head or the window.
- This tool's own messages (including `ArmingError`, `K2Error`) are trusted. They can contain values decoded from endpoint answers (addresses, hashes, numbers, revert data); results and evidence files hold such values too.
- The K2 and window command lines are unchanged and not sanitized this way.
- Never run against diana.

## Results (T1)

| Check | Result |
|---|---|
| `demo.e2e.ts` | 47/47, three consecutive runs |
| Unit tests | 142/142 |
| `approve`, `arming`, `k2` e2e | 1/1, 1/1, 22/22 |
| `demo` mutants, 92 | 92 killed in the end: first pass 90, two test gaps (R-05, F3-14) strengthened and rerun. One timing-dependent test was then fixed and the three results credited to it rerun ([log](../evidence/DEMO/results/mutants-remediation-2026-11-28.txt)). Last, a planted test marker was renamed (secret-scan false positive) and the 14 F3 mutants rerun: all killed. The other results predate those test-only edits |
| Typecheck, ESLint, Prettier, build pins, all mutant definitions | clean; match |
| Other mutation sets, Foundry, Slither, diana | not run |
