# UX and Product Design — QorSentinel Console

Status: **PROPOSED** (milestone F approval). Nothing here is built in milestone B.

Design goal: a calm, precise **security instrument**, not a hackathon dashboard. Within 60 seconds a juror should understand three things: the threat, that a real PQ-authorised upgrade happened, and that every attack bounced off. **The console is untrusted:** it explains and simulates; the chain enforces.

## 1. Personas (from PRODUCT_REQUIREMENTS §4)

| Persona | Top task | Success feeling |
|---|---|---|
| P3 Juror | "Show me it works and that attacks fail" | Saw live refusals without installing a wallet |
| P1 Guardian | "Approve exactly this upgrade" | Read every field before signing; QoreX showed the same text |
| P2 Operator | "Submit the approved upgrade safely" | Simulation passed; tx status clear; window explained |
| P4 Auditor | "Check bindings and evidence" | Every claim links to a tx/test/commit |

## 2. User journeys

**J1 Juror (no wallet, MVP):** Landing → "What's at stake" (30-second threat explainer) → **Overview** (live: proxy, implementation, `version()`, lock armed ✓) → **Attack lab**: press "Try with the stolen admin key" → live simulation shows `OwnableUnauthorizedAccount` → links to the recorded tx → "Swap the approved implementation" → `InvalidPqcSignature` → "Replay last approval" → refused → **Evidence**: the legitimate upgrade tx, before/after implementation.

**J2 Guardian (CLI in the MVP; browser add-on is optional, ADR-20):** `fingerprint` → `approve` (exact text, decoded, code hash, preflight warnings) → signature file → hand-off. In the optional add-on the same steps run in the page with "Sign with QoreX" (capability check).

**J3 Operator (CLI in the MVP):** `submit`: signature → simulate (`eth_call`) → window check (live? within scope?) → send → mined → post-state read (`version()`, implementation slot) → success only after both. The page shows the recorded result as a **permitted submission** by a non-guardian account.

**Wording rule (QS-F06):** anything lacking the guardian's authorisation is an "unauthorised attempt"; a valid approval relayed by anyone is a "permitted submission" and is never shown as an attack or bypass.

**J4 Integrator (docs only in MVP):** README "Protect your existing proxy in 3 steps".

## 3. Information architecture and navigation

**MVP = one page (ADR-20, D-11), three anchored sections, no router, no wallet:**

```
QorSentinel (single page)
  Header: network pill (diana 9800 ✓ / wrong network ✗) · lock status pill · [Connect QoreX: optional add-on only]
  ├─ 1 Overview     live: proxy, implementation, codehash, version(), admin slot == proxyAdmin, owner == lock,
  │                 guardian key flags + pinned fingerprint, nonce; "Scope & limits" panel (compatible
  │                 implementations only; rotation/availability limit; authorisation ≠ code review)
  ├─ 2 Attack lab   unauthorised-attempt cards (simulation + recorded tx) and one "Permitted submission" card
  └─ 3 Evidence     addresses, txs, arming-check record, tests by tier, QCAI links, (History: Should)
Optional add-on (Could): Prepare → Review & sign → Submit, shown only when window.qorex exposes signArbitrary
```

## 4. Screen inventory

| ID | Screen | MVP | Data | Key components |
|---|---|---|---|---|
| SC-01 | Overview **section** | M | `status()`, ERC-1967 slots (admin and implementation), `version()`, codehash, guardian key flags, `guardianKeyHash` | StatusCard, AddressRow, CheckList, NetworkPill, ScopePanel |
| SC-02 | Attack lab **section** | M | `eth_call` simulations against the deployed lock; evidence JSON | ScenarioCard (attempt → expected → live result → recorded tx), ResultBadge, PermittedSubmissionCard |
| SC-03 | Evidence **section** | M | `docs/evidence/*.json` bundled at build time | TxTable, ExplorerLink, ArmingRecord, TestSummary (by tier), AuditLinks |
| SC-04 | How it works / limits **panel** (collapsible, inside the page) | M | static | Diagram, ProtectsVsNot list, rotation and compatibility limits |
| SC-05 | Prepare & preflight | **C** (optional add-on) | user input + code reads | AddressInput, CalldataInput/decoder, PreflightPanel |
| SC-06 | Review & sign | **C** (optional add-on) | `approvalMessage` | ApprovalText (monospace, line-numbered), HashChips, SignButton |
| SC-07 | Submit | **C** (optional add-on) | recorded window snapshot, simulation | WindowStatus, SimulateButton, TxStepper |
| SC-08 | History (inside Evidence) | S | `UpgradeExecuted` logs | Timeline |

