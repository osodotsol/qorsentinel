# G0C-18: guardian key rotation, recovery and registration security

Date: 2026-11-25 · Sources: `https://docs.qorechain.io/developer-guide/post-quantum-signing`, `…/sdk/concepts/accounts-pqc`, `…/qorex/security-and-recovery`, `…/qoresign/spec/message-signing-v1`; live `GET /qorechain/pqc/v1/params`; SDK export list. **Documentation-level evidence only: no rotation or registration was executed** (needs accounts).

## Question

Assumption A-03: "Rotating an account's registered PQ key requires a PQ signature from the current key, so a classical key alone cannot rotate it." Does the platform let someone holding only the guardian account's classical key (or something weaker than the PQ key) take over the registered key?

## Findings

| # | Finding | Source | Effect on QorSentinel |
|---|---|---|---|
| 1 | `MsgRotatePQCKey` is **dual-signed**: both old and new keys sign `"qorechain-pqc-rotate-v1|chainId|algorithm|account|oldPubHex|newPubHex"`, and the transaction is hybrid-signed with the **old** key. Rotation is **root-key-only: never delegable to an authenticator**, and (since v3.2.3) key messages **cannot be sent via authz**. Replay is structurally impossible; after rotation the old key is rejected (pqc code 21). | post-quantum-signing | **A-03 confirmed (docs).** A classical key alone cannot rotate an established PQ key. |
| 2 | Chain params (live): `hybrid_signature_mode = required`, `allow_classical_fallback = false`. Tx without a PQC extension is refused (code 20), with exactly two exemptions: a **first registration** and an unjail by a key-less account. | live params; docs "Refusal codes" | Classical-only transactions cannot do anything else on a key-registered account. |
| 3 | **First registration may be signed classically** ("a brand-new account can bootstrap its first key"); the classical key in the message must be the signer's own secp256k1 key (code 45). Proof of possession is **optional** and only proves the registrant holds the *new* key's secret. | docs "Registering your key", "Proof of possession" | **New threat T-37:** if the guardian account's classical key leaks **before** its PQ key is registered, the attacker can register *their own* PQ key (with a valid PoP) and become the guardian. `possessionProven` does not prevent this. |
| 4 | The ecosystem-standard PQ key is derived **from the account's mnemonic**: `seed = SHAKE-256("qorechain:pqc:v1|" + cosmosAddress + "|" + mnemonic)`. (SDK ≥ 0.13.0's `unifiedAccountFromSeed` instead requires a separate recovery code or independent PQC secret.) | docs "Deterministic key derivation", accounts-pqc | A leaked **mnemonic** exposes **both** keys. "ECDSA key leaked" must mean the raw secp256k1 private key (or a quantum break of it from the public key), not the mnemonic. For the demo, the guardian must be generated so its PQ secret is independent (random key or recovery code). |
| 5 | QoreX **social recovery**: seed split 2-of-3 across guardians, a recovery kit, 48-hour timelock, cancel alert. It restores the *wallet seed*, so it equals possession of the mnemonic. | qorex/security-and-recovery | Social-recovery guardians of the guardian account collectively hold AS-3. Operational rule: do not enrol outsiders. |
| 6 | Rotation marks the new key `possessionProven = true` (the new key signs). A key the account has used before cannot be re-registered or rotated back to; degenerate keys are refused. | docs | INV-07 still holds after rotation. A rotated key takes effect for the lock immediately, since the lock reads `pqcKeyStatus` every time (intended, ADR-03). |
| 7 | The domain `qorechain:pqc:recovery:v1` is reserved for "account recovery" (S-09). Its semantics were **not** found in the docs pages read. | S-09 | Unverified residual: whether a recovery flow can replace the PQ key without the old one. Marked open (R-16 stays open at low likelihood). |
| 8 | PQ key messages from a non-key-holder: an account with **no** registered key cannot attach a hybrid extension except for registration. | docs | Consistent with finding 3. |

## Verdict

**PASS at documentation level for the stated gate**: after the guardian's PQ key is registered, a classical key alone cannot rotate or replace it; it takes the current PQ secret. Two refinements are mandatory and have been recorded:

1. **Registration-order rule (T-37):** the guardian's PQ key must be registered by the legitimate owner *before* the lock is deployed or relied on; the deploy script's D0 check already requires `pqcKeyStatus(guardian) = (true,1,2592,true)`. A lock bound to a guardian whose classical key was already compromised before registration is unprotected. Mitigation options (decision for the owner, not implemented): (a) operational rule + deploy-script check (current plan); (b) additionally pin `keccak256(pubkey)` in the lock at construction (strong against hijack, but breaks rotation and so needs the exit path FR-15); (c) a registration-time attestation (no such platform feature known).
2. **Key-derivation rule (T-38):** the guardian PQ key must not be derivable from the same secret as the classical key (no shared mnemonic) for the threat model to hold. The demo guardian is generated with an independent PQ secret / recovery code and stored outside the repo.

## Residual verification needed (needs accounts, so moved to the account gates)

- Live confirmation that rotation without the old PQ key is refused (optional, needs two funded accounts; recommended only if time allows).
- Read `qorechain:pqc:recovery:v1` semantics in the SDK/chain source if a recovery path is found to exist.
