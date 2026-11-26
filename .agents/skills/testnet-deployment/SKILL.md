---
name: testnet-deployment
description: Use when deploying QorSentinel to the QoreChain diana testnet or recording live demos - deployment order D0-D8, windows for deployment vs operations, ProxyAdmin ownership migration, bytecode match, live acceptance scenarios LV-01..LV-09, redeployment and evidence files. Never for mainnet.
---

# Testnet deployment and live demonstrations

**Purpose / boundaries:** a reproducible diana deployment and honest on-chain evidence. Every funded step needs owner approval at execution time.

**Activation:** milestones L and R; "deploy", "live demo", "record evidence", "redeploy".

**Required inputs:** docs/DEPLOYMENT.md (procedure), docs/FEASIBILITY.md results (0C passed), a reviewed commit/tag, `.env` outside git, approved accounts ACC-G/ACC-D.

## Workflow
1. Preflight D0 (reads only): chain id 9800, precompiles listed, guardian key `(true,1,2592,true)`, **`keccak256(pubkey)` == the fingerprint file the guardian computed from its own key file (INV-19e)**, balances, clean git tree.
2. D1 short **unscoped** window (creation is refused under `allowedTargets`).
3. D2–D4 deploy implementations, proxy (initialOwner = deployer), UpgradeLock(guardian, guardianKeyHash, proxy, proxyAdmin, 9800).
4. **D4a arming checks ARM-1…ARM-9 (ARCHITECTURE §5.3), then D5:** abort and do not transfer on any failure. `ProxyAdmin.transferOwnership(lock)` is irreversible (single-step `Ownable`); take the lock address from the script's record, never by hand. Then ARM-10: `owner()==lock`, `lock.status()` green.
5. D6 close the window; write `docs/evidence/deployments.json` + `app/src/config/diana.json`.
6. D7 bytecode match (`cast code` vs `forge inspect <C> deployedBytecode`, immutables masked).
7. D8 open the scoped operations window just in time; run LV scenarios in DEPLOYMENT §4 order; each writes an evidence JSON.
8. LV-08: narrow the window to `[UpgradeLock]`, send an off-target tx, record the refusal.
9. Update README addresses/evidence links; PROGRESS.md.

## Constraints
Testnet only. Explicit gas limits for txs expected to revert. Do not continue past a failed check. Keys only through key-file paths in `.env`.

## Verification
Evidence fields: `txHash`, `blockNumber`, `status`, `gasUsed`, `implementationBefore/After`, `rpc`, `chainId`, `commit`, `timestamp`. Each has an explorer link that resolves.

## Failure handling
DEPLOYMENT §7. Redeploy as a full set and mark the old set superseded. Two failed attempts at a step → stop.

## Expected outputs
Deployed contracts, evidence files, config JSON, updated README.

## Stop conditions
Any check fails; window refused twice; balance insufficient; owner approval missing.

## Security
Never print keys or include them in evidence. Close windows after use. The deployment gap (pre-D5) must be as short as possible and is disclosed.
