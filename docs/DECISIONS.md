# Architectural Decision Records and Open Decisions

Purpose: why the architecture is the way it is, and which choices are still open. Status values:

- **Proposed:** recommended by the agent, not yet approved by the owner.
- **Provisional:** approved in principle but dependent on a Phase 0C gate.
- **Accepted:** approved by the owner.
- **Superseded.**

An agent may not change an ADR's status to Accepted; only the owner does (AGENTS.md).

Format: Context → Options → Decision → Consequences / security implications → Cost.

---

## ADR-01 Upgrade pattern: OZ Transparent proxy + ProxyAdmin — *Proposed*

**Context.** We need a proxy pattern where exactly one external authority controls upgrades and that authority can be swapped to the lock without changing protocol code.

| Option | Pros | Cons |
|---|---|---|
| **A. Transparent proxy + ProxyAdmin (OZ v5)** | Upgrade authority sits entirely outside the implementation; OZ v5 makes the proxy admin immutable (the ProxyAdmin) so authority reduces to `ProxyAdmin.owner`; widely deployed, so adoption is `transferOwnership` | One extra contract; admin-call routing nuance |
| B. UUPS | Cheaper calls; common in new code | Authorisation lives in each implementation. A future implementation without the PQ guard silently removes protection, so every version must embed and re-audit PQ logic |
| C. Beacon | Many proxies, one upgrade | More moving parts; not needed for one demo protocol |
| D. Diamond (EIP-2535) | Modular | Large surface; overkill |

**Decision.** A. B and C are listed as post-MVP integrations (ROADMAP).

**Security implications.** The implementation can still contain its own upgrade path (for example UUPS functions or arbitrary `sstore`/`delegatecall`) that would bypass the ProxyAdmin. This is why the lock's guarantee is scoped by the compatibility condition CI-1…CI-7 (ADR-17, INV-01/02), covered for the demo by INV-13 and for third parties by the preflight (FR-26). It is a documented residual risk.

**Cost.** Low (unmodified OZ).

## ADR-02 External controller that owns ProxyAdmin — *Proposed*

| Option | Notes |
|---|---|
| **A. UpgradeLock owns ProxyAdmin** | Drop-in for existing deployments; reusable; tiny surface |
| B. Embed PQ checks in the implementation (`_authorizeUpgrade`) | Tied to UUPS (see ADR-01 B) |
| C. Custom proxy whose admin path verifies PQ | Custom proxy code; forbidden by our "no custom proxy" principle |
| D. UpgradeLock as proposer/executor of an OZ `TimelockController` that owns ProxyAdmin | Adds delay and cancel for free, but more contracts and roles; candidate for a later version |

**Decision.** A, with one lock per protected proxy and bindings immutable at construction. D is the documented upgrade path for the "timelock" Could item.

**Consequences.** No registry of proxies, so no registration-front-running surface. Customers deploy one lock per proxy (a factory is a Could).

## ADR-03 Signer binding through pqcKeyStatus **plus an immutable key-hash pin** — *Provisional (G0C-06/07/09/10 live PASS; G0C-18 doc PASS; pin added 2026-11-26 by owner directive, QS-F01)*

**Review update 2026-11-26 (QS-F01, owner-directed).** The lock keeps option A (read the key from `pqcKeyStatus(guardian)` every call, with all INV-07 flags) **and** pins `guardianKeyHash = keccak256(pubkey)` immutably at construction; `executeUpgrade` requires `keccak256(pubkey) == guardianKeyHash` (`GuardianKeyMismatch`). This is a hybrid of options A and C: no 2,592-byte storage, PoP and registry flags still enforced, and a registry change after deployment (hijack, rotation) cannot hand authority to another key. Limitation: legitimate rotation, key loss or a mis-pin makes the lock permanently inert and, without an exit path, strands `PA` ownership (ARCHITECTURE §5.4, INV-19, D-12). The fingerprint is computed by the guardian from its own key file, never read from the chain by the deployer.

**Phase 0C update (2026-11-25).** Live `pqcKeyStatus` returns `(true,1,pk[2592],true)` for a registered account (evidence/0C §4). A-03 holds at documentation level: rotation needs the old PQ key. Two refinements were added (see ADR-16): the guardian's PQ key must be registered by its legitimate owner **before** the lock relies on it (first registration can be classical-only, T-37), and it must not share a secret with the classical key (T-38).

