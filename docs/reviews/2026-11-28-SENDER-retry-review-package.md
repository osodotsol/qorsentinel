# Review package: demonstration sender read retries (2026-11-28)

For an independent reviewer. **Not yet reviewed** by anyone but its author (Claude Code, Sonnet 5.5). Scope: uncommitted changes on `068b66c`; testnet, disposable demonstration stack only (ADR-22). Source diff: [2026-11-28-SENDER-retry.diff](2026-11-28-SENDER-retry.diff) (5 files under `tools/src`; `retry.ts` is new). `contracts/` and the K2 and window code are unchanged.

## Why

Attempt 1 stopped before its first creation because one pre-send read returned `fetch failed`. The request could not be identified, and the stop was reported as `outcome-unknown` although nothing had been handed over ([record](../evidence/DEMO/live-prep-2026-11-28.md)).

## What changed

| Change | Where |
|---|---|
| Wrapper that retries read functions only; signer and broadcaster are separate objects it never receives | `demo/retry.ts`; wired in `cli/demo.ts` |
| Transient only: listed system codes, timeouts, `fetch failed`/`terminated` without a code, HTTP 429/502/503/504. Never: node answers, redirects, certificate and unknown codes | `isTransient` |
| At most 3 attempts (waits 0.5 s, 1.5 s); none after 30 s; during the pre-send checks, none past `notAfter` | `withReadRetries`, `prechecks` |
| **New stop:** expiry re-checked immediately before signing, and checks older than 60 s refused | `assertStillFresh` |
| Failures before the hand-over are `not-sent`; at step 0 no partial record; LV-08 read failures after the hand-over are `outcome-unknown` | `beforeHandOver`, `deployStep`, `executeLv08` |
| A signer's error text is no longer repeated | `signOnce` |
| Failed reads and broadcasts logged: method, endpoint origin, error names, codes, HTTP status; stderr and send journal | `ReadFailure`, `sendOnce` |

## Please verify

1. No path signs or hands over a transaction more than once.
2. No retry turns a failed or negative check into a pass (INV-18, fail closed); every check still evaluates the answer of the read it made.
3. Plan expiry, window limits (≥ 60 blocks, exact scope and size), sequence = nonce and head freshness cannot be stretched by retries.
4. Every `not-sent` is true: nothing reached the broadcast endpoint.
5. Logs and error messages hold no secret, credential, path or query.
6. The transient classification is not too wide.

## Known limits

- viem's own transport retries (`pending nonce`, `gas price`) existed before and compound with these; one such call can outlast the 30 s budget, which only stops further attempts. The 60 s age check then refuses to sign.
- REST node-info and balance reads lose the HTTP status, so their 5xx answers are **not** retried.
- The 60 s age limit is a judgement: check sets of 5–25 s were measured on diana. Scenarios also read state and simulate inside that time; on a slow connection this can stop them.
- `check` and `plan` retries are not bounded by expiry (nothing is sent).
- The window tool has no retries.
- Retries do not shorten anything: the 300 s plan expiry against current latency is still open.
- A broadcast failure message still repeats up to 120 characters of the underlying error (unchanged behaviour).
- Never run against diana.

## Results (T1, local node and stand-ins)

| Check | Result |
|---|---|
| `demo.e2e.ts` (11 new tests) | 40/40 |
| Unit tests (10 new in `retry.test.ts`) | 139/139 |
| `approve`, `arming`, `k2` e2e | 1/1, 1/1, 22/22 |
| `demo` mutation set, 70 (23 new, `R-01…R-23`) | 70/70 killed ([log](../evidence/DEMO/results/mutants-retry-2026-11-28.txt)); run in two parts after a host restart, source unchanged |
| Other mutant definitions (signing, window, arming, k2) | all still match once; **sets not rerun** (their sources are unchanged) |
| Typecheck, ESLint, Prettier, build pins | clean; match |
| Foundry, Slither | not run (no contract change) |

Tests: `tools/test/retry.test.ts`; the block "read retries" and the neighbouring additions in `tools/test/e2e/demo.e2e.ts`.
