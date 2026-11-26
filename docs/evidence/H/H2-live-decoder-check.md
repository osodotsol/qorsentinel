# H2 live decoder check (TC-F15) — 2026-11-26

**Tier T3, read-only.** One creation-context `eth_call` (no `to`), no transaction, no deployment, no funds, no keys.

| Field | Value |
|---|---|
| RPC | `https://evm-testnet.qore.host` |
| `eth_chainId` | 9800 |
| Block at the time of the call | ≈ 10,765,556 (`eth_blockNumber` immediately before; call made at `latest`) |
| Code | `contracts/test/live/PqcLiveProbe.sol` (constructor runs the production `PqcPrecompiles` library) at the H1/H2 working tree on top of commit `bbce261` |
| Arguments | registered = guardian `0x9E2BCF6f82F65CaCe4A68B5EabF764dC154B989e` (Phase 0C scratch account, public); unregistered = `0x000000000000000000000000000000000000dEaD` |
| Method | `eth_call {data: initcode ‖ abi.encode(registered, unregistered), gas: 3,000,000}` via `curl -4` |

## Decoded result

| Check | Result |
|---|---|
| `tryKeyStatus(registered)` | status **OK**; registered **true**; algorithmId **1**; key length **2592**; possessionProven **true**; `keccak256(pubkey)` = `0x221d7e8f443e2d83c0efdd25773c0d578ad3cb6c9675e67bc801f887b11b8ce5` |
| `requireGuardianKey(registered)` | did not revert; returned key hash identical to the above |
| `tryKeyStatus(unregistered)` | status **OK**; `(false, 0, empty, false)` |
| `tryVerify(registered key, 4627 zero bytes, "qorechain-msg-v1\|qorechain-diana\|probe")` | status **OK**; valid **false** (canonical 32-byte 0) |

Conclusion: the canonical-only decoder accepts the real chain's responses (2752-byte registered and 160-byte unregistered shapes and a canonical `false`), so the strict rules do not break availability on diana.

Raw return data (13 words) was recorded in the session log. Not covered here: a live canonical `true`. That needs a genuine signature from a registered key, which comes at milestone I (T2 fixtures) or L (T3).

Side observation for A-06: precompile calls from **constructor code** work in a creation-context `eth_call`. Whether they also work inside a mined deployment transaction remains **unverified**.