| Option | Notes |
|---|---|
| **A. Store only the guardian address; read the key from `pqcKeyStatus` each call** | Follows on-chain rotation; can require PoP; no 2,592-byte storage (≈ 1.7M gas saved) |
| B. Store the public key in the contract | Expensive; does not follow rotation; cannot check PoP |
| C. Store `keccak256(pubkey)` and accept the key in calldata | Cheap, but loses PoP and the registry binding; key substitution is guarded only by the hash |

**Decision.** A. Require `registered && algorithmId == 1 && possessionProven && len == 2592`.

**Consequences.** Without the pin, security would inherit the chain registry's rules: whoever can rotate the guardian's registered key controls upgrades. With the pin, only the pinned key can authorise; the registry can only make the lock inert. A-03 (rotation needs the current PQ key) is confirmed at documentation level (G0C-18). The guardian's QoreChain recovery secret is equivalent to the key (THREAT_MODEL T-17).

## ADR-04 Permissionless submission — *Proposed*

Options: (A) anyone may submit; (B) a whitelisted submitter. B adds a classical-key dependency without adding security, because the signature is the authority. **Decision: A.** Front-running a valid approval only executes the guardian's intended action early (T-09).

**Terminology rule (QS-F06).** *Authorisation* (the guardian's signature) and *submission* (any account relaying it) are different things; permissionless submission is **not** an authorisation bypass, and documents, UI strings, test names and the video never call it an attack or "unauthorised". An **unauthorised upgrade** means a change of the implementation without a valid authorisation. Residual (T-09): the submitter chooses the moment within the deadline, and with several outstanding approvals for the same nonce chooses which one executes. Guardians issue one approval at a time with a short deadline. A `notBefore` field would address timing but changes the message format; not proposed for the MVP.

## ADR-05 Message format: QoreSign v1 envelope with canonical text — *Provisional (library + live-precompile compatibility PASS; wallet signature G0C-17 pending)*

**Phase 0C update.** `@qorechain/qoresign` `messagePqSignBytes(chainId, data)` is byte-identical to the envelope; official and SDK signers verify on the live precompile; raw-byte and wrong-chain signatures are rejected live (evidence/0C §6). Only a QoreX-produced signature remains unobserved.

| Option | Notes |
|---|---|
| **A. `"qorechain-msg-v1|qorechain-diana|"` ‖ canonical ASCII text (ARCHITECTURE §6)** | Matches the platform domain-separation rules (S-09); QoreX can sign it and shows it to the user; human-reviewable; the same bytes can be signed by the CLI |
| B. Raw `abi.encodePacked` (workshop style) | Violates "never sign raw bytes without a prefix" (S-09); QoreX cannot produce it; opaque to the user |
| C. EIP-712-style typed hash | Not supported by QoreX ML-DSA signing; hashing first adds nothing for ML-DSA |

**Decision.** A. If G0C-17 shows QoreX produces different bytes or uses a different key, the CLI path (SDK `pqcSign` over the same envelope) stays the canonical signer and the console uses "paste signature". The message format does not change.

**Cost.** Building hex strings on chain was estimated at 20–40k gas. **Measured at H3: 74,389 gas** for a typical 461-byte message (OZ `Strings` hex loops dominate). That is higher than estimated but acceptable: the projected `executeUpgrade` total is about 450–480k against the 600k NFR-05 ceiling. A cheaper hex encoder is an optional K-stage optimisation (it would add assembly, so only with tests and review).

## ADR-06 Replay protection: sequential nonce + timestamp deadline + full domain binding — *Proposed*

A sequential nonce (one approval valid at a time) is simpler than a bitmap and matches the upgrade cadence. The deadline uses `block.timestamp` because block time on diana is variable (≈1.3 s). The nonce is incremented before the external call.

## ADR-07 Bind the implementation code hash and the calldata hash — *Proposed*

The approval includes `EXTCODEHASH(implementation)`, computed at execution, and `keccak256(data)`. This defeats address reuse/metamorphic redeploys and calldata substitution (for example a malicious reinitialiser). `value` is always 0 (non-payable).

## ADR-08 Fail-closed precompile wrapper with exact decoding — *Provisional → candidate Accepted (G0C-01…07 live PASS)*

**Review correction 2026-11-26 (QS-F05).** The earlier text said `abi.decode` "reverts on malformed input" and sufficed for `pqcKeyStatus`. A local experiment (E-17, solc 0.8.28) showed that is **false for non-canonical input**: `abi.decode` rejects bool = 2, `uint8` = 256 and truncation, but **accepts trailing bytes, a non-canonical dynamic-bytes offset and non-zero padding**. Decision: **one** shared routine for both precompiles and for `status()`: bounded assembly `staticcall` (32 B for `pqcVerify`, 4096 B for `pqcKeyStatus`), `UNAVAILABLE` for failed/empty, `MALFORMED` for over-bound or any non-canonical shape, and **canonical-only decoding** as specified in ARCHITECTURE §5.2 (exact length `0xa0 + ceil32(L)`, offset exactly `0x80`, bools 0/1, algorithm ≤ 255, zero padding). Property test: re-encoding every accepted return reproduces the bytes. `pqcVerify` requires exactly 32 bytes and the word 1. Check lengths (pubkey 2592, sig 4627) before calling. Do not rely on typed-interface behaviour (SOURCES X-04).

**Original text, superseded where it conflicts:** use a low-level `staticcall` and require `ok`; for `pqcVerify` require `ret.length == 32` and a word exactly 0 or 1.

**Phase 0C refinements (live evidence):**
- Observed shapes: `pqcVerify` → exactly 32 bytes (0 or 1); `pqcKeyStatus` → 160 bytes (unregistered) or 2752 bytes (registered, 2592-byte key); out-of-gas or malformed input → `ok == false` with empty data; an inactive address → `ok == true`, empty data. `pqcVerify` returns `false` (no revert) for wrong-length keys/signatures.
- **Bound the returndata copy.** Use assembly `staticcall` with a fixed output buffer (32 bytes for `pqcVerify`; ≤ 4096 bytes for `pqcKeyStatus`) rather than copying unbounded returndata into memory; Foundry's linter flags the unbounded pattern as a return-bomb risk. The precompile is trusted platform code, so this is defence in depth.
- Callers must give the inner call enough gas: ≈ 90k for `pqcVerify` with a ~7.8 KB call, ≈ 3k for `pqcKeyStatus`. A low-gas submission fails closed; do not forward a fixed gas stipend.
- **Simulation method:** state-override `eth_call` does **not** dispatch precompiles for inner contract calls (X-07). Tests and Attack-lab simulations must use real deployed contracts or creation-context `eth_call`.

## ADR-09 Single-step execution in the MVP; timelock is Could — *Proposed*

A timelock adds detection time if the guardian key is compromised, but costs a second transaction, extra state, cancel semantics and UI. Given about four build days, single-step plus FR-13 cancel (Should) is the trade-off. Revisit at milestone D if the schedule allows.

## ADR-10 Non-upgradeable lock with no owner — *Proposed*

The lock itself is immutable. A bug fix means deploying a new lock and moving `ProxyAdmin` ownership, which requires the PQ-approved exit (FR-15, Could). **Consequence for the MVP:** without FR-15, a lock bug that blocks upgrades is permanent for that demo deployment. That is acceptable on testnet; FR-15 must exist before any production use (ROADMAP).

## ADR-11 Test cryptography: three tiers — *Proposed*

1. **Mocked precompile** (`vm.etch`) for logic, malformed returns and gas edge cases.
2. **Genuine offline ML-DSA-87:** fixtures generated by a checked-in Node script with `@qorechain/sdk`. Tests load signatures with `vm.readFile` (`fs_permissions` read-only on `test/vectors`), and a "fixture-verifying" mock returns true only for the exact `(pk, sig, msg)` triples the SDK verified. The ffi-based real verifier (as PQ Permit reportedly does, S-23) is an option only if fixtures prove insufficient: ffi executes arbitrary commands and stays disabled by default.
3. **Live diana** via `eth_call` and transactions (TESTING_STRATEGY.md).

## ADR-12 Off-chain stack: TypeScript CLI + Vite/React/viem static console, no backend — *Proposed*

Rejected options: Next.js (SSR is unnecessary), a backend relayer (secrets and ops burden), and an indexer (event history is small; read logs directly).

## ADR-13 Agent skills: canonical in `.agents/skills`, Claude stubs in `.claude/skills` — *Proposed*

Codex discovers `.agents/skills` and Claude Code discovers `.claude/skills` (S-17, S-18). Windows Git symlinks are unreliable (`core.symlinks` unset on this machine). So each Claude skill is a short stub with identical frontmatter that instructs the agent to read the canonical file. The `milestone` skill's session-end check includes keeping the frontmatter in sync.

## ADR-15 Do not use `@qorechain/evm` precompile helpers or ABI — *Proposed (new, Phase 0C)*

**Context.** `@qorechain/evm` 0.14.0 ships `IQORE_PQC_ABI` and a `pqcKeyStatus()` helper with **3 outputs** (no `possessionProven`) and mixed-case precompile addresses (evidence/0C §6). Using it would silently drop the PoP flag our INV-07 relies on.

**Decision.** Keep our own minimal ABI (`IQorePQC`, 4 outputs, lowercase addresses). `@qorechain/evm` is not a dependency of the MVP. Window helpers come from `@qorechain/sdk`. Revisit only if a gate needs something it uniquely provides. Report the stale ABI to QoreChain (owner action, optional).

## ADR-16 Guardian key hygiene as a deployment precondition — *Proposed (new, Phase 0C)*

**Context.** First registration of a PQ key may be signed classically; PoP only proves possession of the *new* key; and the standard PQ key derivation binds to the mnemonic (G0C-18).

**Decision.** The deployment script (D0) must check, and the docs must state, that: (1) `pqcKeyStatus(guardian) == (true, 1, len 2592, true)` **before** the lock is deployed; (2) the guardian's registration was performed by the legitimate owner before any exposure of its classical key (operational attestation recorded in `deployments.json`); (3) the guardian PQ key is independent of the classical secret (no shared mnemonic; use an independent PQC secret or recovery code); (4) no social-recovery guardians are enrolled for the guardian account other than people who may hold full authority; (5) the guardian account is not the deployer/relayer account (D-09).

**Resolved 2026-11-26 (owner directive, QS-F01):** the lock **does** pin `keccak256(guardianPubkey)` immutably (ADR-03, INV-19e). Cost accepted: no on-chain key rotation without redeploying the lock or a PQ-approved exit (FR-15, D-12). Operational rule: never rotate the guardian's PQ key while a lock is live.

## ADR-14 Testnet only — *Accepted by constraint (rules + S-05)*

The precompiles are inactive on mainnet, so a lock there would be inert (fail closed) and upgrades would be impossible. No mainnet deployment.

## ADR-17 Scope of the upgrade guarantee: path unconditional, slot conditional — *Accepted (owner, 2026-11-26; QS-F02)*

**Context.** The lock owns `ProxyAdmin`, so it controls only the ProxyAdmin path. An implementation with its own upgrade or slot-writing path can bypass it, and `L` cannot inspect code.

**Decision.** INV-01 is split: (a) the **path guarantee** holds unconditionally; (b) the **slot guarantee** and INV-02 hold under the **compatibility condition** CI-1…CI-7 (INVARIANTS.md). Claims in README, SECURITY, the console and the video use the scoped wording ("for compatible implementations without alternate upgrade paths"). The guardian's approval is the compatibility attestation; the preflight is advisory; the **current** implementation is scanned before arming (ARM-5b). A hazardous implementation approved by the guardian is covered by T-22 (residual), not by the lock.

**Options rejected.** Enforcing compatibility on chain (bytecode scanning is incomplete and expensive); switching to a different proxy type (does not remove the problem, ADR-01).

**Cost.** Documentation and tests only (TC-I01, TC-X01, PF-01…05).

## ADR-18 Authorised reinitialisation only — *Accepted (owner, 2026-11-26; QS-F03)*

**Context.** `reinitializer(2)` alone lets *anyone* call `initializeV2` after an upgrade whose calldata did not include it (empty data), or before it ran. `ProxyAdmin` itself cannot call implementation functions through a transparent proxy (`ProxyDeniedAdminAccess`, OZ v5.6.1, E-16), so a missed initialisation could never be repaired by the admin either.

**Decision.** Every reinitialiser in demo implementations is guarded by `onlyProxyAdmin` (`msg.sender == ERC1967Utils.getAdmin()`, a read of the admin slot, not a write) **and** `reinitializer(n)`. During `PA.upgradeAndCall` the proxy delegatecalls with `msg.sender == PA`, so the initialiser runs only through an approved upgrade. Functions that depend on V2 state revert `NotInitializedV2` until `_getInitializedVersion() >= 2`. The implementation contract itself stays locked by `_disableInitializers()`. Consequence (verified at H5 with the real demos, TC-I07): an approved upgrade to V2 must carry the `initializeV2` calldata, otherwise deposits fail closed while withdrawals stay open, and the only repair is a further approved upgrade to the same implementation carrying that calldata (a new approval and nonce); the approval UI and the preflight warn when a version exposing a reinitialiser is approved with empty data.

**Tests.** TC-I05…I10 (direct-call rejection matrix), LV-10.

## ADR-19 Verify the real binding before arming — *Accepted (owner, 2026-11-26; QS-F04)*

**Context.** `PA.transferOwnership(L)` is single-step and irreversible, and the lock can read neither the proxy's admin slot nor its initialisation state on chain, so a misbound lock would be permanent and silent.

**Decision.** The deployment script (and a standalone `arm` check) runs ARM-1…ARM-10 (ARCHITECTURE §5.3) before and after the transfer, covering the actual proxy/admin binding, expected implementation, initialisation state and ownership, the key pin and an `eth_call` rehearsal. Any failure aborts. The constructor additionally rejects obviously invalid wiring on chain (no code, `proxyAdmin == proxy`, chain id, key mismatch if A-06 holds). Proposed INV-20.

**Options rejected.** An on-chain `arm()` function in the lock (adds a mutating function and a trusted caller, violating INV-10 and NFR-04); `Ownable2Step` (not what OZ's `ProxyAdmin` uses).

**Amendment — *Accepted for the testnet MVP* (owner, 2026-11-27; SG2-M04, as amended after the SG-2R review).** The original ARM-9 (a pre-transfer `eth_call` of the real lock returning `InvalidPqcSignature`) cannot pass: the lock's owner pre-check answers `AdminNotOwnedByLock` first, and that pre-check and the constructor key check are kept (owner instruction). Replaced by: ARM-8b (the real lock, unarmed, answers exactly `AdminNotOwnedByLock`), ARM-9/9c (a rehearsal twin with the same build, guardian and key pin on a throwaway proxy, armed, refuses a junk approval at `pqcVerify` and executes a genuine guardian approval), ARM-9d (live public-fixture verification), and ARM-11 after the transfer (the real lock refuses a junk approval at `pqcVerify`). What this does not prove before the transfer and the residual risks are listed in ARCHITECTURE §5.3. Rejected alternatives: state-override simulation (X-07: precompiles are not dispatched); moving the owner pre-check behind the signature check (a contract change against the owner instruction); removing the constructor check. ADR-19's status is unchanged; INV-20's wording ("ARM-1…ARM-9 all pass") is unchanged and now refers to the revised checks.

As accepted, the amendment also includes: ARM-4 requires the proxy's **immutable** admin, as well as the admin slot, to be the bound ProxyAdmin; ARM-8b, ARM-9 and ARM-11 require the **exact** argument-free error; and the **K2 pre-transfer gates K2-1…K2-9** (ARCHITECTURE §5.3: creation bytecode, constructor arguments, deployment provenance, initial V1 state, genuine V1→V2 approval, receipt, events, resulting V2 state, plus ARM-5b and ARM-9d) are mandatory. `armingGate` alone does not authorise the transfer: the K2 gates are not built. The acceptance is limited to the testnet MVP. It is not a release clearance, and the residual risks of the irreversible transfer (§5.3) still need the owner's acceptance before D5. INV-20 was not edited at that time; the K2 gates were requirements in addition to it. *Note (agent, 2026-11-27, owner-directed):* the gates are now implemented in `tools/src/k2` (local tests only) and INV-20 includes them.

## ADR-21 Testnet single-operator verification for K2 — *Deferred (owner, 2026-11-27); not implemented*

**Context.** INV-20 requires two independent sources. Every public diana interface is one operator (SOURCES E-32/E-33); a self-run node is the documented independent route and needs 4 cores, 16 GB RAM and 500 GB disk.

**Proposal.** An explicit, testnet-only mode that is **never** described as independent, recorded as `T3-single-operator`. It uses (a) local transaction authentication (implemented for both modes), (b) consistency between the operator's EVM JSON-RPC and its CometBFT RPC/REST stack (block hash = CometBFT block hash, `stateRoot` = `app_hash`, transaction result, code, storage), and (c) preferably a CometBFT light client (≥ 2/3 validator signatures; transaction inclusion, results and logs via `data_hash` and `last_results_hash`; storage via ICS23 proofs). Calls (`eth_call`) cannot be cross-checked this way.

**Residual risk the owner would accept.** Without (c): a compromised edge or node that answers consistently on both stacks. With (c): the validator set, which here is probably the operator itself, already a platform-trust assumption. Not usable on mainnet.

**Alternative (recommended for the submission).** Keep the two-source gate. Deploy live and rehearse live on the twin; do not transfer the real ProxyAdmin. Analysis: [K2 adversarial self-review](reviews/2026-11-27-K2-adversarial.md).


## ADR-22 Disposable demonstration stack for the submission — *Accepted (owner, 2026-11-27)*

**Context.** A K2-gated real deployment needs two independent sources; diana offers one operator (SOURCES E-32/E-33). The submission needs a live demonstration.

**Decision.** Deploy a **disposable demonstration stack** (own proxy, ProxyAdmin and lock, demo vaults, no user funds) with a scoped, single-operator sender; demonstrate on it. Do **not** transfer a real ProxyAdmin. All K2 gates are preserved unchanged. ADR-21 (single-operator K2 mode) and running an independent node are **deferred**.

**Consequences.** Every live claim is about the demonstration stack and states the single-operator trust assumption (ARCHITECTURE §5.3). The record schema differs from K2's and the K2 gate rejects it. **Scope (owner, 2026-11-27):** INV-20 now states that the demonstration stack's throwaway transfer, like the K2 twin's, is outside it, and only under the conditions it lists; the real transfer and the K2 gates are unchanged. **Implementation (2026-11-27):** the demo proxy's owner is a fixed marker address that the K2 plan rejects, and the sender acts only on stacks carrying it and matching their creation transactions. Live sending is implemented behind explicit gates (DEPLOYMENT §3d); running it needs the owner's approval per funded step.


## ADR-20 MVP console: one page, optional browser signing — *Accepted (owner, 2026-11-26)*

**Decision.** The initial MVP console is **one static page** with three sections: Overview, Attack lab, Evidence. No router, no wallet needed to use it. Browser signing and submission via QoreX are **optional** (Could): they are built only after the page, the CLI approve/submit path and the evidence are complete, and never gate a release. The ladder step "reduce to one page" (SDLC §5 step 4) is therefore the plan, not a fallback.

**Consequences.** Simpler to build (about 5 h instead of 8), fewer states to test, no QoreX dependency for the MVP. The "How it works" content becomes a collapsible panel of the same page. FR-33 and FR-34 move to Could/Should respectively (PRODUCT_REQUIREMENTS).

---

## Open decisions (owner)

**2026-11-25: the owner directed D-01, D-03, D-05, D-08 and D-09 as *proposed* decisions** (recorded below with consequences). They stay *Proposed* until the owner formally accepts them at milestone D; agents already plan against them. **2026-11-26: the owner also directed D-10 (key-hash pin, INV-19 accepted) and D-11 (single-page MVP).** **2026-11-26 (milestone D/E/F approval): the owner accepted ADR-17…ADR-20, INV-19 and INV-20, and D-10/D-11; D-12 is decided as "defer the exit mechanism; disclose the permanent key-loss and rotation limitations".** Statuses recorded on the owner's instruction.

| ID | Decision | Options | Recommendation | Needed by |
|---|---|---|---|---|
| D-01 **(owner-proposed: reusable upgrade-security infrastructure, not DAO governance)** | **Differentiation vs workshop QDayVault and Conclave** (Conclave runs its own contract behind a DAO-owned proxy, S-20) | (a) Keep UpgradeLock as specified and lead with "drop-in for any existing OZ proxy" + code-hash/calldata binding + preflight; (b) add the timelock + cancel to strengthen the story; (c) re-scope the product | **(a).** Positioning rule: QorSentinel never presents itself as a DAO, voting or treasury product; the pitch is a reusable controller that any existing OZ proxy adopts with one `transferOwnership`. (b) is dropped from the MVP by D-05; timelock stays post-MVP | Milestone D |
| D-02 | Guardian signing path for the demo | (a) QoreX `signArbitrary` (best UX, unproven); (b) CLI with an SDK key file (proven offline) | Build (b) first, add (a) if G0C-17 passes | After G0C-17 |
| D-03 **(owner-proposed: Apache-2.0)** | Licence | MIT or Apache-2.0 | **Apache-2.0** (patent grant; matches the QoreChain SDK and workshop). `LICENSE` file in the first commit | Milestone G (first commit) |
| D-04 | Product name collision with "Quantum Sentinel" / "Sentinel" (PQ AI Agents entries, S-24) | Keep "QorSentinel"; or lead with "UpgradeLock" | Keep the name; title the project page "QorSentinel UpgradeLock" | Milestone S |
| D-05 **(owner-proposed: defer optional cancellation and application-level guardian replacement)** | Include FR-13 cancel and FR-14 guardian rotation in the MVP | Yes / No | **Deferred (Won't for the MVP).** Key changes use on-chain `MsgRotatePQCKey` (the lock follows `pqcKeyStatus`). An unused approval is bounded by its short deadline. Consequence: `guardian` stays immutable and the lock has exactly one mutating function | Milestone D |
| D-06 | Hosting | GitHub Pages / Vercel | GitHub Pages (no extra account) | Milestone M |
| D-07 | Repository initialisation and remote | Local `git init` now; GitHub public repo creation | Initialise at milestone G after approval; the owner creates the GitHub repo | Milestone G |
| D-08 **(owner-proposed: target Best AI-Native Build)** | Target Best AI-Native Build (AI_USAGE.md) | Yes / No | **Yes.** Create `AI_USAGE.md` at milestone G and keep it current; tick the AI-native option on the project form (S-03) | Milestone G |
| D-10 **(owner-directed 2026-11-26: accept INV-19 with the immutable guardian key-hash pin)** | Pin `keccak256(guardianPubkey)` in the lock | Pin / no pin | **Pin** (decided by the owner; ADR-03, ADR-16, INV-06/09/19). Cost: rotation or key loss strands `PA` ownership unless D-12 adds an exit path | Milestone D (record) |
| D-11 **(owner-directed 2026-11-26: single-page MVP, optional browser signing)** | Console scope | One page / multi-screen | **One page** (ADR-20) | Milestone F (record) |
| D-13 **(owner-decided 2026-11-26: require the expected code hash when signing)** | `--expect-codehash` for deployment and demo signing | Optional / required | **Required** by the `approve` CLI and library; computed from a local build, never from the RPC (DEPLOYMENT §3a, FR-23) | Milestone J (record) |
| D-12 **(owner-decided 2026-11-26: defer the exit mechanism; disclose permanent key-loss and rotation limits)** | **Exit path (FR-15) priority** given the pinned key | (a) keep Could (document the limit); (b) raise to Should: a PQ-approved `releaseAdmin(newOwner)` action, which is a second mutating function, changes INV-10 and needs its own message action, tests and review; (c) Won't | **(a) for the 30 Nov submission**, with the limit stated in README/SECURITY; (b) is the first post-MVP item. (b) before submission only if the owner accepts about +4 h and the INV-10/INV-09 edits | Milestone E (SG-1) |
| D-09 **(owner-proposed: separate guardian and deployer accounts)** | Accounts | Separate deployer, guardian and relayer accounts vs a single account | **Separate guardian and deployer/relayer** (the attack demo needs the "leaked classical key" to be a key other than the guardian's), with an independent guardian PQ secret (ADR-16) | Phase 0C account gates |
