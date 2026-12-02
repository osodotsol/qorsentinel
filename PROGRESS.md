# PROGRESS — current state (update at every session end)

## Active milestone

**2026-11-29: attempt 2 ARMED (ProxyAdmin owned by the lock; five contracts nonces 12–16; A-06 holds; 596,484 uqor spent in attempt 2, 696,484 cumulative; reconciled read-only). Guardian approval re-signed 2026-11-30 12:26 UTC (first one expired 01:07:58; new deadline **2026-11-30 16:24:25 UTC**, plan before 15:54:25; renewed 14:24). Scenarios passed 2026-11-30 14:38 (8/8 reconciled); LV-08 `refused-by-window`; evidence file 9/9; backend complete (2026-11-30 15:05).** 2026-11-28: demonstration deploy attempt 1 stopped before any creation (`fetch failed` in a pre-send read); 0.1 QOR spent (window fee); window expired; nothing deployed.** Reconciliation: [live preparation](docs/evidence/DEMO/live-prep-2026-11-28.md). One attempt and 3.9 QOR remain; not authorised.

**Sender read retries, round-2 remediation, round 3 and round 4: Codex round-4 review passed (relayed by the owner, 2026-11-29); both Medium findings closed.** Approved by the owner for the disposable testnet demonstration only; package challenges 1–7 accepted as limitations; `httpStatus` Info open, non-blocking ([review record](docs/reviews/README.md), [round-4 package](docs/reviews/2026-11-29-SENDER-round4-package.md)). Committed locally (see session log).

