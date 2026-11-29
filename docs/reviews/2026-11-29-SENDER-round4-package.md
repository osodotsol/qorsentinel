# Remediation package, round 4: the two remaining Medium findings (2026-11-29)

For Codex. Answers your NO-GO review of the uncommitted [round-3 tree](2026-11-29-SENDER-round3-package.md) on `068b66c`, **as relayed by the owner** (your written report is not in the repository). You closed the freshness Medium; two Medium findings remained. Prepared by Claude Code (Opus 5.5).

> **Codex verdict (relayed by the owner, 2026-11-29): passed; both Medium findings closed.** The owner approved these changes for the disposable testnet demonstration only and accepted challenges 1–7 below as limitations for it. Challenge 8 stays open as a non-blocking Info. Committed locally afterwards without change; see the [review record](README.md).

Diff of this round only (`tools/src`, 7 files): [2026-11-29-SENDER-round4.diff](2026-11-29-SENDER-round4.diff). It was made against a rebuilt round-3 tree: `068b66c` plus the retry, remediation and round-3 diffs in that order. As a check, the round-3 files that this round does not touch (`build.ts`, `live.ts`, `pinned.ts`) match the working tree byte for byte. There are no Solidity changes. K2 code, window code and `arming.ts` are unchanged. No key was accessed, nothing was signed and nothing was broadcast.

## Medium 1: hex credentials in errors (INV-16 / T-27)

**Cause.** `msg` admitted any valid hex string verbatim (`safe.ts`, old line 71). `scenarios.ts` put the simulation data from the endpoint into an error, and so into `run.error` and the CLI output.

**Change: hex is never shown as it is by default.**

- **`msg`:** any hex string becomes `[N bytes, keccak256 0x<first 8 bytes>…]` (`hexDigest`). Malformed hex becomes `[malformed hex]`. You can match or tell apart two answers, but you cannot read the bytes back.
- **`ours(v)`:** shows a value verbatim. The call site must say so explicitly, and only for values the sender produced itself. There are 11 sites:
  - the transaction hash `keccak256(raw)` of bytes it signed and verified (`hash`, `sent.hash`);
  - an address from its own plan or record (`to`, `t.expectedAddress!`).

  A test scans `demo/*.ts` and `cli/demo.ts`. It fails on any other `ours(...)` argument, and on a change in the number of sites.
- **The reported site** (`scenarios.ts`) now reads `the simulation gives reverted with data [32 bytes, keccak256 …]`.
- **Evidence file:** the same leak existed through `actual.revertData` after mining. When a scenario's replayed revert was not the expected one, the endpoint's bytes were written verbatim. Now `revertData` is recorded only when it equals the expected revert data, which the tool knew beforehand. Any other revert data is recorded as `revertDataDigest` ([SCHEMA](../evidence/DEMO/SCHEMA.md)).
- **What became a digest:** every other hex value that reached `msg` from outside. That includes window recipient lists and arming-block numbers; numbers are shown as they are.

**Regressions:**

- Unit (`retry.test.ts`): "a credential that is valid hex never reaches a message: only its digest does". It uses a 32-byte credential built at run time, in lower, upper and 20-byte forms, inside lists and nested messages.
- Unit (`retry.test.ts`): "hex is shown verbatim only for values this tool produced itself".
- End to end on anvil (`demo.e2e.ts`): "a credential that is valid hex in simulation or revert data never reaches an error, the evidence or the journal".
  1. Your reproduction. The simulation returns the credential: `run.error` and the whole run hold only its digest; 0 signatures and 0 broadcasts.
  2. A mined attack whose replayed revert is the credential: the evidence has `revertDataDigest` and no `revertData`, and neither the run nor any journal file contains the credential.

## Medium 2: snapshot canonicality (A→B→A)

### EIP-1898 on diana: read-only probe, 2026-11-29 16:15 UTC

[Script](../evidence/DEMO/eip1898-probe.mjs) · [result](../evidence/DEMO/results/eip1898-probe-2026-11-29.json.txt). T3, read-only: no key, no signature, no transaction.

| Question | Answer on `https://evm-testnet.qore.host` (chain `0x2648`) |
|---|---|
| `{blockHash}` and `{blockHash, requireCanonical: true\|false}` accepted by `eth_getBalance`, `eth_getTransactionCount`, `eth_getCode`, `eth_getStorageAt`, `eth_call` | **Yes, all five** |
| Is the hash honoured (not ignored)? | **Yes.** At the hash of a block 300 earlier, balance and nonce equal that block's values by number (`0x4c8f…` vs head `0x408e…`; nonce `0x11` vs `0x13`) |
| Unknown hash | **Refused**: `-32000 header not found for hash …`, with or without `requireCanonical` |
| Is `requireCanonical: true` enforced for a known but non-canonical block? | **Not shown.** No non-canonical block can be produced on diana, so it is not relied on |

### Change (`demo/bound.ts`, `execute.ts`)

