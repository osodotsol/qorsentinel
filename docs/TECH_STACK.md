# Technology Stack and Dependency Policy

Status: **PROPOSED** (selection record, 2026-11-25). The dependencies are installed and pinned exactly in `tools/package.json`, `frontend/package.json` and their lockfiles; those files and `contracts/lib/` (pinned submodules) are authoritative for versions. Versions below are the published latest as verified on 2026-11-25 (S-16).

## 1. Selection criteria

Compatibility with QoreChain diana and the official kits; security (audited, minimal); maintainability for one developer; bundle size; cost (free); fit with the hardware (WSL ≈ 3.7 GB RAM, ≈ 21 GB of physical disk on C:).

## 2. Selected stack

| Layer | Choice | Version | Why | Rejected alternatives |
|---|---|---|---|---|
| Contracts | Solidity | 0.8.28 (pinned; `evm_version` per G0C-19) | Matches the workshop toolchain verified in E-04 | Vyper (no OZ parity) |
| Build/test/deploy | Foundry | 1.10.0 (installed, E-02) | Fast, low RAM, fuzz + invariants, scripts; satisfies HR-24 | Hardhat (heavier Node toolchain; adds nothing here) |
| Contract libs | OpenZeppelin Contracts | 5.6.1 via `forge install` at a pinned tag | Audited `TransparentUpgradeableProxy`, `ProxyAdmin`, `ReentrancyGuard`, `Strings`, `Initializable` | Custom proxy (forbidden by NFR-03); OZ upgradeable variant only for the demo impls (`@openzeppelin/contracts-upgradeable` 5.6.1) |
| Test lib | forge-std | pinned tag | Standard | — |
| Runtime for tools | Node.js | 22.23.5 in WSL (E-03) | SDK verified on it | Windows Node 24 (keep the toolchain in one place) |
| QoreChain SDK | `@qorechain/sdk` | 0.14.0 | ML-DSA-87 sign/verify, window builders, key status, registration (E-05, E-06) | — |
| QoreSign | `@qorechain/qoresign` | 0.2.0 (G0C-08 PASS: envelope byte-identical; used as a cross-check only; QoreX-produced bytes still G0C-17) | Official message envelope plus `verifyMessageWithChain` cross-check | Hand-rolled envelope only (kept as fallback) |
| QoreChain EVM kit | `@qorechain/evm` | 0.14.0 (**evaluated in G0C-08: NOT used**, stale precompile ABI, ADR-15) | Not a dependency; revisit only if a gate needs a non-precompile helper | — |
| RPC client | viem | 2.58.x pinned | Small, typed, tree-shakable | ethers v6 (larger) |
| CLI language | TypeScript + `tsx` | pin at G | Same language as the SDK | Python SDK (split toolchain) |
| Frontend (landing page + read-only console on hash routes; ADR-20 amended by owner directive 2026-11-30) | Vite 8.4.0 + React 19.3.1 + TypeScript 5.9.3 + viem 2.58.6 (read-only `eth_call`); exact pins in `frontend/package.json` | Static build, small, fast; no router needed | Next.js (SSR unnecessary), plain HTML (harder to maintain) |
| Wallet (**optional add-on, ADR-20**) | QoreX via `window.qorex.native` + `@qorechain/qorex-types` 0.1.0; EVM provider for sends | only if the add-on ships | Official; `signArbitrary` is the PQ signing path (S-02). The MVP page needs no wallet; the CLI is the canonical signer | wagmi + RainbowKit + `@qorechain/qorex-rainbowkit` only if the EVM connector requires it |
| Template | `create-qorechain-dapp` 0.14.0 | evaluate at M | Official scaffold; must be credited if used | — |
| Frontend tests | Vitest + Testing Library | pin at M | Lightweight | Cypress/Playwright (heavy; E2E is a scripted checklist + small viem scripts) |
| CI | GitHub Actions (free for public repos) | — | Build, test, lint, secret scan | Self-hosted |
| Hosting | GitHub Pages (D-06) | — | Free, same repo, HTTPS | Vercel / Netlify (extra account) |

Explicitly **not used:** databases, servers, containers, indexers (The Graph etc.), paid APIs, analytics, error-tracking SaaS, component libraries above ~50 KB.

## 3. Licensing

