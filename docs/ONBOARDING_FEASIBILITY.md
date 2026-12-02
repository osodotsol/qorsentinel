# Customer onboarding and QoreX integration: feasibility (read-only)

**Date:** 2026-12-02 14:04 UTC · **Commit:** `0660950` · **Author:** Claude Code (Sonnet 5.5) · **Status:** investigation only. Nothing was changed, installed, signed, sent, deployed or pushed. Conclusions are *Proposed*.

**Time check:** the hard deadline is 2 Dec 23:59 UTC. At the time of this report about 10 hours remain, and the internal 30 Nov target has passed. Every estimate below must be read against that.

## 1. Sources read and checks run

| Source | Result |
|---|---|
| docs.qorechain.io/qorex/dapp-integration, developer-tools/qorex-integrations, developer-guide/evm-development, evm-window-reference, build.qorechain.io/faq (fetched 2026-12-02 with curl; text saved in the session scratchpad, not in the repo) | Facts in §2 |
| `@qorechain/qoresign` 0.2.0 source (already installed in `tools/node_modules`, read only) | ML-DSA half of `signMessage` = raw ML-DSA-87 over `"qorechain-msg-v1|" + chainId + "|" + data`, base64 (§3) |
| Public `qorex-integrations` repo, `packages/types/src/providers.ts` | The 0.1.0 types still say `signArbitrary` is "present but refused". The current guide says it works from extension 0.4.0 / app 1.2.1. The published types are stale; the live return shape is unverified (§3) |
| `npm view` (metadata only): qorex-types 0.1.0, qorex-wallet-mock 0.1.0, qorex-synpress 0.1.0, wallet-adapter 0.6.0, qoresign 0.2.0 | All Apache-2.0. The mock depends on qoresign **0.1.0** (ours is 0.2.0) |
| Live read-only probes of diana (EVM RPC and REST) | EVM RPC CORS `*`; **REST now also answers `Access-Control-Allow-Origin: *`** on GET and preflight (evm_window, pqc/account, bank balances). This contradicts the 2026-11-25 project note "REST has no CORS" (S-/E- evidence 0C). Browser reads of window status and PQC account status are therefore now possible. `qor_getPQCKeyStatus` works over the EVM endpoint with a `qor1` address. `evm_limits` gives tx_max_gas 30,000,000. Active precompiles: 0x901, 0xC01, 0xa01, 0xa02 |
| Repo: contracts, tools, frontend | §4 |

Not testable here: a real QoreX wallet (no extension, no signing allowed). Everything about QoreX's actual behaviour rests on its documentation and on the QoreSign source. **G0C-17 (a wallet-produced signature) is still not run.**

## 2. Platform facts that decide feasibility

1. **Connection:** `window.qorex.native.enable("qorechain-diana")` + `getKey` give the `qor1` address (one approval per site, reveals only the address). EVM provider: EIP-6963, rdns `network.qore.qorex`; never `window.ethereum`. Detect by capability, not version. The user must switch QoreX to testnet (developer mode); the site cannot. QoreX mobile needs a public https URL (no localhost, no IP, no port). The extension emits `qorex_keystorechange`.
2. **EVM lane sends** (deploy lock, `transferOwnership`, `executeUpgrade`) work only from a **coin-60 (Ethereum-style) QoreX account** with a registered ML-DSA key and an EVM authorisation window. A default coin-118 account is refused with 4100. QoreX can open a per-transaction window itself on `eth_sendTransaction` (value + max fee, about 10 minutes, scoped to the called contracts "where the network supports it"). Sites can **never** request window open/close or key registration.
3. **Contract creation needs an unscoped window.** A scoped window refuses creation (code 27). How QoreX's per-transaction window behaves for a creation (no callee) is **not documented**; it presumably needs the second "any contract" prompt. Unverified.
4. **Cost:** each native transaction (key registration, window) costs about 0.1 QOR; faucet 100 QOR per 24 h per address, sign-in required. Our measured CLI run (E-15) and estimated demo run (5 creations + arm ≈ 0.42 QOR gas, one clean run ≈ 1.2 to 1.8 QOR including windows) show a full lifecycle is a few QOR. All testnet; no real money.
5. **`signArbitrary`:** 1 to 4096 bytes, refuses data starting with a reserved `qorechain-…` prefix, shows the whole message to the user, signs classical (ADR-36) plus ML-DSA-87 over `"qorechain-msg-v1|" + chainId + "|" + data`. The FAQ states a contract can check it with `pqcVerify` by passing the prefixed bytes as the message.

