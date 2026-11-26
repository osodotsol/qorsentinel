# Phase 0C evidence — read-only gates (executed 2026-11-25, 21:00–21:20 UTC)

Scope executed: G0C-00…08, 18, 19, 20 plus skill discovery. **No accounts created, no keys registered or persisted, no transactions broadcast, no product code.** Everything below used `eth_call` / `eth_estimateGas` / REST GET against the public diana testnet, offline cryptography with throwaway in-memory keys, and public documentation.

Environment: WSL Ubuntu, Node 22.23.5, Foundry 1.10.0, `@qorechain/sdk` 0.14.0, `@qorechain/qoresign` 0.2.0, `@qorechain/evm` 0.14.0, viem 2.58.6 (exact pins, in `~/scratch0c`, not committed). Endpoints: EVM `https://evm-testnet.qore.host`, REST `https://api-testnet.qore.host`. Chain head during the run: block ≈ 10,749,561. `web3_clientVersion`: "Version dev".

The probe scripts live in `~/scratch0c` (outside the repository, per FEASIBILITY §2). Their logic is described in each file here so a reviewer can reproduce it. Committing them as `tools/feasibility/` needs owner approval.

## Gate results

| Gate | Result | One-line evidence | Detail |
|---|---|---|---|
| G0C-00 testnet + precompiles listed | **PASS** | `active_static_precompiles` = `0x…0901, 0x…0C01, 0x…0a01, 0x…0a02`; `eth_chainId` = `0x2648` (9800); mainnet list = `[]` | [live-read-gates](G0C-00-08-live-read-gates.md) §1 |
| G0C-01 ABI/selectors | **PASS** | `pqcVerify(bytes,bytes,bytes)` = `0xf52bde0a`; `pqcKeyStatus(address)` = `0x850dfe51`; live accepts these | §2 |
| G0C-02 valid signature accepted | **PASS** | SDK-signed message over `qorechain-msg-v1|qorechain-diana|…` → live `true` | §3 |
| G0C-03 altered message rejected | **PASS** | 3 variants → `false` (incl. unprefixed message) | §3 |
| G0C-04 wrong public key rejected | **PASS** | → `false` | §3 |
| G0C-05 altered signature rejected | **PASS** | 3 variants (first/middle/last byte) → `false` | §3 |
| G0C-06 `pqcKeyStatus` | **PASS** | Unregistered → `(false,0,0x,false)` 160 B; registered public account → `(true,1,pk 2592 B,true)` 2752 B | §4 |
| G0C-07 return-data behaviour | **PASS** | Exact shapes recorded; contract-originated calls verified; fail-closed cases (OOG, malformed ABI, inactive) observed | §5 |
| G0C-08 SDK / EVM / QoreSign compatibility | **PASS with findings** | QoreSign envelope bytes identical to ours; official signers verify live; `@qorechain/evm` 0.14.0 precompile ABI is **stale** | §6 |
| G0C-18 key rotation / recovery rules | **PASS (documentation-level) with 2 threat-model refinements** | Rotation needs the old PQ key; first registration may be classical-only; mnemonic-derived PQ keys | [G0C-18](G0C-18-key-rotation.md) |
| G0C-19 EVM version support | **PASS** (read-only stage: `eth_call`; **superseded 2026-11-25 22:15: deployed by tx in G0C-12**) | PUSH0, MCOPY, TSTORE/TLOAD, `chainid`, `timestamp` execute; creation-context run of solc 0.8.28 cancun initcode works; the cancun-compiled probe was then deployed by transaction and ran live | [G0C-19-20](G0C-19-20-evm-and-browser.md) §1; [G0C-09-16](G0C-09-16-accounts-and-transactions.md) |
| G0C-20 browser access / getLogs | **PASS with limits** | EVM RPC: CORS `*`, POST + `content-type` allowed. **REST: no CORS headers, OPTIONS → 501.** `eth_getLogs` ≤ 10,000 blocks | §2–3 |
| Skill discovery (Claude Code) | **PASS** | All 10 project skills are in Claude Code's skill list; `qorechain-integration` stub loaded and resolved the canonical file | below |
| Skill discovery (Codex) | **Not verified** | Codex is not installed here | below |

Hard-stop gates (FEASIBILITY §4): none triggered.

## Skill discovery (verified in this session)

At session start the Skill tool's listing contained all ten project skills (`contract-testing`, `evidence-and-submission`, `frontend-ux`, `milestone-execution`, `pq-authorization`, `qcai-audit`, `qorechain-integration`, `security-review`, `solidity-upgrades`, `testnet-deployment`) with the descriptions from `.agents/skills`. Invoking `qorechain-integration` loaded `.claude/skills/qorechain-integration/SKILL.md` (the stub), whose instruction to read the canonical `.agents/skills/…` file was followed. So the stub pattern (ADR-13) **works for Claude Code**. For Codex, `.agents/skills` discovery rests on its documentation (S-18) and is untested.

## Environment issue found: Node `fetch` from WSL

Several Node scripts failed with `ETIMEDOUT` to Cloudflare IPv4 plus `ENETUNREACH` on IPv6, while `curl` worked. Cause: WSL has no IPv6 route and Node's "happy eyeballs" per-address timeout is too short for the IPv4 connect. Fix that worked every time: `node --dns-result-order=ipv4first --no-network-family-autoselection script.mjs`. Added to AGENTS.md.

## Account and transaction gates (executed 2026-11-25, 22:08–22:15 UTC)

Detail and transaction hashes: [G0C-09-16-accounts-and-transactions.md](G0C-09-16-accounts-and-transactions.md). Raw records: [accounts/](accounts/).

| Gate | Result |
|---|---|
| G0C-09 accounts + faucet | **PASS** (dedicated guardian and deployer; official recovery-code workflow; faucet tx verified) |
| G0C-10 PQ registration + PoP + exact key match | **PASS** (both accounts) |
| G0C-11 scoped window | **PASS** (permitted call admitted; off-target transfer and creation refused; window replaced and closed) |
| G0C-12 deployment authorisation + EVM signing | **PASS** (deploy needs registered key + unscoped window) |
| G0C-13 token sufficiency | **PASS** (≈ 0.71 QOR spent of 100) |
| G0C-14 mined revert (A-05) | **PASS** |
| G0C-16 PQ call gas | **PASS, classified as T3 `eth_estimateGas` estimates** (not measured execution gas): `verify` ≈ 327k incl. calldata; `ping` ≈ 41k. Receipts show 50% of the gas limit (X-13) and must not be quoted as execution gas. Real `executeUpgrade` gas: **not measured** |
| G0C-15 QCAI, G0C-17 QoreX | **Not run** (owner deferred) |
