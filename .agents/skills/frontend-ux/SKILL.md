---
name: frontend-ux
description: Use when designing or building the QorSentinel console - Vite/React/viem screens (Overview, Attack lab, Evidence, Approve/Submit), design tokens, accessibility, transaction-status UX, QoreX wallet connection and signArbitrary, eth_call simulations, error decoding, hosting on GitHub Pages. Not for contract logic.
---

# Frontend, UI/UX and wallet integration

**Purpose / boundaries:** a clear, honest, accessible console. The console is **untrusted**: it never makes a security decision and never shows success without chain confirmation.

**Activation:** anything under `app/`; milestones F, M, N, O; screenshots and the demo route for the video.

**Required inputs:** docs/UX_DESIGN.md (screens, states, tokens, a11y), docs/ARCHITECTURE.md §10, `app/src/config/diana.json` (from deployment), contract ABI from `contracts/out`.

## Rules
- **MVP = ONE static page** with three sections (ADR-20): Overview, Attack lab, Evidence (+ a collapsible "How it works / limits" panel). No router, no wallet. SC-08 history (Should) lives in Evidence. **Browser signing/submission (SC-05…07) is an optional add-on (Could)**, built last and only if `window.qorex` exposes `signArbitrary`; it never gates a release.
- **Wording (QS-F06):** "unauthorised attempt" for anything without the guardian's authorisation; "permitted submission" for a valid approval relayed by anyone (never "attack"/"bypass"). Show the scope note (compatible implementations only) and the rotation/availability limit in Overview. Overview also shows the proxy admin slot == the lock's `proxyAdmin` and `keyMatchesPin`.
- Reads via the viem public client to `https://evm-testnet.qore.host`, chain 9800; show the block number and age on every live panel.
- **Simulation vs recorded tx** badges are always distinct (INV-17). Success = mined status 1 **and** a post-state read.
- QoreX: check `window.qorex?.native?.capabilities?.includes("signArbitrary")`; `enable("qorechain-diana")`; `getKey` → bech32; `signArbitrary("qorechain-diana", bech32, data)` where `data` = the text from `approvalData()`. Fallback: paste the CLI signature.
- Never open an EVM window automatically. REST is **not readable from the browser** (no CORS, X-08): show the CLI-recorded window snapshot (labelled "recorded") and explain refusals by parsing the RPC error text (X-15).
- Decode custom errors via the ABI; keep the raw error in a details drawer.
- Tokens and typography from UX_DESIGN §8; WCAG 2.2 AA; icon + text for status; keyboard-complete; `aria-live` for tx status.
- Bundle under 500 KB gzip (NFR-09); no analytics; no secrets (any `VITE_*` var is public).

## Workflow
1. Scaffold (evaluate `create-qorechain-dapp`; credit it if used) with pinned versions.
2. Build the screens in MVP order, with FE-01/02 tests.
3. Wire live reads + simulations; the QoreX add-on only after everything else is done and G0C-17 passed.
4. Accessibility pass (contrast check, keyboard walk), bundle check, build.
5. Deploy to GitHub Pages only with owner approval; verify addresses == evidence.

## Verification
FE tests green; E2E-01/02 against diana; manual juror walkthrough ≤ 5 min.

## Failure handling
CORS/RPC failure → show the "network unavailable" state; record it under G0C-20. QoreX failure → CLI path.

## Expected outputs
`app/` source, build, test results, screenshots in `docs/media/`.

## Stop conditions
A need for a backend, indexer or paid service → stop (out of scope).

## Security
Treat RPC data as untrusted; never compute "safe" verdicts client-side; never handle secret keys in the browser.

## Phase 0C findings (verified 2026-11-25)
- The browser can use the **EVM JSON-RPC only** (CORS `*`); Cosmos REST has no CORS. Show window status from CLI-recorded, block-stamped snapshots and label them "recorded".
- Never pass a state override in simulations (false "precompile inactive"); keep a unit test asserting no third `eth_call` parameter (E2E-04).
- History: page `eth_getLogs` in ≤ 10,000-block chunks from the deployment block.