## 3. `signArbitrary` against our exact format

| Question | Evidence | Verdict |
|---|---|---|
| Is the ML-DSA input our message? Ours: `"qorechain-msg-v1|qorechain-diana|" ‖ text` (`tools/src/approval-message.ts`) | qoresign `messagePqSignBytes`: `"qorechain-msg-v1|" + chainId + "|" + data`. With `chainId = qorechain-diana`, `data = our canonical v1 text`, the bytes are identical | **Compatible by source and by the docs** |
| Does our text pass QoreX's filters? | Starts with `QorSentinel UpgradeLock v1` (not a reserved domain); 461 bytes (limit 4096); ASCII | Yes |
| Signature format | Base64 of a raw 4,627-byte ML-DSA-87 signature (`pq.signature`); noble `mldsa87.sign`, deterministic unless hedged. Our CLI uses SDK `pqcSign` (hedged); the docs say the chain accepts both. The lock needs raw bytes: base64-decode, then pass | Compatible |
| Which key signs? | The active QoreX account's canonical key `deriveCanonicalPqKey(mnemonic, address)`; must be the key `pqcKeyStatus(guardian)` returns, and its keccak must equal the lock's pinned hash | Compatible if the guardian account is the QoreX account |
| Does the live wallet return that shape? | Docs: the returned object goes straight into `verifyMessageWithChain`, i.e. a QoreSign `MessageSignature` (`signatureType`, `classical`, `pq`), plus Keplr fields. The 0.1.0 published types are stale | **Unverified live** |
| Proof that works at zero cost | `eth_call` of the precompile `pqcVerify(pubkey, sig, prefixedMessage)` (read-only), or `verifyArbitrary` in the wallet | Possible, not yet run |

**Governance conflicts (owner decisions, not agent decisions):**
- **INV-19(b)**: the approver key must derive from a secret independent of the guardian's classical key (no shared mnemonic). A QoreX key derives from the account mnemonic, so a QoreX approver does not meet (b) as written. (c) the approver must not be the deployer or administrator, so a customer needs two separate accounts. (d) no social-recovery guardians beyond parties trusted with full upgrade authority. (e) the key hash must come from the approver's own key file, not read from the chain by the deployer.
- **INV-20**: `ProxyAdmin.transferOwnership(lock)` is irreversible and, for anything presented as protected, requires ARM-1…ARM-9 **and** the K2 gates (pinned bytecode, rehearsal twin, genuine V1 to V2 rehearsal, **two independent chain sources that agree**). No second diana EVM RPC has been identified, and the K2 gate is unreviewed. The only exemption is a throwaway stack deployed by the demonstration sender from pinned builds. A website-driven activation is outside both. It would need an owner-approved ADR ("user-owned testnet sandbox") and the UI could never call it "protected" or "K2-gated".

## 4. What exists and what is reusable

