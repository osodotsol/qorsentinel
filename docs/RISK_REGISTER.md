# Risk Register

Purpose: prioritised risks with owners and escalation triggers. Reviewed at every milestone gate. L = likelihood, I = impact (1 low – 5 high), P = L×I. "Owner" means who acts: **H** = human owner, **CC** = Claude Code, **CX** = Codex, **GPT** = ChatGPT.

| ID | Risk | Cat. | L | I | P | Detection | Mitigation | Contingency | Owner | Trigger / deadline |
|---|---|---|---|---|---|---|---|---|---|---|
| R-01 | **Schedule overrun** (realistic 60 h vs ≈ 50 h capacity) | Delivery | 4 | 5 | 20 | Daily PROGRESS check vs SDLC calendar | Smallest MVP; parallel frontend; scripted demos | Scope ladder (SDLC §5) | H + CC | > 4 h behind on the critical path |
| R-02 | **Originality judged low** (close to the workshop vault; Conclave has a PQ-governed proxy) | Competitive | 3 | 4 | 12 | Self-review vs MARKET doc; Discord feedback | Lead with drop-in migration, code-hash/calldata binding, preflight, attack lab | D-01 (b): add timelock + cancel if time allows | H + GPT | Milestone D |
| R-03 | Live precompile behaviour differs from docs (encoding, lengths, return data) | Technical | 2 | 5 | 10 | G0C-02…07 | Strict decoding; gates before H | Adapt decoding; escalate | CC | Phase 0C |
| R-04 | QoreX `signArbitrary` bytes/key differ from our envelope | Technical | 3 | 3 | 9 | G0C-17 | Format based on the spec; CLI path is primary | Paste-signature UX | CC + H | Phase 0C |
| R-05 | Wallet registration/PoP friction | Technical | 3 | 4 | 12 | G0C-10 | SDK script + Dashboard fallback | Ask on Discord | H | Phase 0C |
| R-06 | Faucet limits (1/24 h/account) | Ops | 3 | 3 | 9 | Balance tracking (G0C-13) | Fund early; tight window budgets; batch demos | Transfer between accounts; Discord | H | Thu 26 Nov |
| R-07 | QCAI unavailable or slow; one free run/UTC day | Submission | 3 | 4 | 12 | G0C-15 | Stage 1 on Sat, Stage 2 on Sun | Paid testnet run (test QOR) same day | H | Sat 28 Nov |
| R-08 | QCAI finds Critical/High late | Security | 2 | 5 | 10 | Stage 1 report | Codex SG-2 before Stage 1; small contract | Fix + redeploy (scripted); disclose | CC + CX | Sun 29 Nov 12:00 |
| R-09 | Testnet downtime/upgrade during demo recording | Ops | 2 | 4 | 8 | Health check script | Record evidence early (Sat); video uses recorded txs | Re-record; show evidence files | H | — |
| R-10 | SDK inconsistency (argument order, exports) | Technical | 2 | 3 | 6 | E-05/E-06; T2 tests | Wrapper with explicit names; golden vectors | Pin/patch locally | CC | — |
| R-11 | Hardware limits (8 GB host, 3.7 GB WSL) break coverage/builds | Resource | 3 | 2 | 6 | OOM errors | Small fuzz runs; close apps; no containers | Run coverage on CI | CC | — |
| R-12 | Limited Claude credits | Resource | 3 | 4 | 12 | Owner monitoring | Sonnet by default; Opus only for H2–H4/0C analysis; short prompts backed by docs; no re-research | Codex/ChatGPT take review/writing | H | Each milestone |
| R-13 | Disk space (≈ 21 GB free on C:) | Resource | 2 | 3 | 6 | `df`/Explorer | No containers; prune `node_modules`/`out` | Clean caches | CC | < 5 GB free |
| R-14 | Network unreliability | Ops | 3 | 3 | 9 | Failed fetches | Retry with limit; cache docs in `docs/` summaries | Continue offline work | H | — |
| R-15 | Rules change late (site says "may still change") | Submission | 2 | 4 | 8 | Re-verify at D, R, T (X-06) | Checklist re-run | Adapt within buffer | CC + H | 30 Nov |
| R-16 | Key rotation allows a classical-only path (A-03 false) | Security | 1 | 5 | 5 | G0C-18 (docs PASS 2026-11-25; recovery-domain semantics and a live refusal test open) | Rotation needs the old PQ key per docs | Pin `keccak(pubkey)` in the lock | CC (Opus) | Re-check if a recovery flow is found |
| R-17 | Secret leakage by an agent (prints a key, commits `.env`) | Security | 2 | 5 | 10 | gitleaks; review | Deny rules; key files outside the repo; allow-list evidence | Abandon the key; rotate; purge history before publishing | CC + H | Always |
| R-18 | Misleading claims (AI over-reporting) | Integrity | 3 | 4 | 12 | Codex verification at R/T | Claims policy; evidence-only statements | Remove the claim | CX + H | Milestone T |
| R-19 | Similar project submitted (upgrade guard) by others | Competitive | 2 | 3 | 6 | Projects page scan at S | Differentiate in README | Emphasise reuse/migration story | H | 30 Nov |
| R-20 | Registration incomplete (X, QoreX address) → ineligible | Eligibility | 2 | 5 | 10 | Checklist HR-01…05 | Owner completes early | — | H | Fri 27 Nov |
| R-21 | Window budget exhausted mid-demo | Ops | 3 | 2 | 6 | `fetchEvmWindow` before each step | Generous `maxTxs` for the demo; reopen | Reopen (hybrid tx) | CC | — |
| R-22 | Deployment gap exploited / misconfigured binding | Security | 1 | 4 | 4 | D-step checks | D5 immediately after D4 | Redeploy | CC | Milestone L |
| R-23 | Name confusion with "Quantum Sentinel" / "Sentinel" | Competitive | 2 | 2 | 4 | — | "QorSentinel UpgradeLock" title (D-04) | — | H | Milestone S |
| R-24 | Dependency vulnerability | Security | 2 | 3 | 6 | `npm audit`, pinned | Minimal deps | Patch/replace | CC | G, K, R |

