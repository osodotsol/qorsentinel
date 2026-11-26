# Milestone I evidence: genuine ML-DSA-87 authorisation (2026-11-26)

Public data only. No secret, no transaction, no deployment. Live calls are `eth_call` reads against diana (EVM chain 9800).

| Tier | What was shown | Where |
|---|---|---|
| **T1** (mocked crypto) | Lock control flow, fuzz and invariants with oracle mocks (milestones H) | `contracts/test/{unit,fuzz,invariant,integration}` |
| **T2** (genuine offline) | 19 SDK triples (5 valid, 14 invalid); the lock builds the signed bytes exactly; genuine signatures execute through the fixture verifier; the CLI signs and a local anvil lock accepts | `contracts/test/vectors/sigs/upgrade-v1.json`, `contracts/test/t2/`, `tools/test/`, `tools/test/e2e/` |
| **T3** (live diana) | The real `pqcVerify` gives the SDK's verdict for all 19 triples; the SDK argument order is rejected | [live-pqcverify-fixtures.json](live-pqcverify-fixtures.json) |
| **T3** (live diana) | TC-G05: the fingerprint from the guardian's key file equals the registered key; a wrong fingerprint aborts | [tc-g05-guardian-fingerprint.json](tc-g05-guardian-fingerprint.json) |

Limits:
- Foundry cannot verify ML-DSA. In T2 the verifier answers `true` only for triples the SDK verified; the live run is what confirms those verdicts independently of the SDK.
- No `UpgradeLock` is deployed on diana yet, so no lock has accepted a signature on chain (milestone L).
- The guardian account is the Phase 0C scratch account (R-33: not recommended for the product deployment).
- A QoreX-produced signature (G0C-17) is still unobserved.

Reproduce: `cd tools && npm run live:verify` (read-only). `npm run fixtures` creates new test keys, so it changes the fixture file and makes the committed evidence refer to the previous one (`fixtureKeccak256` identifies it).