| Component | State | Reuse |
|---|---|---|
| `frontend/src/app/secure/prepare.ts` (`prepareRequest`, `validateInputs`, `buildRequestFile`, `approveCommand`) | Parametrised by `Target`; the UI passes the one evidence stack | Reusable unchanged for any lock; only the UI target changes |
| `frontend/src/data/chain.ts` `readSnapshot` | Hard-wired to the evidence stack; compares against evidence addresses | Needs parametrising (about one function); `addressesMatchEvidence` must become a self-consistency plus pinned-code check |
| `protection.ts`, `derived.ts`, Overview/Contracts/Upgrades pages | Evidence-bound constants | Mostly reusable once fed a selected workspace contract |
| `tools/src/arming.ts` ARM checks, `k2/preflight.ts` (pure hazard scan, no node imports) | Read-only viem logic; ARM-4 requires proxy and ProxyAdmin runtime to equal the **pinned OpenZeppelin build** | Preflight reusable as is; ARM port needs a browser fetch shim and pinned artifacts |
| `contracts/out/UpgradeLock.json` | Creation bytecode 8,998 B, runtime 6,836 B; `out/` is git-ignored | A pinned copy plus hash must be committed to deploy from a page |
| Approval tooling (`approve.ts`), window/demo/k2 CLIs | Node, key-file based | Not browser-portable; external tooling remains for key-file approvers |
| `@qorechain/qoresign` 0.2.0 | In `tools/` only | Not needed for the page unless it verifies signatures locally |
| Edge CDP harness (this and earlier sessions, scratchpad) | No dependencies | Can inject a fake `window.qorex` for end-to-end tests |
| Contracts | Frozen. `UpgradeLock` is generic (constructor takes guardian, key hash, proxy, ProxyAdmin, chain id) but immutable, ownerless, no rotation, no exit | **No contract change or redeployment needed for any scope** |

A **fake lock** is the key monitoring risk: a contract at an added address can lie in `status()`. Showing "protected" for a customer address requires comparing the lock's runtime code with the pinned build (immutables masked, as ARM-3) before trusting any of its answers.

## 5. Website vs wallet vs external tooling

| # | Capability | Website directly | Manual wallet action | External tooling |
|---|---|---|---|---|
| 1 | Wallet connect, account detection | Yes (`enable`, `getKey`, EIP-6963) | Install QoreX, switch to testnet, approve site | None |
| 2 | Empty customer workspace | Yes, browser storage only (per browser, not synced, no server) | None | None |
| 3 | Add compatible contract by address | Yes, read-only (proxy to admin to owner to lock; pinned-code check; preflight) | None | None |
| 4 | Detect/monitor existing protected contracts | Yes for **known** addresses. No discovery: the lock emits no creation event and there is no registry; `eth_getLogs` is limited to 10,000 blocks and needs the deployment block | None | None |
| 5 | Deploy a lock | Technically yes (`eth_sendTransaction` with embedded bytecode) | Coin-60 account, registered key, window (creation needs unscoped; unverified how QoreX handles it) | Faucet claim (sign-in) |
| 6 | Configure an independent approver | Collect address; verify readiness (registered, algorithm 1, proof of possession, 2,592 B, not the deployer) | Approver registers the key by sending a first transaction; separate account | INV-19 (b), (c), (d) attestations are manual |
| 7 | Activate protection (`transferOwnership`) | Technically yes | Approval in QoreX; **irreversible** | INV-20 K2 gates cannot run in a browser |
| 8 | Prepare, sign, execute | Prepare: built. Sign: `signArbitrary` (unverified live). Execute: `eth_sendTransaction` of `executeUpgrade` (about 359k gas in our run) | Approver must switch to the approver account; both approvals in QoreX | CLI remains for key-file approvers |
| 9 | Reflect genuine customer activity | `UpgradeExecuted` logs and reads for added contracts only; no backend | None | None |

## 6. Scope comparison (estimates are engineering hours including tests, plus or minus 40 %, excluding owner/real-wallet sessions and independent review)

