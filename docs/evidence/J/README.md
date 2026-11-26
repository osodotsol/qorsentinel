# Milestone J evidence: scoped EVM window tooling (2026-11-26)

Public data only. The dry run broadcast nothing and read no key. The **live check** (owner-approved afterwards) sent exactly two Native-lane transactions with the Phase 0C scratch deployer; no EVM transaction, contract call or deployment.

| Tier | What was shown | Where |
|---|---|---|
| **T3 live** | `window open --broadcast` scoped to Probe0C, 300 blocks, 1 slot: tx `283C5970…94F12`, height 10,799,015; read-back exact (expiry − opened = 300, max_txs 1, max_value 5356, only the probe) | [live-window-check.json](live-window-check.json) |
| **T3 live** | `window close --broadcast`: tx `AA3B4EAE…844B33`, height 10,799,061; window gone; sequence 8 → 10 = pending EVM nonce; fees 200,000 uqor (0.2 QOR) | same file |

| Tier | What was shown | Where |
|---|---|---|
| T1 (mocks) | Policy, fee budget, window state, rejection classes, open/close lifecycle including failure and unknown outcomes, command line dry run | `tools/test/window.test.ts` |
| T2 (offline, real SDK) | The SDK hybrid-signs the open message with a throwaway account; bytes carry the scope; one broadcast even on rejection | same file; the "transport" only captures bytes |
| T2/T3 (recorded) | The classifier separates the two live scope refusals of Phase 0C that the SDK both labels `exhausted` | `docs/evidence/0C/accounts/` used as test input |
| T3 read-only | LV-08 **dry run** on the Phase 0C scratch target: window state, exact message, budget, readiness check, close | [lv08-dry-run.json](lv08-dry-run.json) |

**Not shown:** a live off-target refusal or an admitted EVM transaction under a window opened by this tooling (LV-08 proper is milestone L); replacing a live window; the unscoped deployment window; the chain's wording for an expired or budget-exhausted window (never observed).
