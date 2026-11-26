# Demonstration and Submission Plan

Purpose: the judge-facing story, the video script, the artefact list and the final checklist. Only artefacts required by the rules or with clear judging value are planned.

## 1. Demonstration narrative (8 beats)

| # | Beat | Shown with | Evidence type |
|---|---|---|---|
| 1 | Upgrade keys are a protocol's master key; ECDSA falls at Q-Day (and to theft today) | "How it works" diagram | Explanation |
| 2 | QorSentinel moves upgrade authority to an ML-DSA-87 approval of the exact upgrade, enforced on chain | Overview: lock armed ✓, ProxyAdmin owner = lock | Live read |
| 3 | Legitimate upgrade: guardian reviews the exact text, signs (**CLI in the MVP**; QoreX only if the optional add-on ships, ADR-20), a non-guardian relayer submits (a *permitted submission*) → V1 → V2, with `initializeV2` applied through the approved calldata | CLI output + page evidence section + recorded tx | **On-chain tx** |
| 4 | Stolen classical admin key upgrades directly → refused | Attack lab scenario 1 | Live sim + recorded tx |
| 5 | Swap the approved implementation (or calldata) → refused | Scenarios 3/4 | Live sim + recorded tx |
| 6 | Replay the used approval → refused | Scenario 5 | Live sim + recorded tx |
| 7 | State unchanged after every refusal | Implementation slot before/after in evidence | On-chain reads |
| 8 | QoreChain-specific: pqcVerify + pqcKeyStatus with PoP + scoped window refusing an off-target call | Evidence page + window read-back | On-chain |

The demo contract is `DemoVault` (V1 → V2 adds one visible feature; `MaliciousV2` would let anyone drain it). It is small and readable on one screen.

## 2. Video script (target 2:45, hard limit 3:00)

| Time | Scene | Narration (summary) |
|---|---|---|
| 0:00–0:20 | Title + threat | "Whoever holds the upgrade key owns the protocol. That key is ECDSA." |
| 0:20–0:40 | Overview | "This vault's ProxyAdmin is owned by UpgradeLock. Upgrades need the guardian's ML-DSA-87 approval." |
| 0:40–1:25 | Approve + execute | Show the approval text, sign (CLI), simulate, submit as a relayer (permitted submission), `version()` 1→2, tx link. State the scope: for compatible implementations |
| 1:25–2:10 | Attack lab | Stolen key → refused; swapped implementation → refused; replay → refused; implementation unchanged |
| 2:10–2:25 | Window | Scoped window: call to UpgradeLock admitted, off-target refused |
| 2:25–2:45 | Proof + limits | Tests by tier, QCAI two stages, "testnet only; authorisation ≠ code safety" |

The video discloses that the "stolen key" is the team's own test key and that the demo is on testnet.

## 3. Artefacts

| Artefact | Required by | Location |
|---|---|---|
| README (setup, architecture, security model, evidence table, addresses, limitations, credits, licence, AI disclosure) | HR-12, HR-17 | `README.md` |
| LICENSE | HR-11 | root |
| Featured image | HR-13 | `docs/media/featured.png` |
| Video ≤ 3 min | HR-14 | hosted link in README + form |
| Testnet addresses | HR-15 | README + `docs/evidence/deployments.json` + project page |
| Test evidence by tier | rubric | README + CI link |
| QCAI Stage 1 + 2 PDFs + mapping | HR-23 | `docs/audit/`, `docs/AUDIT.md` |
| Tx hashes + explorer links | rubric | `docs/evidence/` |
| Hosted console | rubric (works / UX) | GitHub Pages URL |
| Threat model | rubric (PQ correctness) | `docs/THREAT_MODEL.md` |
| AI_USAGE.md | HR-30 | root |
| Screenshots | rubric (clarity) | `docs/media/` |

**Never invent** addresses, tx hashes, test results or audit findings. Placeholders in drafts are written `<<TBD: from evidence>>` and are blocked by the final checklist.

## 4. Final submission checklist (run at milestone T; re-verify the rules first)

- [ ] Rules, prizes and FAQ re-read today; changes recorded in SOURCES.md
- [ ] HR-01…05 owner eligibility and registration complete (GitHub, X, QoreX testnet address)
- [ ] Project page: category Post-Quantum dApp; all qor1 addresses listed; "Check again" run; AI-native ticked
- [ ] Repository public; LICENSE present (MIT or Apache-2.0); README renders
- [ ] README credits every library, kit and template (OZ, forge-std, QoreChain SDK/kits, workshop reference, fonts, icons)
- [ ] Featured image uploaded
- [ ] Video ≤ 3:00, public link works logged-out
- [ ] Testnet addresses in the form, README and deployments.json are identical
- [ ] `docs/audit/` holds both dated PDFs (same setting); `docs/AUDIT.md` maps every Stage 1 finding; README + "How it's made" link to it
- [ ] Every claim in README/video links to evidence; no `<<TBD` strings remain (`grep -r "<<TBD"`)
- [ ] gitleaks clean; no `.env` or key files in history
- [ ] Hosted console loads logged-out and reads live diana
- [ ] CI green on the release tag
- [ ] Submitted before 30 Nov 23:59 UTC (target); confirmation screenshot saved in PROGRESS.md