| | **A. Connect + monitor already-protected contracts** | **B. A + onboard compatible contract + activate protection** | **C. B + approve and execute (full lifecycle)** |
|---|---|---|---|
| Reusable | prepare.ts, Reader, protection/derived, pages, preflight, CDP harness | A + pure preflight, ARM logic (port), pinned artifacts | B + approval-message, request file, history views |
| New code | Wallet provider; workspace store; generalised snapshot plus pinned-code check; per-workspace UI; log scan from a stored deployment block | EVM tx layer over EIP-1193; creation and `transferOwnership` flows; ARM port; guardian readiness checks; error decoding for codes 26/27/28; typed confirmation for the irreversible step | Approver view (verify, `signArbitrary`, decode, output approval); execute view; V2 implementation deployment path; history of customer updates |
| Technical blockers | Nobody except us has a lock built from our bytecode, so a judge's workspace would be empty or only ours | Coin-60 account; creation-under-window behaviour; ARM-4 pins the proxy to the OZ build (an arbitrary customer proxy will usually fail it); INV-20 | B + `signArbitrary` shape unverified live; approver must be a second account; the new implementation address must already exist |
| Security risks | Fake lock lying in `status()`; false "protected"; stale/RPC single source | **Permanent loss of upgrade capability** by a wrong guardian or key hash (no setter, no rotation, no exit); phishing by a hosted page; INV-19/20 breaches | B + signing a hostile message (mitigated: QoreX shows the whole text, the chain enforces); an approver using the same wallet as the deployer |
| User actions | Install QoreX, switch to testnet, connect, paste addresses | A + faucet claim, add coin-60 account, register key, several wallet approvals, windows | B + second account/approver wallet, signing, execution approval |
| Tests | Unit (parsing, derivation, pinned-code check, fake-lock cases), CDP with fake wallet, mobile/desktop overflow | A + mocked transaction layer, fail-closed cases (refusal codes, wrong chain, wrong key), no-double-send, irreversible-step guard; live run needs a real wallet | B + signature round trip (`pqcVerify` over the wallet signature), expiry, replay, wrong signer |
| Hours | **40 to 55** | **85 to 120** | **130 to 180** |
| Contract change / redeploy | None | None | None |
| Zero real money | Yes | Yes (about 1 to 2 QOR faucet per user) | Yes (about 1.2 to 1.8 QOR per lifecycle by our measured basis) |
| Fits before 2 Dec 23:59 UTC | No | No | No |

## 7. Recommendation (Proposed)

1. **Do not start A, B or C before the deadline.** None fits in about 10 hours, and the submission still has open items outside this scope (QCAI Stage 1 report, findings review and Stage 2, README/AI_USAGE/video, public repository and hosting, which need owner action). B and C also change security-critical, irreversible behaviour and need an owner decision on INV-19/INV-20 and an independent review first.
2. **If the owner wants one small, honest, genuinely functional addition: an "Approver signing check" (A-min).**
   - *Increment 1 (about 3 to 4 h):* connect QoreX (capability check, `enable`, `getKey`, testnet check), show the account, and read-only readiness of the connected account as a Security Approver (REST `pqc/account`, now CORS-open; `pqcKeyStatus` via `eth_call`).
   - *Increment 2 (about 5 to 7 h more):* from a prepared request, ask QoreX to sign the canonical text with `signArbitrary`, base64-decode `pq.signature`, and verify it on chain with a read-only `eth_call` of `pqcVerify(pubkey, sig, prefixedMessage)` using the signer's registered key. The page states plainly that this is a verification of the signing format, that it does **not** authorise any upgrade unless the signer is the pinned approver, and that nothing is sent. This closes G0C-17 for the exact envelope, is independent for any judge with their own QoreX, costs nothing, changes no state, needs no contract or tooling change, and touches none of INV-19/20.
   - It does not give judges their own protected contract. That honest limit should stay on the page.
3. **After the deadline, if pursued:** A first (generalise the reader, add the pinned-code check), then an owner-approved ADR for a throwaway "user sandbox" (analogous to ADR-22) before any activation flow; B and C only after that.
4. **Dependencies for any customer-facing use:** public hosting (no GitHub remote or Pages deployment exists yet, and mobile QoreX needs a public https URL); the owner's G0C-17 run with a real QoreX; owner decisions on INV-19(b) and INV-20; update SOURCES.md with the REST CORS change (2026-12-02) so the earlier "no CORS" note no longer misleads.

## 8. Proposed SOURCES.md additions (not applied)

- 2026-12-02: REST `api-testnet.qore.host` answers GET and preflight with `Access-Control-Allow-Origin: *`; supersedes the 2026-11-25 "no CORS" note for the paths tested (`evm_window`, `pqc/account`, bank balances).
- 2026-12-02: dApp-integration guide (QoreX app 1.2.6, extension 0.4.6) and QoreX integrations page read; `signArbitrary` message-signing-v1 = ADR-36 plus ML-DSA-87 over `"qorechain-msg-v1|" + chainId + "|" + data`; the FAQ says a contract can verify it with `pqcVerify` over the prefixed bytes.