### Security & Evidence (FR-37, owner requirement 2026-11-27)

The third section (SC-03, "Evidence") is titled **Security & Evidence**; the page keeps its three sections (ADR-20). Order: (1) guarantee and conditions; (2) verification status by tier, with "not run" shown plainly; (3) reviews (who, scope, independence, report, dispositions); (4) deployment record: arming and K2 gate results, or "not deployed"; (5) known limits and open items; (6) addresses, transactions and evidence links (FR-32). No badge, score or wording that implies an audit. Source: the committed evidence files, as for SC-03; not built. Demonstration results come from one `qorsentinel.demo-evidence/v1` file: format and display rules in [evidence/DEMO/SCHEMA.md](evidence/DEMO/SCHEMA.md) (none exists for diana yet).

## 5. Wireframes (low fidelity)

**SC-01 Overview**
```
┌──────────────────────────────────────────────────────────────────────┐
│ QorSentinel ▸ UpgradeLock      [diana · 9800 ✓]  [LOCK ARMED ✓] [Connect]│
├──────────────────────────────────────────────────────────────────────┤
│ Protect the code behind the contract.                                │
│ This vault can only be upgraded with an ML-DSA-87 approval.          │
│                                                                      │
│ ┌ Protected contract ─────────────┐ ┌ Upgrade authority ────────────┐│
│ │ Proxy        0x12…ab  ⧉ ↗       │ │ ProxyAdmin owner = UpgradeLock ✓││
│ │ Implementation 0x9c…11 (V2)     │ │ Guardian  qor1…7k  key ✓ PoP ✓ ││
│ │ version()    "2"                │ │ Algorithm ML-DSA-87 (id 1)  ✓  ││
│ │ Code hash    0x4e…d0            │ │ Next nonce 1                   ││
│ └─────────────────────────────────┘ └────────────────────────────────┘│
│ Read live from diana at block 10,52x,xxx · 3 s ago      [Refresh]    │
│ [See the attacks fail →]                                             │
└──────────────────────────────────────────────────────────────────────┘
```

**SC-02 Attack lab**
```
┌ Scenario 1 · Stolen admin key upgrades directly ──────────────────────┐
│ Attacker: holds the deployer's ECDSA key (simulated with our test key)│
│ Call: ProxyAdmin.upgradeAndCall(proxy, MaliciousV2, 0x)               │
│ Expected: refused by contract                                         │
│ [Run live simulation]  → ✗ Reverted: OwnableUnauthorizedAccount       │
│ Recorded on chain: tx 0xab…  status 0 · block … ↗   Implementation unchanged ✓ │
└───────────────────────────────────────────────────────────────────────┘
(Scenario 2 Forged signature · 3 Swapped implementation · 4 Changed calldata · 5 Replay · 6 Off-target window call)
```

**SC-06 Review & sign**
```
┌ You are approving exactly this ───────────────────────────────────────┐
│  1 QorSentinel UpgradeLock v1                                         │
│  2 action: upgrade                                                    │
│  3 evm-chain-id: 9800                                                 │
│  4 lock: 0x…            ← this lock                                   │
│  5 proxy: 0x…           ← DemoVault proxy                             │
│  6 implementation: 0x…  ← DemoVaultV2 (preflight: 0 warnings)         │
│  7 implementation-codehash: 0x…                                       │
│  8 calldata-keccak256: 0x… ← initializeV2(42) decoded                 │
│  9 nonce: 1                                                           │
│ 10 deadline: 1764460800 (30 Nov 2026 00:00 UTC · in 2 h)              │
│ ⚠ Authorisation is not a code review. Signing lets anyone install   │
│   this implementation once, until the deadline.                       │
│ [Sign with QoreX]   [Copy for CLI signing]                            │
└───────────────────────────────────────────────────────────────────────┘
```

## 6. Interaction and transaction-status rules

1. **Two kinds of result, never mixed.** "Simulation (eth_call)" uses an outline badge with a flask icon. "Recorded transaction" uses a solid badge with a chain icon, the tx hash, the block and the status. (INV-17)
2. **Success only after confirmation:** pending → mined (status 1) → post-state read confirms the implementation slot and `version()` → success. If any step fails, show which one.
3. **Stale data:** every live panel shows its block number and age; after 30 s it shows "stale" and offers refresh.
4. **Wrong network:** all write actions are disabled; a banner explains chain 9800.
5. **Sensitive operations** (sign, submit) require an explicit confirmation that restates the implementation and the deadline in plain words.
6. **Errors:** a human sentence plus the decoded custom error name plus a raw details drawer. No dead ends: each error names the next step (for example "open a scoped window in QoreX or the Dashboard").
7. **QoreX absent:** the console stays fully usable read-only; the signing step offers the CLI path.

