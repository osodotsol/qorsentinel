# AGENTS.md — rules for every agent (Claude Code, Codex, others)

**QorSentinel UpgradeLock** is a post-quantum upgrade-authorisation controller for OZ transparent proxies on the QoreChain diana testnet. A proxy upgrade happens only with an ML-DSA-87 approval of the exact upgrade, verified on chain with `pqcVerify` (0x…0a01) against the guardian key from `pqcKeyStatus` (0x…0a02). The project targets the Build Before Q-Day fest, category Post-Quantum dApp. **Hard deadline 2 Dec 2026 23:59 UTC; internal target 30 Nov 23:59 UTC.** Smart-contract functionality is frozen; essential tooling fixes, frontend development, integration, auditing and submission preparation remain permitted. All mandatory security gates still apply.

The repository is the only shared memory between agents. You cannot see other agents' conversations.

## Session start (mandatory)
1. Read this file, then [PROGRESS.md](PROGRESS.md) (active milestone, authorised scope, blockers, next action).
2. Use [docs/INDEX.md](docs/INDEX.md) to load **only** the docs and skill for your task. Skills: `.agents/skills/<name>/SKILL.md`.
3. Confirm the repository state (git status when initialised; re-run the cheapest relevant check).
4. State the scope you will execute and its stop condition. Execute only that scope.

## Session end (mandatory)
Update PROGRESS.md with: work done, **actual** results (tiered: T1 mocked / T2 genuine offline / T3 live diana; "not run" if not run), decisions (as *Proposed*), unresolved issues, next proposed action. Then **stop at the approval gate**. Never start the next milestone on your own.

## Hard rules
- **Never** commit secrets. Keys, mnemonics, recovery codes and ML-DSA secret keys live outside the repo (`~/qorsentinel-keys/` in WSL). Never print them. Evidence files allow-list public fields only.
- **No** `git push`, force-push, global git config, deployments, funded transactions, faucet use, key generation, dependency installs, MCP servers or subagents unless the owner authorised that specific action (see the permission table in [docs/AGENT_GOVERNANCE.md](docs/AGENT_GOVERNANCE.md) §4).
- **Testnet only** (diana, EVM chain 9800). Never mainnet.
- **Never invent** addresses, tx hashes, test results, audit findings, source contents or customer evidence. Missing means missing. Check [docs/SOURCES.md](docs/SOURCES.md) before researching; do not repeat verified research.
- Do not change invariants ([docs/INVARIANTS.md](docs/INVARIANTS.md)), ADR statuses, the licence or CI security jobs without owner approval. Agents may only *propose*.
- Security over features: if the schedule slips, apply the scope ladder in [docs/SDLC.md](docs/SDLC.md) §5. Never weaken a security check to save time.
- Stop after **two failed attempts** at any blocker; record the evidence and options.

## Security essentials (read INVARIANTS.md before touching contracts)
- The chain enforces; the frontend/CLI are untrusted.
- The approval message is `"qorechain-msg-v1|qorechain-diana|" ‖ canonical v1 text` ([docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) §6). Never sign raw bytes.
- The key comes from `pqcKeyStatus(guardian)` only; require `registered`, `algorithmId==1`, `possessionProven`, 2592-byte pk, 4627-byte signature.
- Fail closed on every precompile anomaly (empty or malformed return, `false`, out of gas).
- The precompile argument order is `pqcVerify(pubkey, signature, message)`; the SDK order is `pqcVerify(publicKey, message, signature)`.
- Precompile addresses are written in lowercase in Solidity.

## Environment
Windows 11 host; toolchain in **WSL Ubuntu** (Node scripts that call the testnet need `node --dns-result-order=ipv4first --no-network-family-autoselection`, X-11): `export PATH=$HOME/node/bin:$HOME/.foundry/bin:$PATH` (Node 22.23.5, Foundry 1.10.0). WSL RAM is about 3.7 GB, so keep fuzz runs modest and use no containers. The workshop reference clone is at `~/scratch0b/bbq` (read-only reference).

## Code review rules (Codex)
Review against INVARIANTS.md and THREAT_MODEL.md §6. Report findings as Critical/High/Medium/Low/Info (severity policy in [docs/ENGINEERING_STANDARDS.md](docs/ENGINEERING_STANDARDS.md) §9) in `docs/reviews/<date>-<scope>.md`. Each finding needs file:line, an exploit scenario, the invariant broken and a suggested test. Do not fix unless the owner authorised it.