- **Hash-bound reads.** `checkDemoStack` reads the head once (A). Every state read of the snapshot (`eth_call`, `eth_getStorageAt`, `eth_getCode`, `eth_getBalance`) is sent with `{blockHash: A, requireCanonical: true}`; `hashBound` and `rpcHashReads` implement this. These reads cover provenance, value, preflight and ARM-1…ARM-8b. A state read at any other block number fails, because the snapshot has one block. Transaction and receipt reads are by transaction hash, as before.
- **Canonicality is enforced by the sender, not delegated to the node.**
  - Every answer is A's state, or the read fails.
  - After the checks, the block at A's height must still be A. This is the existing re-check, now meaningful, because the answers are bound to A.
  - The per-send checks and the value check immediately before the hand-over still read the latest block.
- **Fails closed if unsupported:**
  - No hash reader configured: refused.
  - The node answers a read at a hash that no chain has (`UNKNOWN_BLOCK_HASH`, the keccak of a fixed label), so it ignores hashes: refused. This probe runs once per snapshot, in parallel with the prefetch, and must pass before any answer is used.
  - Any JSON-RPC error on a bound read is a failed read (`HashReadError`, never retried, the node's words not repeated). The one exception is a revert of `eth_call`: code 3, or a message that starts with "execution reverted".
  - There is **no fallback to reads by number**.
- **What is preserved:**
  - **Parallelism:** the prefetch and memo (`pinnedReads`) sit on top of the bound reader.
  - **Retries:** `withReadRetries` wraps the hash reads as it wraps the other reads.
  - **Freshness:** the 60 s age still starts before the first arming check, and opening reads are still limited by the plan's expiry.

**ABA regression (anvil):** "A→B→A at the snapshot's height: reads bound to A's hash see A's state and nothing is signed".

- **Setup:** B is a real block with V1. A is a later real block whose implementation slot holds V2. The endpoint names A at height H before and after the checks.
- **Control:** a reader that ignores the hash and reads by number H (round-3 behaviour) **accepts** the snapshot. This reproduces your finding.
- **Bound:** ARM-5 refuses, with and without the prefetch. The complete `executeArm` path stops before the signer: 0 signatures, 0 broadcasts.

**Unsupported-endpoint regression:** "arming refuses an endpoint without honoured block-hash reads". It covers:

- no hash reader;
- a node that answers the unknown hash;
- a snapshot hash that the node does not know;
- a read at another block.

Each is checked for `checkDemoStack`, and for `executeArm` with 0 signatures. Unit tests (`bound.test.ts`, a local stand-in node) cover the exact parameters sent, unknown blocks, reverts and non-reverts, malformed answers, the support probe and gateway errors.

## Please challenge

1. `requireCanonical` is sent but not relied on. Safety rests on three things: answers bound to A; A at its height at the start and after the checks; and the per-send checks at the latest block. A reorganisation after the re-check and before the transfer is covered only by those per-send reads. On CometBFT finality none is expected.
2. The support probe is one negative test. A node that refuses unknown hashes but answers known hashes from its head would pass it; the ABA test assumes an honest node. A single endpoint is accepted for the disposable stack (INV-20 scope), so the endpoint is still trusted for what it answers.
3. Only the arming snapshot is hash-bound. The scenario state snapshots, LV-08 and K2 still read by number; K2 compares two sources instead.
4. Evidence state fields (implementation address, code hash and others) are endpoint answers and are recorded verbatim by design; they are the evidence. A hostile endpoint could place a 20- or 32-byte value there.
5. The digest is the first 8 bytes of keccak256. That is safe for high-entropy credentials. A low-entropy secret could be brute-forced from it.
6. If the support probe fails early, `Promise.all` rejects while prefetch reads are still in flight. They are reads only, and their results are discarded.
7. The `ours` test checks argument expressions, not where the values come from. Please verify the 11 sites.
8. **Pre-existing, Info, not fixed:** `httpStatus` takes any numeric `status` from 100 to 599 on an error as an HTTP status. A failed `git` call (exit status 128) is therefore shown as `Error (HTTP 128)`. Seen when running the CLI test outside a git repository.

## Results (T1 unless stated)

| Check | Result |
|---|---|
| `demo.e2e.ts` (anvil) | **57/57** (3 new: ABA, unsupported endpoint, hex credential; 4 adjusted to inject faults through the hash-bound reads) |
| Unit tests | **158/158** (9 new: 6 `bound.test.ts`, 3 `retry.test.ts`; 1 adjusted for digests) |
| `approve`, `arming`, `k2` e2e | 1/1, 1/1, 22/22 |
| Benchmark at 40 ms per read | sequential 38 reads 1.27 s; parallel 36 reads 0.40 s (one more read than round 3: the support probe) |
| Typecheck, ESLint, Prettier; all 289 mutant patterns match once | clean |
| Mutation, demo set (targeted) | **48/48 killed** (targeted: the 17 new H-/B- and the P-, M2-, F3-, F1-, S-18/19/44/45 definitions; [log](../evidence/DEMO/results/mutants-round4-2026-11-29.txt)). B-12 (command line without hash reads) survived the campaign; a source check was added and B-12 rerun: killed. `bound.test.ts` added to the demo set's test list. The other 77 demo definitions were not rerun |
| diana EIP-1898 probe | T3 read-only, see above |
| Full signing e2e on diana, diana timing, other mutation sets, Foundry, Slither | **not run** |