## Escalation rules

- **Continue** while the critical path is ≤ 4 h behind and no P ≥ 15 risk has materialised.
- **Simplify** (scope ladder) when R-01 triggers.
- **Pause and consult the owner** when R-03, R-05, R-08 or R-16 materialise, or after two failed attempts at any blocker.
- **Reconsider the architecture** only if a Phase 0C hard-stop gate fails or G0C-18 is negative.

## Added after Phase 0C read-only gates (2026-11-25)

| ID | Risk | Cat. | L | I | P | Detection | Mitigation | Contingency | Owner | Trigger / deadline |
|---|---|---|---|---|---|---|---|---|---|---|
| R-25 | **Guardian registration hijack / shared secret** (T-37, T-38): attacker registers their own PQ key first, or the guardian PQ key shares a mnemonic with its classical key | Security | 2 | 5 | 10 | D0 check `pqcKeyStatus` tuple; owner attestation | ADR-16: register first, independent PQ secret, separate accounts (D-09) | Redeploy with a new guardian | H + CC | Before milestone L (account gates) |
| R-26 | **Console cannot read REST** (no CORS): window/params status unavailable in the browser | Technical | 5 | 2 | 10 | Confirmed (E-13) | EVM RPC reads only; CLI records window evidence; labelled "recorded" | None needed (design adapted) | CC | Milestone M |
| R-27 | **State-override simulations give false "inactive precompile" results** (X-07), which could produce misleading Attack-lab output or tests | Technical | 3 | 3 | 9 | Confirmed (E-10) | Use deployed contracts / creation-context `eth_call`; test the Attack lab against known-valid cases first | — | CC | Milestones H, M |
| R-28 | `@qorechain/evm` stale ABI used by mistake | Technical | 2 | 4 | 8 | Confirmed (E-11) | ADR-15; dependency allow-list | — | CC | Milestone G |
| R-29 | WSL network flakiness breaks Node scripts mid-run | Ops | 3 | 1 | 3 | X-11 | Node flags in AGENTS.md; scripts retry-limited | Use curl/cast | CC | — |
| R-30 | History view limited by 10,000-block `eth_getLogs` window | Technical | 5 | 1 | 5 | Confirmed (E-13) | Paged reads from the deployment block; FR-34 stays Should | Drop FR-34 | CC | Milestone M |

