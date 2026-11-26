---
name: pq-authorization
description: Use when building, signing, verifying or testing QorSentinel ML-DSA-87 approvals - the canonical UpgradeLock v1 message, QoreSign envelope and domain separation, SDK pqcSign/pqcVerify, QoreX signArbitrary, golden vectors and genuine-crypto fixtures. Not for proxy mechanics or UI layout.
---

# Post-quantum authorisation (ML-DSA-87 approvals)

**Purpose / boundaries:** byte-exact, domain-separated approvals that the contract, CLI and wallet all agree on. It does not change the bound fields without an ADR.

**Activation:** `ApprovalMessage.sol`, `approvalMessage()`, the CLI `approve`, fixtures in `test/vectors/`, G0C-02/17, any signature mismatch.

**Required inputs:** docs/ARCHITECTURE.md §6 (the spec), docs/INVARIANTS.md (INV-05, 06, 07, 12), docs/SOURCES.md S-09, E-05.

## Rules
- Signed bytes = `UTF-8("qorechain-msg-v1|qorechain-diana|") ‖ data`; ML-DSA-87 with **ctx = ""**. Never sign raw/unprefixed bytes (S-09).
- `data` = the exact v1 text in ARCHITECTURE §6: fixed field order, LF separators, no trailing LF, lowercase hex, canonical decimals, header `QorSentinel UpgradeLock v1`, `action: upgrade`.
- The contract computes `implementation-codehash` (EXTCODEHASH) and `calldata-keccak256` itself. Off-chain builders must match `approvalMessage()` byte for byte.
- Sizes: pk 2592 B, sk 4896 B, sig 4627 B. Precompile order `(pubkey, signature, message)`; SDK order `(publicKey, message, signature)`.
- The public key always comes from `pqcKeyStatus(guardian)` and is never accepted from input.

## Workflow
1. Change the spec only through an ADR (owner approval). Then update `test/vectors/approval-v1.json` (FX-1).
2. Implement or modify the builder → run TC-E01/E02 (Foundry) and TL-01 (Node).
3. Generate fixtures (FX-2) with `@qorechain/sdk` in Node using **test-only** keys created in memory. Write public keys and signatures only, never secret keys.
4. T2 tests: TC-P04, TC-N02, TC-N10, TC-E03.
5. Live (milestone C/L): `cast call 0x…0a01 "pqcVerify(bytes,bytes,bytes)(bool)" <pk> <sig> <msg>` for valid/altered message/wrong key/altered signature.
6. QoreX path (G0C-17): extract `pq.signature` from the `signArbitrary` result (base64 → bytes) and verify with SDK and live `pqcVerify` over the same envelope.

## Constraints
No custom crypto. No hashing before ML-DSA signing (ML-DSA signs the message bytes). No free-text fields in `data`.

## Verification
Three-way equality: contract bytes == CLI bytes == signed bytes (golden vectors). Report results by tier.

## Failure handling
Mismatch: diff the hex of both messages and locate the first differing byte (prefix? case? newline? decimal?). If live verify fails but SDK verify passes, suspect argument order or the prefix. Two attempts, then escalate with both hex dumps.

## Expected outputs
Updated vectors, passing T1/T2 tests, evidence for T3.

## Stop conditions
Any need to change the bound fields or the prefix → stop and propose an ADR.

## Security
Fixture keys are test-only and never registered on chain. The guardian's real key never enters the repo, logs or fixtures.

## Phase 0C findings (verified 2026-11-25)
- `@qorechain/qoresign` `messagePqSignBytes(chainId, data)` = `utf8("qorechain-msg-v1|" + chainId + "|") ‖ data` is byte-identical to our envelope; `qs.pqSign` (deterministic or `hedged`) and `sdk.pqcSign` both verify under `qs.pqVerify`, `sdk.pqcVerify` and the **live precompile**. Raw-byte and wrong-chain-id signatures are rejected live. Use `messagePqSignBytes` as a cross-check (TL-04), not as a runtime dependency of the contract path.
- Signing is probabilistic-safe: hedged and deterministic signatures are both accepted; never compare signatures for equality.
- Still unobserved: a QoreX-produced `signArbitrary` signature (G0C-17).
