# Evidence: K2 adversarial self-review (2026-11-27)

Report: [2026-11-27-K2-adversarial.md](../../reviews/2026-11-27-K2-adversarial.md). **Self-review, not independent.** Tiers: T1 local anvil with mocked precompiles; T3 read-only diana probes (no key, no transaction). No contract source changed; no deployment, broadcast, key access, ownership transfer or commit. File hashes: [K2 manifest](../K2/manifest.txt) (regenerated).

## Reproductions

[before-fix.txt](before-fix.txt) has the run of the regression tests on the **unchanged** code: 11 failing for the stated reasons (R1–R10; R11 passed, as no defect existed), plus R16 (the review's own bug) shown later the same way. R12–R15 have no pre-fix pass case; see the report.

## Results after the fixes ([results/](results/))

| Check | Result |
|---|---|
| K2 tests (`k2-review.test.ts`, `k2.test.ts`, `e2e/k2.e2e.ts`) on the finished tree | **46/46** |
| `npm test`; `npm run test:e2e` (full suites, one run before the last two test edits) | **129/129**; **23/23** |
| Typecheck, ESLint, Prettier; pins against a fresh build | pass; match |
| K2 mutation set, 45 definitions | full run: 42 of 44 killed; survivors K-11 and K-36 were test gaps (tests sharpened, then both killed); K-12 killed after an isolating test; K-45 (added for R16) killed. **All 45 killed**, 0 broken, timeout or invalid |
| Arming mutation set (one line of `arming.ts` changed) | **24/24** |
| All 163 mutant definitions match their sources | yes |

The last test edits after the full mutation run only added or sharpened tests, so the earlier kills stand (they still have their failing test). The usual mutation limits apply: a transient failure can count as a kill, and a failed run's size is not compared with the baseline.

**Not rerun (inputs unchanged):** contract tests, fuzz, invariants, coverage, layout gate, signing and window mutation sets, Slither, `npm audit`.

## Read-only diana probes

[../K2/endpoint-probe.txt](../K2/endpoint-probe.txt) (E-32) and [header-probe.txt](header-probe.txt) (E-33).