## 7. State catalogue

| State | Treatment |
|---|---|
| Loading | Skeleton rows with fixed height (no layout shift); "Reading diana…" |
| Empty (no history) | "No upgrades yet. The first approved upgrade will appear here." |
| Lock inert (key missing/precompile inactive) | Amber panel: "Upgrades are currently impossible (fail-closed). Reason: …" |
| Misconfigured (admin not owned by lock) | Red panel: "Not protected: ProxyAdmin owner is 0x…" |
| Simulation reverted (expected) | Neutral-positive: "Refused as expected" with the error name |
| Simulation succeeded (unexpected for an attack) | Red alert: "Unexpected: attack simulation succeeded" (would indicate a bug) |
| Tx pending / mined / failed | Stepper with explorer links |
| RPC unavailable | Grey banner; data hidden instead of stale |

## 8. Visual identity and design system

- **Concept (approved 2026-11-30):** cyber-brutalist, monochrome, cinematic: thin architectural gridlines, sharp rectangular components, a halftone Sentinel artwork. Emerald is reserved for verified security states; red for threats and refusals. Mono only for labels, navigation, buttons and anything signed or hashed.
- **Typography (supersedes Inter / JetBrains Mono):** Space Grotesk (headlines), Geist (body), IBM Plex Mono (labels, navigation, buttons, hashes). All OFL-1.1, self-hosted through `@fontsource` packages. Hero headline 44–88 px, section headings 36–56 px, body 16–18 px, technical labels 11–13 px.
- **Colour (dark only; supersedes the teal palette above):**

| Token | Value | Use |
|---|---|---|
| `--bg` | #080808 | canvas |
| `--surface` | #141414 | cards, panels |
| `--border` | #303030 | hairlines, frames |
| `--text` | #F5F5F5 | primary text |
| `--text-2` | #A3A3A3 | secondary text |
| `--accent` | #39E6A0 | verified / active security state only |
| `--threat` | #F87171 | blocked, refused, compromised |

Contrast is **not yet measured** with a checker (planned for the accessibility pass); the values are the owner-approved palette. Tokens live in `frontend/src/styles/tokens.css`.
- **Routing (amends the one-page MVP, owner directive 2026-11-30):** the landing page plus a read-only console on hash routes (`#/app/overview`, `#/app/lab`, `#/app/authorize`, `#/app/evidence`), with no router library and no wallet. Browser signing and submission stay out; the Authorization page documents the offline CLI flow.
- **Components:** StatusPill, StatusCard, AddressRow (truncate + copy + explorer), HashChip, ApprovalText, ScenarioCard, ResultBadge (simulation / recorded variants), TxStepper, WindowStatus, PreflightPanel, Banner, DetailsDrawer, Button (primary/secondary/danger), Skeleton.
- **Iconography:** Lucide (ISC licence) or inline SVG. Shield, flask (simulation), link (on chain), key (PQ).

### Console application design (owner directive 2026-12-01; supersedes the marketing-style console chrome)

The landing page keeps the cyber-brutalist look above. The **console** is a compact security application and is styled separately (`frontend/src/styles/app.css`, class prefix `c-`, no landing styles used):

- **Shell:** persistent sidebar (232 px: logo, Overview, Attack Lab, Authorization, Evidence, the Demo Vault environment card, Back to website), 56 px top bar (breadcrumb, network pill with block or age, "Testnet only"). Below 900 px the sidebar is a focus-trapped drawer (Escape, scrim, menu button). Desktop: the content region scrolls inside the app frame, so the main information of Overview, Attack Lab and Authorization fits a 1440 × 900 viewport.
- **Scale:** page heading 28 px, body 14 px (14.5 px subtitles), cards 16 px padding and gap, radius 6–8 px. Space Grotesk, Geist and IBM Plex Mono kept (mono for labels, hashes and code).
- **Colour:** graphite `#0b0b0d`, panel `#111114`, subtle borders, white text. Green = a defensive success or verified state; red = a threat or failed check; amber = a warning, qualification, stale or recorded data; neutral = setup. No gridlines in the console. Token pairs calculated on 2026-12-01 (not an audit): text 17:1, muted 7.4:1, faint 5.7:1, status colours 6.0–11.3:1 on panel or tinted backgrounds.
- **Protection headline (one rule for stale and failed data):** fresh successful verification → "Protection active"; stale successful verification (older than 90 s) → "Last verified active"; no live read ever succeeded (recorded fallback) → "Recorded protection status" plus the line "Current protection not verified"; a failed check or a failed latest read → "Current protection not verified". Every value carries a live, stale or recorded tag. Auto-refresh stays at one read cycle a minute (not while the tab is hidden); a returning tab re-reads once if its last answer is stale.
- **Attack Lab:** two panes (scenario list in run order; selected scenario). A three-stage CSS replay (attempt, checkpoint, recorded outcome) with Prev, Next, Play, Pause and Replay; four visibly different outcome kinds (contract rejection, network refusal, accepted deposit, authorized upgrade); exact before and after state values from the evidence file; the recorded-replay qualification is a permanent banner. Animations explain saved evidence and never simulate live. Play is off under reduced motion (Prev, Next and the list show results immediately).
- **Authorization:** a four-stage recorded workflow (Request, Independent approval, Verification, Execution) with a before and after state panel; the CLI command and technical notes sit in a "Developer tools" disclosure. No signing, approval, wallet or transaction controls. Wording rule: signing is offline; relaying the signed approval is an ordinary transaction and needs blockchain access.
- **Evidence:** three summary cards (9 of 9 matched, 8 mined transactions; QCAI status stated as both stages complete, 85/100 each) and tabs (Transactions, Contracts, Security Assurance, Security & Scope; WAI-ARIA tabs with arrow keys), compact tables with copy controls, per-row technical details, and a download of the committed public evidence file. No explorer deep links, audit results or verification claims beyond the file.

