<div align="center">

<img src="frontend/public/favicon.svg" alt="QorSentinel mark: a white square outline with an emerald core on black" width="76" height="76">

# QorSentinel

**Protect what you build. Control what changes.**

Post-quantum upgrade protection for smart contracts, powered by QoreChain.<br>
Every upgrade needs an independent ML-DSA-87 approval of that exact change, verified on chain.

[![CI](https://github.com/osodotsol/qorsentinel/actions/workflows/ci.yml/badge.svg)](https://github.com/osodotsol/qorsentinel/actions/workflows/ci.yml)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-34d399?labelColor=0b0b0d)](LICENSE)
[![Network: QoreChain diana testnet](https://img.shields.io/badge/network-QoreChain%20diana%20testnet-34d399?labelColor=0b0b0d)](#live-blockchain-evidence)
[![Solidity 0.8.28](https://img.shields.io/badge/solidity-0.8.28-34d399?labelColor=0b0b0d)](contracts/)

[**Try it**](#try-it-judge-walkthrough) · [**Quick start**](#getting-started) · [**Live evidence**](#live-blockchain-evidence) · [**Security assessment**](#security-assessment) · [**Documentation**](docs/INDEX.md)

</div>

> **Status.** A working prototype on the QoreChain **diana testnet**, built for *Build Before Q-Day: The QoreChain Developer Fest* (Post-Quantum dApp). It is not production security software and has not had an independent professional audit. The hosted site and the demo video will be linked here once they are published; until then the app runs locally in a few commands.

<p align="center">
  <img src="docs/media/product-refinement/app-overview-1440.png" alt="QorSentinel Security Overview: live status reads 'Upgrade protection active', with cards for one protected contract, a verified Security Approver and one completed update, quick actions to prepare an update or view contracts, and recent update activity" width="900">
</p>

## At a glance

| What was verified | Result | Kind of evidence |
|---|---|---|
| Live security scenarios on diana | **9 of 9** matched the expected outcome | Mined transactions and one network refusal, 2026-11-30 ([evidence](#live-blockchain-evidence)) |
| Smart contract tests | **201 / 201** passed | Unit, fuzz, invariant, genuine ML-DSA-87 signatures, regressions (local) |
| Command-line tool tests | **158 / 158** passed | Unit and local-node tests, WSL filesystem |
| Website unit tests | **16 / 16** passed | Request preparation, export gate, routes |
| Scripted browser checks | **86 / 86** passed | Headless Edge against the production build, read-only live reads |
| Automated audit (QCAI, both stages) | **85 / 100** in Stage 1 and in Stage 2; four findings each, all analysed | [docs/AUDIT.md](docs/AUDIT.md); not a professional audit |

These are separate kinds of testing with separate scopes; they are not added together. Details: [Engineering and testing](#engineering-and-testing).

## The problem

Most serious smart contracts are upgradeable: an admin key can swap the code behind the contract while its address, balance and users stay the same. That is useful for fixing bugs, and it is also a single point of failure. Whoever controls the upgrade key controls the contract.

Today that key is an ordinary ECDSA key. It can be phished, leaked or stolen like any other key, and ECDSA is among the schemes a sufficiently large quantum computer is expected to break in the future. Limiting what a key may send helps, but it does not answer the real question: **is this particular upgrade one the protocol actually agreed to?**

## The solution

QorSentinel puts an independent check in front of every upgrade.

- **UpgradeLock** becomes the only owner of the contract's OpenZeppelin `ProxyAdmin`. The old admin key loses its power to upgrade.
- A separate **Security Approver** (the guardian) holds a post-quantum **ML-DSA-87** key, registered on QoreChain with proof of possession. Its key hash is pinned in the lock at deployment.
- An upgrade happens only when the approver has signed **that exact change**: the proxy, the new implementation's address **and code hash**, the setup call, a one-time nonce, a deadline, the chain and the lock itself. Change one byte and the approval no longer verifies.
- **Anyone may submit** an approved upgrade (a relayer, a bot, a teammate), but **only the approver can authorise** one. Submission and authorisation are deliberately separate.

Think of it as a vault that needs a second, independent signature on the exact work order. A stolen admin key alone cannot install new code through the protected path.

## How it works

```mermaid
flowchart LR
    subgraph offchain["Off chain"]
        team["Development team<br/>prepares an upgrade"]
        approver["Security Approver<br/>ML-DSA-87 key, signs offline"]
    end
    subgraph diana["QoreChain diana"]
        lock["UpgradeLock"]
        registry["pqcKeyStatus 0x…0a02<br/>key registry"]
        verifier["pqcVerify 0x…0a01<br/>ML-DSA-87 verifier"]
        admin["ProxyAdmin<br/>owned by UpgradeLock"]
        proxy["Upgradeable proxy"]
        impl["Implementation"]
    end
    relayer["Any relayer<br/>permissionless submission"]
    team -- "unsigned request:<br/>exact upgrade" --> approver
    approver -- "signature over the<br/>canonical message" --> relayer
    relayer -- "executeUpgrade, sent inside<br/>a scoped EVM window" --> lock
    lock -- "step 1: read key, check pinned hash" --> registry
    lock -- "step 2: verify signature" --> verifier
    lock -- "step 3: upgradeAndCall" --> admin
    admin --> proxy
    proxy -.->|delegates to| impl
```

1. **Prepare.** The team chooses the new implementation and any setup call. The QorSentinel console checks it against the live network and exports an **unsigned request** containing the exact message to be signed.
2. **Approve.** The Security Approver verifies the request independently (code hash from their own build, nonce from their own records) and signs it **offline** with the command-line tool. The signed message is `"qorechain-msg-v1|qorechain-diana|"` followed by the canonical text ([ARCHITECTURE §6](docs/ARCHITECTURE.md)).
3. **Submit.** Anyone sends `executeUpgrade(implementation, data, deadline, signature)`. On QoreChain the sender's transaction must fall inside its own scoped EVM window.
4. **Verify and execute.** UpgradeLock reads the approver's key from `pqcKeyStatus` (registered, ML-DSA-87, possession proven, 2,592 bytes, equal to the pinned hash), checks the signature with `pqcVerify`, advances the nonce and only then calls `ProxyAdmin.upgradeAndCall`. Any anomaly fails closed and nothing changes.

The website prepares requests and shows evidence; it never signs or sends transactions. Deeper design: [ARCHITECTURE.md](docs/ARCHITECTURE.md) (eight diagrams), [INVARIANTS.md](docs/INVARIANTS.md), [THREAT_MODEL.md](docs/THREAT_MODEL.md).

## Why QoreChain

QorSentinel is not a contract that happens to be deployed on QoreChain. Its security model depends on what QoreChain provides natively.

| QoreChain capability | How QorSentinel uses it |
|---|---|
| **`pqcVerify` precompile** (0x…0a01) | Verifies the ML-DSA-87 approval on chain, inside the upgrade transaction. Only an explicit, canonical `true` authorises; empty, malformed or failed answers revert |
| **`pqcKeyStatus` precompile** (0x…0a02) | Supplies the approver's public key from the chain's own registry, never from the caller, together with its registration and proof-of-possession flags |
| **ML-DSA-87** (FIPS 204) | The approval signature: 4,627 bytes against a 2,592-byte key |
| **Registered, possession-proven keys** | The lock refuses to deploy or upgrade unless the approver's key is registered, proven and equal to the pinned hash |
| **Scoped EVM windows** | Every EVM transaction must be admitted by a window opened with the sender's own hybrid post-quantum signature. The live demonstration ran every phase under narrowly scoped windows, and one scenario shows the network refusing a transfer outside its window |
| **QoreChain SDK and QoreSign** | The tools use `@qorechain/sdk` for offline ML-DSA-87 signing and verification and for the window messages, and `@qorechain/qoresign` as a cross-check of the message envelope |

These are **two separate layers**. Scoped windows (network) limit *which transactions an account may send at all*. UpgradeLock (contract) decides *whether a specific proposed upgrade carries valid independent authorisation*. Neither replaces the other, and the evidence below credits each result to the layer that enforced it.

## Product tour

The console has five sections and works on one preconfigured testnet workspace: the demonstration Vault Contract operated by this project.

| Section | What it does |
|---|---|
| **Overview** | Live upgrade-protection status read from diana: the lock owns the upgrade administrator, the verifier responds, the approver key is registered and matches the pin. Freshness is shown; failed reads are never presented as protection |
| **Contracts** | The protected Vault Contract, its software version, approver status and security configuration (lock, ProxyAdmin, approver, key fingerprint) |
| **Secure Updates** | Prepare → Review → Export: validates a new software address with 13 read-only network checks, shows the exact proposed operation and message, and downloads an unsigned request for the approver. Includes the Update History |
| **Security Lab** | An animated replay of the nine recorded testnet scenarios, each attributed to the layer that enforced it |
| **Verification** | Transactions, contracts, assessment results and limitations, with the evidence file and its SHA-256 recomputed in your browser |

<table>
  <tr>
    <td width="50%"><img src="docs/media/product-refinement/app-upgrades-new-1440.png" alt="Secure Updates, New Update: the protected Vault Contract summary, a Load Example button, the new software address field, an optional description and approval-expiry presets with local and UTC times"></td>
    <td width="50%"><img src="docs/media/product-refinement/app-demo-1440.png" alt="Security Lab: six core scenarios and three additional tests on the left; the selected scenario shows the attempted action, the security check and the result, with the layer that enforced it"></td>
  </tr>
  <tr>
    <td align="center"><sub>Secure Updates: prepare an unsigned request</sub></td>
    <td align="center"><sub>Security Lab: replay of recorded scenarios</sub></td>
  </tr>
</table>

<details>
<summary><b>More screenshots</b> (Contracts, Update History, Verification, mobile)</summary>
<br>

<img src="docs/media/product-refinement/app-contracts-1440.png" alt="Contracts page: Vault Contract address and network, update-path protection status, current software version, Security Approver status, completed updates, and buttons to prepare an update or view update history" width="900">

<img src="docs/media/product-refinement/app-upgrades-history-1440.png" alt="Update History: the recorded version 1 to version 2 update, what changed (deposit cap added, balance unchanged), who approved and submitted it, and a button to view the approval details" width="900">

<img src="docs/media/product-refinement/app-evidence-1440.png" alt="Verification page: tabs for Transactions, Contracts, Security Assurance and Limitations; the transaction table lists the nine recorded scenarios with results, hashes and blocks" width="900">

<p>
<img src="docs/media/product-refinement/app-overview-390.png" alt="Security Overview on a phone-sized screen" width="260">
<img src="docs/media/product-refinement/app-upgrades-new-390.png" alt="Secure Updates on a phone-sized screen" width="260">
<img src="docs/media/product-refinement/app-demo-390.png" alt="Security Lab on a phone-sized screen" width="260">
</p>
</details>

## Try it: judge walkthrough

No wallet, no QOR and no private key are needed. Start the site locally ([Getting started](#getting-started)), then:

1. Open the landing page and choose **Launch App**.
2. **Overview:** check the live status, the block it was read at, and the eight security checks under *Security Details*.
3. **Contracts:** inspect the protected Vault Contract and its security configuration.
4. **Secure Updates → New Update:** select **Load Example**. It fills in the currently installed V2 implementation, so the request is a *same-software reinstall*, not a new version; the page says so.
5. Select **Check and Review**. Expect **13 of 13** live network checks to pass, including a byte-for-byte comparison with the lock's own `approvalMessage()`.
6. **Review** the exact operation: current and proposed software, approval expiry, and the full message under the expandable details.
7. **Continue to Export** and **Download Request (.json)**. This file is a genuine **unsigned request**. It is not an approval and nothing has been executed.
8. Edit the address to something invalid (for example `0x123`) and check again: the form refuses it and no request is produced.
9. **Security Lab:** step through the nine recorded scenarios; each names the layer that enforced the result.
10. **Verification:** open a transaction's details and download the evidence file; the page shows its SHA-256 and whether it matches the recorded fingerprint.

Approving and executing a real upgrade happens outside the website, with the command-line tools and testnet keys held by the Security Approver and a relayer. Onboarding your own contract is not available in this version.

## Live blockchain evidence

On **2026-11-30** the nine scenarios below ran against a disposable demonstration stack on diana. All nine matched the expected outcome: **two succeeded, six were mined and reverted, and one was refused by the network before it was mined.** The website's Security Lab replays these recorded results; it does not send new transactions.

| # | Scenario | Result | Enforced by | Transaction | Block |
|---|---|---|---|---|---|
| 1 | Normal deposit (0.01 test QOR) | Succeeded | Vault Contract (ordinary deposit) | `0xd07ce235…2ca44b80` | 11,033,511 |
| 2 | Former administrator key tries to upgrade | Reverted, `OwnableUnauthorizedAccount` | ProxyAdmin ownership: the lock owns it | `0xe546e09e…900ab4b6` | 11,033,529 |
| 3 | Forged approval | Reverted, `InvalidPqcSignature` | UpgradeLock, `pqcVerify` | `0x572b93c9…548ac05b` | 11,033,545 |
| 4 | Genuine approval used for different software | Reverted, `InvalidPqcSignature` | UpgradeLock, `pqcVerify` | `0x93a5f83b…93d55e16` | 11,033,562 |
| 5 | Genuine approval with altered setup instructions | Reverted, `InvalidPqcSignature` | UpgradeLock, `pqcVerify` | `0xe37959bb…6f4bf265` | 11,033,579 |
| 6 | **Authorised upgrade V1 → V2** | **Succeeded** | UpgradeLock accepted the approval | `0xb5236403…2794104e` | 11,033,593 |
| 7 | Repeated initialisation of V2 | Reverted, `InvalidInitialization` | Vault Contract's one-time setup guard | `0xbd04e82f…40b37888` | 11,033,604 |
| 8 | Reused (replayed) approval | Reverted, `InvalidPqcSignature` | UpgradeLock nonce | `0x967621b3…921c469b` | 11,033,615 |
| 9 | Transfer outside the scoped EVM window | Refused, **never mined** | QoreChain network (EVM window) | `0x50fcc9be…35538816` (refused) | none |

Five of the seven refusals were decided by UpgradeLock or its ownership of the ProxyAdmin; one by the vault's own initialiser guard; one by the QoreChain network.

<details>
<summary><b>Full transaction hashes and contract addresses</b></summary>

| Scenario | Full transaction hash |
|---|---|
| 1 Deposit | `0xd07ce2352692f8c90fa1f8cc51781882ec55cdd3dd51823c91f8d4fb2ca44b80` |
| 2 Former admin | `0xe546e09e2ea0301b776d7ff6bb80a449ca819f06f60f309868f781ac900ab4b6` |
| 3 Forged approval | `0x572b93c984588a08d7f1d1c5e0b217058c6d7374768d994331a093a9548ac05b` |
| 4 Software substitution | `0x93a5f83b3ce69e12561484842f08931900982e7becddf95b5fd9a9fe93d55e16` |
| 5 Altered instructions | `0xe37959bb8ff9d03a16f8fbcba705ae17a915cc4f44dfb30a6de031c66f4bf265` |
| 6 Authorised upgrade | `0xb5236403b392e88c0e74cdca43ae329c086ba35339fc8328203273552794104e` |
| 7 Repeated initialisation | `0xbd04e82f0e53f35f35af11841d8171bc828ef2e4acc088ba7202555c40b37888` |
| 8 Replayed approval | `0x967621b3e68078683518d626434a6fccfda44131bca56f765b1c5183921c469b` |
| 9 Window refusal (not mined) | `0x50fcc9be0f0ea8774c1622fbab205b85fef6c9681426116a7617c45d35538816` |

| Contract or account | Address (diana, EVM chain 9800) |
|---|---|
| UpgradeLock | `0xAd95975E775A5a14Fc068762DE27Cb7e93235D3f` |
| Protected proxy (Vault Contract) | `0xe7876D48e8cE79Ab4063fc0A1F57a8C2EC279C29` |
| ProxyAdmin (owned by the lock) | `0xC391f3DCD2f4a64328B148F65Ba5aE9b7069e4e3` |
| Security Approver (guardian) | `0x9E2BCF6f82F65CaCe4A68B5EabF764dC154B989e` |
| Implementation V1 | `0xFa3Ff4Ff8972580F33604521b7dE7a4e46fE11Bc` |
| Implementation V2 (installed) | `0x77aabe4991e5eb31138BB9e1f0C0070666752cAe` |

Look these up in the [QoreChain explorer](https://explore.qore.network) with Testnet selected. The explorer has no source verification, so the deployed lock was compared with a local build instead ([AUDIT.md §2](docs/AUDIT.md)). More: [BACKEND_HANDOFF.md](docs/BACKEND_HANDOFF.md), [evidence/DEMO](docs/evidence/DEMO/README.md).
</details>

**Evidence file:** [`docs/evidence/DEMO/demo-evidence-diana-2026-11-30.json`](docs/evidence/DEMO/demo-evidence-diana-2026-11-30.json), public fields only. Check it with:

```bash
sha256sum docs/evidence/DEMO/demo-evidence-diana-2026-11-30.json
# 447cd349b4b5a0b770fe3057c96308732a065e8e7356d8b2922d5be5b9af94ff
```

The demonstration stack is disposable, trusts one network operator for chain facts and did not go through the project's K2 deployment gate.

## Who it is for

Potential users are teams that run upgradeable contracts and want the authority to change them separated from the people who write them: DeFi protocols, DAO infrastructure teams, treasury and vault operators, and smart contract developers who maintain upgradeable systems. Possible future offerings include managed approval infrastructure, upgrade monitoring and alerting, and enterprise upgrade-governance tooling. These are potential markets, not existing customers; the project has no users, partners or revenue to report.

## Getting started

**Requirements.** Linux, macOS, or Windows with WSL (the project was built and tested in WSL Ubuntu); Git; Node.js **22.12 or newer** (CI uses 22.23.5); [Foundry](https://book.getfoundry.sh/) **1.10.0**, which fetches solc 0.8.28 itself. On Windows, **clone into your WSL home directory** (for example `~/qorsentinel`), not under `/mnt/c`: the tools' tests start many processes, and on the Windows-mounted drive one time-limited test fails because each start takes one to two minutes.

```bash
git clone --recurse-submodules https://github.com/osodotsol/qorsentinel.git
cd qorsentinel

# Contracts
cd contracts && forge build && cd ..

# Command-line tools (the website's unit tests also use this installation)
cd tools && npm ci --ignore-scripts && cd ..

# Website
cd frontend && npm ci
npm run dev            # http://localhost:5173
```

Production build: `npm run build`, then `npm run preview` (http://localhost:4173), both in `frontend/`. The site is static and reads the public diana RPC `https://evm-testnet.qore.host` (EVM chain 9800) from the browser; without network access it shows the recorded values and labels them as such.

**What needs credentials.** Building, testing, running the website and preparing unsigned requests need no keys and no QOR. Signing an approval (`cd tools && npm run approve`) needs the Security Approver's key file, and sending any transaction needs a funded testnet account with a scoped EVM window. Key files stay outside the repository; never paste a private key or recovery code anywhere.

## Engineering and testing

| Area | Command | Result (2026-12-02) | What it establishes |
|---|---|---|---|
| Contracts | `cd contracts && forge build && forge fmt --check && forge test` | **201 passed** (13 suites) | Every rule of the lock, including fuzz (256 runs) and invariant campaigns, genuine ML-DSA-87 signatures verified offline (T2), and 8 QCAI regression tests |
| Tools | `cd tools && npm run typecheck && npm run lint && npm test` | **158 passed** | Approval building, fingerprinting, windows, arming checks, deployment gate, demonstration sender; mocked chain |
| Local integration | `cd tools && npm run test:e2e` | passed in CI (`local-integration`) | The CLI against a deployed lock on a local `anvil` node |
| Website | `cd frontend && npm run typecheck && npm test && npm run build` | **16 passed**; build succeeds | Request preparation fails closed, expiry blocks export, exact export schema, routes |
| Browser | scripted headless Edge (results in [PROGRESS.md](PROGRESS.md); the script is not in the repository) | **86 / 86** | All five sections, navigation, Prepare → Review → Export with live checks, no page-wide overflow at desktop and mobile widths |
| CI | [GitHub Actions](.github/workflows/ci.yml) | all six jobs green on `b12be80`, including the dependency audit; a manual run scanned all 33 commits with Gitleaks | Builds and tests run from a clean checkout |
| Secrets | Gitleaks with [`.gitleaks.toml`](.gitleaks.toml) | no leaks | See [Security assessment](#security-assessment) |

Tiers used throughout: **T1** mocked precompiles, **T2** genuine ML-DSA-87 offline, **T3** live diana. On a Windows-mounted `/mnt/c` drive the tools suite gives 157 of 158: the test "a stalled broadcast endpoint ends the command" allows 25 s and the CLI alone takes one to two minutes to start there; from the WSL filesystem it passes in 12.6 s. The tests do not establish code safety of an approved implementation, browser compatibility beyond Edge, or the behaviour of a QoreX wallet. Static analysis: Slither findings were recorded at milestone K1 ([evidence](docs/evidence/K1/README.md)). Strategy: [TESTING_STRATEGY.md](docs/TESTING_STRATEGY.md).

**Reproduce the audited source:** with Foundry 1.10.0 and the pinned submodules, `cd contracts && forge flatten src/UpgradeLock.sol | sha256sum` prints `0641ba95d54ed60cf7446dd3ecb358d5be919676ffdb50dd41a53af04229067a`, the exact input given to QCAI Stage 1. **Ask the real verifier, read-only:** `cd tools && npm run live:verify` replays the committed signature fixtures against diana's `pqcVerify` with `eth_call` only.

## Security assessment

**QCAI, both stages** (QoreChain's automated contract auditor, 2026-12-02, EVM/Solidity setting): **Stage 1 scored 85/100 (MEDIUM)** with four findings; after each was investigated against the source and eight regression tests were added ([QCAIStage1Regression.t.sol](contracts/test/regression/QCAIStage1Regression.t.sol)), **Stage 2 again scored 85/100 (MEDIUM)** with four findings. No production contract change was needed. Stage 2 did not clear the findings: three recur and keep their Stage 1 dispositions, and one Low finding is new in wording and was investigated.

| Finding | Severity | Stage 1 / Stage 2 | Disposition |
|---|---|---|---|
| Missing access control on the upgrade function | Medium | both | Intentional design: submission is permissionless; authority is the approver's signature over the exact upgrade. Front-running can only execute the approved upgrade |
| Potential integer overflow in nonce | Medium | both | False positive: checked arithmetic in Solidity 0.8.28 (the `SafeCast` suggestion in Stage 2 does not apply: no narrowing cast); at the maximum the transaction reverts and the nonce never wraps |
| Precompile call safety | Low | Stage 1 | Mitigated by the existing fail-closed, bounded, canonical decoding; trust in QoreChain's verifier and registry remains |
| Precompile call gas limiting | Low | Stage 2 (new) | Mitigated: the lock forwards all gas after a pre-check and reverts atomically on any shortage, so under-gassing can only block an upgrade, never authorise one. Live upgrade used 358,715 gas against a derived 356,585. Residual: submitters must supply enough gas |
| Deadline validation timing | Info | both | Intentional design (valid through the deadline); no on-chain maximum lifetime, which the tooling caps at 7 days |

Reports: [Stage 1](docs/audit/2026-12-02-stage1.pdf) (SHA-256 `39e7503a…5fc7d`) and [Stage 2](docs/audit/2026-12-02-stage2.pdf) (SHA-256 `2d9ad9cc…aa9b`) · full analysis: [docs/AUDIT.md](docs/AUDIT.md). Both are automated assessments, not an independent professional audit or a certification.

**Reviews.** The contracts and tools were reviewed by an independent AI agent (Codex, SG-2: no Critical or High; four Medium and two Low, all remediated) and challenged by a second AI (ChatGPT). These and QCAI are automated or AI-assisted reviews, **not an independent professional audit**, which has not been carried out. Record: [docs/reviews/README.md](docs/reviews/README.md).

**Secrets.** Gitleaks 8.30.1 over the full local history found no leaks; the 11 exceptions in [`.gitleaksignore`](.gitleaksignore) are each pinned to one commit and line and hold public values only (key hashes and a chain id), checked against the chain. In CI, the first push run covered only the commits listed in the push event; a manual run of the `ci` workflow on `b12be80` scanned the full history (33 commits) with no leaks. Key files are kept outside the repository.

**Dependencies.** A High-severity advisory in the transitive `ws` package (GHSA-37g9-w4hg-h9qr, published 2026-12-01, reached through `viem`) was fixed on 2026-12-02 with a narrowly scoped npm override to the patched `ws` 8.23.1; `npm audit` now reports no vulnerabilities in the tools or the website. Details: [SECURITY.md](SECURITY.md#dependency-advisories).

Report vulnerabilities privately: [SECURITY.md](SECURITY.md).

## Limitations

- **Testnet prototype.** Runs on the QoreChain diana testnet only; the post-quantum precompiles are not active on mainnet, where the lock would fail closed.
- **One preconfigured workspace.** No customer onboarding, no wallet connection, and no signing or transaction submission in the browser. QoreX `signArbitrary` compatibility is unverified live (a [feasibility study](docs/ONBOARDING_FEASIBILITY.md) found it byte-compatible by specification).
- **Single pinned approver.** Losing or rotating the approver's key makes the lock permanently inert and strands upgrade authority; there is no recovery or alternative path in this version.
- **Bounded scope.** Protection covers the ProxyAdmin upgrade path of compatible implementations (no UUPS functions, no writes to proxy slots, no attacker-steerable `delegatecall`, no reachable `SELFDESTRUCT`), not every vulnerability. Authorisation is not code review: an approved implementation can still be malicious.
- **Trust.** The website reads chain facts from one public RPC. The demonstration stack was not deployed through the K2 gate.
- **Assurance.** Two automated QCAI assessments (85/100 each, findings analysed) and AI-assisted reviews; no independent professional audit, and no certification.

Full list: [SECURITY.md](SECURITY.md) and the Verification page.

## Roadmap

Planned, not implemented:

- Customer workspaces with QoreX wallet connection and onboarding of compatible contracts.
- Guided protection activation, and in-browser approval and execution workflows.
- Multi-approver (M-of-N) authorisation and a post-quantum-approved recovery or exit path.
- Production-readiness work and an independent professional security audit.

Details and estimates: [ROADMAP.md](ROADMAP.md), [ONBOARDING_FEASIBILITY.md](docs/ONBOARDING_FEASIBILITY.md).

## Repository guide

| Path | Contents |
|---|---|
| [`contracts/`](contracts/) | Foundry project: `UpgradeLock`, `PqcPrecompiles`, `ApprovalMessage`, demo vaults V1/V2 and the test suite |
| [`tools/`](tools/) | TypeScript CLI: canonical approval message, offline `approve`, `fingerprint`, scoped windows, arming checks, deployment gate (K2), demonstration sender |
| [`frontend/`](frontend/) | The website (Vite, React, TypeScript, viem) |
| [`docs/`](docs/INDEX.md) | Architecture, threat model, invariants, decisions, testing, deployment, evidence, reviews and the audit record |
| `AGENTS.md`, `CLAUDE.md`, `.agents/`, `.claude/` | The written rules and skills the AI agents worked under |

Key documents: [Architecture](docs/ARCHITECTURE.md) · [Threat model](docs/THREAT_MODEL.md) · [Invariants](docs/INVARIANTS.md) · [Decisions](docs/DECISIONS.md) · [Testing strategy](docs/TESTING_STRATEGY.md) · [Deployment](docs/DEPLOYMENT.md) · [Security policy](SECURITY.md) · [Audit record](docs/AUDIT.md) · [Progress log](PROGRESS.md)

## Built with AI, under human approval

QorSentinel was built by one human owner working with AI agents: Claude Code for research, architecture proposals, implementation, testing and documentation; Codex for independent review; ChatGPT for challenge and review. The owner set the direction, accepted or amended every design decision, funded and approved every testnet transaction, and ran the QCAI dashboard. Every session stopped at a written approval gate, and every commit carries an AI co-author trailer. What the AI did and what the owner did is documented, with sources, in [AI_USAGE.md](AI_USAGE.md).

## Credits

- QoreChain Workshop 2 `01-qday-vault` (Apache-2.0): technical reference only; no code copied.
- [OpenZeppelin Contracts](https://github.com/OpenZeppelin/openzeppelin-contracts) 5.6.1 (MIT) and [forge-std](https://github.com/foundry-rs/forge-std) 1.17.0 (MIT/Apache-2.0), as pinned git submodules; [Foundry](https://github.com/foundry-rs/foundry) (MIT/Apache-2.0).
- QoreChain `@qorechain/sdk` 0.14.0 and `@qorechain/qoresign` 0.2.0 (Apache-2.0).
- React, Vite and viem (MIT); fonts Space Grotesk, Geist and IBM Plex Mono via `@fontsource` (OFL-1.1).
- Exact versions: [docs/TECH_STACK.md](docs/TECH_STACK.md) and the `package-lock.json` files.

## License

Apache-2.0. See [LICENSE](LICENSE).