## Updates after the account/transaction gates (2026-11-25, 22:15 UTC)

| ID | Update |
|---|---|
| R-05 | **Mitigated:** registration with PoP worked first time via the SDK (both accounts, exact key match). |
| R-06 | **Mitigated:** faucet pays 100 QOR per claim (verified); the whole Phase 0C cost ≈ 0.71 QOR. Faucet-limit risk reduced to the 24 h cooldown only. |
| R-03 | **Largely retired:** live behaviour matches decoding rules in a mined tx (`Probe0C.ping`). |
| R-21 | **Updated:** the window budget is charged at gas limit × fee cap per tx; mined reverts consume budget; rejected txs do not (X-14). Size `maxValue` accordingly. |
| R-25 | **Evidence added:** guardian created with an independent recovery code; exact key match tooling validated. Still requires INV-19 owner review and the product-account attestation. |
| R-31 (new) | **Gas cost reporting misleads:** receipts show 50% of the gas limit as used (X-13). Mitigation: tight limits from `eth_estimateGas`; never publish receipt gas as "execution gas". L2 I3 P6, owner CC. |
| R-32 (new) | **Evidence of refusals has no tx hash for scope/no-window refusals** (X-16): risk of weak "works as described" evidence. Mitigation: in-scope reverting attacks for mined evidence; RPC-error + state-read evidence for off-target refusals; both labelled honestly. L3 I3 P9, owner CC. |
| — | *R-34…R-39 were added 2026-11-26 by the review remediation (QS-F01…F07); R-33 below dates from 2026-11-25.* |
| R-34 (new) | **Pinned key bricks the deployment** (T-39): legitimate rotation, key loss, a mis-pin or a platform registry change leaves the lock permanently inert and `PA` stranded. Mitigation: fingerprint from the guardian's own file, ARM-7, never rotate a live guardian, D-12 (exit path) decision; documented in SECURITY/README. L2 I4 P8, owner H + CC. |
| R-35 (new) | **Guarantee over-claimed** (T-40, T-44): public text says "no classical key can upgrade" without the compatibility scope. Mitigation: scoped wording (ADR-17), claims review at milestone S, TC-X01 documents the limit. L3 I4 P12, owner CC. |
| R-36 (new) | **Open or unguarded reinitialiser** (T-41). Mitigation: ADR-18, TC-I05…I10, LV-10. L2 I4 P8, owner CC. |
| R-37 (new) | **Irreversible mis-arming** (T-42). Mitigation: ARM-1…ARM-10, lock address from the record, local mutation tests TC-D02. L2 I5 P10, owner CC. |
| R-38 (new) | **Decoder bug** (assembly, canonical rules mismatch the real chain) (T-43). Mitigation: round-trip fuzz TC-F13, live check TC-F15, mutation tests, Codex SG-2 focus. L2 I5 P10, owner CC. |
| R-39 (new) | **Schedule:** remediation adds ≈ 6.5 h of security work; realistic total ≈ 54 h against ≈ 44–54 h capacity (SDLC §2a). Mitigation: ADR-20 single page, quick D/E/F approval, ladder steps 1–2. L4 I4 P16, owner H + CC. |
| R-33 (new) | **Scratch accounts reused by mistake for the product deployment** (their keys were handled by scripts in this environment). Mitigation: fresh product accounts per D-09/ADR-16; the Phase 0C accounts are marked scratch. L2 I3 P6, owner H + CC. |