### Console simplification (owner directive 2026-12-01, second pass)

The console is a product, not a test report. Sidebar groups: **Workspace** (Overview, Secure Updates, Contracts) and **Resources** (Security Demo, Evidence). Routes: `#/app/{overview,upgrades,contracts,demo,evidence}` (`upgrades` is titled Secure Updates); the earlier `lab`, `authorize` and `secure` routes are aliases (the frozen landing page still links to `#/app/lab`).

- **Overview:** one protection panel (plain sentence, refresh), three numbers (protected contracts, guardian verification, completed upgrades), the protected-contract summary and recent legitimate upgrade activity. No recorded attack results. Health checks, key sizes, hashes, counter, block number and refresh cadence are behind "Security details". Freshness rules are unchanged (see above).
- **Contracts:** the Demo Vault (protection, version, balance, guardian) with technical details collapsed, and a plain statement that the MVP supports one deployed demonstration contract. No registration or onboarding controls.
- **Secure Updates:** a guided request form for the existing Demo Vault only (new software address, optional instructions, optional description, explicit UTC expiry), read-only network checks, the exact update for review, the canonical message with a byte-for-byte equality check against the lock's `approvalMessage()`, and export of an unsigned request JSON plus the approve CLI command. Edits invalidate earlier checks; any failed or unavailable check produces nothing. It never signs, imports signatures or sends transactions. Below it: completed upgrades, the approval-process replay and the developer tools.
- **Security Demo** (was Attack Lab): kept apart from normal activity; scenario list, three-stage visual replay, plain outcome and short reason; state comparison and technical evidence collapsed. The banner says these are test scenarios run by the project team, not attacks on real users. Contract rejection (green) and network refusal (amber) stay distinct. Console titles follow the evidence ("Former administrator key", not "Stolen administrator key").
- **Evidence:** unchanged in content. Root cause of the blank download button: a low-specificity `a { color: inherit }` rule outranked the primary button colour on links; fixed (computed text `rgb(9,9,11)` on `rgb(244,244,245)`).
- **Language:** plain English first; names such as `pqcVerify` and raw error names appear only in technical details.

## 9. Accessibility requirements (NFR-08)

WCAG 2.2 AA. Status never by colour alone (icon + text). Full keyboard path through J1 and J2, with visible focus rings. `aria-live="polite"` for tx status updates. Respect `prefers-reduced-motion`. Monospace blocks are selectable and copyable. Minimum target size 24×24 px. Language is plain and avoids jargon ("approval", "upgrade"), with glossary tooltips for "ML-DSA-87", "EVM window" and "code hash".

## 10. Responsive layout

Desktop-first (jurors), two-column cards at ≥ 1024 px, single column below 768 px. Attack lab cards stack vertically. QoreX mobile needs public HTTPS (S-02); mobile signing is not an MVP target.

## 11. Demonstration experience

The demo route `/#/demo` walks J1 in order with "Next" buttons and is used for the video. Each step has a one-sentence caption that matches the script in SUBMISSION_PLAN.md §2.

## 12. MVP cut

**M (one page):** SC-01, SC-02, SC-03, SC-04. **S:** SC-08. **C (optional, only after everything else is done and evidenced):** SC-05…SC-07, the browser signing add-on. The demo video uses the page plus the CLI; it does not depend on QoreX.