**Disposable demonstration stack (ADR-22): live-sending capability and all scenarios implemented, tested locally, self-reviewed before deployment in two rounds (2026-11-28, no Medium or higher; DR-01…DR-07 fixed, DR-08 accepted) and committed locally; nothing sent.** Exact live commands: [review](docs/reviews/2026-11-28-DEMO-live.md#exact-live-commands-none-run-each-funded-line-needs-the-owners-approval). The dry-run sender and the INV-20/ADR-22 scoping are committed (`c3a8673`; no remote). K2 is unchanged except that its plan now rejects the demonstration marker; it stays unreviewed independently and unused. Evidence and live steps: [DEMO](docs/evidence/DEMO/README.md).

Authorised scope for the next session: **none.** Proposed: frontend implementation; owner decisions on QCAI access (G0C-15) and the QoreX `signArbitrary` check.

## Key dates (UTC)
Target submission **30 Nov 23:59** · hard deadline **2 Dec 23:59**. The 29 Nov feature-freeze deadline was removed (owner directive 2026-11-29): smart-contract functionality is frozen; essential tooling fixes, frontend development, integration, auditing and submission preparation remain permitted; all mandatory security gates still apply.

## Status summary

| Area | State |
|---|---|
| Environment (0A/0B) | PASS |
| Phase 0C read-only gates (G0C-00…08, 18, 19, 20) | PASS (2026-11-25, 21:00) |
| **Phase 0C account/tx gates (G0C-09…14, 16)** | **PASS (2026-11-25, 22:15)** — [evidence](docs/evidence/0C/G0C-09-16-accounts-and-transactions.md) |
| G0C-15 QCAI access, G0C-17 QoreX `signArbitrary` | **Not run** (owner deferred) |
| Hard-stop gates triggered | None |
| Skill discovery | Claude Code verified; Codex unverified |
| Requirements / architecture / threat model | Proposed, **revised 2026-11-26** for QS-F01…F07; not approved. INV-19 accepted by owner directive; INV-20 accepted 2026-11-26 and extended with the K2 gates 2026-11-27 (owner directive); ADR statuses: see DECISIONS |
| Review remediation (milestones D/E/F) | **Approved by the owner 2026-11-26** (SG-1 conditional): ADR-17…20, INV-19/20, D-10/11 accepted; D-12 deferred (exit mechanism not built; permanent key-loss and rotation limits to be disclosed) |
| Milestone G scaffold | **Complete** (see session log 2026-11-26 G); no product code |
| Code | Backend complete: contracts unchanged since SG-2; demonstration sender with review fixes; live scenarios and LV-08 passed on diana 2026-11-30 (evidence file 9/9) |
| Git repository | Local, branch `main`, 14 commits, no remote |

## Session log — 2026-12-02 (Claude Code, Opus 5.5): Vercel deployment verified

**Deployment:** performed by the owner (the permission classifier blocked the Vercel CLI in this session): the built `frontend/dist` deployed as `https://qorsentinel-release.vercel.app` (HTTP 200, valid TLS; headers `nosniff`, no-referrer, frame deny; assets `immutable`; served `index.html` byte-identical to the local build). **Smoke test (actual, headless Edge against the public URL, read-only):** header and footer without GitHub/SOON; live read from diana completed (live at about 36 s: the public RPC was slow and the log scan is sequential), 8 of 8 security checks, protection active, approver verified; routes including aliases; Secure Updates: Load Example, 13 of 13 live checks, Review unsigned with same-software warning, unsigned request downloaded (schema v1, message = prefix + signed text); evidence SHA-256 recomputed in the browser matches the recorded value, and the served evidence asset hashes to `447cd349…94ff` by direct download; Verification shows both QCAI stages (85/100 each, both report fingerprints), no outdated status, Security & Scope present, details expand; no page-wide overflow at 1440 and 390 px. Not verified in the browser on the public site: the invalid-address refusal (my helper script failed; verified on the identical build earlier) and the evidence download-capture step (verified by direct hash instead). README updated with the live URL. **Stopped.**

## Session log — 2026-12-02 (Claude Code, Opus 5.5): final frontend corrections before public release

**Owner authorisation:** remove placeholder navigation, tidy the footer, rename the Verification Limitations tab; no feature or contract changes. **Changed (frontend):** header "GitHub SOON" removed (`Nav.tsx`); footer "Documentation SOON" and "GitHub SOON" removed, the "Security limitations and qualifications" expandable removed, and the font and framework credit line replaced by one line pointing to the repository README and `docs/TECH_STACK.md` for third-party licences (`Sections.tsx`); the unused `PendingLink` component and `components/limits.tsx` deleted; Verification tab "Limitations" renamed "Security & Scope" with a concise boundaries table (testnet, scope, one pinned approver, trust in chain data, workspace and signing, assurance) and links to SECURITY.md, threat model, invariants, audit record and onboarding feasibility in the repository (`EvidencePage.tsx`); the old route `#/app/evidence/limitations` still opens it. README, UX_DESIGN and two Verification screenshots updated to the new tab name. Dead CSS selectors left in place (inert). **Checked:** no SOON text, outdated audit wording or placeholder (`#`, empty, disabled) links on the landing page or any console page; typecheck clean; production build succeeded; targeted headless-Edge checks 25/25 after one of my own checks was corrected (footer text is uppercase-styled, so the first case-sensitive match failed; confirmed directly): header and footer content and links, tab names and content, old-route alias, console navigation, Launch App and Back to Website, no page-wide overflow at 1440 and 390 px. The documentation links in Security & Scope point to `github.com/osodotsol/qorsentinel` and work once the repository is public. **Not re-run:** the 16 website unit tests (no logic changed) and the contract and tool suites. **Stopped at the publication gate.**

## Session log — 2026-12-02 (Claude Code, Opus 5.5): technical README rewrite (documentation only)

**Owner authorisation:** rewrite the README in a technical, evidence-driven style; Stage 2 integration was already done in `dbdd936`; local commit only. **Not done:** push, publication, deployment, contract/tool/frontend changes, new tests (the evidence reused is from earlier today). **README:** introduction, results table and one current screenshot; concrete example from the recorded transactions; users; contents; "What you see" (page, function, how to verify); Mermaid architecture and a component table with source paths and function names; the ordered contract checks with source lines, failure errors and test names (all cited test names verified to exist in `contracts/test`); QoreChain technology table and subsections (native verification with the verified precompile addresses and parameters, canonical messages and the cross-language vector evidence, permissionless relay, scoped windows, SDK and QoreSign); the nine-scenario table with gas, enforcement, state change and full hashes; testing by layer with the 13 contract suites, the mutation record and its caveats; QCAI comparison with the Stage 2 gas disposition; a ten-step judge workflow and `cast` commands (run live against diana first: chain 9800, version "2", nonce 1, ProxyAdmin owner = lock, pinned hash `0x221d7e8f…8ce5`, status true,true,true,1,true,2592,true,1); run commands; layout tree; concise security and scope; why this matters; credits and AI disclosure. Facts newly established for it: CI `local-integration` ran 81/81 e2e tests; invariants are four functions reported by forge as one test; QoreSign is used as a test cross-check (TL-04, 207 vectors), not in the signing path. **Attribution:** the contributors API lists only `osodotsol` (33 commits at the time); the configured Git identity is the owner's GitHub no-reply address (account ID 283860466); Claude appears on commits because each message carries a `Co-Authored-By: Claude … <noreply@anthropic.com>` trailer, which GitHub renders as a co-author. Kept as disclosure (AI_USAGE.md). **Unresolved:** the Mermaid diagram was reviewed by hand, not rendered by a tool; live-site and demo-video links to be added after publication. **Stopped at the publication gate.**

## Session log — 2026-12-02 (Claude Code, Sonnet 5.5): QCAI Stage 2 recorded; documentation and Verification page updated

**Owner authorisation:** record the successful Stage 2, map its findings, briefly investigate the new Low finding, update the documents and the Verification page, run targeted verification, commit locally. **Not done:** push, deployment, contract changes, new features, spending. **Stage 2 report:** copied unchanged to `docs/audit/2026-12-02-stage2.pdf`, SHA-256 `2d9ad9cc…aa9b` (equals the owner's value; original untouched; Stage 1 PDF `39e7503a…5fc7d` unchanged). Generated 2026-12-02 22:37:37 UTC (the PDF prints local time), setting "ethereum" as in Stage 1; 85/100, MEDIUM, four findings. The pasted input is not recorded; `contracts/src` is unchanged since `f83b521`, and the location `PqcPrecompiles.sol:200` matches the current source. **Mapping (docs/AUDIT.md §7):** S2-01 (Medium, access control) = S1-01, intentional design; S2-02 (Medium, nonce overflow, now suggesting `SafeCast`) = S1-02, false positive (no narrowing cast touches the nonce; only range-checked `uint160`/`uint8` casts exist); S2-04 (Info, deadline) = S1-04, intentional design; **S2-03 (Low, precompile call gas limiting, `PqcPrecompiles.sol:200`, new wording)** investigated: `_staticcallBounded` forwards all gas (`staticcall(gas(), …)`) after a pre-check of the documented cost under the 63/64 rule plus 5,000; every shortage reverts atomically (nonce, implementation and ownership unchanged, approval still valid), no path accepts without a canonical `true`; derived execution gas 356,585 vs live LV-02 358,715 (limit 700,000), documented `pqcVerify` cost 88,364 for a real-size input. Disposition: mitigated, liveness-only residual risk accepted (submitters must supply enough gas; a future precompile cost increase could make minimum-gas submissions revert), not a confirmed defect; not directly tested: a verifier costing more than the documented formula at exactly the pre-check gas (covered indirectly by the gas sweep and consume-all-gas tests). The reported location `UpgradeLock.sol:289` does not exist (the file has 216 lines; flat line 289 is an OpenZeppelin helper). Stage 2 did not clear the findings (same score and count; three recur). **Documents updated:** AUDIT.md, README.md, SECURITY.md (also a gas/liveness limitation), AI_USAGE.md, ROADMAP.md, INDEX.md, UX_DESIGN.md, PUBLISHING.md; every "Stage 2 incomplete" statement removed. **Frontend (text only):** Verification → Security Assurance now states both assessments, findings and outcomes, both report fingerprints and that they are not a certification; the stale "Stage 1 … not yet in the repository / Stage 2 pending" wording in the Assurance tab and in the shared limitations list (landing footer and Limitations tab) was replaced ("QCAI findings are the project's own dispositions"); a QCAI row was added to the test-results table. **Verification (actual):** gas and fail-closed contract tests (`test_RevertWhen_GasBelowVerifyPrecheck`, `test_RevertWhen_PrecompileConsumesAllGas`, `test_VerifyPrecheck_MatchesDocumentedCost`, `test_Verify_SucceedsWithRealisticGas`, `test_LowGas_NeverPartiallyExecutes`, `test_Gas_ExecuteUpgrade_Breakdown`, `testFuzz_FZ03_EveryFaultCombinationFailsClosed`) 8/8; frontend typecheck clean and production build succeeded; targeted headless-browser check of the rebuilt site (Assurance and Limitations tabs, evidence SHA-256 match, no page-wide overflow at 1440 and 390 px, landing footer wording) all passed (the landing-footer check first failed on my own selector and filter, then confirmed by direct inspection). **CI (GitHub, `b12be80`):** push run 46980486881 and manual full-history run 46980547747 both succeeded, all six jobs green, including the dependency audit; the manual run scanned 33 commits with no leaks. Repository still private. **Unresolved:** optional presentation items; QoreX `signArbitrary` untested; no independent professional audit. **Stopped at the review gate.**

## Session log — 2026-12-02 (Claude Code, Opus 5.5): release preparation (README, dependency advisory, CI coverage)

**Owner authorisation:** final release preparation; local commit only. **Not done:** push, publication, deployment, contract or frontend-functionality changes, history rewrite, signing, spending. **Repository state before:** private `osodotsol/qorsentinel` at `eb19c6d` (pushed by the owner); CI run 46969999370 green except the non-blocking `deps (npm audit)` job. **Dependency advisory GHSA-37g9-w4hg-h9qr (`ws`, High, published 2026-12-01):** affected 8.x below 8.23.0 (GitHub advisory API; npm lists 8.23.0 and 8.23.1); reached only through `viem`, which pins `ws` 8.21.0 (latest `viem` 2.58.8 too). **Fixed** with `viem`-scoped npm overrides to `ws` 8.23.1 in `tools/package.json` and `frontend/package.json`; in `tools` a second override keeps `isomorphic-ws` (from `@cosmjs/socket`) on its original `ws` 7.5.14 after the first attempt re-hoisted it to 8.23.1. Lockfile changes: `ws` 8.21.0→8.23.1 under `viem` and `isows` 1.0.7 relocated beneath `viem` (tools); `ws` 8.21.0→8.23.1 (frontend). `npm audit --omit=dev --audit-level=high`: **0 vulnerabilities** in both. Recorded in SECURITY.md. **Tests after the change (actual, WSL native-filesystem copy of the working tree):** tools typecheck clean, `npm test` 158/158 (3 min 8 s); frontend typecheck clean, `npm test` 16/16, production build succeeded. Contracts not re-run (unchanged; 201/201 earlier today). **CI coverage:** the `secrets` checkout already had `fetch-depth: 0`; the 20-commit scan comes from the pinned `gitleaks-action`, which on push events scans `base^..head` of the commits listed in the push event (GitHub lists at most 20; source read at the pinned SHA). Added a `workflow_dispatch` trigger to `ci.yml`, on which the action applies no commit range (full history). Gitleaks exceptions unchanged. **README:** rewritten as a product-first presentation (hero with brand mark and badges, current screenshot, verified-results table, problem, solution, Mermaid architecture, Why QoreChain with the two enforcement layers, product tour with current screenshots only, judge walkthrough, nine-scenario evidence table with hashes, addresses and SHA-256, target users as potential markets, getting started with the real URL, engineering and testing, security assessment with the four QCAI dispositions and the incomplete Stage 2, limitations, roadmap marked planned, AI disclosure, credits). The Mermaid diagram was reviewed by hand; rendering it in a browser was not permitted in this session. Links: 460 relative links in 87 markdown files, 0 broken; all 10 README image paths exist. **Unresolved:** QCAI Stage 2 (incomplete; eligibility risk); full-history CI Gitleaks run after the next push (manual `workflow_dispatch`); no hosted URL or video; outdated screenshots remain in older `docs/media/` folders (not used by the README). **Stopped at the review gate.**

## Session log — 2026-12-02 (Claude Code, Opus 5.5): final publication gate (Gitleaks, manifest, AI_USAGE, GitHub preparation)

**Owner authorisation:** install Gitleaks from the official release with a verified checksum and scan; approve the two proposed exceptions only if independently confirmed public; investigate the three manifest mismatches without overwriting hashes; complete AI_USAGE.md from the record; commit locally; verify GitHub authentication and prepare the private publication. **Not done:** push, repository creation, making anything public, history rewrite, contract or frontend changes, signing, broadcast, spending. **Gitleaks (actual):** v8.30.1 linux_x64, SHA-256 `551f6fc8…70eb` equal in three places (computed, release `checksums.txt`, GitHub asset digest; `checksums.txt` itself `061476c2…2fae` equals its asset digest); installed under `/tmp` in WSL, nothing in the repository. History scan with `.gitleaks.toml`: raw (clone without `.gitleaksignore`, 30 commits) **11 findings**, all `generic-api-key`; with the 9 original entries **2**; with the 2 new entries **0 ("no leaks found")**. (A first control with `--gitleaks-ignore-path` pointing elsewhere proved nothing: the tool still read the repository file.) Working-tree `gitleaks dir` (no ignore file): 176 findings = the same 11 repository lines + 2 in git-ignored `frontend/dist` (same public hash) + 163 in vendored `contracts/lib` test vectors (162 OpenZeppelin, 1 forge-std; includes the public `test test … junk` mnemonic). **Exceptions:** the two new commit-pinned entries (`a64b096` and `aabf327`, `docs/media/*/example-request-unsigned.json:25`) were confirmed against the chain before adding: both lines hold exactly `0x221d7e8f…8ce5`, equal to `lock.guardianKeyHash()` on diana and to keccak256 of the public key returned by `pqcKeyStatus(guardian)` (registered, ML-DSA-87, 2,592 bytes); the original `0C/accounts` entries were re-confirmed the same way (deployer `0x0ef48e96…`, guardian `0x221d7e8f…`); the remaining original entries are the public pin and a chain-id sentence. **Manifest:** [manifest-review-2026-12-02.md](docs/evidence/DEMO/manifest-review-2026-12-02.md); `manifest.txt` untouched. `UX_DESIGN.md` = version at `6837b94`, edited later by frontend commits; `SCHEMA.md` = version at `7ff3175`, one sentence edited in `898bbc4`; `live-prep-2026-11-28.md` = exactly the first 832 lines of the committed `898bbc4` version (59 lines appended before commit). No unresolved discrepancy; the process gap (manifest not regenerated at the commit) is recorded. **AI_USAGE.md** completed from the record: activities by AI (research, architecture, implementation, testing, review, audit, documentation), documented human contributions with their sources, and an explicit statement of what the record does not show; trailers: 23 Claude Sonnet 5.5 and 7 Claude Opus 5.5 on the 30 commits up to `ad99d93`. **GitHub:** `gh` logged in as `osodotsol` (account ID 283860466, the ID inside the noreply commit email); token scopes `gist, read:org, repo` (**no `workflow`**, so the first push of `.github/workflows/ci.yml` would be rejected: run `gh auth refresh -s workflow`, a browser step); no remote; `osodotsol/qorsentinel` is free (HTTP 404). **Unresolved:** the `workflow` scope; Stage 2 (incomplete); Gitleaks should be re-run on the final commits after this one and again on the first CI run (gitleaks-action pins its own tool version). **Stopped at the review gate.**

## Session log — 2026-12-02 (Claude Code, Sonnet 5.5): public-publication readiness (documentation only)

**Owner authorisation:** prepare for public GitHub publication; documentation corrections committed locally. **Not done:** push, repository creation, hosting, deployment, signing, broadcast, history rewrite, contract/tool/frontend source changes, spending. **QCAI Stage 2 recorded as incomplete:** the owner attempted it on the Diana testnet setting; the auditor returned to "Awaiting Input" without a report and the audit search found none (owner report); no Stage 2 report, exemption or success is claimed ([AUDIT.md](docs/AUDIT.md) §7). **Documentation:** README rewritten (current status, repository layout, quick start, console use, testing with counts, evidence reproduction, Security & Verification table, limitations, credits); SECURITY, AI_USAGE, ROADMAP, CONTRIBUTING, TECH_STACK, BACKEND_HANDOFF, FRONTEND_CHECKPOINT, UX_DESIGN and INDEX corrected; [ONBOARDING_FEASIBILITY.md](docs/ONBOARDING_FEASIBILITY.md) committed; new [PUBLISHING.md](docs/PUBLISHING.md) (procedure, GitHub Pages). Links: 464 relative links in 86 markdown files, 0 broken (8 unresolvable PROGRESS heading anchors reduced to file links; 2 links to never-committed SG2R-ChatGPT logs reworded). **Secret and identity scan (actual, read-only):** working tree (596 files), all 593 tracked files and every added line of all 29 commits: no private key, recovery code (QRC1), mnemonic or BIP-39 run, token, ML-DSA secret-key-sized hex/base64, or assigned credential; the scanner was calibrated on a canary repository (all planted secrets found, including one deleted from the tree). Emails: only four fake `user@host` strings in test fixtures. Local path strings: the Windows account name `USER` in seven evidence run scripts and one test (informational). Commit identity: one GitHub noreply address on all 29 commits. Key files: `~/qorsentinel-keys/{deployer,guardian}.json` (WSL, 0700/0600), outside the repository, no symlinks into it, nothing tracked matches. Existing `.gitleaksignore` entries (9): each pinned line verified to hold only public data. **Gitleaks itself was not run** (not installed; installing not authorised). Likely finding on first CI run: two example files committed in `a64b096` and `aabf327` carry the public guardian key hash on a `"guardianKeyHash"` line (needs owner approval for two commit-pinned exceptions; see PUBLISHING.md). **Integrity:** evidence file `447cd349…94ff`, audit PDF `39e7503a…5fc7d`, `UpgradeLock.flat.sol` `0641ba95…067a` all match; `git fsck --full --strict` clean; DEMO manifest 59 of 62 entries match (three narrative docs were edited after the 2026-11-29 snapshot: two equal earlier committed versions, `live-prep-2026-11-28.md` matches none). **Licence:** LICENSE is the canonical Apache-2.0 text (SHA-256 of the LF-normalised file `cfc7749b…3d30`); all tracked Solidity files carry an Apache-2.0 SPDX header; both package.json files say Apache-2.0. **Tests (actual, 2026-12-02, WSL):** contracts `forge build`, `forge fmt --check`, `forge test` 201/201 (13 suites); tools typecheck, lint, format:check and `npm test`: 158/158 from the WSL filesystem (3 min 34 s); 157/158 on `/mnt/c`, where one time-limited test (`window.test.ts` stalled-broadcast bound, 25 s allowance) fails because CLI start-up there takes 58 to 117 s (measured) against 1.8 to 4 s natively; that test passes alone in 12.6 s natively; the bound itself (`boundGlobalFetch`, cosmjs uses global fetch) is unchanged; frontend typecheck, `npm test`, build: typecheck clean, 16/16, build succeeded. **Hosting recommendation:** GitHub Pages via a new pinned workflow (in PUBLISHING.md), after a private-first push; the `gh` token lacks the `workflow` scope and must be refreshed. **Unresolved:** Gitleaks verdict (owner/CI); the two proposed `.gitleaksignore` entries; Stage 2; AI_USAGE.md §3 ("to be completed by the owner"); no public URL; no remote. **Stopped at the review gate.**

## Session log — 2026-12-02 (Claude Code, Opus 5.5): QCAI Stage 1 findings review

**Owner authorisation:** Stage 1 findings review, regression tests, `docs/AUDIT.md`. **Not done:** production contract changes, a new QCAI run, signing, broadcast, deployment, push, spending. **Report integrity:** the owner's export (Downloads) has SHA-256 `39e7503a…5fc7d`, equal to the owner's value; copied byte-for-byte to `docs/audit/2026-12-02-stage1.pdf` (original kept). 85/100, MEDIUM, 4 findings, generated 03:44:16 UTC, EVM setting. **Source correspondence:** `forge flatten` at HEAD reproduces the pasted file's SHA-256 `0641ba95…067a`; solc 0.8.28, cancun, optimizer 200; deployed lock runtime equals the local build with 19 immutables masked (read-only `eth_getCode`, block 11,151,486). The reported location `UpgradeLock.sol:378` falls inside OpenZeppelin `LowLevelCall.returnData` in the pasted file, not UpgradeLock code. **Dispositions (Proposed):** S1-01 intentional design (permissionless submission; T-09 residuals accepted); S1-02 false positive (checked arithmetic; boundary tested); S1-03 mitigated, platform trust accepted residual; S1-04 intentional design, no on-chain maximum deadline accepted residual. No contract change needed. **Tests (actual, T1/T2):** new `contracts/test/regression/QCAIStage1Regression.t.sol` 8/8; full `forge test` **201/201** (13 suites); `forge fmt --check` clean. **Record:** [AUDIT.md](docs/AUDIT.md). **Unresolved:** Stage 2 not run (owner step, same file and setting); README and "How it's made" lines; the paste-to-report link rests on the owner's attestation. **Stopped at the review gate.**

## Session log — 2026-12-02 (Claude Code, Sonnet 5.5): customer onboarding and QoreX feasibility (read-only)

**Owner authorisation:** strictly bounded read-only feasibility investigation. **Not done:** any source change, install, key access, signing, broadcast, deployment, push. **Report:** [ONBOARDING_FEASIBILITY.md](docs/ONBOARDING_FEASIBILITY.md) (new, uncommitted). **Evidence (actual, T3 read-only / source reading):** five official pages fetched; `@qorechain/qoresign` 0.2.0 source read; public qorex-integrations types read; live diana probes. **Findings:** `signArbitrary` signs `"qorechain-msg-v1|" + chainId + "|" + data`, byte-identical to our message for `chainId=qorechain-diana` (compatible by source and docs; the live wallet shape is still unverified, G0C-17 not run); REST `api-testnet.qore.host` now answers `Access-Control-Allow-Origin: *` (contradicts the 2026-11-25 "no CORS" note); EVM sends need a coin-60 QoreX account, a registered key and a window, and creation needs an unscoped window (QoreX behaviour unverified); INV-19(b) and INV-20 conflict with a QoreX approver and with browser-driven irreversible arming (owner decisions); no contract change is needed for any scope. **Estimates (Proposed, plus or minus 40 %):** A 40 to 55 h, B 85 to 120 h, C 130 to 180 h; none fits before the 2 Dec 23:59 UTC deadline (about 10 h left at report time). **Recommendation (Proposed):** no onboarding scope before the deadline; optional "Approver signing check" (connect QoreX, read-only readiness, verify a QoreX signature of the canonical text with `eth_call` `pqcVerify`) at about 8 to 11 h. **Unresolved:** SOURCES.md not updated (additions proposed in the report); G0C-17; public hosting; QCAI Stage 1 report and Stage 2. **Stopped at the review gate.**

## Session log — 2026-12-02 (Claude Code, Opus 5.5): final product experience refinement (frontend only)

**Owner authorisation:** one bounded frontend UX/presentation milestone across all five sections and the landing page; local commit after checks. **Not done:** contracts, deployed addresses, approval-message or crypto logic, `prepare.ts`/`reader.ts`/`chain.ts`, signing/sending tools, evidence JSON, invariants, dependencies, signing, broadcast, push, deployment. **Changed:** hash routes gain sub-views (`#/app/upgrades/{new,history}`, `#/app/upgrades/history/approval`, `#/app/evidence/<tab>/<scenario>`); aliases unchanged. Overview: simpler status/approver copy (upgrade-path scope kept), balance removed, All Updates opens Update History, Security Details shows the eight new labels with the technical meaning beneath (check logic unchanged). Contracts: dedicated page (copyable address, version, approver, completed updates, Prepare an Update / View Update History, three technical groups). Secure Updates: New Update / Update History views; distinct Prepare → Review → Export stages; a check that finishes after an edit is discarded (generation counter); export re-checks expiry at click time and Review/Export disable when the signed expiry passes (`secure/gate.ts`, stricter only). Security Lab: six core + three additional scenarios (all nine kept, recorded order in details), one explanation plus "Enforced by" (lock / vault initializer / QoreChain network), compact neutral replay notice, changed-field summary, expected-result sentence, mined-revert vs never-mined wording, link to the matching Verification record. Verification: tabs Transactions / Contracts / Security Assurance / Limitations; Deployment Records collapsed; test categories in plain words (tiers in collapsed details); browser SHA-256 compared with the recorded fingerprint; LIMITS reworded and extended (no onboarding, approval is not a safety review). Landing: "read-only" prose replaced with actual capabilities; Security Lab labels; footer commit removed. Overflow root cause: implicit `auto` grid track on `.c-main__in` plus absolutely positioned `.c-sr` text escaping unpositioned scroll containers; fixed in CSS.

| Check (actual, 2026-12-02) | Tier | Result |
|---|---|---|
| `prepare.test.ts` (12 existing + 4 new: export gate incl. expiry, exact request field set/order and messageHex, routes/aliases, Security Lab coverage and attribution) | T1 | 16/16 |
| `tsc --noEmit`, `vite build` | — | clean (existing >500 kB minified chunk warning; main chunk about 199 kB gzip) |
| Headless Edge on the production build (scratchpad script `e2e.mjs`, CDP, no dependencies): landing, all five sections, every navigation link, Prepare → Review → Export with the example (13/13 live checks), invalid address, offline fail-closed, edit during check discarded, Edit Request clears, expiry passing blocks export (page clock shifted), downloaded request unsigned with messageHex equal to `lock.approvalMessage()` and code hash equal to `keccak256(getCode)` read independently, nine scenarios and controls, Verification tabs/Details/deep link, downloaded evidence SHA-256 `447cd349…94ff`, aliases, Back to Website, no page-wide overflow with every `<details>` open at 1440 and 390 px, labelled icon-only controls | T3 read-only | 86/86 (first run 81/86: three regexes of mine ignored CSS uppercase; one real 144 px overflow at 390 px, fixed) |
| Not run | — | screen-reader pass, Lighthouse, full WCAG audit, browsers other than Edge, any signature or submission |

Screenshots: `docs/media/product-refinement/`. **QCAI:** no Stage 1 report is in the repository; the site says Stage 1 was reported as completed by the owner, findings review and Stage 2 pending, and shows no score. **Decisions (Proposed):** the sub-view routes above; Security Lab display order (core six, additional three). **Unresolved:** QCAI Stage 1 PDF and findings mapping (`docs/audit/`, `docs/AUDIT.md`) needed before the site can show its results; G0C-17 not run; no independent review of the website; `npx tsc` on the Windows side fetched an unrelated `tsc` stub into the npm cache (nothing installed in the project; WSL toolchain used afterwards). **Next proposed action:** owner review. **Stopped at the review gate.**

## Session log — 2026-12-02 (Claude Code, Sonnet 5.5): Overview and shared terminology refinement (frontend only)

**Owner authorisation:** Overview refinement and display-label renames only. **Not done:** contracts, evidence files, approval logic, chain integration, dependencies, signing, broadcast, push. **Changed:** "Security Overview" page with three cards (Protected Contracts, Security Approver, Completed Updates), a Quick Actions section (Prepare an Update, View Contracts, both linking to existing pages), "Security Details" disclosure; live status, Refresh, freshness states and the upgrade-path scope sentence retained (brief shortened). Display labels: Demo Vault to Vault Contract, Guardian Verification to Security Approver (guardian named alongside), Security Demo to Security Lab, Evidence to Verification (Verification page's inner tab renamed "Test tiers" to avoid a clash). Sidebar order Overview, Contracts, Secure Updates; sidebar panel says "Preconfigured workspace ... not your contract"; Overview and Contracts say the workspace is preconfigured and the upgrade is recorded from the project's test run; footer "Monitoring and secure update preparation · Testnet only." MVP wording removed from the app. Disclosures on recorded tests, testnet, unavailable onboarding and offline signing kept. Route aliases unchanged. **Results (actual):** `prepare.test.ts` 12/12 (T1); `tsc --noEmit` and `vite build` clean; headless Edge on the production build with live diana reads, 24/24 scripted checks (heading, cards, quick-action links, nav order, routes and aliases, wording, footer, fit at 1440x900, 390 px overflow) (T3 read-only). Screenshots: `docs/media/overview-refresh/`. **Unresolved:** landing page prose still calls the app "read-only" (Sections.tsx) and keeps the "Attack Lab" nav alias text (not in scope); landing link labels only were renamed. **Next proposed action:** owner review. **Stopped at the review gate.**

## Session log — 2026-12-01 (Claude Code, Sonnet 5.5): QCAI audit preparation (read-only)

**Owner authorisation:** audit preparation report only. **Not done:** any audit run, contract change, funded action, purchase, key access, signing, push. **Re-verified 2026-12-01 22:20 UTC from the official pages** (FAQ and Contract Auditor docs fetched directly; the web-fetch agent was denied by the permission classifier and not retried): setting "Ethereum (EVM/Solidity)" for both stages; Stage 2 = a second run after every Stage 1 finding is worked through (fix, regression test, or documented false positive / no contract change); `docs/audit/` with both dated PDFs, `docs/AUDIT.md` mapping each Stage 1 finding (or a link to a public response), PQC design explained in AUDIT.md, one README line and one "How it's made" line; sign-in required at `dashboard.qorechain.io/audit`; first audit each UTC day free, testnet extras cost test QOR after a "Confirm Security Audit" dialog; reports private by default, Export PDF; paste only, no compile or test analysis; score not fed into judging. **Prepared (scratchpad, not in repo):** `forge flatten src/UpgradeLock.sol` = 4,786 lines, 190,658 bytes, SHA-256 `0641ba95…067a`, one SPDX line, merged pragma; `contracts/src` unchanged since SG-2 commit `f83b521`. **Open:** paste-size limit of the dashboard is not documented; whether today's free run is already used; cost of a paid run is shown only in the dialog. **Stage 1 input prepared (owner-approved, 2026-12-01):** `QorSentinel/UpgradeLock.flat.sol` (untracked, listed in `.git/info/exclude`, not committed), SHA-256 `0641ba95d54ed60cf7446dd3ecb358d5be919676ffdb50dd41a53af04229067a` verified after copy, 4,786 lines, 190,658 bytes; source commit `aabf327d8eaaa2361ed580a65f26fbb70799b6df` (`contracts/` clean against it; `contracts/src` last changed in `bfd9adb` and identical to the SG-2 commit `f83b521`); solc 0.8.28, cancun, optimizer 200. **Next proposed action:** owner runs Stage 1. **Stopped at the audit execution gate.**

## Session log — 2026-12-01 (Claude Code, Sonnet 5.5): final frontend usability pass (frontend only)

**Owner authorisation:** usability pass on Secure Updates and listed wording fixes; no redesign, no new backend functionality. **Not done:** contracts, tools, signing, broadcast, key access, dependencies, push, deployment. `prepare.ts` (checks, equality, expiry validation, export) is unchanged.

**Changed:** Secure Updates shows Prepare, Review, Export; the new-software-address field has "Where do I get this address?"; upgrade instructions moved under Advanced settings (opens on error or when filled) and are shown again in the review (decoded plus hexadecimal); expiry presets (1, 6, 24 hours) are primary with "Custom time" secondary, the exact expiry shown in local time and UTC; "Load test example" fills the verified V2 address, empty instructions, a description and the 1-hour preset (does not check or export) with a standing "same-code reinstall, not a new software version" notice; export card explains the next steps and says importing and submitting are not in the console yet. Guardian explained as the independent security approver (Secure Updates, Contracts, Overview). Sidebar "Disposable demonstration stack" became "Testnet demonstration". Security Demo titles simplified (facts unchanged). Contracts paragraph fixed (icon plus one text block). Landing: the recorded LV-03 scenario is now "Former administrator key" (the general stolen-key threat model is kept). Protection wording scoped to the upgrade path ("Upgrade protection active", "Upgrade path protected", Overview subtitle, a sentence on the Evidence guarantee). Touched: `app/{AppShell,Contracts,EvidencePage,Overview,model,protection}`, `secure/SecureUpdate.tsx`, `data/scenarios.ts`, `app.css`.

| Check (actual, 2026-12-01) | Tier | Result |
|---|---|---|
| `frontend/test/prepare.test.ts` | T1 mocked | 12/12 |
| Headless Edge on the production build, live diana reads (51 scripted checks): flow, collapsed Advanced, guardian wording, example button (no auto check or export), expiry local plus UTC, review with instructions hex, invalid input opens Advanced, nothing downloaded automatically, 13 live checks pass, live message equality and code hash independently, export unsigned, editing clears results, offline fails closed, Contracts layout, nav text, titles, landing label, 390 px overflow, all routes | T3 read-only | 51/51. The earlier title mismatch was my wrong expectation ("Security & Evidence" is the page title); fixed in the check and rerun |
| `tsc --noEmit`; `vite build` | static | clean |
| Not run | | Lighthouse, screen-reader pass, full WCAG audit, browsers other than Edge, any signature or submission |

**Screenshots:** [docs/media/usability-pass/](docs/media/usability-pass/). **Unresolved:** Evidence page tab wording checked only by the route test; landing "Attack Lab" label unchanged (not requested). **Next proposed action:** owner review. **Stopped at the review gate.**

## Session log — 2026-12-01 (Claude Code, Sonnet 5.5): Secure Updates request preparation and export (frontend only)

**Owner authorisation:** prepare and export an unsigned upgrade request for the existing Demo Vault only; no wallet, arbitrary inspection, registration, activation, signature import or submission; no new dependencies. Scope reviewed first: fits the four-hour budget, no blocker. **Not done:** signing, broadcast, key access, contract or tool changes, dependency install, push, deployment.

**Built:** `frontend/src/app/secure/{prepare.ts,reader.ts,SecureUpdate.tsx}`; page renamed Secure Updates (route `upgrades`, alias `secure`, second in the sidebar); completed-upgrade history, walkthrough and developer tools retained below the form; `CopyBlock` moved into `kit.tsx`; form CSS appended. The browser imports the same dependency-free builder as the CLI (`tools/src/approval-message.ts`); the read-only checks of `prepareApproval` are ported (it cannot be imported: it pulls in the SDK and key loading). Export: `qorsentinel.upgrade-request/v1` with `status: "unsigned"`, `approved: false`, no signature field, the description kept as informational (outside the signed text), the exact `approve` command (`--deadline`, `--expect-codehash`, `--expect-nonce`) and a guardian checklist.

| Check (actual, 2026-12-01) | Tier | Result |
|---|---|---|
| `frontend/test/prepare.test.ts` (`npm test` in `frontend/`, run in WSL via tools' tsx): golden vectors (7), independent spec rendering equals prepared message, one changed byte / empty return / RPC failure / wrong chain / foreign proxy / unowned admin / unhealthy verifier / no code / clash with lock-vault-admin / clock skew / bad deadline all fail closed, input validation, export has no signature and description is unsigned | T1 mocked | 12/12 pass |
| Headless Edge on the production build, live diana reads: 13 network checks pass; message 461 bytes equals `lock.approvalMessage()` fetched independently; code hash equals `keccak256(getCode)` fetched independently (V2 `0x046056eb…04f8`, nonce 1); six invalid-input cases rejected; edit clears results; offline network gives "Stopped: nothing produced" with no export; routes and aliases; no overflow at 390 px | T3 read-only | 30 of 31 scripted checks passed; the one failure was my wrong expected title ("Security & Evidence", unchanged) |
| Exported request fed to the real approve CLI (read-only; no key file, non-terminal) | T3 read-only | CLI printed the same text and nonce, then stopped at "not a terminal"; nothing signed |
| `tsc --noEmit`; `vite build` | static | clean; JS 197 KB gzip (was 190) |
| Not run | | unit tests for UI components, Lighthouse, screen-reader pass, full WCAG audit, browsers other than Edge, a genuine signature or submission |

**Limitations:** unsigned requests only; no end-to-end upgrade is claimed. Checks come from one public endpoint and can be stale by signing time. The generated command carries this page's code hash and nonce: the guardian must verify them independently (stated on the page). The Demo Vault is already on V2 at nonce 1, so the only deployed implementation to request is a same-code reinstall (the page warns). The datetime control is a UTC-labelled input (browser shows it without a zone). Description is single-line text up to 280 characters.

**Decisions (Proposed):** page title Secure Updates; request schema name; 16 KiB instruction limit; warn (not block) when the new software is already installed or expiry is under 15 minutes. **Next proposed action:** owner reviews screenshots in [docs/media/secure-updates/](docs/media/secure-updates/); decides on signature import, then submission. **Stopped at the review gate.**

## Session log — 2026-12-01 (Claude Code, Sonnet 5.5): user-driven workflow feasibility (read-only investigation)

**Owner authorisation:** feasibility report only. **Not done:** any code, contract, signing, broadcast, key access, install. **Method:** read of `UpgradeLock.sol`, `tools/src/{approve,approval-message,window/*}`, `cli/*`, `frontend/src/data/chain.ts`, installed `@qorechain/sdk` 0.14.0 types, docs/evidence 0C; one web search (store listing only). **Tier:** none run (no tests executed).
**Findings (Proposed):** (1) the lock is one-per-proxy with immutable constructor args, so "protect a contract" = deploy a new lock + `transferOwnership` (funded, creation needs an unscoped window, irreversible, no exit path, K2 unreviewed): not a browser feature; (2) there is no standalone `submit` CLI (only `approve`, `window`, `demo`, `k2`, `fingerprint`); (3) QoreX signing, QoreX-sent EVM transactions and QoreX window opening are all unobserved (G0C-17 not run; every EVM tx on diana needs an open window); (4) read-only inspect, request export and import-and-verify (eth_call `pqcVerify` and `executeUpgrade` simulation) need no contract change, no funds, no new dependency. **Next proposed action:** owner picks the scope from the report. **Stopped at the scope gate.**

## Session log — 2026-12-01 (Claude Code, Sonnet 5.5): console simplification (frontend only)

**Owner authorisation:** simplify the existing console (navigation, Overview, Contracts, Upgrades, Security Demo, Evidence fixes); landing and backend untouched. **Not done:** landing, contracts, backend, evidence contents or addresses, signing, broadcast, new dependencies, push, deployment.

**Changed:** sidebar groups Workspace/Resources; new Contracts page; Authorization became Upgrades (history first, walkthrough behind "View approval process", CLI under developer tools); Attack Lab became Security Demo (simple view, state comparison collapsed); Overview reduced to status, three numbers, contract summary and recent upgrade activity, details collapsed; routes `lab` and `authorize` kept as aliases; top-bar pill no longer shows block numbers. Files: `frontend/src/app/{Contracts,Upgrades,Demo,Overview,AppShell,EvidencePage,model,protection}`, `lib/route.ts`, `app.css`.

**Scenario verification (all nine, against `demo-evidence-diana-2026-11-30.json` and the execution records in `live-prep-2026-11-28.md`; script run, not hand-read):** summary 9/9 passed, none not-run; every scenario `matches` with expected equal to actual outcome and error; blocks strictly increasing (11033511 to 11033615); every reverted scenario changed nothing; LV-02 changed exactly version 1 to 2, counter 0 to 1, cap none to 1 QOR, implementation to the recorded V2; LV-08 has no block (never mined); the ProxyAdmin owner equals the lock in every recorded state; final state equals LV-02's after-state. **Discrepancies found and handled:** (1) "Stolen administrator key" (shared wording, also on the frozen landing page) is not supported: the evidence says "former classical admin key" and the record shows the project's own deployer account used it; the console now says "Former administrator key", **the landing still says "Stolen"** (owner decision). (2) "Mined with status 0" for rejected scenarios is not a field in the artifact; it rests on the read-only reconciliation records, so the console no longer states it as an evidence fact. (3) LV-07's mechanism ("the counter moved on") is an inference from the error; wording softened to "the earlier approval no longer matches". (4) LV-08's network message is a rebuilt description ("not verbatim"), kept visible in the technical details. The old "cannot be withdrawn" deposit remark was removed from the Overview (not in the artifact). Test scenarios are now labelled as run by the project team, not attacks on real users.

| Check (actual, 2026-12-01, headless Edge on the production build, live diana reads) | Tier | Result |
|---|---|---|
| `tsc --noEmit`; `vite build` | static | clean; JS 190 KB gzip, CSS 12.2 KB gzip |
| Sidebar, five routes, both aliases, Back to website | static | all work; active item and h1 correct |
| Overview | T3 read-only | "Protection active"; no attack results on the page; details disclosure holds 8/8 checks, block, hash |
| Freshness | static / T3 | stale: "Last verified active"; failed refresh: "Current protection not verified"; RPC blocked at load: "Recorded protection status" (Overview and Contracts show recorded tags) |
| Upgrades | static | history default; process hidden until "View approval process", four stages, hides again |
| Security Demo | static | nine in run order; rejection, refusal, deposit, upgrade views; Play advances, Prev works; details collapsed |
| Evidence | static | download button text `rgb(9,9,11)` on `rgb(244,244,245)`; downloaded file SHA-256 `447cd349…94ff` (recorded value); tabs 15/9/12/10 rows |
| Overflow at 390, 820, 1440; four pages fit 1440×900 without scrolling | static | none; Evidence scrolls inside the frame |
| Mobile drawer | static | opens, focus moves in |
| Unit tests, Lighthouse, screen-reader pass, full WCAG audit | — | **not run** |

**Screenshots:** [docs/media/console-simplified/](docs/media/console-simplified/) (`2026-12-01-*`; five pages at fold and mobile, details open, stale, recorded fallback, scenario kinds, process open, drawer). Earlier console shots remain.

**Decisions (Proposed):** page names and aliases as above; "Completed upgrades" = live `UpgradeExecuted` count, else the recorded one (tagged); console titles follow the evidence. **Unresolved:** landing wording "Stolen administrator key" and its "Attack Lab" label (frozen); QCAI audit, `signArbitrary`, hosting, submission items; no independent review of the site. Nothing pushed or deployed.

**Next proposed action:** owner reviews the screenshots and the landing-wording discrepancy. **Stopped at the review gate.**

## Session log — 2026-12-01 (Claude Code, Sonnet 5.5): console redesigned as a compact security application (frontend only)

**Owner authorisation:** redesign the console interface only (shell, Overview, Attack Lab, Authorization, Security & Evidence); landing frozen; free or existing dependencies. **Not done:** landing, contracts, backend, evidence contents or addresses, signing, broadcast, wallet, new dependencies, push, deployment.

**Built:** sidebar-and-toolbar shell with a mobile drawer; Security Overview (protection headline, vault balance, version, guardian verification, historical attempts, health checks, live upgrade events kept apart from recorded results); Attack Lab (two panes, nine scenarios in run order, CSS replay with Prev/Next/Play/Pause/Replay, exact before and after state, evidence drawer, permanent replay qualification); Authorization (four-stage recorded workflow, developer-tools disclosure, offline-signing wording corrected); Evidence (summary cards, four ARIA tabs, compact tables with copy, working download). New files: `frontend/src/app/{icons,kit,model,protection,TechEvidence}`; `app.css` rewritten under a `c-` prefix. `data/evidence.ts` gained types only (no data change). No landing file changed.

| Check (actual, 2026-12-01, headless Edge on the production build, live diana reads) | Tier | Result |
|---|---|---|
| `tsc --noEmit`; `vite build` | static | clean; JS 189 KB gzip (was 179), CSS 11.9 KB gzip (was 8.6); NFR-09 limit 500 KB |
| Four routes and sidebar navigation (incl. Back to website → landing) | static | all work; active item and h1 match |
| Overview live reads | T3 read-only | "Protection active", 8/8 checks, version 2, counter 1, vault 0.01 QOR, one live `UpgradeExecuted` (block 11,033,593); the first read can take over 6 s (log scan, unchanged) |
| Freshness states | static / T3 | stale (page clock +120 s): "Last verified active"; RPC blocked then Refresh: "Current protection not verified"; RPC blocked at load: "Recorded protection status" + "Current protection not verified" |
| Attack Lab | static | list order D0, LV-03…06, LV-02, LV-10, LV-07, LV-08; selecting replays 3 stages; Prev, Next, Play (auto-advanced to scenario 2), Pause (held 4 s) |
| Authorization walkthrough | static | 4 stages; the "after" state appears at Execution |
| Evidence | static | tabs incl. keyboard wrap; row details; downloaded file SHA-256 = `447cd349…94ff` (the recorded value) |
| Overflow at 390, 820, 1440 px; Overview, Lab, Authorization fit 1440×900 without scrolling | static | none; Evidence scrolls inside the frame by design |
| Mobile drawer | static | opens, focus moves in, Escape closes |
| Contrast (token pairs, calculated) | static | 5.7–17:1 text; 6.0–11.3:1 status colours. Not a page audit |
| Unit tests, Lighthouse, screen-reader pass, full WCAG audit, browsers other than Edge | — | **not run** |

**Screenshots:** [docs/media/console/](docs/media/console/) `2026-12-01-*` (four pages at fold, full and mobile; states: stale, failed refresh, recorded fallback, scenario kinds, authorization stages, evidence tabs, drawer). The 2026-11-30 console shots remain as the previous design.

**Decisions (Proposed):** (1) the freshness window is 90 s (was 30 s), because the 60 s auto-refresh made the old window flip to stale every minute; the auto-refresh cadence is unchanged, plus one re-read when a sleeping tab returns stale. (2) "Historical unauthorized attempts" = 7 (6 contract rejections + 1 network refusal; the deposit and the upgrade are not attempts). (3) Console CSS is self-contained (`c-` prefix) so the frozen landing cannot be affected. (4) UX_DESIGN §8 gained "Console application design". (5) Correction: the earlier walkthrough called the approval the "second signing"; the project log shows two earlier approvals expired unused, so the page now says earlier approvals lapsed unused, without a count.

**Unresolved:** Play stays disabled under reduced motion (kept from before); the live read depends on one operator's endpoint; explorer deep links are still unverified (none offered); QCAI audit, `signArbitrary`, hosting and the submission items remain with the owner; the website has had no independent review. Nothing pushed or deployed.

**Next proposed action:** owner reviews the screenshots; then decides on G0C-15 and G0C-17, hosting and the submission items. **Stopped at the review gate.**

## Session log — 2026-11-30 (Claude Code, Sonnet 5.5): plain-language landing; read-only console

**Owner authorisation:** landing copy refinement (committed separately, `4953617`), then the application console (Overview, Attack Lab, Authorization, Security & Evidence) on hash routes; free dependencies. **Not done:** wallet signing, key handling, transactions, funded operations, contract/backend change, push, deployment.

**Built:** `frontend/src/app/` (read-only console), `data/chain.ts` (viem 2.58.6 `eth_call`/`getLogs` to `https://evm-testnet.qore.host`, chain 9800), `data/scenarios.ts` (plain-English wording; facts always from the evidence file), `lib/route.ts` (hash router, no library). Live reads: `lock.status()`, `nonce()`, `guardian()`, `proxy()`, `proxyAdmin()`, `guardianKeyHash()`, proxy `version()`/`totalDeposits()`/`depositCap()`, EIP-1967 implementation slot, ProxyAdmin `owner()`, `pqcKeyStatus(guardian)`, balance, `UpgradeExecuted` logs (10,000-block chunks). "Active" is shown only if every check passes and the addresses equal the evidence; any anomaly reads "Not verified"; unreachable RPC shows recorded data labelled with its timestamp. Every value carries a live / stale (>30 s) / recorded tag.

| Check (actual) | Tier | Result |
|---|---|---|
| `tsc --noEmit`; `vite build` | static | clean; JS 179 KB gzip, CSS 8.6 KB (NFR-09 limit 500 KB) |
| Live reads from the browser build (headless Edge) | T3 read-only | worked: block 11,040,159+, protection Active, all checks passed, version 2, nonce 1, vault 0.01 QOR, `UpgradeExecuted` at block 11,033,593 |
| RPC blocked in the browser | static | falls back to recorded data, "Network unavailable", "Recorded: Active" |
| Overflow at 390/820/1440/1917 px; 8 routes at 390/1440 | static | none |
| DOM audit (one h1, `main`, named buttons/links, alt text, 24 px targets) | static | no findings. Not a full WCAG audit; no screen-reader or contrast measurement |
| Lab replay controls (Next, Play) | static | worked |
| Unit tests, Lighthouse, contrast checker | — | **not run** |

**Decisions (Proposed):** hash routes `#/app/{overview,lab,authorize,evidence}` (ADR-20's "no router" amended as a directive; UX_DESIGN updated); tier table on the Evidence page quotes earlier project-log figures (Foundry 193/193 2026-11-27; sender e2e 57/57 and 48/48 mutants 2026-11-29), not rerun today.

**Unresolved:** GitHub and documentation links are disabled (no remote, docs not hosted); explorer links go to the explorer root only (deep-link format unverified); the live read depends on one operator's endpoint (CORS `*` verified 2026-11-30); approvals remain CLI-only (G0C-17 not run); QCAI audit not run; no GitHub Pages deployment (needs owner approval); the website itself has had no independent review.

**Next proposed action:** owner reviews screenshots in `docs/media/`; decides on G0C-15/G0C-17, hosting and the submission items. **Stopped at the review gate.**

## Session log — 2026-11-30 (Claude Code, Sonnet 5.5 → Opus 5.5): landing page built and refined (frontend only)

**Owner authorisation:** landing page only (then a refinement pass); essential free frontend dependencies. **Not done:** dashboard/console, live reads, wallet, contract/backend change, key access, broadcast, commit, push, deployment.

**Built:** `frontend/` (Vite 8.4.0, React 19.3.1, TypeScript 5.9.3; exact pins, lockfile, `.npmrc` copied from `tools/`). Dependency justification (TECH_STACK §4): `react`/`react-dom` (UI), `vite`/`@vitejs/plugin-react` (build), `typescript`, `@types/react*`; fonts `@fontsource-variable/space-grotesk`, `@fontsource-variable/geist`, `@fontsource/ibm-plex-mono` (self-hosted, OFL-1.1, owner-specified typography). `npm install`: 0 vulnerabilities. All figures derive from `docs/evidence/DEMO/demo-evidence-diana-2026-11-30.json` at build time (SHA-256 prefix `447cd349` = handoff). Hero art is original and code-generated (ray-marched SDF sentinel → halftone, Web Worker; replaceable via `HeroArt src`).

| Check (actual) | Tier | Result |
|---|---|---|
| `tsc --noEmit`; `vite build` | static | clean; built; JS 82 KB gzip, CSS 6.6 KB, worker 1.5 KB (NFR-09 limit 500 KB) |
| Horizontal overflow at 390/820/1440/1917 px (headless Edge, local `dist`) | static | none (`scrollWidth` = viewport) |
| Screenshots | static | `docs/media/landing/2026-11-30-*.png` |
| Frontend unit tests, accessibility audit, contrast measurement, Lighthouse | — | **not run** |

**Honesty rules kept:** recorded replay labelled as such (no live simulation); LV-08 hash not linked; no explorer deep links (format unverified); console, GitHub and hosted docs shown as "soon" (no remote, not built); "not an audit", single-operator trust and limitations on the page; CLI-only signing stated.

**Decisions (Proposed):** typography Space Grotesk / Geist / IBM Plex Mono and the owner's palette supersede UX_DESIGN §8 (Inter/JetBrains Mono; teal) — UX_DESIGN and TECH_STACK §3 need updating; `frontend/` (not `app/`) as the frontend root; hero art stays code-generated unless commissioned art is supplied.

**Unresolved:** one earlier WSL build call was denied by the permission classifier (later identical calls succeeded); scroll-reveal hides below-fold content until scrolled into view (tools that capture without scrolling show it blank); no favicon/OG image beyond a simple SVG.

**Next proposed action:** owner reviews the landing page screenshots; then authorises the console (Overview, Attack lab, Security & Evidence) scope. **Stopped at the landing-page review gate.**

## Session log — 2026-11-30 (Claude Code, Sonnet 5.5): backend accepted; gitleaks exceptions; frontend checkpoint

**Owner:** backend milestone accepted at `898bbc4`. **Verified:** the four gitleaks findings are exclusively the public `guardianKeyHash` (two full values equal `0x221d7e8f…8ce5`; two are 46-hex prefixes of it). **Done:** four commit-pinned `.gitleaksignore` entries (commit `7c64da5`, separate); full-history gitleaks: 18 commits, no leaks; all other rules untouched. [FRONTEND_CHECKPOINT.md](docs/FRONTEND_CHECKPOINT.md) written (read order, data, gates) and indexed. **Not done:** backend code, tests, funded operation, key access, push. **Deferred gates preserved:** QCAI audit, `signArbitrary`, submission items. **Decisions (Proposed):** none. **Next proposed action:** owner states the frontend scope; then `frontend-ux`. **Stopped at the frontend start gate.**

## Session log — 2026-11-30 (Claude Code, Sonnet 5.5): LV-08 reconciled; evidence validated; backend complete

**Owner-run:** S3/S4 → `refused-by-window`. **Agent, read-only:** reconciliation, evidence validation. **Not done:** any funded operation, broadcast, key access, contract/tool code change, general testing.

| Check (actual, 15:05 UTC) | Tier | Result |
|---|---|---|
| LV-08: recognised window refusal; hash not on chain; nonce 29 unused; state unchanged; window live 0/1 | T3 read-only | as expected; not classified beyond what the sender recognised |
| `demo-evidence.json`: 9/9 matched, `passed`, public fields only | T3 / file check | valid; copied to [demo-evidence-diana-2026-11-30.json](docs/evidence/DEMO/demo-evidence-diana-2026-11-30.json) |
| **Expenditure** | T3 | LV-08 phase **100,000 uqor**; balance **93,088,800**; attempt 2 **1,004,325** of 1,800,000; cumulative **1,104,325** of 4,000,000; floor margin 795,675 |

**Delivered:** [BACKEND_HANDOFF.md](docs/BACKEND_HANDOFF.md) (addresses, ABIs, integration, results, accurate review wording, limitations, deferred gates, frontend start); README status corrected (it still said nothing was deployed); SCHEMA.md pointer. **Deferred mandatory gates (not run):** QCAI two-stage audit (G0C-15), QoreX `signArbitrary` (G0C-17), final submission items. **Decisions (Proposed):** none. **Unresolved:** `httpStatus` Info; the sender's recognition of the window refusal rests on a rebuilt description, not the endpoint's text; the LV-08 window stays live until it expires.

**Pre-commit scan (resolved in `7c64da5`):** gitleaks on the staged files found 4 `generic-api-key` hits, all the public `guardianKeyHash` (keccak of the guardian's public key) in the new evidence files; no secret. **Decision (Proposed, owner):** add commit-pinned `.gitleaksignore` entries or accept the findings before any CI history scan (not done by me).

**Next proposed action:** frontend implementation (`frontend-ux` skill), reading the evidence file; owner to decide on QCAI access (G0C-15) and the `signArbitrary` check. **Stopped at the frontend start gate.**

## Session log — 2026-11-30 (Claude Code, Sonnet 5.5): S3/S4 authorised; commands presented; handoff drafted

**Owner authorisation:** S3 (LV-08 window) and S4 (LV-08) on the disposable stack only, max 104,501 uqor plus one conditional emergency close (100,000); floors, 150 gwei cap, abort conditions kept; never retry broadcasts; an unrecognised refusal is not to be classed as enforcement. The owner runs the commands. **Done (agent):** the commands re-presented; [BACKEND_HANDOFF.md](docs/BACKEND_HANDOFF.md) drafted from read-only data (addresses from `record.json`, ABI from the pinned build, §4 results; **§5 LV-08/evidence pending**). **Not done:** S3, S4, evidence generation (awaiting execution), key access, code change, commit. **Next:** owner runs S3/S4 and the evidence command; agent reconciles read-only, validates the evidence file, completes §5, updates this file.

## Session log — 2026-11-30 (Claude Code, Sonnet 5.5): scenarios passed; reconciled; LV-08 prepared

**Owner-run:** S1/S2 → `scenarios: passed`. **Agent, read-only:** reconciled all eight transactions and the final state against receipts and chain. **Not done:** broadcast, key access, code change, commit.

| Check (actual, 14:48–14:51 UTC) | Tier | Result |
|---|---|---|
| Eight transactions (nonces 20–27, blocks 11033511–11033615): D0 and LV-02 status 1; LV-03…07, LV-10 status 0 with the expected errors; state unchanged by every revert | T3 read-only | all as expected; no resend |
| LV-02: V1→V2 with the genuine approval relayed by the deployer | T3 | implementation V2, code hash equal, `version` "2", lock nonce 1, cap 1e18; lock green, owns ProxyAdmin |
| Window | T3 | `tx-limit` 8/8, 529,000/529,000 |
| **Expenditure** | T3 | **307,841 uqor**; balance 93,188,800; attempt 2 **904,325** of 1,800,000; cumulative **1,004,325** of 4,000,000; floor margin 895,675 |
| LV-08 window dry run | T3 read-only | 300 blocks, 1 tx, 4,501, lock only, seq 28, no warning |

Record: [live preparation](docs/evidence/DEMO/live-prep-2026-11-28.md). **Decisions (Proposed):** none. **Unresolved:** LV-08's refusal untested on diana; `httpStatus` Info; D0 deposit stays in the vault; evidence uncommitted. **Next proposed action:** owner authorises S3 and S4 (LV-08), then the evidence step. **Stopped at the LV-08 authorisation gate.**

## Session log — 2026-11-30 (later): approval renewed; S1/S2 re-authorised

Reconciled read-only (unchanged), renewed step G (new `approval.json`, SHA-256 `94521ec4…6d6f`, deadline **16:24:25 UTC**, plan before **15:54:25**), verified offline (PASS) and on chain (true; control false), pre-flight and timing as required. Owner re-authorised S1/S2 on it; LV-08 not authorised. Nothing sent. Record: [live preparation](docs/evidence/DEMO/live-prep-2026-11-28.md). **Next:** owner runs S1/S2. **Stopped before broadcasting.**

## Session log — 2026-11-30 (Claude Code, Sonnet 5.5): approval expired; step G repeated

**Owner authorisation:** read-only reconciliation; repeat step G (TTL 7,200 s) only if still armed on V1, lock nonce 0, no scenario transaction; verify offline and on chain with the negative control; refresh pre-flight and timing. **Not done:** broadcast, funded operation, code change, S1 onward, commit. No secret printed or stored. Record: [live preparation](docs/evidence/DEMO/live-prep-2026-11-28.md).

| Check (actual, 12:25–12:29 UTC) | Tier | Result |
|---|---|---|
| Reconciliation: armed on V1, ProxyAdmin owned by the lock, lock nonce 0, nonce 19 = 19 = sequence 19, balance 93,496,641, window `expired` | T3 read-only | as required; no scenario sent |
| New approval signed offline (text reviewed first without `--yes`); offline check | T2 | PASS |
| Chain `pqcVerify` eth_call; altered-nibble control | T3 read-only | true; false |
| Scenario pre-flight and timing (plan 5.4–6.3 s, check set 3.9–4.8 s, 0 failures, 0 retries) | T3 read-only | all required values met; state after signing unchanged |

**Approval:** `run2/approval.json` (not in the repository; SHA-256 `f5994513…6087`), deadline **2026-11-30 14:26:30 UTC**; scenarios plan before **13:56:30 UTC**; the expired one is kept as `approval-1-expired-20261130T0107Z.json`. **Decisions (Proposed):** none. **Unresolved:** as before. Evidence uncommitted. **Next proposed action:** owner runs S1/S2 (authorised 29 Nov; confirm it still stands, as the approval is new) from the record; LV-08 (S3/S4) not authorised. **Stopped before S1.**

## Session log — 2026-11-29/30 (Claude Code, Sonnet 5.5): step G, genuine guardian approval

**Owner authorisation:** step G only: read the guardian key file, sign the V1 → V2 approval offline, TTL 7,200 s, verify, record public evidence. **Done:** the reviewed `npm run approve` run once (text reviewed first without `--yes`, before the key was opened). **Not done:** broadcast, funded operation, code change, scenarios, commit. No secret printed or stored.

| Check (actual, 23:07 UTC) | Tier | Result |
|---|---|---|
| Fingerprint; chain 9800; lock, proxy, V2, V2 code hash, calldata `initializeV2(1e18)`, lock nonce 0, guardian, key hash | T3 read-only | all equal to the stack |
| Signature, offline (key from the registry, message rebuilt) | T2 | PASS |
| Signature, chain `pqcVerify` eth_call; altered-nibble control | T3 read-only | true; false |
| State after | T3 read-only | nonce 19, balance 93,496,641, lock nonce 0 (nothing sent) |

**Approval:** `run2/approval.json` (not in the repository; SHA-256 `d5dfe996…77c6`), deadline **2026-11-30 01:07:58 UTC**. The scenarios plan must be made before **00:37:58 UTC** (1,800 s margin rule) and LV-02 must be mined before 01:07:58. If it lapses, repeat step G. Record: [live preparation](docs/evidence/DEMO/live-prep-2026-11-28.md). A flaw in my own verification script (wrong ABI order, fixed) is noted there.

**Decisions (Proposed):** none. **Unresolved:** as before (`httpStatus` Info; scenario behaviour untested on diana; D0 deposit stays in the vault). Evidence uncommitted.

**Owner authorisation (later):** S1 and S2 only (LV-08 not authorised); pre-flight passed 23:11–23:13 UTC (approval 6,877 s left, lock nonce 0, window dry run exact, timing thresholds met). **Next proposed action:** owner runs S1/S2 from the record, then decides on S3/S4 (LV-08). Commands are in the record. **Stopped at the scenario execution approval gate.**

## Session log — 2026-11-29 (Claude Code, Sonnet 5.5): attempt 2 armed; reconciliation; scenarios prepared

**Owner-run:** arming (A1 window, A2 transfer) on `7ff3175`: `armed`. **Agent, read-only:** reconciliation and preparation of the guardian approval and scenarios. **Not done:** key access, signing, broadcast, code change, commit.

| Check (actual, 22:54 UTC) | Tier | Result |
|---|---|---|
| Arm tx `0xe153fa4a…abad` (nonce 18, block 10994351) | T3 read-only | status 1; input byte-identical to `transferOwnership(lock)`; one `OwnershipTransferred(deployer → lock)` log; 30,000 gas |
| ProxyAdmin owner; `lock.status()` | T3 read-only | the lock; all true, algorithm 1, key 2592 B, `keyMatchesPin` true, nonce 0 |
| Proxy; registry key; nonce; window | T3 read-only | still V1, version "1", no deposit; registered; 19 = 19 = sequence 19; `expired`, 1/1 used |
| ARM-1…8b before; ARM-1…8, 10, 11 after | T3 (sender's own) | all passed (`arm.json`) |
| **Expenditure** | T3 | arming **103,390 uqor** (100,000 + 3,390); balance 93,496,641; attempt 2 **596,484** of 1,800,000; cumulative **696,484** of 4,000,000 |

**Prepared** ([record](docs/evidence/DEMO/live-prep-2026-11-28.md)): expected outcomes per scenario, budget (worst case after scenarios 92,867,641, after LV-08 92,763,140, with an emergency close 92,663,140: all above the 92,293,125 floor), timing (about 2–3 min estimated against a 900 s plan life; not measured on diana), commands in order, authorisation table. Proposed: approval TTL 7,200 s (the older list had 14,400). Window sequence: the scenarios window takes nonce 19, scenarios 20–27, LV-08 window 28, LV-08 29.

**Decisions (Proposed):** the 7,200 s approval TTL. **Unresolved:** `httpStatus` Info; scenario broadcasts, mined reverts and LV-08's refusal untested on diana; the D0 deposit (0.01 QOR) stays in the vault. Evidence uncommitted.

**Next proposed action:** owner authorises step G (guardian key read, offline signing; not funded), then S1/S2 and S3/S4 separately. **Stopped at the guardian approval gate.**

## Session log — 2026-11-29 (Claude Code, Sonnet 5.5): attempt 2 deployed; reconciliation; arming prepared

**Owner-run:** attempt 2 (authorised on `7ff3175`): window opened and the five creations sent by the owner; result `deployed; the demonstration record was written`. **Agent, read-only:** reconciliation and arming preparation. **Not done:** key access, signing, broadcast, code change, commit.

| Check (actual, 21:35–21:45 UTC) | Tier | Result |
|---|---|---|
| Five receipts, nonces 12–16, blocks 10989867–10989892 | T3 read-only | all status 1, from the deployer, addresses = record = plan |
| Lock constructor config, proxy and ProxyAdmin state, registry key | T3 read-only | all as planned; proxy at V1, ProxyAdmin owned by the deployer, `totalDeposits` 0, balance 0 |
| Runtime bytecode | T3 read-only | v1, v2, MaliciousV2 equal the build pins; lock and OZ contracts pass ARM-3/ARM-4 |
| **A-06** | T3 | **holds**: the lock's creation (constructor key-pin check) mined with status 1; first live observation (source and receipt, no trace) |
| `checkDemoStack` (ARM-1…ARM-8b, hash-bound reads) on the live stack, 3 runs | T3 read-only | passed; 4.7–5.1 s parallel, 9.9–10.4 s sequential; 0 retries |
| Window; account | T3 read-only | `expired`, 5/5 used; nonce 17 = sequence 17 |
| **Expenditure** | T3 | **493,094 uqor** (100,000 window + 393,094 creations); balance 93,600,031; attempt 2 floor margin 1,306,906; cumulative with attempt 1 **593,094 of 4,000,000** |

**Record:** [live preparation](docs/evidence/DEMO/live-prep-2026-11-28.md) (tables, arming plan, timing, commands, authorisation table). Rehearsal arm plan discarded (real one starts at nonce 18).

**Decisions (Proposed):** none. **Unresolved:** `httpStatus` Info; arming figures are measured on this stack (60 s limit, about 5 s used) but the live `send` itself is untested; scenarios and LV-08 not timed. Evidence uncommitted.

**Owner authorisation (2026-11-29, later):** arming for the disposable demonstration only: A1 open the scoped arm window (max 0.1 QOR), A2 irreversible ProxyAdmin transfer to the verified lock (max 0.009 QOR), one emergency close (0.1 QOR) under the documented conditions; balance floor, 150 gwei cap, freshness and all arming checks kept; never retry broadcasts. **Guardian approval and scenarios not authorised.** The owner runs the commands.

**Next proposed action (superseded by the line above):** owner decides on arming: A1 (open the arm window, 0.1 QOR + 9,000 uqor reserve) and A2 (arm; **irreversible**, hands the ProxyAdmin to the lock) are separate authorisations. **Stopped at the arming approval gate.**

## Session log — 2026-11-29 (Claude Code, Opus 5.5): attempt 2 prepared, final pre-flight

**Owner approval:** prepare attempt 2 on `7ff3175` (disposable testnet demonstration only), fresh `run2`, existing guardian attestation, 1.8 QOR attempt limit; bounded read-only retries; never retry broadcasts. **Not done:** key access (file modes only), signing, broadcast.

**Done:** `~/qorsentinel-demo/run2` created (`env.sh`, copy of the public fingerprint file). Commands and separate funded-step authorisations: [live preparation](docs/evidence/DEMO/live-prep-2026-11-28.md).

| Check (actual, 20:20–20:26 UTC) | Tier | Result |
|---|---|---|
| Clone, pins, fingerprint | static / T3 read-only | `7ff3175` clean; pins match; `MATCH` |
| Nonce, balance, gas, clock, network | T3 read-only | 11 = 11 = sequence 11; 94093125 uqor; 112.5 gwei; synchronised (1–3 s); 9800, anchor matches |
| Previous window; dry run | T3 read-only | `expired` (expiry 10917145); 300 / 5 / 721500 / unscoped / seq 11 |
| HTTPS 30 requests; five timing rounds | T3 read-only | 0 failures (slowest 6.2 s); plan 5.3–18.9 s, check set 3.2–**16.6** s, arming proxy 4.8–7.5 s; 0 read failures, 0 retries; **GO thresholds met in 4 of 5 rounds**; slowest-case margin about 130 s of 300 (deploy), 36 s of 60 (arming) |

**Owner authorisation (2026-11-29, later):** attempt 2 on `7ff3175`: open one 300-block deploy window (max 0.1 QOR), deploy five contracts (max 0.7215 QOR, nonces 12–16), one emergency close only under the documented conditions (max 0.1 QOR). Conditional on a clean final pre-flight and both timing rounds passing; 150 gwei cap, 1.8 QOR attempt budget and 92.293125 QOR floor kept; bounded read-only retries only, never broadcasts. **Arming and scenarios not authorised.** The owner runs the commands; the agent does not touch keys.

**Proposed:** open only if two timing rounds just before opening meet the thresholds (step 1b). **Next:** owner authorises funded operation 1 (window open); deploy `send` and an emergency close are separate authorisations. Evidence uncommitted. **Stopped before key access, signing or broadcast.**

## Session log — 2026-11-29 (Claude Code, Opus 5.5): round-4 approval, commit, attempt-2 readiness checks

**Owner directive:** Codex's independent round-4 review passed and both Medium findings are closed; approve the reviewed sender changes for the disposable testnet demonstration only; record the verdict, the accepted limitations and the remaining Info; commit locally; update the WSL execution clone; fresh read-only connectivity, deployment and arming timing checks; confirm the margin for attempt 2. **Not done:** features, general audit, key access, signing, broadcast, push.

**Recorded:** [review record](docs/reviews/README.md) and the [round-4 package](docs/reviews/2026-11-29-SENDER-round4-package.md) header (verdict relayed by the owner; Codex's written report is not in the repository). Accepted for the demonstration only: package challenges 1–7. Open, non-blocking Info: `httpStatus` (challenge 8).

**Pre-commit checks:** the DEMO manifest lacked `build.ts`, `bound.ts` and `bound.test.ts` (my omission in round 4): added, 46 lines, verifies. Gitleaks on the 38 changed files: only the known commit-pinned `DEPLOYMENT.md:12` false positive. No code changed after the review.

**Commit `7ff3175`** (38 files, local, no push). **Clone** `~/qorsentinel-run` fast-forwarded `068b66c` → `7ff3175`: clean, identical to the committed tools tree, no contract or package change, pins match, typecheck clean, `bound`/`retry` unit 29/29.

| Check (actual, 20:06–20:11 UTC) | Tier | Result |
|---|---|---|
| DNS 60 lookups, HTTPS 30 requests; clock; chain, anchor, fees | T3 read-only | 0 failures (slowest 1.9 s); synchronised, 2–5 s ahead; 9800, anchor matches, 112.5 gwei |
| Deployer, guardian, window | T3 read-only | nonce 11 = sequence 11, 94093125 uqor; fingerprint `MATCH`; attempt-1 window `expired`; deploy-window dry run as planned |
| CLI rehearsal (throwaway folder) | T3 read-only | `plan` 10 s; `check` 8 s, stops at `window is expired` as expected |
| Five timing rounds, committed modules with retries | T3 read-only | plan 4.4–6.6 s, check set 3.6–4.8 s, post-creation reads 1.4–2.2 s, **arming proxy (36 hash-bound/provenance reads) 3.8–6.4 s**; 0 read failures, 0 retries |

**Margin** ([readiness](docs/evidence/DEMO/live-prep-2026-11-28.md)): deploy transaction 5 starts about 80–88 s after the plan's block, leaving about 210 s of the 300 s plan life (11–28 Nov slowest: about 25 s). Arming is about 11 s of its 60 s. The review's GO thresholds are met in 5 of 5 rounds. **Sufficient on these measurements.** Not measured: broadcast and inclusion (5 s assumed); the arming figure is a proxy (no stack on diana); scenarios and LV-08 were not timed; conditions on 28 Nov were much slower, so the pre-flight must be repeated just before opening.

**Decisions (Proposed):** none new. **Unresolved:** the `httpStatus` Info; the probe's window-wording expectation (probe only, not sender code). Readiness evidence and these notes are **uncommitted** (the commit was of the reviewed changes).

**Next proposed action:** owner decides on attempt 2. Each funded step needs its own authorisation: window open, deploy `send`, and an emergency close if needed. Repeat the pre-flight immediately before. **Stopped at the funded-operation approval gate.**

## Session log — 2026-11-29 (Claude Code, Opus 5.5): review round 4

**Authorised (owner):** resolve the two remaining Codex Medium findings: redact external hex from errors and logs, with a credential regression; verify diana's EIP-1898 support by read-only probes; bind the arming snapshot reads to the captured block hash with canonicality enforced, fail closed, A→B→A regression; targeted regression and mutation tests; diff for Codex. **Not done:** Solidity change, key access, signing, broadcast, commit.

| Check (actual) | Tier | Result |
|---|---|---|
| diana EIP-1898 probe (5 read methods) | T3 read-only | hash form accepted and honoured; unknown hash refused; `requireCanonical` enforcement not demonstrable ([result](docs/evidence/DEMO/results/eip1898-probe-2026-11-29.json.txt)) |
| `demo.e2e.ts` | T1 | 57/57 (3 new) |
| Unit; `approve`, `arming`, `k2` e2e | T1/T2 | 158/158; 1/1, 1/1, 22/22 |
| Typecheck, ESLint, Prettier, mutant patterns (289) | static | clean |
| Mutation, demo set, targeted | T1 | **48/48 killed** (targeted: the 17 new H-/B- and the P-, M2-, F3-, F1-, S-18/19/44/45 definitions; [log](docs/evidence/DEMO/results/mutants-round4-2026-11-29.txt)). B-12 (command line without hash reads) survived the campaign; a source check was added and B-12 rerun: killed. `bound.test.ts` added to the demo set's test list. The other 77 demo definitions were not rerun |
| Full signing e2e on diana, diana timing, other mutation sets, Foundry | – | **not run** |

**Changes:** `msg` shows hex only as length + keccak digest; `ours()` (11 checked sites) for the tool's own hashes and addresses; unexpected revert data in evidence becomes `revertDataDigest` (SCHEMA). New `demo/bound.ts`: arming snapshot state reads carry `{blockHash, requireCanonical: true}`; an unknown-hash probe per snapshot; no fallback to reads by number; the end-of-checks canonicality re-check kept. Mutation definitions: 17 new (H-, B-), P-1 repointed.

**Decisions (Proposed):** canonicality is enforced by the sender (hash-bound answers + same hash at that height after the checks), not by relying on `requireCanonical`, which diana's enforcement of could not be shown. Only the arming snapshot is bound; scenario snapshots, LV-08 and K2 still read by number (package, challenge 3).

**Unresolved:** challenges 1–8 in the package; pre-existing Info: `httpStatus` reads an exec exit status (128) as HTTP.

**Next proposed action:** owner relays round 4 to Codex for re-review; no commit before approval.

## Session log — 2026-11-29 (Claude Code, Opus 5.5): feature-freeze date removed

**Owner directive:** remove the 29 Nov feature-freeze deadline from active planning documents; smart-contract functionality stays frozen; essential tooling fixes, frontend, integration, auditing and submission preparation stay permitted; all mandatory security gates stay. **Changed:** AGENTS.md, this file's key dates, HACKATHON_REQUIREMENTS §1, SDLC §1/§2a/§3/§7, `qcai-audit` skill. The "Critical/High unresolved at freeze" gate now reads "before submission" (SDLC §7, skill), so it still applies. Historical session logs left unchanged. Docs only; no tests run (not applicable). **Next:** unchanged (see Active milestone).

## Session log — 2026-11-29 (Claude Code, Opus 5.5): review round 3

**Authorised (owner):** resolve both Codex Medium findings (opening-check freshness and state revalidation; fixed allow-listed messages); reduce ARM latency by bounded parallel, deduplicated block-pinned reads; tests, mutants, local benchmark; diff for Codex. **Not done:** Solidity change, signing, key access, deployment, broadcast, commit.

| Check (actual) | Tier | Result |
|---|---|---|
| `demo.e2e.ts`; unit; `approve`/`arming`/`k2` e2e | T1 | 54/54; 149/149; 1/1, 1/1, 22/22 |
| `demo` mutants (108) | T1 | 108/108 killed, one pass on the final source |
| Arming benchmark, latency 40/150/400 ms per read | T1 | sequential 1.24/4.43/11.69 s, parallel 0.40/1.40/3.65 s; identical checks |
| Typecheck, ESLint, Prettier, pins, mutant definitions | static | clean; match |
| Other mutation sets, Foundry, Slither, diana | — | not run |

**Unresolved:** no diana timing for the parallel reads; K2/window command lines not sanitized; diagnostics of K2/arming failures reduced. **Next:** Codex re-review. **Stopped.**

## Session log — 2026-11-28 (Claude Code, Sonnet 5.5): remediation of four review findings

**Authorised (owner):** resolve the four independent review findings with targeted tests and mutants; affected suites; remediation diff for Codex. **Not done:** Solidity change, deployment, key access, signing, broadcast, commit, clone update.

| Check (actual) | Tier | Result |
|---|---|---|
| `demo.e2e.ts` (three runs); unit; `approve`/`arming`/`k2` e2e | T1 | 47/47; 142/142; 1/1, 1/1, 22/22 |
| `demo` mutants (92) | T1 | all killed after fixing two test gaps and one timing-dependent test (details in the package) |
| Typecheck, ESLint, Prettier, pins, mutant definitions | static | clean; match |
| Other mutation sets, Foundry, Slither, diana | — | not run |

**Unresolved:** arming makes 50 reads before its hand-over, all inside 60 s (feasibility on this connection doubtful); LV-08 and scenario initial checks not counted in the age; K2/window command lines not sanitized. **Next:** Codex re-review. **Stopped.**

## Session log — 2026-11-28 (Claude Code, Sonnet 5.5): sender read retries

**Authorised (owner):** bounded retries for transient read failures; classification of pre-broadcast failures; request logging; regression tests; regression and mutation runs; review diff. **Not done:** contract change, deployment, key access, signing, broadcast, commit, clone update.

| Check (actual) | Tier | Result |
|---|---|---|
| `demo.e2e.ts`; unit; `approve`/`arming`/`k2` e2e | T1 | 40/40; 139/139; 1/1, 1/1, 22/22 |
| `demo` mutants (70, incl. R-01…R-23) | T1 | 70/70 killed (two parts: host restart after 31; source unchanged) |
| Typecheck, ESLint, Prettier, pins, other mutant definitions | static | clean; match; all match once |
| Foundry, Slither, other mutation sets, diana | — | not run |

**Added stricter stop (Proposed):** no signing if the pre-send checks are over 60 s old. **Unresolved:** independent review; 300 s plan expiry against current latency; window tool has no retries; REST node-info/balance 5xx not retried. **Next:** owner decisions above. **Stopped.**

## Session log — 2026-11-28 (Claude Code, Sonnet 5.5): attempt 1 reconciliation

**Authorised (owner):** read-only reconciliation, record, recommend. **Not done:** retry, key access, signing, broadcast, code change, commit. The funded window transaction and `send` were run by the owner.

**Actual (T3 read-only):** window tx mined (block 10916845, fee 0.1 QOR); journal has no `sending` entry; nonce 11; five predicted addresses empty; balance 94093125 uqor; window expired, unused. Failing request narrowed to seven pre-send reads, not identified. **New Low (open):** step-0 read failure reported as `outcome-unknown`. **Next:** owner decision. **Stopped.**

## Session log — 2026-11-28 (Claude Code, Sonnet 5.5): approvals recorded, attempt 1 prepared

**Authorised (owner):** 4 QOR / two attempts; accept timing and self-review limitations for the disposable demonstration; record; commit documentation locally; prepare attempt 1. **Not done:** key access, signing, broadcast, transfer, backend change, push.

**Actual (T3 read-only):** fingerprint MATCH, nonce 10, gas 112.5 gwei, no window, clock synchronised, window dry run as planned, pins match (static); one balance request timed out (30 s), a second succeeded. **Unresolved:** ADR-16 attestation; timing and independent review remain open findings, accepted for the demonstration only. **Next:** owner attestation, then funded approval. **Stopped at the approval gate.**

## Session log — 2026-11-28 (Claude Code, Sonnet 5.5): pre-authorisation review, NO-GO, timing rounds

**Authorised (owner):** read-only security review; then record the timing correction and NO-GO, revise the proposed budget, repeat five timing rounds. **Not done:** backend change, key access, signing, broadcast, transfer, commit.

| Check (actual) | Tier | Result |
|---|---|---|
| Sender review (not independent) | static | no Critical; no duplicate or unintended send path; 1 High (completion on this network), 3 Medium |
| Reviewed reader on three existing diana transactions | T3 read-only | accepted |
| 14:17 timing, 3 rounds | T3 read-only | plan 46–83 s; checks 16–18 s; 1 round failed (`fetch failed`) |
| 14:29 timing, 5 rounds | T3 read-only | 0 failures; plan 20–56 s; checks 5–25 s; thresholds met in 1 of 5 |

**Correction:** the earlier 3–4 min estimate ignored the 300 s plan expiry. **Proposed:** 4 QOR over at most two separately approved attempts (1.8 each, emergency close included). **Next:** owner decisions above. **Stopped at the approval gate.**

## Session log — 2026-11-28 (Claude Code, Sonnet 5.5): guardian fingerprint and deploy readiness

**Authorised (owner):** reuse Phase 0C accounts for the disposable demonstration only; generate and verify the guardian fingerprint; prepare commands; refresh state; confirm the budget. **Not done:** funded operation, transaction signing, broadcast, ownership transfer, commit (not asked this time).

**Actual (T3 read-only unless noted):** fingerprint MATCH; sequence 10, gas 112.5 gwei, 94.193125 QOR, no window, clock synchronised; `demo plan` rehearsal pass (31 s), `check` stops at `window is none`; pins match (static). Budget: worst case 1.764001 QOR including an emergency close that ends the run. Details: [live preparation](docs/evidence/DEMO/live-prep-2026-11-28.md).

**Unresolved:** guardian hygiene attestation (ADR-16) not given; no independent review; these doc changes are uncommitted. **Next:** owner approval. **Stopped at the approval gate.**

## Session log — 2026-11-28 (Claude Code, Sonnet 5.5): live preparation of the demonstration stack

**Authorised (owner):** record the release review and commit documentation; verify balances, registration, network, DNS, clock, pins, windows, fees; reduce WSL overhead without changing reviewed code; exact deploy-phase commands; stop before the first funded operation. **Not done:** key access, signing, broadcast, transfer, push, download or install.

| Check (actual) | Tier | Result |
|---|---|---|
| Identity, anchor, DNS/HTTPS, clock, gas, sequence 10, balances, both PQ keys, no window | T3 read-only | all as expected; one transient DNS failure earlier, not reproduced |
| Native clone: pins; `git status`; CLI start-up (vs `/mnt/c`) | static | match; 1 s (60 s); 2 s (59 s) |
| Stalled-endpoint window test, native clone, unchanged | T1 | pass (1/1), within its 25 s bound |
| Deploy window dry run | T3 read-only | 5 tx, 721500 uqor, sequence 10 |
| Unit, e2e, Foundry, mutation suites | — | not rerun (no code change) |

**Proposed:** 1.8 QOR maximum for one run (worst case 1.764001; deploy phase 0.8215); no retry fits the worst case. **Unresolved:** guardian fingerprint file not made; key files not inspected; scratch-account reuse; no independent review of the live sender; the release review on record is the 2026-11-28 self-review. **Next:** owner approvals above. **Stopped at the approval gate.**

## Session log — 2026-11-28 (Claude Code, Opus 5.5): review round 2 of the live sender (on `6837b94`)

**Authorised (owner):** fix DR-05 and DR-07; verify DR-06 recovery; accept DR-08; review signing, key handling, transaction safety, budget, isolation, unknown outcomes; run S-41…S-43, affected regressions and the isolated stalled-endpoint test; fix confirmed defects only; pins, manifest, secrets; local commit. **Not done:** real-key access, broadcast, ownership transfer, push, full mutation sets, unit and Foundry suites (unchanged inputs).

**Results** ([review, round 2](docs/reviews/2026-11-28-DEMO-live.md)): DR-05 fixed (vault re-checked just before the transfer and at the arming block). DR-06 recovery **failed on verification** (scenario and LV-08 evidence would be lost; deploy and arm recoverable), so it is a confirmed Low, fixed: metadata read before sending, full result journalled before `--out`. DR-07 fixed (partial record on any stop after a hand-over). No new finding in the six areas. Test-harness fix: `planDeploy` mines a block (anvil's idle head lagged 139 s after slow tests).

| Check (actual) | Tier | Result |
|---|---|---|
| `demo.e2e.ts` | T1 | 29/29 |
| Mutants S-19, S-41…S-47 (targeted script; SG2R runner baseline BROKEN: its 300 s file limit no longer fits `demo.e2e.ts` here) | T1 | 8/8 killed |
| Stalled-endpoint test, isolated | T1 | fails at its 25 s bound; passes in 33 s with only the bounds raised (in a copy): property holds, bound environmental |
| Typecheck, ESLint, Prettier (`src`, `test`); build pins; 211 mutant definitions; manifest (23 entries, staged = disk); secret scan of 25 changed files | static | clean; match; all match once; verified; only the public ERC-1967 slot constant |

**Next proposed action:** owner decides on an independent review, then approves the funded steps in the order of the exact live commands. **Stopped at the approval gate.**

## Session log — 2026-11-28 (Claude Code, Opus 5.5): pre-deployment review of demonstration live sending

**Authorised (owner):** focused security review of the changes since `c3a8673`; minimal fixes with tests; affected tests and relevant K2 mutants only; manifest and secret checks; local commit if no Medium or higher remains. **Not done:** real-key access, broadcast, ownership transfer, push, demo mutation campaign, Foundry suite, diana reads.

**Report:** [2026-11-28-DEMO-live.md](docs/reviews/2026-11-28-DEMO-live.md) (not independent: same tool). No Critical, High or Medium. Low, fixed: **DR-01** plan expiry extendable by editing `planBlock.timestamp`; **DR-02** `record.proxyAdmin` trusted outside arming; **DR-03** a failing LV-09 read discarded the evidence of eight mined transactions; **DR-04** manifest listed a nonexistent file, and `contracts/out` was stale (demo e2e 3/25 as found). Info, open: DR-05 value-free check not at the arming block; DR-06 result metadata computed after sending; DR-07 no partial deploy record; DR-08 known LV-05/LV-08 limits. LV-10 `InvalidInitialization` confirmed from `DemoVaultV2` and the T1 run. Marker isolation rests on the provenance check; K2 refuses the marker (new mutant K-46).

| Check (actual) | Tier | Result |
|---|---|---|
| `demo.e2e.ts` before fixes (after `forge build`) / after | T1 | 23/26 (the three new checks) / 26/26 |
| K2 unit + review; all unit tests | T1/T2 | 24/24; 128/129 (window stalled-endpoint test: 25 s bound vs 34 s CLI start-up here; unchanged code, environmental) |
| K2 mutants K-30, K-46 | T1 | 2/2 killed |
| Typecheck, ESLint, Prettier (src, test); pins; mutant definitions | static | clean; match; 207 match (S-41…43 defined, not run) |
| Secret scan of changed files | static | only the public ERC-1967 slot constant |

**Next proposed action:** owner decides on an independent review of the live sender, then approves the funded steps in the order of the report's prerequisites. **Stopped at the approval gate.**

## Session log — 2026-11-27 (Claude Code, Sonnet 5.5): demonstration live sending and scenarios

**Authorised (owner):** scope INV-20 and ADR-22 without weakening K2; commit the verified dry-run sender; implement live sending with approval gates, scoped windows, budget limits, network verification and no resends; implement the attack and approved-upgrade scenarios with evidence for the frontend; keep the stack isolated; local tests; cost estimate. **Not done:** real-key access, broadcast, ownership transfer, push, commit of the new work, dependency install, `contracts/src` change.

**Commit `c3a8673`:** dry-run sender plus INV-20/ADR-22 scoping.

**Built (uncommitted):** `send` and `evidence` commands; `scenarios.ts` (D0, LV-01…10) and `live.ts` (gates, key loading); on-chain demonstration marker for isolation; evidence format [SCHEMA](docs/evidence/DEMO/SCHEMA.md); mutation set extended to 40.

**Found and fixed in my own work:** the marker literal failed checksum validation; a failure after a send could omit that it was sent; LV-08 would have accepted any window refusal; evidence tier came from a flag at assembly time; `send` ran `git` before its flag gates; a 300 s plan could expire during the eight-transaction run, which has no resume (scenarios now 900 s); three test gaps shown by surviving mutants.

| Check (actual) | Tier | Result |
|---|---|---|
| `demo.e2e.ts` | T1 (mocked precompiles; genuine signature) | 25/25 |
| `demo` mutation set | T1 | 40/40 killed (39 run: 36 killed, 3 survivors; those 3 and 1 new rerun: 4/4) |
| Unit; `k2`, `approve`, `arming` e2e | T1/T2 | 129/129; 22/22, 1/1, 1/1 |
| Typecheck, ESLint, Prettier, pins | static | clean |
| `k2` mutation set; Foundry tests; independent review; anything on diana | – | **not run** |

**Cost (estimate):** one clean run ≈ 1.18 QOR (≈ 1.77 at the caps); budget two runs ≈ 2.4 / 3.6 QOR. Real diana gas unproven.

**Documentation changes to note:** LV-10 expected error corrected to `InvalidInitialization` (DEPLOYMENT §4); ADR-22 gained an implementation note (marker, gates); TC-D09 added.

**Next proposed action:** owner commits or has the uncommitted code reviewed, then authorises the live session (about 2 days to feature freeze). The console section that reads the evidence file is not built.

## Session log — 2026-11-27 (Claude Code, Sonnet 5.5): demonstration-stack sender

**Authorised (owner):** disposable demonstration stack; preserve K2 gates; defer ADR-21 and a node; document single-operator trust and rehearsal vs K2-gated; verify and commit the K2 remediation; implement the scoped sender in dry-run mode with negative tests and evidence. **Not done:** real-key access, live broadcast, ownership transfer, push, commit of the sender, dependency install, contract change.

**Commit `eca1b87`** (K2 and review remediation, 69 files): staged blobs matched the manifest (67 entries), history scan clean (11 commits), only the known `DEPLOYMENT.md:12` false positive; the exact-value key scan was not run (no key access).

**Built (uncommitted):** `tools/src/demo/`, `tools/src/cli/demo.ts` (`npm run demo`: budget, plan, check — no sending), `tools/pins/demo-pins.json`, `tools/test/e2e/demo.e2e.ts`, mutation set `demo`. K2 code, pins and gate unchanged.

**Found and fixed in my own sender while testing:** `budget --phase arm` used a wrong placeholder; a raw ArmingError could escape, and a check failing after the transfer could have read as "nothing sent"; the arm dry run did not run the arming checks; a transport that retries could resend (replaced by a one-request broadcaster); a stop midway did not say earlier steps were sent.

| Check (actual) | Tier | Result |
|---|---|---|
| `demo.e2e.ts` (anvil, mocked precompiles, test key from a public label, stand-in window and REST) | T1 | 12/12 |
| `demo` mutation set (20) | T1 | 20/20 killed (first run 15; 5 test gaps fixed) |
| Typecheck, ESLint, Prettier; all 183 mutant definitions match | static | clean |
| diana gas price and base fee (read-only) | T3 | 112.5 / 100 gwei |
| Contract tests, other mutation sets, K2 tests | — | not rerun: unchanged since `eca1b87` |

**Estimated cost:** about 0.72 QOR expected, 1.03 QOR upper bound (details in the evidence).

**Open:** execution not wired to the command line; A-06 unproven; diana window, receipt and log behaviour unverified from this sender; the demonstration scenarios have no sender; not independently reviewed; INV-20 interpretation (ADR-22) to confirm. **Stopped at the approval gate.**

## Owner decisions — 2026-11-27

Proceed with the **disposable live demonstration stack** (ADR-22, Accepted); preserve all K2 gates; **defer** ADR-21 and independent-node deployment; commit the K2 remediation; implement a scoped demo sender in dry-run mode. **Open to confirm:** INV-20 is read as applying to the real deployment, not to a throwaway demonstration stack (wording unchanged).

## Session log — 2026-11-27 (Claude Code, Opus 5.5): K2 adversarial self-review

**Authorised (owner):** a skeptical review of K2; reproduce before accepting; minimal fixes with regression tests; research a testnet-only single-provider mode without implementing a weaker trust policy; update docs and evidence. **Not done:** key access, broadcast, ownership transfer, commit, push, weaker RPC policy, contract change.

**Findings** ([report](docs/reviews/2026-11-27-K2-adversarial.md)): no Critical or High.
- **Medium (4):** K2-R1 source independence was a string check; R2 a lagging source could hide about 90 blocks; R4 the orchestrator sent a transaction before checking chain id and pins (reproduced: it sent to a chain-1 endpoint); R8 the V1 snapshot was attested, not verified.
- **Low (10):** R3 block-hash binding; R13 gate-block re-check; R5 immutable positions unpinned; R6 redirects followed; R7 mixed live run labelled T1 (my earlier test asserted it); R9 mutable stored evidence; R10 unsigned call without chain binding or expiry; R12 transaction authentication (hardening); R14 chain id is not chain identity (diana anchor block added); **R16 introduced by this review's own R12 fix** (r/s parsed as fixed-width; would have failed about one transaction in four), caught by a failing mutation baseline.
- **Info (2):** R11 untested UpgradeExecuted counts; R15 preflight misses arbitrary SSTORE and caller-chosen CALL (claims corrected).

All Medium and Low items are fixed. Eleven were reproduced on the unchanged code before fixing ([before-fix.txt](docs/evidence/K2-review/before-fix.txt)).

| Check (actual) | Tier | Result |
|---|---|---|
| K2 tests on the finished tree | T1/T2 | 46/46 |
| `npm test`; `test:e2e` | T1/T2 | 129/129; 23/23 |
| K2 mutation (45); arming mutation (24) | T1 | all killed (3 survivors on the way were test gaps, fixed); 24/24 |
| Typecheck, lint, format, pins | static | clean; match |
| diana header and endpoint probes (E-32, E-33) | T3 read-only | EVM hash = CometBFT hash; stateRoot = app_hash; one operator everywhere |

**Single-provider research:** a testnet-only single-operator mode is defensible only as explicitly labelled, with owner-accepted residual risk, and preferably with a CometBFT light client; written as [ADR-21 (Proposed)](docs/DECISIONS.md), **not implemented**. Recommended for the submission: keep the two-source gate; live deployment and rehearsal on the twin; no real transfer.

**Blockers:** no independent second source; no live sender (must enforce `chainId`, `gateBlockHash`, `notAfter`); diana receipt, log and historical-state behaviour unverified against the gate; A-06; no independent K2 review; QCAI; CI; D5 risk acceptance. **Stopped at the approval gate.**

## Session log — 2026-11-27 (Claude Code, Sonnet 5.5): K2 review package and endpoint investigation

**Authorised (owner):** a compact independent K2 review export; read-only investigation of diana's documented endpoints; record the SG-2R follow-up review. **Not done:** implementation change, expensive reruns, key access, commit, broadcast. One `web-fetch` subagent call was attempted and blocked by the permission classifier (subagents were not authorised); the documentation was then read with plain GETs.

**Follow-up review (reported by the owner; report not in the repository):** scoped remediation accepted, R-M04-B mandatory K2 gate, mutation limitations retained, no live clearance. Recorded in [the review record](docs/reviews/README.md).

**Endpoints (SOURCES E-32, T3 read-only):** diana's receipt, creation-transaction and log shapes match what the gate expects (one public creation); no independent second public source exists; a self-run node is the documented route and does not fit this machine.

**Weaknesses found in my K2 code by reading it (not fixed; for the reviewer):** independence is only a URL-origin string check; blocks are compared by number and time, not hash; the lower of two heads can hide up to 120 s; the orchestrator sends without checking chain id or pins; immutable-reference positions are not pinned; `prepareTransfer` re-checks a subset and its result has no expiry once returned; the stored evidence object is mutable in-process; the `UpgradeExecuted` count checks have no negative test. **Suggested hardening:** authenticate transactions by rebuilding them from their fields (works on diana).

**Export:** `QorSentinel-K2-review.md` in the owner's Downloads. **Stopped.**

## Session log — 2026-11-27 (Claude Code, Sonnet 5.5): K2 orchestration and gates

**Authorised (owner):** implement K2-1…K2-9, TC-D07 negative tests, preflight, freshness and evidence collection; update INV-20; verify provenance against pinned builds; fail closed; test locally; document the independent review; consolidated README "Security & Verification"; record the frontend Security & Evidence requirement. **Not done:** real-key access, live broadcast or read, real ownership transfer, commit, push, dependency install, contract change, subagents.

**Built:** `tools/src/k2/` (pins, preflight, two-source reader, gate, orchestrator, record parsing, evidence), `tools/src/cli/k2.ts` (`npm run k2`), `tools/pins/build-pins.json`, tests `tools/test/k2.test.ts` and `test/e2e/k2.e2e.ts`, a `k2` mutation suite. Docs: INV-20, ARCHITECTURE §5.3, DEPLOYMENT D4a and §3c, TESTING_STRATEGY (TC-D04/D07), PRODUCT_REQUIREMENTS (FR-28, new **FR-37 Security & Evidence**), UX_DESIGN, THREAT_MODEL, SECURITY, README, AI_USAGE, new [review record](docs/reviews/README.md).

| Check (actual, fresh copy) | Tier | Result |
|---|---|---|
| `forge test`; build, fmt, lint; layout gate and self-test | T1+T2 | 193/193; clean; 7 accepted / 24 rejected |
| Pins against a second fresh build | static | match |
| `npm test`; `test:e2e`; typecheck, ESLint, Prettier | T1+T2 | 117/117; 16/16; clean |
| K2 mutation set | T1 | 30/30 killed (first run: 2 survivors, test gaps, fixed); usual R-M03 limits |
| Fuzz, invariants, coverage, other mutation sets, Slither, audit | — | not rerun (inputs unchanged) |
| Live diana | T3 | **not run** |

**Found and fixed during the work (mine, before reporting):** the command line labelled any run T3, including a local one; a failure after the passing evidence was written would have been masked by a "file exists" error; arming failures were recorded as unclassified.

**Decisions taken in implementation (Proposed, for owner review):** two agreeing RPC sources are mandatory; freshness limits 120 s head skew, 4 h deployment, 2 h rehearsal, 300 s result; the real proxy's history since creation is also checked; the V1 snapshot is the orchestrator's record, not a historical read; `prepareTransfer` returns an unsigned call and nothing sends it; INV-20's new wording (owner-directed, please confirm the text).

**Blockers before any live use:** no live deployment sender; no second diana EVM RPC identified; diana's receipt, log, transaction and revert shapes unverified against the gate; A-06 unproven live; K2 and the pins not independently reviewed; QCAI not run; CI never run; the owner has not accepted the D5 residual risks.

**Note:** the [SG2R manifest](docs/evidence/SG2R/remediation-manifest.txt) describes commit `cf8330d`; K2 has [its own manifest](docs/evidence/K2/manifest.txt). **Stopped at the approval gate.**

## Session log — 2026-11-27 (Claude Code, Sonnet 5.5): SG-2 scoped closure and commit

**Authorised (owner):** approve scoped SG-2 closure and the amended ADR-19 for the testnet MVP; correct the R-M04-B disposition; make the K2 pre-transfer gates mandatory; document R-M03's limitations and keep the evidence qualified; update specifications, dispositions, PROGRESS and the manifest; verify staged contents, secrets and manifest; commit locally; stop. **Not done:** contract or tool-code changes, test or mutation reruns, push, broadcast, deployment, key access.

**Results:** documentation only. Every non-Markdown file in the previous manifest was unchanged before the edits, so the recorded test and mutation results still apply to the committed code. No tests were rerun. Prepared earlier the same day, outside the repository: `QorSentinel-final-security-review.md` in the owner's Downloads (SHA-256 `3d69f30f84bcd5c3a9d90eae1c4bb7dc28410bc9d18ed99fbea1581483863b62`); no reviewer result for it is recorded.

**Found while doing this:** the curated mutation runner uses `forge test --fail-fast`, so its kill summaries are partial; recorded as a limitation.

**Not run:** the exact-value secret scan against the real key files that earlier commit sessions ran (reading key files needs explicit approval, AGENT_GOVERNANCE §4). Pattern and Gitleaks scans only.

**Open:** the K2 gates; INV-20's wording does not yet mention them (invariant text was not authorised to change); no T3; A-06 unproven live; CI never run; QCAI and QoreX not run. **Stopped.**

## Session log — 2026-11-27 (Claude Code, Opus 5.5): external SG-2R review, challenged and dispositioned

**Authorised (owner):** challenge every finding of the [ChatGPT SG-2R review](docs/reviews/2026-11-27-SG2R-ChatGPT-review.md) against the current repository; reproduce before fixing; smallest secure fixes with targeted regressions; reuse valid evidence; update PROGRESS, the manifest and the dispositions. **Not done:** commit, push, deployment, broadcast, key access, dependency install, self-certification. No contract source changed.

**Dispositions** ([full text](docs/reviews/2026-11-27-SG2R-ChatGPT-dispositions.md); reproductions in [SG2R-ChatGPT](docs/evidence/SG2R-ChatGPT/README.md)):

| Finding | Disposition | Fix |
|---|---|---|
| R-M01 | CONFIRMED: `null` or `undefined` answers crashed (CLI exit 1); a NaN, negative or fractional code, or a missing or zero height, gave `rejected-by-chain`; success without a numeric height | `send()` validates the object, code and height: malformed → `outcome-unknown`, exit 3 |
| R-M02 | CONFIRMED with real solc layouts (enum reorder; UDVT `uint128`→`int128` accepted) | the layout gate fails closed on enums and UDVTs (manual review) |
| R-M03 | CONFIRMED (no-summary kill; skipped-test survival, forge and node); timeout point unreachable here, hardened; ENOENT point REFUTED (baseline differential) | stricter verdicts; self-test 65 checks; all custom suites rerun |
| R-M04-A | CONFIRMED on anvil: the gate passed a decoy ProxyAdmin named by a rewritten admin slot | ARM-4 checks the proxy's immutable admin |
| R-M04-B | *Corrected 2026-11-27:* CONFIRMED gap (creation code can preset `nonce`; V1→V2 not enforced), DEFERRED to mandatory K2 gates. First recorded here as refuted, wrongly | specification only |
| R-M04-C | DEFERRED integration gates (already specified); exact revert data CONFIRMED | exact argument-free errors for ARM-8b/9/11 |
| R-L01 | CONFIRMED (claim ambiguity; no bypass) | claims narrowed; limitation pinned by a test |
| R-L02 | CONFIRMED | both fetch wrappers keep a Request's own signal |
| Stale hash, CI warning | CONFIRMED | manifest regenerated; superseded statements marked |

| Check (actual) | Tier | Result |
|---|---|---|
| Custom mutation, all suites rerun under the new verdicts | T1/T2 | self-test 65; controls OK; curated 88/90 (L25, L28); preserved 10/7; H6 13/13; replay 52 survive; signing 32/32; window 62/62; arming 24/24 (A-02 survived first, killed after an isolating test). 0 TIMEOUT/BROKEN/INVALID. No earlier verdict changed |
| `forge test`; build, fmt, lint | T1+T2 | 193/193; clean |
| Layout self-test; gate | T1 | 7 accepted / 24 rejected; demo pairs ok |
| `npm test`; e2e; typecheck, ESLint, Prettier; audit | T1+T2 | 105/105; 2/2; clean; 0 |
| Gitleaks history; 132 changed files | static | clean; only the known `DEPLOYMENT.md:12` false positive |
| Native systematic, fuzz 100k, invariants, coverage, Slither | — | not rerun (no source change); reused |
| Live diana | T3 | not run |

**Evidence reuse:** the native systematic results and the deep SG2R regression are reused (no contract change). The `SG2R-independent` targeted rerun predates these fixes and is corroboration only.

**Unresolved:** no T3 for any changed tooling; A-06 is unproven live; the orchestrator gates listed under Active milestone are not built; CI has never run; QCAI and QoreX are not run; the ADR-19 amendment is *Proposed*. The dispositions are the implementer's and need independent checking. **Stopped at the approval gate.**

## Session log — 2026-11-27 (Claude Code, Opus 5.5): SG-2 remediation, resumed and completed

**Authorised (owner, 2026-11-27):** remediate SG2-M01…M04, L01 and L02 with regression tests; an arming rehearsal spec (constructor check and owner pre-check kept); strict mutation runners, a scratch-path guard and reruns of affected suites; guardian-account and diagnostic-input tests; bounded SDK reads; accurate diagnostics; specs and release claims; full regression; a re-review package. This session: resume the interrupted campaign, reusing valid evidence. **Not done:** commit, push, deployment, broadcast, transaction, key generation, dependency install, subagents, self-certification. No real key directory was opened.

**Code and docs (written in the earlier, paused session; uncommitted):** M01 `tools/src/window/lifecycle.ts`; bounded reads `tools/src/window/native.ts` and `cli/window.ts`; L02 `checkApprovalRecord` in `tools/src/approve.ts`; M02 recursive layout checker and `contracts/test/layout/LayoutProbes.sol`; L01 `MockPqcPrecompile` BY_INPUT mode and `contracts/test/regression/SG2Regression.t.sol`; M04 `tools/src/arming.ts`, `tools/test/arming.test.ts`, `tools/test/e2e/arming.e2e.ts`, `tools/test/reads.test.ts`; M03 kit `docs/evidence/SG2R/mutation/`; docs: ARCHITECTURE §5.3, DEPLOYMENT §3/§3b, TESTING_STRATEGY, PRODUCT_REQUIREMENTS FR-24/28, DECISIONS (ADR-19 amendment *Proposed*), SOURCES E-29…E-31, THREAT_MODEL §8, README, SECURITY. `contracts/src` is unchanged.

**Resumption (this part):** WSL had shut down during the systematic run (`DemoVaultV1.sol`, mutant 11/52). Forge had complete result files for `UpgradeLock.sol` and `PqcPrecompiles.sol`, and those were kept. The contract tests changed after the freeze **only by addition**, so frozen kills stay valid. All 52 frozen survivors were replayed byte-exactly on the final tree with a new `contracts-systematic-replay.mjs`; `run.sh` gained `replay` and a file list for `systematic`. The demo files and every suite whose tests changed were rerun on a fresh copy of the final tree. H6, signing and the 50 non-R window kills (each named by an unchanged `window.test.ts` test) were reused. The reuse argument is put to the reviewer (package §4).

| Check | Tier | Actual result |
|---|---|---|
| Runner self-test; real-forge controls | infra | 53 checks pass; CONTROLS OK (baseline 193) |
| Systematic, 587 | T1 | **514 killed, 53 survived, 20 invalid**, 0 broken or timeout (K1R 509/58/20); K1R #16–20 now killed; no new survivor |
| Curated 90; H6 13; preserved 17 | T1 | 88 (L25, L28 survive; P17 killed); 13/13; 10 killed, 7 survived as at K1R |
| Signing 32; window 58; arming 21 | T1 + T2 | 32/32; 58/58 (R-1…R-8 rerun and killed); 21/21 (A-02/06/10 killed) |
| `forge test`; `--brutalize` | T1 + T2 | 193/193; 193/193 |
| Fuzz 100,000; invariants 1024 × 128, seeds 1, 7, 77 | T1 | 25/25; pass, 393,216 calls, 0 reverts |
| Coverage; gas | T1 | 100% of all six `src` units (K1-I01 exclusion); `executeUpgrade` about 453,165 derived (mock estimate) |
| Layout self-test; gate; build, fmt, lint | T1/static | 7 accepted / 19 rejected; both demo pairs ok; clean |
| `npm test`; e2e (anvil); typecheck, ESLint, Prettier; `npm audit` | T1 + T2 | 99/99; 2/2; clean; 0 vulnerabilities |
| Gitleaks history; changed files; canary | static | 9 commits, no leaks; **2 findings, both public non-secret text** (see below); canary detected |
| Slither | — | not rerun (`src` unchanged) |
| Live diana | T3 | **not run** |

**Findings this session:** none in product code. **Low (CI):** `docs/reviews/2026-11-27-SG2.md:318` (untracked) quotes the reviewer's synthetic recovery-code canary verbatim. It matches the `assigned-recovery-env` rule, so committing the report as is will fail the CI history scan. The other changed-file finding is the known K1-F04 #5 at `docs/DEPLOYMENT.md:12` (line unchanged, commit-pinned). No ignore entry was added and the report was not edited.

**Decisions (Proposed, owner):** (1) approve the ADR-19 amendment (twin-based ARM-9; it does not prove before the transfer that the real lock reaches `pqcVerify`; ARM-11 checks this only after the irreversible step); (2) choose how to handle the canary line (reword, or a commit-pinned `.gitleaksignore` entry); (3) run the Codex re-review (SG-2R) on the package; (4) after that, commit.

**Unresolved:** T3 is not run for M01, the bounded reads or the arming gate; A-06 is unproven live; CI has never run; G0C-15 and G0C-17 are not run; the K1R residuals (F02 local clock, F03 procedural, no automatic hash lookup after `outcome-unknown`, CLI exit delay up to 60 s) are unchanged. All survivor classifications are open to the reviewer.

**Next proposed action:** owner review, then the independent SG-2R review. **Stopped at the approval gate.**

## Session log — 2026-11-27 (Codex): independent SG-2 review

**Authorised:** independent review of `f83b521103cfdeaa8c8bbd460fffa0daab785fb0`, isolated necessary tests and research; write the report and stop. **Not done:** product fixes, private-key access, key generation, dependency installs, subagents, commits, pushes, deployments or real broadcasts. Only [the SG-2 report](docs/reviews/2026-11-27-SG2.md) and this handoff changed in the repository.

**Result:** no Critical/High found in the current contracts under the documented compatibility/platform assumptions. **Four Medium findings:** SG2-M01 failed broadcast responses bypass hash validation (K1-F01 partly open); SG2-M02 layout checker ignores nested types; SG2-M03 contract mutation runners misclassify process failures as kills; SG2-M04 required pre-arming ARM-9 cannot pass the owner pre-check. **Two Low findings:** account-insensitive registry mocks let three wrong-guardian call-site mutants survive; approval-record verification checks signed bytes without validating displayed fields. No fix or risk acceptance was performed.

Actual independent results (full commands, qualifications, scenarios and local log locations are in report §9):

| Check | Tier | Actual result |
|---|---|---|
| `forge test --fuzz-seed 1`; `forge test --brutalize --fuzz-seed 7` | T1 + public T2 fixture integration | **186/186; 186/186**, 0 failed, 0 skipped |
| Fuzz 10,000 runs, seed 77 | T1 | **25 passed**, 0 failed |
| Invariants 256 × 64, seed 77 | T1 | **All four properties passed; 16,384 calls, 0 reverts** |
| Coverage with K1 gas-test exclusion | T1 + public fixtures | All six executable source units **100%** in applicable metrics; separate fixture-runtime comparison skips only under coverage |
| Layout gate/self-test | T1/static | Both demo pairs pass; **3 accepted / 8 rejected**; actual incompatible struct reorder also passes incorrectly (SG2-M02) |
| Typecheck / ESLint | Static | Pass on original archived code |
| Public Node tests / key-free window selection | T1/T2 verification | **17/17** (all 19 public triples reverified) / **33/33** |
| Independent key-free probes | T1/T2 public verification | **6/6**, including deliberate reproductions of reported defects |
| All systematic survivors | T1 | **58/58 survive** full-suite independent runs, seed 1; 0 broken/timeouts; all classifications reviewed |
| Historical survivors, duplicate controls, L25/L28 | T1 | **19 cases**: 9 survive, 10 killed by named tests; **3 additional wrong-account mutants survive** |
| Contract runner failure controls | Infrastructure | All three report kills with no child tests and exit 0 on dummy forge exit 23 |
| Gitleaks history / synthetic public canary | Static | **9 commits, no leaks; 1 canary detected** |
| Public registry hashes for Gitleaks exceptions | **T3 read-only** | Both public hashes recomputed and match all four recorded fields at diana block **10,819,764** |
| `npm audit --omit=dev` | Metadata | **0 vulnerabilities** reported |

**Not run:** private-key-dependent Node tests/signing/local-anvil e2e; full systematic generator, full 87 curated/13 H6/64 tool reruns; 100,000 fuzz / 1024×128×three-seed repeats; fresh Slither; remote CI; QoreX/QCAI; product deployment, mined acceptance or live product gas. Existing temporary-private-key tests were excluded to honor the owner's restriction. Historical results remain attributed to their author, not recast as independent runs. No real key directory was opened.

**Unresolved / release prerequisites:** Medium findings require fixes/re-review or specific owner acceptance under ENGINEERING_STANDARDS §9; ARM-9 needs an approved achievable procedure consistent with INV-20. Arming/preflight scripts and their negative tests, A-06, QCAI, deployment/bytecode checks and live acceptance remain outstanding. The original 58 survivor classes do not reveal a new authorization bypass, but gas/probe mutants are not general behavioral equivalences. Full test coverage does not close the new account-binding test gap.

**Proposed decisions / next action:** owner triages SG2-M01…M04 and authorises a concrete remediation scope; preserve constructor verification and all fail-closed checks. No ADR/invariant status changed. **Stopped at the reporting/approval gate; no next milestone started.**

## Session log — 2026-11-27 (Sonnet 5.5): K1 remediation approval and commit

**Authorised:** approve K1 remediation; verify and commit locally; stop. **Not done:** implementation, push, deployment, transaction. Only status text changed before the commit (this file; review package §1 and its manifest hash). Test results below were not rerun.

**SG-2 still required:** independent review (not by the author) of the F01-F03 fixes, the new tests, the Gitleaks exceptions and every survivor classification; output `docs/reviews/<date>-SG2.md`. Not started.

## Session log — 2026-11-26/27 (Sonnet 5.5): K1 remediation

**Authorised:** approve the K1 findings; fix F01–F03 with regression tests; Gitleaks exceptions for the five verified false positives only; resolve the 11 test gaps and tighten loose assertions; rerun regression and mutation; preserve mutation definitions; update the SG-2 package. **Not done:** independent review, deployment, broadcast, commit, push, dependency install, key generation.

**Result: all authorised items done. Nothing is independently verified.** Evidence: [docs/evidence/K1R](docs/evidence/K1R/README.md); review package: [revision 2](docs/reviews/2026-11-26-K1-review-package.md).

| Item | Done |
|---|---|
| K1-F01 | Broadcast failures report a state and the transaction hash; read failures keep the hash; exit 3 = check the chain |
| K1-F02 | Local clock sets the deadline; a block-time difference over 120 s is refused |
| K1-F03 | `--expect-nonce` mandatory (**breaking CLI change**; DEPLOYMENT §3a, FR-23/24) |
| K1-F04 | `.gitleaksignore`: 3 commit-pinned fingerprints covering the 5 false positives |
| K1-T01/T02/T03 | 10 regression tests; bare `expectRevert()` pinned; loose Node assertions tightened |
| K1-I01 | Not changed (not authorised) |

| Check | Tier | Result |
|---|---|---|
| `forge test`; `--brutalize` | T1 + T2 | 186/186; 186/186 |
| Fuzz 100,000; invariants 1024 × 128, seeds 1, 7, 77 | T1 | 25/25; pass, 393,216 calls, 0 reverts |
| Coverage; layout gate and self-test; build, lint, fmt | T1 | 100% of six `src` units (K1-I01 test excluded); pass; 0 warnings |
| `npm test`; e2e (local anvil); typecheck, ESLint, Prettier | T1 + T2 | 85/85; 1/1; clean |
| Gitleaks history; canary | — | 0 findings; detected |
| Slither | — | not rerun (`src` unchanged) |
| Live diana | T3 | **not run** (one read-only hash lookup, E-28) |
| Systematic mutation | T1 | 509 killed, 58 survived, 20 invalid (K1: 70 survived) |
| Curated 87; H6 13 | T1 | 85 killed (L25, L28 survive); 13/13 |
| M10, M14, U01a, U11 | T1 | survive alone and together; pairs with duplicates killed |
| Tool mutants: signing 24; window 40 | T1 + T2 | 24/24; 40/40 killed; 0 timeout, 0 broken |

**Found and fixed in the harness:** the tool-mutation runner counted timeouts and load errors as kills. Now only a named failing test is a kill. The milestone I and J tool-mutation counts used the weaker rule.

**Open, for the owner or reviewer:**
- All survivor classifications (33 equivalent, 15 gas heuristic, 5 redundant, 5 probe-key; L25, L28; the four preserved) await independent Codex review.
- Residuals: F02 trusts the local clock; F03 is procedural; no automatic hash lookup after `outcome-unknown`; SDK window read has no timeout; the CLI can take up to 60 s to exit after a failed broadcast (upstream timer; one test takes about 2 minutes); review package §8.
- The changed broadcast code has never run against diana. CI has never run. No `UpgradeLock` is deployed.
- Blockers: independent review (SG-2) gates K2; G0C-15 and G0C-17 still not run.

**Changed files (uncommitted):** `tools/src/{approve.ts, cli/approve.ts, cli/window.ts, window/lifecycle.ts}`; `tools/test/{approve,keyfile,window}.test.ts`, `helpers.ts`, `e2e/approve.e2e.ts`; `contracts/test/regression/` (new) and four existing contract test files; `.gitleaksignore` (new); `docs/{DEPLOYMENT, PRODUCT_REQUIREMENTS, SOURCES, INDEX}.md`; `docs/evidence/K1R/` (new); the review package; `PROGRESS.md`; plus the uncommitted K1 files.

## Session log — 2026-11-26 (Sonnet 5.5): J commit, K1 integrated verification

**Authorised:** approve J, verify and commit; K1 only (integrated verification before independent review; tool installation if needed). **Not done:** product fixes, K2, deployment, funded or any transaction, push.

**Commit `97792f5`** (J, 26 files): 0 forbidden paths, 0 CRLF, no lockfile or pin staged, no dependency version changed; staged-blob scan against the real secret values **0 hits** (the scan reads both Phase 0C key files in memory, as in earlier commits).

**Result: no contract defect found. The K1 mutation gate is not clean: 11 test gaps are open, and three tooling issues (Medium) are open.** Details: [docs/evidence/K1](docs/evidence/K1/README.md); hand-over for the independent reviewer: [K1 review package](docs/reviews/2026-11-26-K1-review-package.md).

| Check (isolated clone of `97792f5`) | Result |
|---|---|
| `forge test`; with `--brutalize` | 176/176 (T1 162, T2 14); 176/176 |
| Fuzz 100,000 runs; invariants 1024 × 128, 3 seeds | 25/25; pass, 393,216 calls, 0 reverts |
| `npm test`; e2e; typecheck, lint, format, layout gate | 71/71; 1/1; clean |
| Coverage | 100% of all six `src` units, excluding `test_Gas_UpgradeMessage` (fails under coverage only) |
| Gas | `executeUpgrade` ≈ 453k total (estimate; ceiling 600k) |
| Systematic mutation | 497 killed, **70 survived**, 20 invalid (87.7%): 34 equivalent, 15 gas heuristic, 5 redundant early check, 5 diagnostic probe, **11 test gaps** |
| Curated integrated set | 84/87 killed; survivors L25, L28 (equivalent class), L39 (gap) |
| M10, M14, U01a, U11 | Survive alone and together; every pair with its duplicate is killed; authorisation identical in a 192-case differential. **Correction to earlier logs:** U01a and U11 are not strictly equivalent (revert reason differs) |
| H6-12, H6-13 at 256 × 64 | killed (seeds 7, 77): deep repeat complete |
| Slither 0.11.6 | 82 results, none suppressed; no genuine defect |
| Gitleaks 8.30.1 | canary detected; 5 false positives in history, none a real secret; **the CI `secrets` job would fail** |

**Open findings (reproduced, not fixed; scale: ENGINEERING_STANDARDS §9):**
- **K1-F01 Medium:** a read failure after a successful broadcast prints a bare error with no hash and no "sent" notice.
- **K1-F02 Medium:** `approve` takes "now" from the RPC; a lying RPC yields a deadline years ahead despite the 7-day cap.
- **K1-F03 Medium:** `approve` takes the nonce from the RPC with no independent expectation (future-nonce signature).
- **K1-F04 Low:** Gitleaks false positives will fail CI.
- **K1-T01/T03 Low:** test gaps, with proposed tests that were verified to kill them. **K1-T02 Info:** six bare `expectRevert()`.
- K1-I01 Info: coverage-only gas ceiling failure.

**Severity policy:** a Medium is to be fixed or accepted by the owner before release.

**Limitations:** the curated mutant set is a reconstruction (original lists not committed); the 59 survivors not classed as gaps are the implementer's classification, not independently reviewed; checksums come from the same release pages as the binaries; Slither skips test files by default; no independent review yet; CI has never run; no live T3 in K1.

**Tooling installed (outside the repository, `~/tools/k1`, downloads in `~/dl`):** Gitleaks 8.30.1, uv 0.13.7, Slither 0.11.6. No project dependency changed.

**Changed files (uncommitted):** `docs/evidence/K1/` (new), `docs/reviews/2026-11-26-K1-review-package.md` (new), `docs/SOURCES.md` (E-27), `docs/INDEX.md`, `PROGRESS.md`.

**Proposed next (owner decisions):** (1) approve fixes for K1-F01…F03 with regression tests; (2) approve adding the 11 gap tests and pinning the six selectors; (3) decide on a `.gitleaksignore` for the five false positives; (4) run the independent Codex review (SG-2) on the package, ideally after (1) and (2) so it reviews the final code.

## Session log — 2026-11-26 (Sonnet 5.5): J conditions, endpoint tests and live window check

**Authorised:** regression tests for broadcast-endpoint network validation; one limited diana check with the Phase 0C scratch deployer: open scoped to Probe0C (300 blocks, 1 slot), verify, close, verify; at most two broadcasts and 0.5 test QOR; no retries, guardian key, contract calls or deployments. **Not done:** commit, push, K.

**Change:** the endpoint check is now `assertEndpoint` in the lifecycle (required `Wire.endpointNetwork`), run before signing for open and close; the CLI also runs it **before** the confirmation prompt and before the key file is opened; an unreadable answer fails closed. This closes the two gaps listed in the J log below (untested endpoint check; the broadcast path had never run live).

**Tests:** 3 new (wrong, empty, look-alike and unreadable endpoint for open and close; check-before-sign order; CLI with a wrong-network `--rpc` refuses with no confirmation, no key access and no broadcast request, with a correct-network control). 5 endpoint mutants (each check removed or weakened): **5/5 killed**.

**Live check (T3, actual):** preflight (read-only) all passed: three endpoints diana/9800, account 19534 sequence 8 = pending nonce, balance 94.393125 QOR, no window, probe has code, dry-run message as authorised.

| | Open | Close |
|---|---|---|
| Tx | `283C5970EC042ED761BB4DE5C5CB605DEAAA75876945C8B0926A493082494F12` | `AA3B4EAECD0305B0C328813F1FEA51DF659E188B352F3484D5C6C24CC7844B33` |
| Height / time (UTC) | 10,799,015 / 16:43:18 | 10,799,061 / 16:44:24 |
| Code, gas used / wanted | 0, 189,062 / 800,000 | 0, 170,160 / 800,000 |
| Fee | 100,000 uqor | 100,000 uqor |
| Signer sequence | 8 | 9 |

Read-back after open: live, expiry 10,799,315 (opened + 300), `max_txs` 1, `used_txs` 0, `max_value` 5,356 uqor, not native-only, `allowed_targets` = the probe only; both transactions carry the PQC hybrid-signature extension. After close: `found:false`, sequence 10 = pending nonce, balance 94.193125 QOR. **Total fees 0.2 QOR; 2 broadcasts; no retry.** Window open about 66 s. Evidence: [live-window-check.json](docs/evidence/J/live-window-check.json) (SOURCES E-26).

**Regression (final code):** `npm test` 71/71; `test:e2e` 1/1; `forge test` 176/176; typecheck, eslint, prettier, forge fmt/build/lint, layout self-test clean; `contracts/src`, lockfiles and pins unchanged. Deep fuzz **not rerun** this session (no Solidity change).

**Secret handling:** only the deployer key file was used (by the CLI, for the two broadcasts). The **guardian key file was not opened** this session. Evidence scanned against the deployer's secret strings: 0 hits.

**Findings:** no defect found in this session. Info: after a window is closed the REST read returns `max_value` as an empty string (parsed as 0 by the SDK).

**Still open:** LV-08 proper and an admitted EVM transaction under a tool-opened window (L, needs a send script, FR-25); replacing a live window and the unscoped deployment window are untested live; the preserved K/L gates listed below are unchanged.

## Session log — 2026-11-26 (Sonnet 5.5): I commit, milestone J

**Authorised:** approve I; verify staged contents, secrets and pins; commit; mandatory `--expect-codehash`; local-node integration checks in CI (live checks manual); milestone J only; mocks, dry runs and read-only checks. **Not done:** any broadcast or transaction, K, push, deployment.

**Commit `1177481`** (I, 25 files): 0 forbidden paths, 0 CRLF, no lockfile or pin staged, no dependency version changed; staged-blob scan **0 hits**.

**Carried-over changes:**
- `approve` (library and CLI) now **requires** the expected implementation code hash; the CLI refuses before any network access when it is missing (D-13, FR-23, DEPLOYMENT §3a).
- CI job `local-integration` (anvil: CLI to contract). The test is deterministic (fixed public test key for the local node only, fixed genesis time, free port) and passed on repeated runs. **Not run in CI** (no remote). The CI security jobs are unchanged.

**Milestone J delivered (uncommitted):** `tools/src/window/{policy,state,rejection,native,lifecycle,account}.ts`, `src/cli/window.ts` (`npm run window`), `test/window.test.ts`; `keyfile.ts` now shares its safe reader. No dependency change.
- Dry run by default; `--broadcast` + key file + `BROADCAST` confirmation sends at most one Native-lane transaction (sign-bytes form pinned so the SDK cannot resend); `--rpc` and REST must both be diana; the guardian key file is refused.
- Never unscoped by omission; targets must have code and not be zero, precompile or sender; caps 1800 blocks, 20 txs, 5 QOR (unscoped deployment: 300 blocks, 8 txs).
- Budget = sum of ceil((value + gas × fee cap) / 1e12), checked against the amounts consumed live in Phase 0C.
- Nonce: the sequence must equal the pending EVM nonce before sending and advance by exactly one; unknown outcomes are never resent; the read-back must equal the request.
- Own rejection classifier (the SDK labels scope refusals `exhausted`); a revert reason imitating the chain is not classified as a window refusal.

**Results (actual):**

| Tier | Check | Result |
|---|---|---|
| T1/T2 | `npm test` (31 of them window tests; 0 skipped) | **68/68** |
| T2 | Real SDK hybrid signing of the open message, offline (bytes captured, not sent) | pass |
| T2 | `npm run test:e2e` on the final key-file code | 1/1 |
| T1+T2 | `forge test`; deep fuzz 10,000 runs | 176/176; 25/25 |
| — | fmt, build, lint, typecheck, eslint, prettier, layout gate + self-test, CI YAML parses | clean |
| — | Mutation sanity, 24 window mutants | **24/24 killed** |
| T3 read-only | LV-08 **dry run** on Probe0C, block 10,796,932: no window, sequence 8, budget 1 tx / 5,356 uqor, `check` exit 2 | pass ([evidence](docs/evidence/J/README.md)) |

**Findings (no Critical or High; no contract change):**
1. **SDK footguns, handled:** an empty target list opens an unscoped window; the classifier mislabels scope refusals (X-15); sign-bytes `"auto"` may resend (E-24).
2. **Two defects in my first draft, fixed before review:** a node-level (CheckTx) refusal was reported as "outcome unknown"; the chain id of the broadcast endpoint was not checked.
3. **Info:** the chain's wording for an expired or budget-exhausted window has never been observed; those are reported as `window-refused` and explained by reading the window state.

**Not done / not claimed:** `window open`/`close` have **never broadcast** against diana (mocks and offline signing only); the `--broadcast` command path has no end-to-end test (anvil has no Native lane) and the broadcast-endpoint chain-id check is untested; LV-08 proper (a live off-target refusal) is milestone L and needs a send script (FR-25).

**Awaiting owner approval (optional live check; testnet; Phase 0C scratch deployer; about 0.2 QOR in fees):** open a window scoped to Probe0C only (`--blocks 300 --max-fee-gwei 255 --tx 21000:1`), read it back, close it. Two Native-lane transactions; no EVM transaction.

**Preserved for K / L:** equivalent mutants M10, M14, U01a, U11; the incomplete H6 deep mutation repeat (H6-12, H6-13); mutation tables H2 (30), H3 (20), H4 (34), H5 (20), H6 (13), I (16), J (24); **the mandatory final integrated mutation pass**; Codex SG-2 review; QCAI stages 1 and 2; gitleaks (not run); CI (no remote); A-06; live gas; deployment gates D0–D8 and LV-01…LV-10.

**Blockers:** none for J.

## Session log — 2026-11-26 (Sonnet 5.5): H6 commit, milestone I

**Authorised:** approve H6; verify staged contents, secrets and pins; commit; milestone I only; read-only live precompile verification. **Not done:** J, push, deployment, funded or any transaction.

**Commit `b929887`** (H6, 8 files): 0 forbidden paths, 0 CRLF, no dependency file staged, submodules at the pins; staged-blob scan 8 blobs, **0 hits**.

**Delivered (uncommitted):**
- `tools/src/keyfile.ts` (key file outside the repo, 0600, diana only; fixed error messages; classical key never read; secret bytes zeroed), `chain.ts` (read-only RPC), `fingerprint.ts` + `cli/fingerprint.ts` (FR-29), `approve.ts` + `cli/approve.ts` (FR-23).
- `approve` refuses unless chain 9800, the lock is bound to the named proxy, the locally built message equals `lock.approvalMessage()` byte for byte, lifetime ≤ 7 days, and the key matches the guardian address and pin; it shows the text, needs `APPROVE` or `--yes`, loads the key only afterwards, signs hedged, self-verifies, prints public data only.
- FX-2: `tools/fixtures/gen.ts` → `contracts/test/vectors/sigs/upgrade-v1.json` (19 triples: 5 valid, 14 invalid).
- `contracts/test/mocks/FixturePqcVerifier.sol`, `contracts/test/t2/GenuineSignatures.t.sol` (14), `tools/test/{approve,keyfile,fixtures}.test.ts`, `test/e2e/approve.e2e.ts`, `scripts/live-verify-fixtures.ts`; npm scripts added (**no dependency change**).
- [docs/evidence/I](docs/evidence/I/README.md); SOURCES E-21…E-23.

**Results by tier (actual):**

| Tier | Check | Result |
|---|---|---|
| T1 | Foundry mocked-crypto suites | 162/162 |
| T2 | Foundry genuine-signature suite (TC-P04, N02, N10, G02, N03, N05, deadline, replay, domain separation, key tamper, exact message agreement) | 14/14 |
| T2 | TC-E03 (Node builder = contract builder, 200 random sets; counted in the 162 above, in `ApprovalMessage.t.sol`) | pass |
| T1+T2 | `forge test` total | **176 passed, 0 failed** |
| T1 | Deep fuzz 10,000 runs (25 properties); invariants 256 × 64 (16,384 calls, 0 reverts) | pass |
| T2 | `npm test` (36, incl. TL-01…04, TC-G05 offline half; 0 skipped) | **36/36** |
| T2 | `npm run test:e2e` (local anvil: CLI → SDK verify → contract accepts; replay and tamper rejected) | 1/1 |
| T3 | Real `pqcVerify` on all 19 triples, block 10,792,752; SDK argument order rejected | **19/19 agree** |
| T3 | TC-G05: key-file fingerprint = registry (`0x221d7e8f…1b8ce5`); wrong fingerprint aborts | pass |
| — | build, lint, fmt, typecheck, eslint, prettier, layout gate + self-test | clean |
| — | `npm ci` from the unchanged lockfile (ext4 copy); `npm audit` and `--omit=dev` | 187 packages; 0 vulnerabilities (the first `--omit=dev` call failed at the audit endpoint; retry clean) |
| — | Coverage (excluding `test_Gas_UpgradeMessage`) | 100% lines/statements/branches/functions on all `src`; 174 pass, 1 skipped (runtime-match test, skipped under coverage by design) |
| — | Mutation sanity on the CLI/tool checks, 16 mutants | 16/16 killed (final code) |

**Findings (no contract defect; no Critical or High):**
1. **Secret-quoting risk in new tooling (Medium if shipped; fixed before commit).** `parseFingerprint` passed `JSON.parse` errors through, and V8 quotes input: pointing `--verify` at a damaged key file could print recovery-code fragments. Now a fixed message; the file is parsed before any network access.
2. **Test gap (fixed).** The key-loader tests could not detect a leaked parser message (mutant I-10 survived: short quoted fragments). They now require exact fixed messages.
3. **Info.** `pqcSign` is deterministic by default (E-23); the CLI uses hedged signing. Both are accepted live.

**Secret handling:** test keys were generated in memory (fixtures) or in private temp directories deleted after each test (0 left). The Phase 0C guardian key file was read once by `fingerprint` (public output only; no signature made with it). Scan of all 24 new or changed files against the 10 real secret strings: **0 hits**.

**Limitations / unresolved:**
- The recovery code is a JavaScript string and cannot be zeroed; sign on a trusted machine. Key-file permissions are not checked on Windows (run in WSL).
- The CLI takes nonce and implementation code hash from the RPC and shows them; `--expect-codehash` is optional. *Proposed:* require it in the demo and deployment runbooks.
- `test:e2e` and `live:verify` are not in CI (adding a job needs approval). Gitleaks was **not run** (not installed); its default rules may flag `publicKeyKeccak256` values.
- TC-G05's "wrong fingerprint aborts the deploy script" is implemented as `assertRegistryMatches`; the deploy script that calls it is milestone L.
- No lock is deployed on diana: on-chain acceptance of a signature by `UpgradeLock` is L. The Phase 0C guardian account is not recommended for the product (R-33).
- G0C-17 (QoreX-produced signature) and G0C-15 remain open; A-06 unverified.

**Preserved for K:** equivalent mutants H2 M10, M14 and H4 U01a, U11 (`contracts/src` unchanged); the **incomplete** H6 deep mutation repeat (mutants H6-12 and H6-13 not run at 256 × 64); mutation tables H2 (30), H3 (20), H4 (34), H5 (20), H6 (13), I tooling (16). **The final integrated mutation pass over `UpgradeLock`, libraries and demos with the full suite remains mandatory before release.**

**Blockers:** none. **Not run:** CI (no remote), Codex review (SG-2), Slither, gitleaks.

## Session log — 2026-11-26 (Sonnet 5.5): H5 commit, H6 fuzz and invariants

**Authorised:** approve H5; verify staged contents, secrets and pins; commit; H6 only. Preserve the four surviving mutants and the final integrated mutation gate for K. **Not done:** milestone I, push, deployment, funded transactions.

**Commit `bfd9adb`** (H5, 12 files): 0 forbidden paths, 0 CRLF, `package.json`/lockfiles/`.gitmodules`/`foundry.lock` not in the commit, submodules at `f3dae6e6…` and `5fd1781b…`; staged-blob scan 12 blobs against 6 secret strings and 5 patterns, **0 hits**. Trailer `Co-Authored-By: Claude Sonnet 5.5`.

**H6 delivered (uncommitted, tests only; `contracts/src` unchanged, `git diff` empty):**
- `test/helpers/LockFixture.sol`: shared fixture (real lock, proxy, demo vaults; oracle precompile mocks).
- `test/fuzz/UpgradeLockFuzz.t.sol` (17: 13 fuzz + 4 exhaustive): FZ-01 (succeeds iff the exact approved tuple and current nonce), FZ-02 (every one of the 461 message bytes bound, two flips each; truncation/extension; key mutation), FZ-03 (arbitrary, junk, oversized and faulty precompile returns).
- `test/invariant/LockHandler.sol` + `UpgradeLockInvariants.t.sol`: IV-01…IV-03 plus IV-04 (vault state and funds); guardian-approved upgrades, rollback, init-revert and re-entrancy; adversaries (former admin, direct proxy calls, forged, replay, mutated, future nonce, expired, 17 precompile/key faults including a rotated key whose holder really signs, value sends); user deposits and withdrawals. A scripted sequence and four seeded 400-action campaigns prove non-vacuity.

**Results (T1, actual):**

| Check | Result |
|---|---|
| `forge build`, `forge lint`, `forge fmt --check` | exit 0; 0 warnings |
| `forge test` | **162 passed, 0 failed** (139 earlier + 23 new) |
| Deep fuzz, 10,000 runs, all `testFuzz_` | 25 passed, 0 failed |
| Invariants, default 64 × 32 | 4 invariants pass; 2,048 calls, 0 reverts, 0 discards |
| Invariants, 256 × 64, seeds 11, 22, 33 | pass; 16,384 calls each, 0 reverts |
| Storage-layout gate and self-test | ok (V1→V2, V1→Malicious); 3 accepted, 8 rejected |
| `npm test` / typecheck / lint / format | 12/12, ok, ok, ok |
| Coverage, all suites except `test_Gas_UpgradeMessage` | **100% lines, statements, branches, functions** for all six `src` contracts/libraries with code |
| Coverage run including that test | 1 failure: 94,344 > 80,000 ceiling **under coverage instrumentation only** (optimizer off); passes in `forge test` |
| H6 mutation sanity pass, 13 mutants (scratch copy) | **13/13 killed**; the random invariants alone kill 13/13 at 64 × 32; the repeat at 256 × 64 hit a time limit after 11 (11/11 killed), mutants 12–13 not run at that depth |

**Handler statistics (final code; exact and deterministic; 400 actions per campaign; seeds 1 / 2 / 3 / 4):** approved upgrades executed 15 / 18 / 17 / 13; rollbacks 4 / 4 / 4 / 4; init-revert rolled back 14 / 10 / 12 / 6; re-entrancy blocked 7 / 6 / 3 / 8; upgrade after rollback 8 / 10 / 5 / 6; deposits refused 3 / 22 / 11 / 10; unexpired replays 10 / 13 / 10 / 6; fault types hit 17 / 17 / 13 / 17 of 17. `initializeV2` applies exactly once per campaign by design (`reinitializer(2)`). Print the full table with `forge test --match-contract UpgradeLockHandlerActivityTest -vv`.

**Findings (no product defect; no Critical, High or Medium product finding):**
1. **Test-integrity (found and fixed).** Foundry 1.10 snapshot fuzzing makes invariant runs resume from earlier states (SOURCES X-19). The first non-vacuity design summed ghost counters across runs through environment variables: it double counted, was probabilistic, and failed once at its threshold (which counter was not captured). Replaced by deterministic seeded campaigns.
2. **Test gap (found by mutation, fixed).** With the key-pin check removed, the stateful suite still passed because its adversary never held a rival key. Added the "rotated key whose holder signs" attack; the mutant is now killed.
3. **Handler vacuity (found by the new thresholds, fixed).** Large time steps left a campaign with no unexpired replay, and random fault selection under-covered. Smaller steps, newest-approval replay half the time, cycled fault types.
4. **Test defects (fixed):** a wrong FZ-01 nonce property and an out-of-gas exhaustive loop.
5. **Info.** The H6 suites alone cover only part of `UpgradeLock` (60% lines); constructor, views and `status()` rely on the unit suites. Everything here is T1: the oracle mock is not ML-DSA verification.
6. **Info.** The coverage-only gas-ceiling failure should be excluded or made profile-aware before any coverage step is added to CI (CI does not run coverage today; not changed).

**Preserved for K:** equivalent mutants H2 M10, M14 and H4 U01a, U11 (sources unchanged); mutation tables H2 (30), H3 (20), H4 (34), H5 (20), H6 (13). **The final integrated mutation pass over `UpgradeLock` + libraries + demos with the full suite remains mandatory before release;** the H6 pass is a sanity check of the new tests, not that gate.

**Blockers:** none. **Not run:** CI (no remote), Codex review (SG-2 pending), Slither, live tests (T3), genuine signatures (T2).

**Deferred tests:** FZ-01…03 and IV-01…03 are done; the rest of the H5 tracker below is unchanged.

**Changed files (uncommitted):** `contracts/test/helpers/LockFixture.sol`, `contracts/test/fuzz/UpgradeLockFuzz.t.sol`, `contracts/test/invariant/{LockHandler.sol,UpgradeLockInvariants.t.sol}`, `docs/SOURCES.md` (X-19), `docs/TESTING_STRATEGY.md` (IV-04, IV-NV), `.agents/skills/contract-testing/SKILL.md` (pitfall; frontmatter unchanged), `PROGRESS.md`.

## Session log — 2026-11-26 (Sonnet 5.5): H4 commit, H5 demo contracts

**Authorised:** approve H4; verify staged contents, secrets and pins; commit; H5 only. Preserve the four surviving mutants; final integrated mutation testing is required before release; do not weaken the constructor verification to resolve A-06. **Not done:** H6, push, deployment.

**Commit `cf2be0b`** (H4, 9 files): `package-lock.json`, `foundry.lock`, `.gitmodules` unchanged, submodule pins intact, `package.json` untouched; 0 forbidden paths, 0 CRLF, staged-blob scan 9 blobs **0 hits**. Trailer `Co-Authored-By: Claude Sonnet 5.5`.

**H5 delivered (uncommitted):**
- `contracts/src/demo/DemoVaultV1.sol`: native-token vault; owner, `totalDeposits`, `balanceOf` at slots 0–2; initialiser run once by the proxy constructor; `_disableInitializers()` in the constructor; CEI withdrawals; `version() == "1"`.
- `DemoVaultV2.sol`: appends `depositCap` at slot 3; `initializeV2` is **`onlyProxyAdmin` + `reinitializer(2)`**; `deposit` fails closed with `NotInitializedV2` until the version is 2.
- `MaliciousV2.sol`: attack payload (`drain(to)` for anyone), `version()` impersonates "2", **no upgrade path of its own**.
- `contracts/script/check-storage-layout.mjs` and its self-test `test-storage-layout-check.mjs` (plain Node, no dependencies).
- CI: new job **`contracts-layout`** (self-test, then the layout diff of the demo pairs).
- Tests: `test/unit/DemoVaults.t.sol` (18), `test/integration/UpgradeLockVault.t.sol` (10), `test/helpers/ImplementationChecks.sol` (static opcode and selector scan, dynamic state-diff slot-write recorder).

**Results (actual):**

| Check | Result |
|---|---|
| `forge build`, `forge lint`, `forge fmt --check` | exit 0; 0 warnings (2 documented lint suppressions in `MaliciousV2`, an intentional vulnerability) |
| `forge test` | **139 passed, 0 failed** (18 + 10 new; scaffold 11, ApprovalMessage 14, PqcPrecompiles 43, UpgradeLock 43, all preserved incl. `test_Regression_QSF05_*`) |
| `npm test`, typecheck, lint | 12/12, ok, ok |
| Deep fuzz, 10,000 runs, all 12 fuzz tests | pass |
| Coverage | **100% lines, statements, branches, functions** for `DemoVaultV1`, `DemoVaultV2`, `MaliciousV2`, `UpgradeLock`, `ApprovalMessage`, `PqcPrecompiles` |
| Storage-layout gate (local) | `V1 → V2` ok (5 → 6 variables: `depositCap` appended at slot 3), `V1 → MaliciousV2` ok (5 → 5). Checker self-test: 3 accepted, **8 rejected** (moved, removed, retyped, inserted, offset, dropped or moved Initializable namespace). **Real-compile mutants** of V1 (insert first, reorder, retype, remove): all 4 rejected |
| Mutation pass on the demo contracts | **20 valid mutants, all killed** (initialiser protection, owner check, balance and CEI, unchecked transfer, V2 guard, version, cap checks, layout, drain). Three initial survivors or invalids led to improvements: D06 and D18 were invalid mutants (unused variable; a harmless append) and were redone as D06b and D18b; D11 (`reinitializer(3)` instead of 2) survived and exposed a missing assertion, now added (the proxy records exactly version 2 after the upgrade) |
| Protected sources | `UpgradeLock.sol`, `PqcPrecompiles.sol`, `ApprovalMessage.sol` and the interfaces are **unchanged since the H4 commit** (`git diff` empty); the constructor still calls `requireGuardianKey`; A-06 was **not** worked around |

**Compatibility verification (CI-1…CI-7) for the demo implementations:**

| Condition | Evidence |
|---|---|
| CI-1 no UUPS surface | static selector scan (`4f1ef286`, `52d1902d`, `3659cfe6` absent in V1/V2/Malicious); the selectors revert through the proxy and on the implementation |
| CI-2 no ERC-1967 slot writes | state-diff recording across every state-changing demo function (deposit, withdraw, failed init attempts, `initializeV2`, `drain`): **0 protected-slot writes**, with positive control: the recorder does flag a `SlotWriter` fixture |
| CI-3 no delegatecall; CI-4 no SELFDESTRUCT; no CREATE/CALLCODE | opcode scan of all three runtimes, with positive controls on crafted bytecode (PUSH data skipped) |
| CI-5 initialisers | TC-I02/I03 (direct and repeated `initialize`; implementations locked, namespaced version = max uint64), TC-I05…I10 (below) |
| CI-6 layout | layout gate above plus a behavioural bit-for-bit check of slots 0, 1 and balance slots across V1 → V2 and V1 → Malicious |
| CI-7 no other path | all external functions inventoried and exercised; the only function that can move funds without the owner is `MaliciousV2.drain`, by design and never approvable |

**TC-I05…I10 and X01 (real contracts behind the real lock):** I05 no caller can initialise V2 before the upgrade; I06 after an approved upgrade with calldata, none of 7 roles (attacker, deployer, guardian, relayer, user, lock, ProxyAdmin) can call it again, and the cap stays the approved value; **I07 empty calldata → fails closed (`NotInitializedV2`), withdrawals stay open, and a further approval for the same implementation with the calldata repairs it (nonce 2)**; I08 implementations reject direct initialisation; I09 front-run before and after in the same block; I10 a second initialisation through an approval reverts with nothing consumed. **TC-X01 (`test_Documented_SlotGuaranteeNeedsCompatibleImpl`):** a test-only `BackdoorV2` that the guardian "approves" is installable and then a stranger swaps the implementation without the lock; `nonce` and ProxyAdmin ownership stay intact (path guarantee holds, slot guarantee does not), and both the static scan and the dynamic recorder flag it. Also: end-to-end legitimate upgrade preserving state (bit-for-bit slots, balances, 5 ether), the attack set LV-03…LV-07 with the real payload, and a contrast test showing an unarmed proxy loses all funds to the classical admin plus `MaliciousV2`.

**Findings:**
1. **Doc correction (Info).** ADR-18 and the V2 comment said the admin cannot repair an uninitialised V2. The precise statement, now tested and recorded: only a further approved upgrade to the same implementation carrying the calldata repairs it.
2. **Platform fact (Info).** OZ 5.6.1 proxies revert with `ERC1967ProxyUninitialized` when constructed with **empty** init data. DEPLOYMENT D3 already deploys with init data; every deployment script must always pass it.
3. **Static scan limits (Info).** `ERC1967Utils.upgradeToAndCall` is an internal library function, so a backdoor built on it carries no UUPS selector; the DELEGATECALL opcode is what flags it. Future preflight (FR-26) must scan opcodes as well as selectors, plus the dynamic recorder where possible.
4. **No new product defect.** No change to `UpgradeLock` or its libraries was needed.

**Preserved for K:** four equivalent mutants (H2 M10, M14; H4 U01a, U11) with their unchanged sources; mutation tables H2 (30), H3 (20), H4 (34), H5 (20). **Gate recorded: a final integrated mutation pass over UpgradeLock + libraries + demos, using the full suite including the integration tests, must run before release (milestone K/R); the H4 table was produced before the integration tests existed.**

**Deferred-test tracker (updated):**

| Test | What | Due |
|---|---|---|
| FZ-01/02/03 (full), IV-01…IV-03 | lock-level stateful fuzz and invariants | H6 |
| TC-P04, N02, N10 (T2); TC-G05; TC-E03 vs real signatures | genuine ML-DSA-87 fixtures and fingerprint tool | I |
| TC-D01…D05 | arming checks (script and local mutation set) | J/L |
| A-06 (constructor precompile call in a mined deployment, not weakened); live `status()`; live canonical `true`; live gas | live | L |
| LV-02b, LV-10 and the live LV set | live evidence with the real demos | L |
| Layout gate in the real CI | runs only once a remote exists | after D-07 |
| PF-01…PF-06 preflight (selectors, opcodes, dynamic recorder, installed-implementation scan) | FR-26 | after H/I, before L (ARM-5b) |
| E2E-*, FE-* | console | M/O |
| Independent review SG-2; final integrated mutation pass; M10/M14/U01a/U11 | review | K/R |

**Blockers:** none. **Not run:** CI (no remote), Codex review, Slither, live tests.

**Changed files (uncommitted):**
- `contracts/src/demo/{DemoVaultV1,DemoVaultV2,MaliciousV2}.sol`
- `contracts/script/{check-storage-layout,test-storage-layout-check}.mjs`
- `contracts/test/unit/DemoVaults.t.sol`, `contracts/test/integration/UpgradeLockVault.t.sol`, `contracts/test/helpers/ImplementationChecks.sol`
- `.github/workflows/ci.yml` (`contracts-layout` job)
- `docs/DECISIONS.md` (ADR-18), `docs/TESTING_STRATEGY.md` (TC-I07), `PROGRESS.md`

## Session log — 2026-11-26 (Opus 5.5): H3 commit, H4 UpgradeLock

**Authorised:** approve H3; verify staged contents, pins and secrets; commit; H4 only. **Not done:** H5, extra commits, push, deployment.

**Commit `7f1ea4b`** (H3, 14 files). Pre-commit checks:
- `package-lock.json`, `foundry.lock` and `.gitmodules` unchanged; the `package.json` diff touches scripts only; submodules at the pins.
- 0 forbidden paths, 0 CRLF; staged-blob scan 14 blobs, **0 hits**.

**H4 delivered (uncommitted):**
- `contracts/src/UpgradeLock.sol`, 133 nSLOC (NFR-04 ≤ 200).
  - Immutable `guardian`, `guardianKeyHash`, `proxy`, `proxyAdmin`, `expectedChainId`; storage `nonce`.
  - OZ classic `ReentrancyGuard` (storage-based, no TSTORE dependence).
  - Constructor: zero/hash/chain/same-address/code checks, plus the **on-chain INV-19 a/e check** (`requireGuardianKey` and pin match; depends on A-06; fallback documented in ARCHITECTURE §5).
  - `executeUpgrade` follows the ARCHITECTURE §5 order (chain → deadline → code/codehash/calldata hash → signature length → ProxyAdmin-owner pre-check → key + flags + pin → canonical message → strict verify → nonce++ and event → `upgradeAndCall`, value 0).
  - `approvalData` / `approvalMessage` views.
  - `status()` never reverts; it uses the shared decoders, and `precompileLive` requires a canonical `false` for a zero-signature probe.
- Test-only mocks:
  - `LockTestImplementations.sol`: V1, V2 with `onlyProxyAdmin` reinit, malicious, reverting-init, reentrant-init, relayer contract.
  - `MockPqcPrecompile` gains an **ORACLE** mode: canonical `true` only for the exact (pk, sig, msg) inputs that were "signed".
- `contracts/test/unit/UpgradeLock.t.sol`: 43 tests.

**Results (actual):**

| Check | Result |
|---|---|
| `forge build --sizes`, `forge lint`, `forge fmt --check` | exit 0; **0 lint warnings** (2 justified suppressions in src: deadline uses `block.timestamp` by design, ADR-06; `bytes32` cast after a length check) |
| `forge test` | **111 passed, 0 failed** (43 UpgradeLock + 14 ApprovalMessage + 43 PqcPrecompiles + 11 scaffold; every earlier regression test preserved) |
| `npm test` | 12/12 |
| Deep fuzz, 10,000 runs | signature bit-flip always rejected; any differing calldata or deadline always rejected; state unchanged |
| Coverage | **100% lines, statements, branches and functions** for `UpgradeLock.sol` (58/58, 85/85, 19/19, 7/7), `PqcPrecompiles.sol` and `ApprovalMessage.sol` |
| Mutation pass on `UpgradeLock.sol` | **34 valid mutants: 32 killed, 2 equivalent survivors**: U01a (exec-path chain check, repeated in `_approvalFields`) and U11 (lock-level signature-length check, repeated in `requireValidSignature`). Both are defence in depth; added to the K list next to H2's M10/M14 |
| ABI | exactly 10 functions; `executeUpgrade` is the only non-view; no fallback/receive (TC-S01); runtime has no DELEGATECALL, CALLCODE, SELFDESTRUCT, CREATE or CREATE2 (TC-S02) |
| Gas (NFR-05) | measured cold with constant-return precompile stand-ins: **274,846**; with documented precompile costs (88,264 verify, 2,500 key status, +100 warm access each) substituted: **≈ 356,585 execution**; intrinsic 96,580 (21,000 + 4,900 calldata bytes); **≈ 453,165 total transaction gas** (< 600k). Live measurement is still a milestone L gate |

H4 tests by ID:

| Area | Test IDs |
|---|---|
| Positive and permitted submission | TC-P01, P02, P03, P05 (guardian, deployer, relayer EOA, stranger, relay contract: identical post-state) |
| Former admin and direct proxy upgrade | TC-A01, A02, A03 |
| Forged, wrong key, swapped implementation, code change, calldata change, replay, other lock, other proxy, other chain (message and execution), value, role-independence | TC-N01…N12 |
| Boundaries | TC-B01…B04 |
| Key flags at lock level | TC-K01…K04 |
| Key pin | TC-G01, G02, G03, G04, G06 |
| Fail-closed precompile behaviour | TC-F01, F04 |
| **Deferred lock-level tests, now done** | **TC-F08** (every gas limit from 60k to 1.5M in 10k steps fails with all state unchanged until the first success at 400k with mocks; the verify gas pre-check was reachable), **TC-F14** (`status()` never reverts across 9 fault modes) |
| Rollback and reentrancy | TC-R01; reverting initialiser rolls back the nonce and the event; not-armed ProxyAdmin → `AdminNotOwnedByLock`, then the same approval works after arming |
| Surface | TC-S01, S02 |

**Findings:**
1. **Test-harness defect (Medium for test integrity; no product impact), found by mutation testing and fixed.** In Foundry 1.10, `vm.expectRevert(); new C()` runs through `deployCode`, and the expected revert ends the test while it is still reported as PASS. Every constructor case after the first was silently not executed (mutants U19–U21 survived). Fix: an external deploy helper, exact revert data and case counters. Recorded as X-18 and as a rule in the contract-testing skill. Earlier suites were checked: they do not use this pattern.
2. **Gas measurement artifact (Info).** The storage-backed key mock inflates gas by about 190k (cold SLOADs). The naive projection of 646k was wrong; the method was corrected (stand-ins + `vm.cool`).
3. **A-06 dependency (Low, schedule).** The constructor now calls `pqcKeyStatus`. If precompile calls fail inside a mined deployment transaction on diana, deployment reverts, and the fix is to remove two constructor lines (ARM-7/8 still cover the check). Verify before L, for example with a scratch deployment at the start of L.
4. **Info:**
   - ML-DSA signatures are not unique; replay protection rests on the nonce, never on signature identity (confirmed by design and tests).
   - The ProxyAdmin `owner()` pre-check is a STATICCALL to a bound, trusted contract (no reentrancy surface).
   - With storage-backed mocks the lowest successful gas limit is 400k, which is not the live figure.

No Critical, High or Medium product finding from this self-review; the independent review (Codex SG-2) is still pending.

**Preserved for K (independent verification):** equivalent mutants H2 M10/M14 and H4 U01a/U11; mutation tables H2 (30), H3 (20), H4 (34).

**Deferred-test tracker (updated):**

| Test | What | Due |
|---|---|---|
| TC-I01…I10, TC-X01, storage layout V1 ⊂ V2 | demo contracts | H5 |
| FZ-01/02 (full), IV-01…03 | lock fuzz and stateful invariants | H6 |
| TC-P04, N02, N10 (T2); TC-G05 | genuine ML-DSA-87 fixtures; fingerprint tool | I |
| TC-D01…D05 | arming checks | J/L |
| A-06 (constructor precompile call in a mined deployment); live `status()` (TC-F15 lock level); live canonical `true`; live gas | live | L |
| E2E-*, FE-* | console | M/O |
| Mutation table review incl. M10/M14/U01a/U11; Codex SG-2 | review | K |

**Blockers:** none. **Not run:** CI (no remote), Codex review, Slither, live tests.

**Changed files (uncommitted):**
- `contracts/src/UpgradeLock.sol`
- `contracts/test/unit/UpgradeLock.t.sol`, `contracts/test/mocks/LockTestImplementations.sol`, `contracts/test/mocks/MockPqcPrecompile.sol` (ORACLE mode)
- `.agents/skills/contract-testing/SKILL.md` (Foundry pitfall, gas method; frontmatter unchanged)
- `docs/ARCHITECTURE.md` §5, `docs/PRODUCT_REQUIREMENTS.md` NFR-05, `docs/SOURCES.md` X-18, `PROGRESS.md`

## Session log — 2026-11-26 (Opus 5.5): H1/H2 commit, H3

**Authorised:** approve H1/H2, verify staged contents and secrets, commit locally; H3 only. Preserve the two H2 mutation survivors for K; track deferred tests. **Not done:** H4, push, deployment.

**Commit `5d8d736`** (H1/H2, 11 files). Pre-commit checks:
- 0 forbidden paths, 0 CRLF, no submodule change.
- Staged-blob scan: 11 blobs, **0 hits** against the 8 real secret values and 5 patterns.
- Same identity method as `bbce261`; trailer `Co-Authored-By: Claude Opus 5.5`.

**H3 delivered (uncommitted):**
- `contracts/src/libraries/ApprovalMessage.sol`: `Upgrade` struct; `upgradeData`/`upgradeMessage`; `QORESIGN_PREFIX`, `UPGRADE_HEADER`; OZ `Strings` for lowercase fixed-width hex and canonical decimals; built in three steps to avoid stack-too-deep without via-IR.
- `tools/src/approval-message.ts`: independent builder with strict input validation; mixed-case hex is normalised.
- `tools/scripts/gen-approval-vectors.ts` (`npm run vectors`, deterministic) → `contracts/test/vectors/approval-v1.json` (7 edge cases: empty calldata, init calldata, all-max, all-zero, leading zeros and mixed case, chain 9801, decimal-width boundaries) and `approval-v1-random.json` (200 seeded vectors covering every decimal width 0–256 bits).
- `contracts/test/unit/ApprovalMessage.t.sol` (14 tests) and `tools/test/approval-message.test.ts` (9 tests).

**Results (actual):**

| Check | Result |
|---|---|
| Byte-exact agreement | **Solidity == TypeScript == independent Python (written from ARCHITECTURE §6 only): 207/207 vectors**; `@qorechain/qoresign` `messagePqSignBytes` equals the message for all 207 (TL-04); hand-written literal matches in both suites (E-20) |
| `forge build` / `fmt --check` | exit 0, no warnings |
| `forge test` | **68 passed, 0 failed** (14 ApprovalMessage + 43 PqcPrecompiles + 11 scaffold; regression suite preserved, incl. `test_Regression_QSF05_*`) |
| Deep fuzz, 10,000 runs | parse-back round trip (injectivity + canonical form), distinct inputs → distinct messages, single-field change → different message: all pass |
| `npm run typecheck` / `lint` / `format:check` / `npm test` | 0 / 0 / 0 / **12 passed, 0 failed** (incl. no-drift check of both vector files) |
| Coverage | `ApprovalMessage.sol` **100%** lines (10/10), statements (9/9), functions (4/4) (no branches); `PqcPrecompiles.sol` still 100% |
| Mutation pass on `ApprovalMessage.sol` | **20/20 valid mutants killed**: labels, LF, CRLF, space, header version, action, prefix (×3), hash width, address width, checksum case, field swaps, field order, trailing LF, decimal→hex, missing prefix. One initial mutant was invalid (it matched a comment) and was re-run against the code |
| Gas | `upgradeMessage` **74,389 gas** (461-byte message), above the earlier 20–40k estimate. Recorded in ADR-05 and NFR-05; the projected `executeUpgrade` total of about 450–480k is under 600k. Regression ceiling 80k in `test_Gas_UpgradeMessage` |

Tests by ID:

| Area | Test IDs / names |
|---|---|
| Golden vectors and random-set agreement | TC-E01, TC-E03 (200 random sets, offline) |
| Prefix and header | TC-E02 |
| Builder and cross-library check | TL-01, TL-04 |
| Empty vs init calldata; decimal widths | TC-B05, TC-B06 |
| Every bound field | INV-05 |
| Domain separation | INV-12/T-20: no other reserved QoreChain PQ domain is a prefix (E-19); data carries no envelope; not raw abi-packed |
| QoreX size limit | data 1…4096 bytes |

**Findings:** no correctness or security defect found. Info items:
1. The message-build gas estimate was low (see above).
2. `testFuzz_DistinctApprovals…` rarely samples equal pairs; injectivity is proven more strongly by the parse-back round trip.
3. The Python cross-check is a scratch tool and is not committed; its result is recorded as E-20.

**Preserved for independent verification at K:** H2 equivalent mutants **M10** (over-bound check in `_staticcallBounded`) and **M14** (`size % 32` check in `decodeKeyStatus`). The code is unchanged; Codex should confirm that they are equivalent and that the redundancy is worth keeping.

**Deferred-test tracker:**

| Test | What | Due |
|---|---|---|
| TC-F08 | low gas → revert with nonce unchanged (lock level) | H4 |
| TC-F14 | `status()` never reverts, same routine as `executeUpgrade` | H4 |
| TC-G01…G06 | key pin, incl. constructor and `keyMatchesPin` | H4 (G03 A-06 part T3 at L; G05 tool at I) |
| TC-P/N/B/A/S/R | lock positive, negative, boundary, attack, selector-inventory and reentrancy tests | H4 |
| FZ-01/02, IV-01…03 | lock fuzz and stateful invariants | H6 |
| TC-I01…I10, TC-X01, layout | demo contracts and reinit | H5 |
| TC-P04, N02, N10 | genuine ML-DSA-87 fixtures (FX-2) | I |
| TC-D01…D05 | arming checks | L (local mutation set at J/L) |
| Live canonical `true` from `pqcVerify` | needs a genuine signature | I/L |
| TC-F15 at lock level | live `status()` | L |
| A-06 | constructor precompile call in a mined deployment | L |
| E2E-*, FE-* | console | M/O |
| Mutation table for UpgradeLock; Codex SG-2 incl. M10/M14 | review | K |

**Blockers:** none. **Not run:** CI (no remote), Codex review, Slither.

## Session log — 2026-11-26 (Opus 5.5): G approval, scaffold commit, H1 + H2

**Authorised by the owner:** record G approval and ADR-17…20 Accepted; WSL git; verify staged contents, secret exclusions and pins; initial local scaffold commit; clean-clone check; H1 and H2 only. **Not authorised, not done:** H3+, remote, push, deployment, funded transactions.

**Recorded:** ADR-17…20 → *Accepted (owner, 2026-11-26)*; INV-20 accepted; D-12 = defer exit, disclose limits (DECISIONS, INVARIANTS).

**Scaffold commit `bbce261`** (90 files, 7,826 insertions). Before committing:
- 0 forbidden paths staged (`.env`, keys, `node_modules`, build output, `settings.local.json`).
- Account-named JSON staged is the 0C evidence only.
- Staged-blob secret scan: 88 blobs, **0 hits** against the 8 real secret values and 5 patterns.
- No CRLF; gitlinks = forge-std `f3dae6e6…` (v1.17.0) and OZ `5fd1781b…` (v5.6.1), matching `foundry.lock`.

Author identity came from the owner's existing Windows git identity, passed as environment variables to WSL git for that one command; no git config was changed. Trailer `Co-Authored-By: Claude Opus 5.5`.

**Clean-clone reproducibility (ext4 `~/cleanclone-qs`):** `git clone` and `submodule update --init` reproduce both pins. Then `forge build`/`fmt --check` exit 0, `forge test` 11/11, `npm ci` (187 packages), typecheck/lint/format ok, `npm test` 3/3, working tree clean afterwards.

**H1:** `contracts/src/interfaces/IQorePQC.sol` (own 4-output ABI, ADR-15; SDK argument-order warning) and `IUpgradeLock.sol` (events, all errors, bindings, approval views, `executeUpgrade`, `status()` per ARCHITECTURE §5). Spec completions, recorded in ARCHITECTURE §5:
- new constructor errors `ZeroGuardianKeyHash()` and `ProxyIsProxyAdmin()`;
- `NotAContract` parameter renamed to `account` (selector unchanged).

**H2:** `contracts/src/libraries/PqcPrecompiles.sol`:
- one bounded assembly `staticcall` (32 B / 4096 B output buffer);
- `UNAVAILABLE` for failed, empty or low-gas calls, `MALFORMED` for over-bound or non-canonical returns;
- canonical-only decoders (exact size, offset `0x80`, bools 0/1, algorithm ≤ 255, length checked before `ceil32`, zero padding, `mcopy`);
- reverting `require*` and non-reverting `try*` APIs over the same decoders;
- documented gas pre-check (S-05).

Test files: `test/mocks/MockPqcPrecompile.sol`, `test/harness/PqcPrecompilesHarness.sol`, `test/unit/PqcPrecompiles.t.sol`, `test/live/PqcLiveProbe.sol`.

**Results (actual):**

| Check | Result |
|---|---|
| `forge build --sizes` (incl. post-build lint) | exit 0, no warnings (one justified `unsafe-typecast` suppression on a range-checked `uint8` cast) |
| `forge fmt --check` | exit 0 |
| `forge test` (T1) | **54 passed, 0 failed** (43 PqcPrecompiles + 11 scaffold, all preserved) |
| Deep fuzz, `FOUNDRY_FUZZ_RUNS=10000` | 7/7 fuzz properties pass (round trip, completeness, single-byte mutation, length change, verify decoder, end-to-end verify and keyStatus through the mock) |
| `forge coverage` on `PqcPrecompiles.sol` | **100% lines (77/77), statements (115/115), branches (22/22), functions (8/8)** |
| Manual mutation pass, 30 mutants (each alone, ext4 copy) | **28 killed, 2 equivalent survivors.** M10 (over-bound check) and M14 (multiple of 32) are each also enforced by the decoder's exact-size check; kept as defence in depth (M10 also keeps memory safety). Mutation runs found 3 test gaps, all closed: direct `decodeVerify` length, decoder bound above 4096, `ceil32` overflow lengths. |
| TC-F15 live (T3, read-only `eth_call`, block ≈ 10,765,556) | registered guardian → OK `(true,1,2592,true)`, key hash `0x221d7e8f…1b8ce5`, `requireGuardianKey` accepted it; unregistered → OK `(false,0,∅,false)`; `pqcVerify` zero signature → OK canonical `false`. Evidence: `docs/evidence/H/H2-live-decoder-check.md`, SOURCES E-18 |

Tests by ID:

| Area | Test IDs |
|---|---|
| Inactive, empty, failed and gas-exhausted calls | TC-F01, F04 |
| `pqcVerify` return shapes | TC-F02, F05, F06 |
| Real shapes and legacy 3-output shape | TC-F07 |
| Non-canonical matrix and decoding rules | TC-F03, F10, F11 |
| Over-bound returns | TC-F12 |
| Fuzz round trip | TC-F13 |
| try-functions never revert (library part) | TC-F14 |
| Key flags | TC-K01…K04 |
| Signature and key lengths | TC-B03 |
| Decoder fuzz | FZ-03 |

Other tests:
- Argument order: precompile order is used, SDK order never.
- Selector constants: `0xf52bde0a`, `0x850dfe51`.
- Gas pre-check bounds.
- Regression `test_Regression_QSF05_LenientShapesRejectedThatAbiDecodeAccepts`.

**Security findings (self-review against INV-06/07/08; independent review still pending at SG-2):** no Critical, High or Medium. Info only:
1. The gas pre-check relies on the documented S-05 formula. If real pricing were lower, a submission could fail in a narrow gas band; this is availability only, and the relayer adds gas.
2. A live canonical `true` has not been exercised (it needs a genuine signature; milestone I/L).
3. The decoder accepts `registered=false` with non-zero fields; this is by design, because the flags are enforced next.
4. A-06 is partly supported: constructor-code precompile calls work in a creation-context `eth_call`. Mined deployment transactions are still unverified.
5. Mock gas figures (≈ 200k for `requireGuardianKey`) reflect the mock's storage reads, not the platform's 2,500 gas.

**Lock-level parts deferred to H4 by design:** TC-F08 (nonce unchanged under low gas), TC-F14 (`status()`), TC-G01…G06 (pin), the H-gate fuzz and invariant tests FZ-01/02 and IV-01…03.

**Blockers:** none. **Not run:** Slither (optional), Codex review, T2 fixtures (milestone I), CI (no remote).

**Changed files (uncommitted):**
- `contracts/src/interfaces/{IQorePQC,IUpgradeLock}.sol`
- `contracts/src/libraries/PqcPrecompiles.sol`
- `contracts/test/{mocks,harness,unit,live}/…`
- `docs/ARCHITECTURE.md` §5/§5.2, `docs/SOURCES.md` (E-18), `docs/evidence/H/H2-live-decoder-check.md`, `PROGRESS.md`

(DECISIONS and INVARIANTS were updated before the scaffold commit and are in `bbce261`.)

## Session log — 2026-11-26 (Sonnet 5.5): milestone G, repository scaffold

**Authorised by the owner:** local git init; Apache-2.0 LICENSE; pinned dependencies and Foundry scaffold; AI_USAGE.md; G engineering and acceptance checks. **Not authorised and not done:** product implementation, commits, pushes, deployments, funded transactions, key generation.

**Decisions recorded by the owner this session:** D/E/F approved; SG-1 conditionally passed; ADR-17…20, INV-19/20, D-10/11 accepted; **D-12: exit mechanism deferred, so disclose permanent key-loss and rotation limits** (already in README, SECURITY, INVARIANTS "does not claim", ARCHITECTURE §5.4; ADR statuses in DECISIONS.md are to be flipped by the owner, I did not edit them).

**Delivered:**
- `git init -b main` (WSL git 2.53, local config only: `core.autocrlf=false`, `core.filemode=false`; global config untouched). `.gitattributes` forces LF. **0 commits, 0 remotes.**
- `LICENSE`: Apache-2.0 text from apache.org (SHA-256 `cfc7749b…c523d30`, 202 lines, 11,358 bytes).
- `contracts/`: `foundry.toml` (solc 0.8.28, cancun, optimizer 200, `bytecode_hash=none`, `cbor_metadata=false`, `deny = "warnings"`, `ffi=false`, read-only `fs_permissions` for `test/vectors`, fuzz 256, invariant 64/32), submodules pinned: forge-std **v1.17.0** (`f3dae6e6…`) and OpenZeppelin **v5.6.1** (`5fd1781b…`); `src/` and `script/` empty.
- `tools/`: exact-pinned `package.json`, `package-lock.json` (187 packages), `.npmrc` (`save-exact`, `ignore-scripts`), strict `tsconfig`, ESLint (no-explicit-any = error), Prettier.
- `.github/workflows/ci.yml` (actions pinned by commit SHA; Foundry v1.10.0), `.gitleaks.toml` (default rules + QoreChain recovery-code, key, mnemonic rules), `AI_USAGE.md`, `.gitignore` fix (evidence JSON named `*deployer*`/`*guardian*` would have been ignored; now `!docs/evidence/**/*.json`), TECH_STACK §5a.

**Verification (real outputs, WSL, this session):**

| Check | Result |
|---|---|
| `forge build --sizes` | exit 0; compiled 34 files; only OZ proxies and test mocks (no product contracts exist) |
| `forge fmt --check` | exit 0 (after `forge fmt` on the one scaffold test) |
| `forge test -vv` | **11 passed, 0 failed** (T1, `ScaffoldAssumptions`) |
| warnings-as-errors | probe file with an unused variable → build **failed** (exit 1); probe removed |
| `npm ci` (clean ext4 copy, lockfile only) | exit 0, 187 packages, 49 s |
| `npm run typecheck` / `lint` / `format:check` | exit 0 / 0 / 0 |
| `npm test` | **3 passed, 0 failed** |
| `npm audit --omit=dev --audit-level=high` and full `npm audit` | **0 vulnerabilities** |
| CI YAML | parses; jobs `contracts`, `tools`, `deps`, `secrets` |
| skill stubs vs canonical frontmatter | 0 mismatches (10 skills) |
| `git check-ignore` | `.env`, `.env.*`, `*.key`, `*.pem`, `keys/`, `qorsentinel-keys/`, `**/guardian*.json`, `node_modules`, `out`, `cache` ignored; `.env.example`, evidence JSON, `contracts/lib/*`, `LICENSE`, `package-lock.json` trackable |
| repository secret scan (88 files, excludes `node_modules`/`lib`/`.git`/build output) | **0 hits** against the 8 real secret values and 7 patterns |
| submodule pins | index entries equal checked-out commits and tags (`v1.17.0`, `v5.6.1`); re-staged after `forge install` had recorded the default-branch commits |

**Useful by-product (T1, local):** the scaffold tests empirically confirm OZ facts the design relies on: ERC-1967 slot constants and the ERC-7201 Initializable slot match the docs; the proxy creates its own `ProxyAdmin` owned by `initialOwner`; `ProxyAdmin` ownership transfer is single-step; an unguarded `reinitializer` is callable by anyone after an empty-data upgrade; the admin cannot call implementation functions (`ProxyDeniedAdminAccess`); an `onlyProxyAdmin` reinitialiser runs only through `upgradeAndCall` and stays uninitialised with empty data. These are mocks (not milestone H tests).

**Dependency justifications (TECH_STACK §4.1):** `@qorechain/sdk` (ML-DSA-87 sign/verify, windows, registration; E-05/06), `@qorechain/qoresign` (envelope cross-check, ADR-05), `viem` (EVM client/hex helpers), `@cosmjs/stargate` (native broadcast transport, as in the workshop and Phase 0C); dev: `typescript`, `tsx`, `@types/node`, `eslint` + `@eslint/js` + `typescript-eslint`, `prettier` (ENGINEERING_STANDARDS §3).

**Deviations / notes (proposed):**
1. `@openzeppelin/contracts-upgradeable` **not installed** (TECH_STACK listed it; the demos need only `Initializable`/`ERC1967Utils` from the main package). Add later with a justification if needed.
2. TypeScript pinned to **5.9.3**, not the registry latest 7.0.2, because `typescript-eslint` 8.74 supports `<6.1`.
3. `@qorechain/sdk` pulls `@qorechain/evm` 0.14.0 **transitively** (ADR-15 forbids using it, not installing it); never import it; review at K.
4. The `contracts-layout` CI job is deferred to H5 (needs V1/V2 demos); the `app` job to M.
5. `forge install` also cloned OZ's nested submodules (about 3 min on the Windows mount); CI uses non-recursive submodule checkout.
6. `deny_warnings` is deprecated in Foundry 1.10; `deny = "warnings"` is used.
7. Windows/WSL: the repo lives on the Windows drive. Always run git for this repo from one side per session (WSL git was used for init and the submodules); `npm install` on `/mnt/c` took about 10 min, so verify `npm ci` on an ext4 copy (`~/scratchG`, outside the repo) as done here.

**Not run / blockers:** CI itself (no remote); gitleaks (binary not installed locally; config untested until CI or an approved install); a clean-clone build of the submodules (needs a commit); Slither (optional); `forge coverage`. **No blockers for H.**

**Preserved open gates:** G0C-15, G0C-17, A-06, A-07, real `executeUpgrade` gas, Codex SG-2 review, QCAI Stages 1 and 2, live rotation refusal.

**Effort:** not timed precisely; roughly 25 min was waiting on installs (`forge install` about 3.6 min, first `npm install` about 10 min on the Windows mount). SDLC §2a is unchanged.

## Session log — 2026-11-26 (Sonnet 5.5): milestones D/E/F, review remediation

**Authorised by the owner:** resolve QS-F01…QS-F07 in the documents, single-page MVP with optional browser signing, record proposed decisions, update invariants/ADRs/requirements/skills/tests/traceability, recalculate effort. **No product code, no transactions, no installs, no keys.**

**Research / verification performed (evidence in [docs/evidence/0D](docs/evidence/0D/README.md)):**
- **E-16 (source read):** OZ v5.6.1 `ProxyAdmin`, `TransparentUpgradeableProxy`, `ERC1967Utils`, `Initializable`, `Ownable`. Confirmed: `ProxyAdmin` is single-step `Ownable`; admin immutable and created by the proxy; admin can only call `upgradeToAndCall`; `reinitializer` has **no caller check**; implementation runs with `msg.sender` = ProxyAdmin during `upgradeToAndCall`.
- **E-17 (local T2-class experiment, scratch, nothing installed):** solc 0.8.28 `abi.decode` **accepts** trailing bytes, non-canonical offsets and dirty padding (and rejects bool 2, uint8 256, truncation). This falsified the earlier ADR-08 claim ("abi.decode reverts on malformed input"): QS-F05 is real.

**Resolutions (all as *Proposed* unless the owner directed them; details in the linked docs):**

| Finding | Resolution | Where |
|---|---|---|
| QS-F01 | INV-19 **accepted by owner directive** with the immutable `guardianKeyHash` pin (D-10); constructor, `executeUpgrade` step 5, `GuardianKeyMismatch`, `status().keyMatchesPin`; fingerprint computed by the guardian from its key file (INV-19e, FR-29). Rotation/availability limits documented: rotation, loss or mis-pin ⇒ permanently inert lock, `PA` stranded; exit path FR-15 is **open decision D-12** | INVARIANTS, ARCH §5.4, ADR-03/16, SECURITY, README |
| QS-F02 | INV-01 split: (a) path guarantee unconditional, (b) slot guarantee and INV-02 conditional on compatibility CI-1…CI-7; scoped wording everywhere; current implementation scanned before arming (ARM-5b); ADR-17; TC-X01 documents the limit | INVARIANTS, ARCH §5.1, ADR-17, T-40 |
| QS-F03 | `initializeV2` is `onlyProxyAdmin` + `reinitializer(2)`; V2 state functions fail closed (`NotInitializedV2`); empty-data upgrade leaves V2 un-initialisable (the admin cannot call implementation functions) so approvals must carry the calldata; ADR-18; TC-I05…I10, LV-10 | INV-14, ADR-18, T-41 |
| QS-F04 | Arming checks ARM-1…ARM-10 (real proxy admin slot, implementation slot + code hash, initialisation state in both proxy and implementation, `PA.owner()`, getters vs plan, key pin, `status()`, `eth_call` rehearsal) before the irreversible single-step transfer; lock address from the record; ADR-19; proposed **INV-20**; TC-D01…D05; new DEPLOYMENT step D4a | ARCH §5.3, DEPLOYMENT, ADR-19, T-42 |
| QS-F05 | One bounded, canonical-only decoder for `pqcVerify`/`pqcKeyStatus` shared by `executeUpgrade` and `status()`; round-trip property; INV-08 rewritten; TC-F10…F15 | ARCH §5.2, ADR-08, T-43 |
| QS-F06 | Terms table (authorisation / submission / unauthorised upgrade / permitted submission); permissionless submission is not a bypass; wording rule in UI, tests, video; TC-P05, TC-N12, FE-03, LV-02b | INVARIANTS Terms, ADR-04, T-09, T-44 |
| QS-F07 | Stale items reconciled, list below | various |

**MVP shape (ADR-20, D-11):** one static page (Overview, Attack lab, Evidence); browser signing/submission is an optional Could add-on; CLI is the canonical signer and the video does not depend on QoreX.

**QS-F07 reconciliation (what was stale and is now fixed):**
1. ADR-03 header said "G0C-09/10 need accounts" → they passed; ADR-03 now documents the pin.
2. ADR-08 said `abi.decode` suffices → corrected (E-17).
3. ARCHITECTURE: ⚠ intro (only G0C-15/17 and A-06/A-07 remain); "`@qorechain/evm` not yet evaluated" → evaluated, not used (ADR-15); `qoresign` "evaluate" → G0C-08 PASS; solc "⚠ evm_version" → cancun ran live; §7.4 "refused by the chain (evidence)" → broadcast error, no hash; §10/§11 `classifyEvmWindowRejection` → parse error text (X-15); `status()` "never reverts" now consistent with the shared decoder.
4. TECH_STACK: same `@qorechain/evm`/`qoresign` rows; wallet row marked optional.
5. Evidence 0C README: G0C-19 row said "deploy by tx not yet tried" → superseded by G0C-12; G0C-16 reclassified "T3 `eth_estimateGas` estimate, not measured"; FEASIBILITY G0C-16 row likewise.
6. Skills (canonical): `qorechain-integration` (⚠ workflow line, window-refusal handling), `solidity-upgrades` (abi.decode/precompile rule, pin, reinit, scope), `frontend-ux` (one page, no REST in browser, wording), `testnet-deployment` (D0 fingerprint, D4a), `security-review` (INV-20, new checks), `contract-testing` (new test families). Claude stubs unchanged (frontmatter unchanged, so still in sync).
7. SUBMISSION_PLAN, UX_DESIGN, ROADMAP aligned (CLI signing, permitted submission, one page, exit path).
8. SOURCES: E-16, E-17, X-17 added.

**Assumptions added:** A-06 (a precompile call inside a constructor in a deployment tx works; **not observed**; fallback documented), A-07 (SELFDESTRUCT semantics on diana unknown; treated as a hazard).

**Not done / not claimed:** no product code; the decoder, pin, reinit guard and arming script are specified, **not built or tested**; A-06/A-07, G0C-15, G0C-17, live rotation refusal, real `executeUpgrade` gas remain unverified; INV-20, ADR-17…20, D-11/D-12 await owner acceptance; Codex review of the revised design not run.

**Effort (SDLC §2a):** remaining ≈ 32 / **54** / 93 h (optimistic / realistic / pessimistic) vs about 44–54 h capacity to 30 Nov; remediation +6.5 h of security work, single page −7 h; net about 6 h below the original ≈ 60 h. **Tight, not comfortable.** R-39 added.

**Remaining concerns:**
1. **D-12 / pinned key:** without FR-15 a rotated, lost or mis-pinned key strands the proxy permanently. Accepted for the testnet demo by the owner's directive; must be stated in the README and video. Raising FR-15 costs about +4 h and edits INV-09/10.
2. **Schedule:** pre-freeze work ≈ 45 h realistic vs 36–44 h capacity (SDLC §2a). Needs same-day approval and the ladder.
3. **A-06:** if constructor-time precompile calls fail, the constructor key check is dropped; ARM-7/8 still guard (documented fallback).
4. **Unbuilt assembly decoder** is the highest-risk new component (R-38): Codex SG-2 should focus on it.
5. The compatibility condition makes the headline claim narrower than "no classical key can upgrade"; the video and README now say so (R-35).
6. G0C-17 (QoreX bytes) and G0C-15 (QCAI sign-in) still need the owner; the MVP no longer depends on G0C-17.

**Milestone G readiness: READY once the owner (a) approves D/E/F, SG-1 and accepts or edits ADR-17…20, INV-20, D-11; (b) decides D-12 (recommended: keep FR-15 Could for the submission, document the limit); (c) authorises `git init`, LICENSE (Apache-2.0), Foundry scaffold, pinned `forge install`, AI_USAGE.md (D-07).** Nothing else blocks G.

## Session log — 2026-11-25 (Sonnet 5.5): account and transaction gates

**Authorised by the owner (this session):** generate two testnet-only accounts; owner-funded faucet claim; the listed broadcasts only. QoreX and QCAI checks deferred.

**Done (all live on diana, T3):**
- Guardian and deployer accounts created with the official `QRC1` recovery-code workflow (independent PQ secret, no mnemonic); secrets only in `~/qorsentinel-keys/` (700/600). Faucet receipt verified: 100 QOR.
- Both PQ keys registered with proof of possession; `pqcKeyStatus` = `(true,1,2592 B,true)`; **registered key keccak equals the locally derived key's** for both.
- First hybrid-signed tx (5 QOR transfer) accepted. Two windows opened (unscoped, then scoped to the probe; the second replaced the first); window read-back correct; closed.
- `Probe0C` deployed (`0x55368af1c12589083a036d8f9b85d7b89da369bf`), runtime equals the local build.
- Scoped window: permitted `ping()` mined (the contract read `pqcKeyStatus` inside a mined tx); deliberate `boom()` **mined with status reverted (A-05 confirmed)**; out-of-scope transfer and contract creation **refused by the chain** with explicit reasons; after closing, a call was refused ("no open EVM authorisation window").
- Deployed contract's `verify()` via `eth_call`: valid → true, altered signature → false.
- Cost ≈ 0.71 QOR of free faucet funds; 10 hashes recorded; secrets scan of the evidence: 11 files, 0 leaks.

**Not done / not claimed:** QoreX-produced signature; QCAI access; a live refusal of classical-only key rotation (no broadcast approved for it); recovery-domain semantics; real `executeUpgrade` gas; mainnet anything.

**Findings that change the plan (details in the evidence file, §5):**
1. Receipts show **gasUsed = 50% of the gas limit** (min-gas multiplier): set tight limits from `eth_estimateGas`.
2. The window value cap is charged at **gasLimit × feeCap** per admitted tx (not the actual fee).
3. SDK `classifyEvmWindowRejection` returns `exhausted` for scope rejections; parse the message text.
4. **Scope and no-window refusals are broadcast errors with no tx hash.** Mined refusal evidence needs *in-scope* reverting calls: the attack demos run in the D8 operations window that lists UpgradeLock, ProxyAdmin and Proxy. DEPLOYMENT §10 and TESTING_STRATEGY updated.
5. Native sequence = EVM nonce (confirmed: 0 register, 1 fund, 2 open, 3 deploy, 4 open, 5 ping, 6 boom).
6. Planning gas for `executeUpgrade` ≈ 400–450k (estimate; verify ≈ 327k incl. calldata) — under the 600k ceiling.

**Assumptions:** A-01 ✔ A-03 ✔ (documentation) A-04 ✔ A-05 ✔. **Open:** A-02 (QoreX bytes).

## INV-19 (superseded by acceptance)

**2026-11-26: accepted by the owner with the immutable key-hash pin; the current text is in [INVARIANTS.md](docs/INVARIANTS.md) (clauses a–e). The text below is the earlier proposal, kept for history.**

## For owner review (historical): INV-19 as proposed on 2026-11-25

> **INV-19 (operational, deployment-time).** A deployment of UpgradeLock is valid only if its guardian account's ML-DSA-87 key (a) was registered on chain with a verified proof of possession by the guardian's legitimate holder **before** the lock is deployed or relied on; (b) is derived from a secret independent of the guardian's classical key (no shared mnemonic; independent recovery code or PQC secret); (c) belongs to an account that is not the deployer, relayer or administrator of any other part of the system; and (d) the guardian account has no social-recovery guardians other than parties trusted with full upgrade authority. The deployment script MUST refuse unless `pqcKeyStatus(guardian) == (true, 1, 2592-byte key, true)` and MUST record the (b)–(d) attestation in `deployments.json`.

Why: first registration can be classical-only, `possessionProven` proves only that the registrant holds the new key (T-37), and mnemonic-derived PQ keys share the secret with the classical key (T-38). Evidence: Phase 0C created and verified an independent-secret guardian; tooling to check exact registered-key match works. Only clause (a)'s on-chain half is mechanically checkable; (b)–(d) are attestations.

Owner options: **accept as written (recommended)**; accept (a) only; reject; or additionally pin `keccak256(guardianPubkey)` immutably in the lock (stronger against hijack, loses on-chain rotation).

## Open owner decisions
D-01, D-03, D-05, D-08, D-09 recorded as owner-proposed (accept formally at milestone D). D-10 (key pin, INV-19) and D-11 (single page) owner-directed 2026-11-26. **New for the owner: accept/edit ADR-17…20 and INV-20; decide D-12 (exit path FR-15).** Still open: D-02 (signing path; the MVP uses the CLI, so it is no longer blocking), D-04, D-06, D-07 (git init + GitHub repo). Confirmation of eligibility/registration HR-01…05 is still missing. Decide whether the Phase 0C scratch accounts may be reused for the product (not recommended, R-33).

## Next proposed action
1. Owner triages the completed [independent SG-2 review](docs/reviews/2026-11-27-SG2.md), specifically SG2-M01…M04, and authorises any remediation/re-review scope.
2. Owner decides on the residual items, in particular the F02/F03 limits, and whether a new limited live check of the changed broadcast path is wanted.
3. Owner runs G0C-15 (QCAI) when convenient: the audit is mandatory and still not run.
