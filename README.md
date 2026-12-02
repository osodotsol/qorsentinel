# QorSentinel — UpgradeLock

**Protect the code behind the contract.**

> **Status (2026-12-02): a working testnet project, not production software.** Built for *Build Before Q-Day: The QoreChain Developer Fest* (category **Post-Quantum dApp**), on the QoreChain **diana testnet** only.
>
> - **Contracts:** `UpgradeLock`, its libraries and the demo vaults ([`contracts/`](contracts/)); unchanged since the SG-2 review commit `f83b521`.
> - **Live evidence:** on 2026-11-30 the nine recorded scenarios ran on a disposable diana stack and all nine matched: a genuine approved V1 → V2 upgrade succeeded; the classical admin key, a forged signature, an approval reused for other software, altered calldata, a replayed approval and a repeated initialiser were refused; a transfer outside the scoped EVM window was refused by the network. Evidence: [demo-evidence-diana-2026-11-30.json](docs/evidence/DEMO/demo-evidence-diana-2026-11-30.json); handoff: [BACKEND_HANDOFF.md](docs/BACKEND_HANDOFF.md).
> - **Website ([`frontend/`](frontend/)):** a static React app with a landing page and a five-section console (Overview, Contracts, Secure Updates, Security Lab, Verification). It reads the diana testnet live, prepares **unsigned** upgrade requests for offline approval, replays the recorded scenarios and serves the evidence file. It works on one **preconfigured testnet workspace** (the demonstration vault, operated by this project). It cannot sign, approve or send anything, has no customer onboarding, and has not been published to a public URL yet: run it locally ([Quick start](#quick-start)).
> - **Assurance:** AI-assisted reviews (SG-2 Codex, SG-2R ChatGPT, round-4 Codex on the sender) are scoped reviews, not audits or clearances ([review record](docs/reviews/README.md)). QCAI Stage 1 (automated) is complete: 85/100, four findings, all analysed ([docs/AUDIT.md](docs/AUDIT.md)). **QCAI Stage 2 was attempted and is incomplete: the auditor produced no report, so none exists and none is claimed.** There is **no independent professional audit**. The QoreX `signArbitrary` browser-signing path has **not** been tested.

## The problem

Whoever holds a protocol's upgrade key can replace its code. That key is an ECDSA key, which can be stolen today and recovered by a quantum computer tomorrow. On QoreChain, EVM windows already bound what a stolen ECDSA key can send, but they do not decide whether a particular call to an allowed contract, such as an upgrade, is legitimate.

## The idea

**UpgradeLock** becomes the sole owner of an OpenZeppelin `ProxyAdmin`. It performs an upgrade only if the guardian has signed, with **ML-DSA-87**, an approval of *exactly* that upgrade: proxy, implementation address and code hash, init calldata, nonce, deadline, chain and lock. The contract checks the signature on chain with QoreChain's `pqcVerify` precompile, against the guardian key it reads from `pqcKeyStatus` (registered and possession-proven). The lock also pins the hash of the guardian's public key at deployment, so a later change in the key registry cannot hand authority to another key. Anyone may *submit* an approved upgrade (a permitted submission); nobody can *authorise* one except the guardian.

Demonstrated live on diana on 2026-11-30 (disposable stack; see the status above):

- ✅ a legitimate PQ-approved upgrade succeeds, even when a stranger relays it;
- ❌ the old admin's classical key cannot upgrade;
- ❌ a modified implementation or modified calldata is refused;
- ❌ a replayed approval is refused;
- ❌ the initialiser of the new version cannot be called directly;
- ❌ a call outside the scoped EVM window is refused;
- every refusal leaves the protected contract unchanged.

**Scope of the guarantee:** these hold for implementations without alternate upgrade paths (no UUPS surface, no writes to the proxy's admin or implementation slots, no caller-steerable `delegatecall`, no reachable `SELFDESTRUCT`) and for a proxy that was verified before the lock was armed. The lock controls the `ProxyAdmin` path; it cannot inspect code. Details: [docs/INVARIANTS.md](docs/INVARIANTS.md).

## What is in the repository

| Path | Contents |
|---|---|
| [`contracts/`](contracts/) | Foundry project: `UpgradeLock`, `PqcPrecompiles`, `ApprovalMessage`, demo vaults V1/V2, and the test suite (unit, fuzz, invariant, genuine-signature T2, regression) |
| [`tools/`](tools/) | TypeScript command-line tools: canonical approval message, offline `approve`, guardian `fingerprint`, scoped-window tool, arming checks, deployment gate (K2), demonstration sender; their tests |
| [`frontend/`](frontend/) | The website (Vite, React, TypeScript, viem): landing page and console. Static; reads the committed evidence file at build time |
| [`docs/`](docs/INDEX.md) | Requirements, architecture, invariants, threat model, decisions, evidence, reviews, [audit record](docs/AUDIT.md) |
| `AGENTS.md`, `.agents/`, `.claude/` | The rules and skills the AI agents worked under ([AI_USAGE.md](AI_USAGE.md)) |

## Quick start

**Prerequisites.** Linux, macOS or Windows with WSL (the project was built and tested in WSL Ubuntu); Git; Node.js 22.12 or newer (CI uses 22.23.5); [Foundry](https://book.getfoundry.sh/) **1.10.0** (it downloads solc 0.8.28 itself). Everything runs against the testnet; no key, account or funds are needed for the steps below. **On Windows, clone into the WSL home directory (for example `~/qorsentinel`), not under `/mnt/c`:** on the Windows-mounted drive each command-line start-up in the tools' tests took one to two minutes (against two to four seconds on the WSL filesystem), enough to make one time-limited test fail (see [Testing](#testing)).

```bash
git clone --recurse-submodules <repository-url> qorsentinel   # the two Solidity libraries are submodules
cd qorsentinel

# contracts
cd contracts && forge build && cd ..

# tools (the frontend's unit tests also run through the tools' installed `tsx`)
cd tools && npm ci --ignore-scripts && cd ..

# website
cd frontend && npm ci
npm run dev        # http://localhost:5173  (landing page; "Launch App" opens the console)
```

Production build and local preview of the static site: `npm run build` then `npm run preview` (http://localhost:4173), both in `frontend/`. The console reads `https://evm-testnet.qore.host` from the browser; without network access it shows the recorded values and says so.

**Using the console.** Overview shows live upgrade-protection status. Contracts shows the protected Vault Contract and its settings. Secure Updates → New Update checks a new software address on the network and exports an **unsigned request** (`.json`) for the Security Approver. The approver verifies it and signs it **offline** with the command-line tool (`cd tools && npm run approve`; the exported request contains the exact command), and the signed approval is submitted with external tooling. Security Lab replays the nine recorded scenarios. Verification lists transactions, contracts, assurance and limitations, and downloads the evidence file. "Load Example" fills the form with the verified V2 address (a same-software reinstall) so the workflow can be tried end to end.

## Testing

Run in WSL or Linux. Results of the 2026-12-02 run are in the right-hand column.

| What | Command | Result |
|---|---|---|
| Contracts: build, format, all tests (unit, fuzz 256 runs, invariants, genuine ML-DSA-87 signatures, regressions) | `cd contracts && forge build && forge fmt --check && forge test` | **201 passed, 0 failed** (13 suites) |
| Tools: typecheck, lint, format, unit and local tests | `cd tools && npm run typecheck && npm run lint && npm run format:check && npm test` | typecheck, lint, format clean; **158 passed, 0 failed** from the WSL filesystem (3.5 min). On the Windows-mounted `/mnt/c` drive 157 of 158: one time-limited test (`window.test.ts`, "a stalled broadcast endpoint ends the command") fails because starting the CLI takes 1 to 2 minutes there; it passes in 12.6 s from the WSL filesystem |
| Tools: end-to-end against a local node (needs Foundry's `anvil`) | `cd tools && npm run test:e2e` | not part of this run (CI job `local-integration`) |
| Website: typecheck, unit tests (request preparation, export gate, routes, Security Lab wording), production build | `cd frontend && npm run typecheck && npm test && npm run build` | typecheck clean; **16 passed, 0 failed**; production build succeeded |

Test tiers: **T1** mocked precompiles, **T2** genuine ML-DSA-87 verified offline, **T3** live diana. The scripted browser checks that exercised the website (headless Edge against the production build, read-only live reads) are described in [PROGRESS.md](PROGRESS.md); they are not part of the repository's test commands.

## Reproduce the evidence

1. **Evidence file integrity.** `sha256sum docs/evidence/DEMO/demo-evidence-diana-2026-11-30.json` must print `447cd349b4b5a0b770fe3057c96308732a065e8e7356d8b2922d5be5b9af94ff`. The Verification page recomputes the same hash in your browser.
2. **Audited source.** With Foundry 1.10.0 and the pinned submodules, `cd contracts && forge flatten src/UpgradeLock.sol | sha256sum` must print `0641ba95d54ed60cf7446dd3ecb358d5be919676ffdb50dd41a53af04229067a` (the file given to QCAI Stage 1; see [docs/AUDIT.md](docs/AUDIT.md)). The Stage 1 report is [docs/audit/2026-12-02-stage1.pdf](docs/audit/2026-12-02-stage1.pdf) (SHA-256 `39e7503a4109e59d2c4558c101076dedf0db54033fc77eb0ec87c3181155fc7d`).
3. **Live, read-only checks of the real verifier.** `cd tools && npm run live:verify` asks diana's `pqcVerify` precompile about the committed fixtures with `eth_call` only (no key, no transaction) and compares its answers with the SDK's.
4. **Live state.** The Overview page shows the same kind of reads live: the lock owns the ProxyAdmin, the verifier responds, and the guardian key is registered and matches the pinned hash. Addresses are in [BACKEND_HANDOFF.md](docs/BACKEND_HANDOFF.md).
5. **Re-running the live scenarios** needs funded testnet keys and owner approvals and is **not** reproducible from a clean checkout; the recorded results and their transaction hashes are in the evidence file.

## Security & Verification

**No independent professional audit. QCAI Stage 1 is complete; QCAI Stage 2 was attempted and is incomplete (no report; see [docs/AUDIT.md](docs/AUDIT.md)). The live results come from a disposable, single-operator testnet stack that was not K2-gated; the contract and tool tests are local (T1 mocked, T2 genuine offline).**

| Topic | Summary | Evidence |
|---|---|---|
| What is enforced | Upgrades through the `ProxyAdmin` need an ML-DSA-87 approval of the exact upgrade, under the pinned guardian key; conditions apply | [Invariants](docs/INVARIANTS.md), [threat model](docs/THREAT_MODEL.md), [security policy](SECURITY.md) |
| Reviews | An independent review of the contracts and tools (Codex, SG-2): no Critical or High, four Medium, two Low; remediated. An external AI review of that remediation (static): further fixes. A follow-up of those fixes accepted the scoped remediation, with no live clearance (as reported by the owner). **The K2 code has no independent review**; an adversarial self-review found and fixed 14 defects ([report](docs/reviews/2026-11-27-K2-adversarial.md)) | [Review record](docs/reviews/README.md) |
| Contract tests | 201 tests (the 193 of the SG-2R runs plus 8 QCAI Stage 1 regression tests, 2026-12-02); fuzz and invariants; 100% coverage of the six `src` units as of the SG-2R runs; no contract source change since those runs | [SG-2R evidence](docs/evidence/SG2R/README.md), [AUDIT.md](docs/AUDIT.md) |
| QCAI automated assessment | **Stage 1** (2026-12-02, "Ethereum (EVM/Solidity)" setting): score 85/100, risk MEDIUM, four findings (two Medium, one Low, one Informational), each analysed with evidence in [docs/AUDIT.md](docs/AUDIT.md): two intentional design, one false positive, one mitigated; no contract change. **Stage 2: attempted and incomplete.** The auditor returned to "Awaiting Input" without a report and the audit search found none, so there is no Stage 2 report; no exemption or successful Stage 2 is claimed. QCAI is an automated AI assessment, not an independent professional audit. Report: [Stage 1 PDF](docs/audit/2026-12-02-stage1.pdf) | [docs/AUDIT.md](docs/AUDIT.md) |
| Tool tests | 158 unit and local-node tests (all pass on the WSL filesystem), with negative cases for every K2 gate (not for every check inside them) | [K2 evidence](docs/evidence/K2/README.md), [K2 review evidence](docs/evidence/K2-review/README.md) |
| Website | Unit tests for request preparation (fail-closed checks, expiry gate, exact export schema), routes and Security Lab attribution; a scripted headless-browser pass against the production build with read-only live reads. **Not reviewed by anyone else.** The browser never signs or sends | [PROGRESS.md](PROGRESS.md) |
| Mutation testing | Retained **with two limits**: a transient failure can count as a kill, and a failed run's size is not compared with the baseline. Surviving mutants are classified by the implementer | [Dispositions](docs/reviews/2026-11-27-SG2R-ChatGPT-dispositions.md), [survivors](docs/evidence/SG2R/systematic-mutation.md) |
| Arming and deployment gates | Before the irreversible ownership transfer: ARM-1…ARM-9 and K2-1…K2-9, from two agreeing sources; the tools never send the transfer | [Architecture §5.3](docs/ARCHITECTURE.md), [deployment §3c](docs/DEPLOYMENT.md) |
| Live demonstration (done 2026-11-30) | A **disposable demonstration stack** on diana, deployed and exercised by the demonstration sender: nine scenarios, nine matched. It is **not K2-gated** and trusts **one operator** for chain facts; a K2-gated deployment was **not** performed. The precompile behaviour inside a mined lock creation (A-06) held on this stack | [ADR-22](docs/DECISIONS.md), [evidence](docs/evidence/DEMO/README.md), [architecture §5.3](docs/ARCHITECTURE.md) |
| Static analysis and secrets | Slither findings recorded (K1). Gitleaks 8.30.1 on the full history (2026-12-02): no leaks with 11 commit-pinned exceptions, each a public value (key hashes, a chain id), independently confirmed; plus a regex scan of the tree and history for keys, mnemonics, tokens and recovery codes: none. The deployment and guardian key files live outside the repository | [K1 evidence](docs/evidence/K1/README.md) |
| Open | QCAI Stage 2 incomplete (no report); no independent professional audit; no public hosting yet; QoreX `signArbitrary` untested; single guardian and no exit path; K2 deployment gate not completed for a real deployment; the website has had no independent review | [Progress](PROGRESS.md), [security policy](SECURITY.md) |

## Documentation

Start at [docs/INDEX.md](docs/INDEX.md). Key documents: [requirements](docs/PRODUCT_REQUIREMENTS.md), [architecture](docs/ARCHITECTURE.md), [threat model](docs/THREAT_MODEL.md), [invariants](docs/INVARIANTS.md), [testing](docs/TESTING_STRATEGY.md), [plan](docs/SDLC.md), [progress](PROGRESS.md).

## Limitations (by design)

Testnet only: the PQC precompiles are not active on QoreChain mainnet, so the lock fails closed there; do not deploy it to mainnet. Authorisation is not code review: an approved implementation can still be malicious. There is a single guardian (the Security Approver) whose key hash is pinned: rotating or losing that key makes the lock permanently inert and, in the MVP, strands upgrade authority (multi-guardian and an exit path are on the [roadmap](ROADMAP.md)). Protection covers the `ProxyAdmin` upgrade path of compatible contracts only, not other bugs in a contract. Every chain fact on the website comes from one public endpoint. The website works on one preconfigured workspace: there is no customer onboarding, no wallet connection, and no browser signing or execution; a feasibility study of QoreX integration is in [docs/ONBOARDING_FEASIBILITY.md](docs/ONBOARDING_FEASIBILITY.md). The work has not been independently audited; the automated QCAI assessment (Stage 1 complete, Stage 2 incomplete) is recorded in [docs/AUDIT.md](docs/AUDIT.md). See [Security & Verification](#security--verification) and [SECURITY.md](SECURITY.md).

## Credits

- QoreChain Workshop 2 `01-qday-vault` (Apache-2.0): technical reference only; no code copied.
- [OpenZeppelin Contracts](https://github.com/OpenZeppelin/openzeppelin-contracts) 5.6.1 (MIT) and [forge-std](https://github.com/foundry-rs/forge-std) 1.17.0 (MIT/Apache-2.0), as pinned git submodules; [Foundry](https://github.com/foundry-rs/foundry) (MIT/Apache-2.0).
- QoreChain `@qorechain/sdk` 0.14.0 and `@qorechain/qoresign` 0.2.0 (Apache-2.0) in the tools.
- Website: React, Vite, viem (MIT); fonts Space Grotesk, Geist and IBM Plex Mono via `@fontsource` packages (OFL-1.1).
- Exact versions and licences: [docs/TECH_STACK.md](docs/TECH_STACK.md) and the `package-lock.json` files.

## AI-assisted development

This project is developed with AI agents (Claude Code for implementation, Codex for independent review, ChatGPT for planning) under human approval gates. See [docs/AGENT_GOVERNANCE.md](docs/AGENT_GOVERNANCE.md). [AI_USAGE.md](AI_USAGE.md) documents the workflow and the human contribution.

## Licence

Apache-2.0 ([LICENSE](LICENSE)).
