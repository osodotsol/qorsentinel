# Requirements Traceability Matrix

Purpose: the chain official requirement → product requirement → component → milestone → test → evidence → submission artefact. Status is updated at each milestone. "—" means not applicable. All rows are currently **Planned**.

## 1. Hackathon requirements

| Official req. | Product req. | Component | Milestone | Tests | Evidence | Submission artefact | Status |
|---|---|---|---|---|---|---|---|
| HR-20 sensitive actions PQ-protected | FR-01…FR-12 | UpgradeLock | H, I | TC-P01…P04, TC-N01…N11, IV-01 | LV-02…LV-07 | README "How it works", video 0:40–2:10 | Planned |
| HR-21 scoped EVM window | FR-24 | `tools/window` | J, L | LV-08 | window read-back + refused tx | README evidence table, video 2:10–2:25 | Planned |
| HR-22 pqcVerify | FR-03, FR-04, FR-08 | PqcPrecompiles | H, I | TC-F01…F05, TC-K01…K04, LV-01 | deployment receipt (checker reads bytecode, S-02) | project page "Verified" + README | Planned |
| HR-23 two-stage QCAI | — | flattened sources | P, Q | regression tests per finding | `docs/audit/*.pdf` | `docs/AUDIT.md`, README line, "How it's made" | Planned |
| HR-24 Foundry/Hardhat tests | TESTING_STRATEGY | `contracts/test` | H–K | full suite | CI run | README test section | Planned |
| HR-10 public repo | — | GitHub | G, T | — | repo URL | form | Owner |
| HR-11 licence file | D-03 | LICENSE | G | — | file | repo | Planned |
| HR-12 README | — | README.md | S | link check | — | repo | Planned |
| HR-13 featured image | — | `docs/media/featured.png` | S | — | — | form | Planned |
| HR-14 video ≤ 3 min | — | SUBMISSION_PLAN §2 | S | duration check | — | form | Planned |
| HR-15 testnet addresses | — | `deployments.json` | L, T | address check | evidence | form + README | Planned |
| HR-16 built during event | — | git history | all | — | commits ≥ 4 Nov | repo | On track |
| HR-17 credits | — | README Credits | S | checklist | — | README | Planned |
| HR-18 deadline | — | — | T | — | submission timestamp | form | Planned (target 30 Nov) |
| HR-01…05 eligibility | — | — | owner | — | — | profile | **Owner, unverified** |
| HR-30 AI-native | D-08 | AI_USAGE.md | G→S | — | — | AI_USAGE.md + form tick | Planned |

## 2. Product requirements → invariants → tests

| Req. | Invariants | Tests (T1 / T2 / T3) |
|---|---|---|
| FR-01 | INV-09, INV-19 | TC-N09, TC-S01, TC-G03 |
| FR-02 | INV-01, INV-11 | TC-P01, TC-B04, TC-X01, IV-01 / TC-P04 / LV-02 |
| FR-03 | INV-06, INV-07, INV-19 | TC-K01…K04, TC-G01, TC-G04 / TC-N02, TC-G02 / G0C-10, TC-G05 |
| FR-04 | INV-05, INV-12 | TC-N03…N09, TC-E01, TC-E02 / TC-E03 / G0C-17 |
| FR-05 | INV-03 | TC-N06, IV-02 / — / LV-07 |
| FR-06 | INV-04 | TC-B01, TC-B02 |
| FR-07 | INV-02, INV-17 | TC-P02, TC-P05, TC-N12 / — / LV-02, LV-02b (relayer ≠ guardian) |
| FR-08 | INV-08 | TC-F01…F14, TC-B03, FZ-03 / — / TC-F15 |
| FR-09 | INV-12 | TC-E01 / TL-01 |
| FR-10 | — | TC-P01 (event fields), error tests |
| FR-11 | INV-02, INV-10 | TC-A01…A03, TC-S01, TC-S02, IV-03 |
| FR-12 | INV-08 | TC-F14, TC-G04 + E2E-01 |
| FR-28 (new) | INV-20 | TC-D01…D04 / — / TC-D05 |
| FR-29 (new) | INV-19 | TC-G05 / DP-01 |
| FR-13 (deferred, D-05) | INV-03 | — |
| FR-20…22 | INV-13, INV-14, INV-15 | TC-I01…I10, TC-X01 / — / LV-10 |
| FR-23 | INV-16 | TL-02, TL-03 |
| FR-24 | — | LV-08 |
| FR-25 | INV-18 | LV-* evidence files |
| FR-26 (S) | INV-13 | PF-01…04 |
| FR-30…32 (one page, ADR-20) | INV-17 | FE-01/02/03, E2E-01/02/05 |
| FR-33 (C, optional) | INV-17 | E2E-03 |
| NFR-05 | — | gas report + LV-02 gasUsed |
| NFR-06 | — | D7 bytecode match |

## 2a. Review findings → resolutions (2026-11-26)

| Finding | Resolution | Invariants / ADR / decisions | Requirements | Tests |
|---|---|---|---|---|
| QS-F01 pin guardian key hash; INV-19 | `guardianKeyHash` immutable; fingerprint from the guardian's file; rotation/availability limits documented | INV-06, 09, 19; ADR-03, 16; D-10, D-12; T-37, T-39 | FR-01, 03, 29 | TC-G01…G06 |
| QS-F02 scope guarantees | INV-01 split (path vs slot); CI-1…CI-7; scoped wording | INV-01, 02, 13; ADR-17; T-21, T-40 | NFR-01, FR-26 | TC-X01, PF-01…06 |
| QS-F03 authorised V2 reinit | `onlyProxyAdmin` + `reinitializer(2)`; fail-closed V2 | INV-14; ADR-18; T-41 | FR-21 | TC-I05…I10, LV-10 |
| QS-F04 verify before arming | ARM-1…ARM-11; K2-1…K2-9 (`tools/src/k2`); constructor sanity; rehearsal | INV-20 (proposed); ADR-19; T-29, 36, 42 | FR-28 | TC-D01…D05 |
| QS-F05 strict bounded decoding | one canonical-only bounded decoder for both precompiles and `status()` | INV-08; ADR-08; T-15, T-43 | FR-08, FR-12 | TC-F10…F15 |
| QS-F06 unauthorised vs permitted | terms table; wording rule; permitted-submission evidence | INV-02, 17; ADR-04; T-09, T-44 | FR-07, FR-31 | TC-P05, TC-N12, FE-03, LV-02b |
| QS-F07 stale/misclassified items | list in PROGRESS.md "QS-F07 reconciliation" | SOURCES E-15…E-17, X-17 | — | doc review |
| MVP shape | one page, optional browser signing | ADR-20; D-11 | FR-30…34 | E2E-05 |

## 3. Threats → invariants → tests

The threat register in THREAT_MODEL.md §6 carries the Invariant and Tests columns directly. Every T-xx row with a mitigation has at least one test or gate. The rows without tests are T-09 (benign), T-30 (accepted), T-31, T-33 and T-34 (operational/accepted).

## 4. Judging criteria → evidence

| Criterion | Evidence artefacts |
|---|---|
| Works as described (25%) | LV evidence files, hosted console, video |
| QoreChain tech usage (25%) | deployed bytecode referencing 0xa01/0xa02, window txs, `package.json` with `@qorechain/sdk`, QoreX signing (if G0C-17) |
| PQ correctness (20%) | INVARIANTS, THREAT_MODEL, T2 tests, AUDIT.md |
| Originality (15%) | README comparison, preflight, migration path |
| Clarity/UX/docs (15%) | console, README, video, docs index |