| Dependency | Licence | Obligation |
|---|---|---|
| OZ Contracts | MIT | Credit in README; keep headers |
| forge-std | MIT/Apache-2.0 | Credit |
| QoreChain packages, workshop reference | Apache-2.0 | Credit; NOTICE if copying code (we reference, not copy) |
| viem, React, Vite, Vitest | MIT | Credit |
| Space Grotesk, Geist, IBM Plex Mono (via `@fontsource` packages; replace Inter and JetBrains Mono, owner-approved 2026-11-30) | OFL-1.1 | Include licence with self-hosted fonts |
| Lucide | ISC | Credit |
| Project licence | **Apache-2.0 proposed (D-03)** | LICENSE file at root (HR-11) |

## 4. Supply-chain policy

1. Every new dependency needs a one-line justification in PROGRESS.md and must be in this table. Popularity is not a reason.
2. Exact versions (`"x.y.z"`, no `^`), committed lockfile (`package-lock.json`), `npm ci` only. `forge install` pins a tag and the commit is recorded.
3. Run `npm audit --omit=dev` at milestones G, K and R; document the High/Critical results (fix or justify).
4. Prefer the official `@qorechain/*` scope; verify the package name before installing (typosquatting).
5. No install scripts from unknown packages (`npm config set ignore-scripts true` for the tools package where compatible; record exceptions).
6. Foundry `ffi = false` by default (ADR-11). Enabling it needs an ADR.

## 5. Reproducible installation (target, milestone G)

```bash
# WSL
export PATH=$HOME/node/bin:$HOME/.foundry/bin:$PATH
cd contracts && forge install            # uses pinned commits in lib/ (git submodules or --no-git + recorded commits)
forge build
cd ../tools && npm ci && npm test
cd ../app && npm ci && npm run build
```

## 5a. Installed at milestone G (2026-11-26, owner-authorised)

| Item | Pin | Verified how |
|---|---|---|
| forge-std | tag `v1.17.0`, commit `f3dae6e6ee381f25eb6a246f7da9b85c91a68219` (git submodule `contracts/lib/forge-std`) | `git ls-remote` tag vs `git submodule status` |
| OpenZeppelin Contracts | tag `v5.6.1`, commit `5fd1781b1454fd1ef8e722282f86f9293cacf256` (submodule `contracts/lib/openzeppelin-contracts`) | same |
| `@openzeppelin/contracts-upgradeable` | **not installed.** The demo implementations need only `Initializable` and `ERC1967Utils`, which ship in the main package. Add it (with a one-line justification) only if a demo needs an upgradeable base | Proposed deviation from §2 |
| Node packages (`tools/`) | exact pins and `package-lock.json`; TypeScript **5.9.3** (not 7.x: `typescript-eslint` 8.74 supports `<6.1`), `tsx` 4.23.15, `@types/node` 22.20.7, `eslint` 10.15.0, `@eslint/js` 10.0.1, `typescript-eslint` 8.74.0, `prettier` 3.10.1; runtime: `@qorechain/sdk` 0.14.0, `@qorechain/qoresign` 0.2.0, `viem` 2.58.6, `@cosmjs/stargate` 0.39.0 | `npm view`, lockfile |
| `.npmrc` | `save-exact=true`, `ignore-scripts=true` | file |

Note: `@qorechain/sdk` 0.14.0 lists `@qorechain/evm` ^0.14.0 as a **transitive** dependency. We never import it (ADR-15); the lockfile contains it, and the dependency review at milestone K must confirm that no code path of ours reaches its stale precompile ABI.

## 6. Dependencies exercised in Phase 0C (scratch, exact pins; not yet in the product repo)

`@qorechain/sdk` 0.14.0 (`EthNativeSigner`, `buildRegisterPqcKeyMsg`, `signProofOfPossession`, `openEvmWindowMsg`, `closeEvmWindowMsg`, `fetchEvmWindow`, `fetchPqcStatus`, `generatePqcRecoveryCode`, `unifiedAccountFromSeed`), `@cosmjs/stargate` 0.39.0 (broadcast transport, as in the workshop), `viem` 2.58.6 (EVM client), `@qorechain/qoresign` 0.2.0 (cross-check only). All worked together on Node 22.23.5 with the WSL network flags (X-11). `@qorechain/evm` stays out (ADR-15).
