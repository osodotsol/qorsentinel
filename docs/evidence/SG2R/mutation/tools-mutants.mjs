// Mutation definitions for the command-line tools. Run by run.sh inside a throwaway copy of tools/ (cwd).
//   node tools-mutants.mjs signing|window|arming|k2 [name-filter-regex]
// Verdicts are strict (runner.mjs): a mutant is KILLED only when a named test fails for an assertion. Each pattern
// must match exactly once. The 24 signing and 40 window definitions are those of K1R, with the K1-F01 patterns updated
// to the SG2-M01 rewrite of send(); S-, G-, R- and A- definitions are new at SG2R.
import fs from "node:fs";
import { applyOnce, nodeVerdict, runChild, Tally, timeoutMs, withSources } from "./runner.mjs";

const AP = "src/approve.ts";
const APC = "src/cli/approve.ts";
const KF = "src/keyfile.ts";
const FP = "src/fingerprint.ts";
const POL = "src/window/policy.ts";
const ST = "src/window/state.ts";
const REJ = "src/window/rejection.ts";
const LC = "src/window/lifecycle.ts";
const ACC = "src/window/account.ts";
const WC = "src/cli/window.ts";
const NAT = "src/window/native.ts";
const ARM = "src/arming.ts";

const SIGNING = [
  // milestone I
  ["I-01 on-chain message comparison removed", AP, "if (onChain.toLowerCase() !== toHexBytes(message))", 'if (onChain === "")'],
  ["I-02 proxy binding check removed", AP, "if (boundProxy !== proxy)", 'if (boundProxy === "0x")'],
  ["I-03 chain id check removed", AP, "if (chainId !== DIANA_EVM_CHAIN_ID)", "if (chainId === 0n)"],
  ["I-04 pinned key hash check removed", AP, "if (key.publicKeyHash !== prepared.guardianKeyHash.toLowerCase())", 'if (key.publicKeyHash === "0x")'],
  ["I-05 guardian address check removed", AP, "if (key.evmAddress !== prepared.guardian)", 'if (key.evmAddress === "0x")'],
  ["I-06 maximum lifetime removed", AP, "if (deadline - now > MAX_TTL_SECONDS)", "if (deadline - now > MAX_TTL_SECONDS * 1000n)"],
  ["I-07 expected code hash ignored", AP, "if (expected.toLowerCase() !== implementationCodehash)", 'if (expected === "")'],
  ["I-08 repository-location check removed", KF, "if (isInside(root, real))", 'if (isInside(root, root + "x") && real === "")'],
  ["I-09 file permission check removed", KF, "(st.mode & 0o077) !== 0", "(st.mode & 0o000) !== 0"],
  ["I-10 parse error passed through", KF, /\} catch \{\n(\s+)throw new KeyFileError\("key file is not a readable JSON object"\);/, '} catch (e) {\n$1throw new KeyFileError("key file is not a readable JSON object: " + String(e));'],
  ["I-11 network check removed", KF, 'if (record["network"] !== NETWORK_ID)', 'if (record["network"] === "")'],
  ["I-12 registry hash comparison removed", FP, "if (actual !== fp.publicKeyKeccak256)", 'if (actual === "0x")'],
  ["I-13 proof of possession not required", FP, "if (!s.possessionProven)", "if (s.algorithmId === 99)"],
  ["I-14 non-canonical return accepted", FP, "if (canonical.toLowerCase() !== raw.toLowerCase())", 'if (canonical === "0x")'],
  ["I-15 confirmation skipped", APC, "if (!process.stdin.isTTY) throw", "if (!process.stdin.isTTY) return; if (process.exitCode) throw"],
  ["I-16 out file overwritten", APC, '{ flag: "wx" }', '{ flag: "w" }'],
  // K1-F02: independent time
  ["F02-a clock skew check removed", AP, "if (skew > MAX_CLOCK_SKEW_SECONDS)", "if (skew < 0n)"],
  ["F02-b skew checked in one direction only", AP, "const skew = chainNow > now ? chainNow - now : now - chainNow;", "const skew = chainNow - now;"],
  ["F02-c time taken from the RPC again", AP, "const now = clock();", "const now = chainNow + 0n * clock();"],
  ["F02-d deadline already past for the chain accepted", AP, "if (deadline <= now || deadline <= chainNow)", "if (deadline <= now)"],
  ["F02-e skew limit loosened", AP, "export const MAX_CLOCK_SKEW_SECONDS = 120n;", "export const MAX_CLOCK_SKEW_SECONDS = 86_400n;"],
  // K1-F03: intended nonce
  ["F03-a nonce comparison removed", AP, "if (nonce !== expectedNonce) {", "if (nonce < 0n) {"],
  ["F03-b missing expected nonce tolerated", AP, 'if (typeof expectedNonce !== "bigint" || expectedNonce < 0n) {', 'if (typeof expectedNonce === "symbol") {'],
  ["F03-c command line defaults the nonce", APC, 'expectedNonce: uint("expect-nonce", required("expect-nonce", values["expect-nonce"])),', 'expectedNonce: uint("expect-nonce", values["expect-nonce"] ?? "0"),'],
  // SG2-L02: a record is valid only as a whole
  ["S-1 message not rebuilt from the fields", AP, "  if (toHexBytes(rebuilt) !== v.message.toLowerCase()) {", "  if (false) {"],
  ["S-2 calldata hash unchecked", AP, "  if (keccak256(v.calldata).toLowerCase() !== v.calldataHash.toLowerCase()) {", "  if (false) {"],
  ["S-3 public key hash unchecked", AP, "  if (keccak256(publicKey).toLowerCase() !== v.guardianKeyHash.toLowerCase()) {", "  if (false) {"],
  ["S-4 chain id unchecked", AP, '  if (BigInt(v.evmChainId) !== DIANA_EVM_CHAIN_ID) return "evmChainId is not diana";', ""],
  ["S-5 schema unchecked", AP, '  if (v.schema !== APPROVAL_SCHEMA) return "unknown schema";', ""],
  ["S-6 record check is pair-only again", AP, "  return checkApprovalRecord(record, publicKey) === undefined;", "  return pqcVerify(publicKey, hexToBytes(record.message), hexToBytes(record.signature));"],
  ["S-7 field set unchecked", AP, '  if (keys.join() !== [...RECORD_FIELDS].sort().join()) return "unexpected or missing fields";', ""],
  ["S-8 signature length unchecked", AP, '  if (signature.length !== ML_DSA_87_SIGNATURE_BYTES) return "signature is not 4627 bytes";', ""],
];

const WINDOW = [
  // milestone J
  ["J-01 empty target list allowed", POL, "if (targets.length === 0) {", "if (targets.length < 0) {"],
  ["J-02 precompile and zero targets allowed", POL, "if (BigInt(address) <= 0xffffn) {", "if (BigInt(address) < 0n) {"],
  ["J-03 duplicate targets allowed", POL, "if (seen.has(lower)) throw", 'if (lower === "") throw'],
  ["J-04 limits ignored", POL, "if (value > max || (chainMax !== undefined && value > chainMax)) {", "if (value < 0n && max < 0n && chainMax === 0n) {"],
  ["J-05 unscoped uses scoped limits", POL, "unscopedForDeployment ? LIMITS.unscopedDeploy : LIMITS.scoped", "LIMITS.scoped"],
  ["J-06 cost rounds down", POL, "(wei + WEI_PER_UQOR - 1n) / WEI_PER_UQOR", "wei / WEI_PER_UQOR"],
  ["J-07 value not charged", POL, "weiToUqorCeil(tx.value + tx.gasLimit * tx.maxFeePerGas)", "weiToUqorCeil(tx.gasLimit * tx.maxFeePerGas)"],
  ["J-08 spare priced at zero", POL, "+ largest * BigInt(spare)", "+ largest * 0n"],
  ["J-09 scope comparison ignores extras", ST, "return a.length === b.length && norm(a) === norm(b);", "return b.every((x) => a.map((y) => y.toLowerCase()).includes(x.toLowerCase()));"],
  ["J-10 expiry ignored", ST, 'if (w.live && w.remainingBlocks > 0n && w.remainingTxs > 0n) return "live";', 'if (w.live) return "live";'],
  ["J-11 minimum blocks ignored", ST, "if (w.remainingBlocks < expect.minBlocks) {", "if (w.remainingBlocks < 0n) {"],
  ["J-12 revert imitation accepted", REJ, 'if (texts.some((t) => /execution reverted/i.test(t))) return { kind: "not-a-window-rejection" };', ""],
  ["J-13 network not checked", LC, "if (network !== NETWORK.cosmosChainId) {\n    throw new WindowError(`REST", 'if (network === "") {\n    throw new WindowError(`REST'],
  ["J-14 in-flight nonce ignored", LC, "if (pending !== info.sequence) {", "if (pending < 0n) {"],
  ["J-15 live window silently replaced", LC, 'if (windowState(previous) === "live" && !options.replace) {', 'if (windowState(previous) === "live" && options.replace === undefined) {'],
  ["J-16 dead target accepted", LC, 'if ((await readers.evm.code(target)) === "0x") {', 'if ((await readers.evm.code(target)) === "") {'],
  ["J-17 stale plan sent", LC, "if (info.sequence !== plan.sequence) {", "if (info.sequence < 0n) {"],
  ["J-18 read-back scope not checked", LC, "sameTargets(w.allowedTargets, plan.scope.targets);", "true;"],
  ["J-19 native-only read-back ignored", LC, "!w.nativeOnly &&\n", ""],
  ["J-20 unknown outcome treated as a plain error", LC, "    new UnknownOutcomeError(\n      hash!,", "    new (WindowError as never as typeof UnknownOutcomeError)(\n      hash!,"],
  ["J-21 close sends with no window", LC, "if (!(await readers.native.window(sender.cosmos)).found) return undefined;", ""],
  ["J-22 guardian key accepted", ACC, 'role.toLowerCase().includes("guardian")', 'role === "never"'],
  ["J-23 dry run accepts a key flag", WC, 'if (!values.broadcast && (values["key-file"] !== undefined || values.yes)) {', "if (!values.broadcast && values.yes === undefined) {"],
  ["J-24 broadcast without confirmation", WC, /if \(!process\.stdin\.isTTY\)\s+throw new Error\("not a terminal: nothing was sent \(pass --yes to send\)"\);/, "if (!process.stdin.isTTY) return;"],
  // broadcast-endpoint network check
  ["E-1 endpoint check removed for open", LC, "  await assertEndpoint(wire.endpointNetwork);\n  await assertTestnet(readers);\n  const info = await readNonce(readers, plan.sender);", "  await assertTestnet(readers);\n  const info = await readNonce(readers, plan.sender);"],
  ["E-2 endpoint check removed for close", LC, "  await assertEndpoint(wire.endpointNetwork);\n  await assertTestnet(readers);\n  if (!(await", "  await assertTestnet(readers);\n  if (!(await"],
  ["E-3 any endpoint network accepted", LC, "if (network !== NETWORK.cosmosChainId) {\n    throw new WindowError(\n      `broadcast", "if (network === null) {\n    throw new WindowError(\n      `broadcast"],
  ["E-4 unreadable endpoint tolerated", LC, "  } catch {\n    throw new WindowError(\n      \"cannot read", "  } catch {\n    network = NETWORK.cosmosChainId;\n    void new WindowError(\n      \"cannot read"],
  ["E-5 command-line check before the key removed", WC, "    await assertEndpoint(endpointNetwork);\n", ""],
  // K1-F01: broadcast state survives failures
  ["F01-a hash not captured at hand-over", LC, "      hash = txHashOf(bytes);\n", ""],
  ["F01-b unconfirmed error loses the hash", LC, "      \"applied-unconfirmed\",\n      sent.hash,", "      \"applied-unconfirmed\",\n      undefined,"],
  ["F01-c read errors not caught while confirming", LC, 'readError = e instanceof Error ? e.message.slice(0, 200) : "read failed";', "throw e;"],
  ["F01-d reads not retried", LC, "if (attempt >= 20) {", "if (attempt >= 0) {"],
  ["F01-e second hand-over allowed", LC, '      if (hash !== undefined) {\n        secondHandOver = true;\n        throw new Error("refusing to hand over a second transaction");\n      }\n', ""],
  ["F01-f unknown outcome reported as not sent", LC, "    throw unknown(text(e));\n  }", "    throw new BroadcastError(\"not-sent\", undefined, text(e));\n  }"],
  ["F01-g endpoint hash mismatch ignored", LC, "    reported.toUpperCase() !== hash\n", "    false\n"],
  ["F01-h command line omits the report", WC, "  if (e instanceof BroadcastError) {", "  if (e instanceof BroadcastError && e.state === undefined) {"],
  ["F01-i command line omits exit code 3", WC, 'if (e.state === "outcome-unknown" || e.state === "applied-unconfirmed") process.exitCode = 3;', ""],
  ["F01-j hash not announced before the node is asked", LC, "        wire.onSubmit?.(hash);\n", ""],
  ["F01-k hash computed wrongly", LC, 'createHash("sha256")', 'createHash("sha3-256")'],
  // SG2-M01: only an answer about exactly our hash is believed
  ["G-02 thrown error with a hash taken as a rejection", LC, "    throw unknown(text(e));\n  }", "    if (typeof e === \"object\" && e !== null && \"transactionHash\" in e)\n      throw new BroadcastError(\"rejected-by-chain\", hash, \"the chain rejected\");\n    throw unknown(text(e));\n  }"],
  ["G-04 signer result not compared with the answer", LC, "  if (result !== reply.answered)\n", "  if (result === undefined)\n"],
  ["G-05 signer failure after success ignored", LC, "  if (signerFailed)\n    throw unknown(`the signer failed after a successful answer: ${text(signerError)}`);\n", ""],
  ["G-06 no answer taken as success", LC, '  if (reply === undefined) throw unknown("the endpoint never answered");\n', "  if (reply === undefined) return { hash, height: undefined };\n"],
  ["G-07 result code type unchecked", LC, '  if (typeof code !== "number" || !Number.isSafeInteger(code) || code < 0)\n    throw unknown("the endpoint answered without a valid result code");\n', ""],
  ["G-08 endpoint hash not recorded", LC, "      `the endpoint answered with hash ${describeHash(reported)}, not ${hash}`,\n      describeHash(reported),\n", "      `the endpoint answered with hash ${describeHash(reported)}, not ${hash}`,\n"],
  ["G-09 command line omits the endpoint hash", WC, "      ...(e.responseHash === undefined ? {} : { endpointReportedHash: e.responseHash }),\n", ""],
  ["G-10 endpoint text echoed into reports", LC, '  return /^[0-9A-Za-z]{1,128}$/.test(value) ? value : "malformed";', "  return value;"],
  ["G-11 CheckTx refusal presented as proof", LC, "This is the endpoint's claim: before planning again, confirm from an independent source that the account sequence is still ${info.sequence} and no window changed", "nothing was applied"],
  ["G-13 matching rejection reported as unknown", LC, '    throw new BroadcastError(\n      "rejected-by-chain",\n      hash,\n      `the chain rejected tx ${hash} at height', '    throw new BroadcastError(\n      "outcome-unknown",\n      hash,\n      `the chain rejected tx ${hash} at height'],
  // SG2R R-M01: malformed answers after the hand-over are unknown
  ["M01R-a unreadable answer not guarded", LC, '  if (typeof answered !== "object" || answered === null)\n    throw unknown("the endpoint gave no readable answer");\n', ""],
  ["M01R-b result code only type-checked", LC, '  if (typeof code !== "number" || !Number.isSafeInteger(code) || code < 0)', '  if (typeof code !== "number")'],
  ["M01R-c block height unchecked", LC, '  if (typeof height !== "number" || !Number.isSafeInteger(height) || height <= 0)\n    throw unknown("the endpoint answered without a valid block height");\n', ""],
  // SG-2 residual: bounded reads
  ["R-1 window read unbounded", NAT, "fetchEvmWindow({ rest: base, address, fetch: sdkFetch })", "fetchEvmWindow({ rest: base, address })"],
  ["R-2 bounded fetch drops its deadline", NAT, "    return fetch(input, { ...init, signal: withDeadline(input, init, timeoutMs) });", "    return fetch(input, init);"],
  ["R-3 bounded fetch drops the caller's signal", NAT, "  return caller ? AbortSignal.any([caller, deadline]) : deadline;", "  return deadline;"],
  ["R-4 global bound not applied", NAT, "    return original(input, { ...init, signal: withDeadline(input, init, timeoutMs) });", "    return original(input, init);"],
  ["L02R-a a Request's own signal ignored", NAT, "    init?.signal !== undefined ? init.signal : input instanceof Request ? input.signal : undefined;", "    init?.signal;"],
  ["R-5 REST query deadline ignored", NAT, "  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });", "  const res = await fetch(url);"],
  ["R-6 bad timeout accepted", NAT, "  if (!Number.isInteger(timeoutMs) || timeoutMs <= 0)", "  if (timeoutMs === -12345)"],
  ["R-7 command line not bounded", WC, "boundGlobalFetch(readTimeoutMs());", "readTimeoutMs();"],
  ["R-8 environment may lengthen the deadline", NAT, "  return Math.min(Number(raw), READ_TIMEOUT_MS);", "  return Number(raw);"],
];

// SG2-M04: arming checks (unit tests plus the local-node rehearsal; needs anvil and a contracts build)
const ARMING = [
  ["A-01 ARM-2 bindings not compared with the plan", ARM, "    if (!same(got[k], plan[k]))\n", "    if (false)\n"],
  ["A-02 ARM-4 admin slot not compared", ARM, "  if (admin === undefined || !same(admin, plan.proxyAdmin)) {", "  if (admin === undefined) {"],
  ["A-03 ARM-4 owner not compared", ARM, "  if (!same(owner, expectedOwner))\n", "  if (false)\n"],
  ["A-04 ARM-5 implementation code not compared", ARM, "    keccak256(await r.code(plan.implementation, run.block)) !==\n    keccak256(plan.implementation_runtime)\n", "    false\n"],
  ["A-05 ARM-5b preflight not required", ARM, "  if (plan.preflight?.passed !== true) {", "  if (false) {"],
  ["A-06 ARM-6 proxy initialisation unchecked", ARM, "    plan.initializedVersion < 1n ||\n    (init & UINT64_MAX) !== plan.initializedVersion ||\n    init >> 64n !== 0n\n", "    false\n"],
  ["A-07 ARM-6 implementation initializers unchecked", ARM, "  if ((implInit & UINT64_MAX) !== UINT64_MAX || implInit >> 64n !== 0n) {", "  if (false) {"],
  ["A-08 ARM-7 key hash not compared", ARM, "  if (!same(keccak256(ks[2]), plan.guardianKeyHash)) {", "  if (false) {"],
  ["A-09 ARM-7 flags not required", ARM, "  if (!ks[0] || ks[1] !== 1 || !ks[3])\n", "  if (false)\n"],
  ["A-10 ARM-8 armed state not compared", ARM, "  if (adminOwnedByLock !== armed) {", "  if (false) {"],
  ["A-11 ARM-8b any probe answer accepted", ARM, "  if (!isExactError(sel, ADMIN_NOT_OWNED_BY_LOCK))\n", "  if (false)\n"],
  ["A-12 ARM-9 any probe answer accepted", ARM, "  if (!isExactError(sel, INVALID_PQC_SIGNATURE)) {\n", "  if (false) {\n"],
  ["A-13 ARM-9c genuine rehearsal not required", ARM, '  if ((await run.view<bigint>(LOCK_ABI, twin.lock, "nonce")) !== 1n) {', "  if (false) {"],
  ["A-14 twin may share the real contracts", ARM, "    if (same(twin[k], real[k]))\n", "    if (false)\n"],
  ["A-15 ARM-11 any probe answer accepted", ARM, "  if (!isExactError(sel, INVALID_PQC_SIGNATURE))\n    run.fail(\n      \"ARM-11\"", "  if (false)\n    run.fail(\n      \"ARM-11\""],
  ["A-16 ARM-3 lock code not compared", ARM, "  if (!maskedRuntimeEqual(await r.code(plan.lock, run.block), build.lock)) {", "  if (false) {"],
  ["A-17 ARM-4 proxy code not compared", ARM, "  if (!maskedRuntimeEqual(proxyCode, build.proxy)) {", "  if (false) {"],
  ["A-18 masked comparison ignores code", ARM, "    if (masked[i] === 0 && a.slice(2 * i, 2 * i + 2) !== b.slice(2 * i, 2 * i + 2)) return false;\n", ""],
  ["A-19 revert data accepted unchecked", ARM, '        typeof raw === "string" && /^0x[0-9a-fA-F]*$/.test(raw) ? (raw as Hex) : undefined;', "        raw as Hex;"],
  ["A-20 ARM-10 stale read block accepted", ARM, "  if (run.block <= BigInt(before.block))\n", "  if (false)\n"],
  // SG2R R-M04: the proxy's immutable admin, and exact probe errors
  ["A-22 ARM-4 immutable admin not compared", ARM, "  if (!same(slotAddress(effective)!, plan.proxyAdmin)) {", "  if (false) {"],
  ["A-23 immutable references may disagree", ARM, "      if (value !== undefined && v !== value) return undefined;\n", ""],
  ["A-24 probe error matched by prefix only", ARM, "  return data.toLowerCase() === selector.toLowerCase();", "  return data.toLowerCase().startsWith(selector.toLowerCase());"],
  ["A-21 twin may use another guardian", ARM, "  if (!same(twin.guardian, real.guardian) || !same(twin.guardianKeyHash, real.guardianKeyHash)) {", "  if (false) {"],
];

// K2 pre-transfer gates (TC-D07): unit tests plus the local-node run
const G = "src/k2/gate.ts";
const RD = "src/k2/reader.ts";
const PF = "src/k2/preflight.ts";
const RC = "src/k2/record.ts";
const OR = "src/k2/orchestrate.ts";
const AR = "src/k2/artifacts.ts";
const EV = "src/k2/evidence.ts";
const K2 = [
  ["K-01 no second source accepted", G, "  if (!sources.second) fail(", "  if (!sources.primary) fail("],
  ["K-02 pins not checked", G, "  assertPinned(build, input.probeText, pins);\n", ""],
  ["K-03 factory creation accepted", G, "  if (tx.to !== null) fail(", "  if (false) fail("],
  ["K-04 other sender accepted", G, "  if (!same(tx.from, deployer))\n", "  if (false)\n"],
  ["K-05 failed creation accepted", G, "  if (receipt.status !== 1n) fail(\"K2-3\"", "  if (false) fail(\"K2-3\""],
  ["K-06 creation block unchecked", G, "  if (receipt.blockNumber !== tx.blockNumber || receipt.blockNumber > gateBlock) {", "  if (false) {"],
  ["K-07 creation bytecode unchecked", G, "  if (!tx.input.startsWith(bytecode.toLowerCase())) {", "  if (false) {"],
  ["K-08 constructor args unchecked", G, "  if (tx.input !== `${bytecode}${args.slice(2)}`.toLowerCase()) {", "  if (false) {"],
  ["K-09 AdminChanged unchecked", G, "  if (changed.length !== 1 || ", "  if (false && "],
  ["K-10 upgrade history unchecked", G, "  if (got.join(\";\") !== want.join(\";\")) {", "  if (false) {"],
  ["K-11 V1 snapshot values unchecked", G, "    fail(\"K2-4\", \"the recorded V1 snapshot is not the planned initial state\");\n", ""],
  ["K-12 snapshot timing unchecked", G, "    fail(\"K2-4\", \"the V1 snapshot was not taken after the twin existed and before the rehearsal\");\n", ""],
  ["K-13 registry key unchecked", G, "  if (!registered || alg !== 1 || !proven || !same(keccak256(key), keyHash)) {", "  if (false) {"],
  ["K-14 approval signature unchecked", G, "  if (problem !== undefined) fail(\"K2-5\"", "  if (false) fail(\"K2-5\""],
  ["K-15 approval fields unchecked", G, "  if (wrong.length)\n", "  if (false)\n"],
  ["K-16 rehearsal status unchecked", G, "  if (rehearsalReceipt.status !== 1n) fail(", "  if (false) fail("],
  ["K-17 rehearsal recipient unchecked", G, "  if (rehearsalTx.to === null || !same(rehearsalTx.to, R)) {", "  if (false) {"],
  ["K-18 rehearsal calldata unchecked", G, "  if (!same(rehearsalTx.input, call)) {", "  if (false) {"],
  ["K-19 events unchecked", G, "  if ([...gotLogs].sort().join(\";\") !== [...wantLogs].sort().join(\";\")) {", "  if (false) {"],
  ["K-20 resulting state unchecked", G, "  if (broken.length) fail(", "  if (false) fail("],
  ["K-21 Initializable unchecked", G, "  if ((await slot(Pt, INITIALIZABLE_SLOT)) !== 2n) fail(", "  if (false) fail("],
  ["K-22 live probes unchecked", G, "    if (got !== (t.valid ? TRUE_WORD : FALSE_WORD)) {", "    if (false) {"],
  ["K-23 head freshness unchecked", G, "  if (skew > MAX_HEAD_SKEW_SECONDS) {", "  if (false) {"],
  ["K-24 session age unchecked", G, "  if (head.timestamp - (await r.block(oldest)).timestamp > MAX_SESSION_SECONDS) {", "  if (false) {"],
  ["K-25 rehearsal age unchecked", G, "  if (head.timestamp - ranAt > MAX_REHEARSAL_AGE_SECONDS) {", "  if (false) {"],
  ["K-26 stale result accepted", G, "  if (now - gateBlockTime > MAX_GATE_AGE_SECONDS) {", "  if (false) {"],
  ["K-27 transfer not rechecked", G, "  await checkBeforeTransfer(r, realPlan, build, head.number);\n", ""],
  ["K-28 source disagreement ignored", RD, "    if (canonical(a) !== canonical(b)) {", "    if (false) {"],
  ["K-29 preflight result ignored", PF, "  return {\n    codeKeccak256: keccak256(runtime),\n    passed: findings.size === 0,", "  return {\n    codeKeccak256: keccak256(runtime),\n    passed: true,"],
  ["K-31 same-provider sources accepted", RD, "  if (x.key === y.key) return `same provider domain (${x.key})`;\n", ""],
  ["K-32 independence result ignored", RD, "  if (problem !== undefined) {\n    throw new K2Error(\"K2-X\", `the two sources are not independent", "  if (false) {\n    throw new K2Error(\"K2-X\", `the two sources are not independent"],
  ["K-33 source lag unbounded", RD, "    if (gap > MAX_SOURCE_LAG_BLOCKS) {", "    if (false) {"],
  ["K-34 transaction not authenticated", RD, "      await authenticateTransaction(t);\n", ""],
  ["K-35 altered transaction hash accepted", RD, "  if (keccak256(raw) !== hash) {", "  if (false) {"],
  ["K-36 redirect followed", RD, "      redirect: \"error\", // K2-R6\n", ""],
  ["K-37 canonical block unchecked", G, "  if (!same(tx.blockHash, block.hash) || !same(receipt.blockHash, block.hash)) {", "  if (false) {"],
  ["K-38 snapshot not verified on chain", G, "  if (differs.length) {\n", "  if (false) {\n"],
  ["K-39 gate block re-check skipped", G, "  if (!same((await r.block(gateBlock)).hash, head.hash)) {", "  if (false) {"],
  ["K-40 orchestrator chain unchecked", OR, "  await requireDiana(reader);\n  assertContractsPinned(build, pins);\n", "  assertContractsPinned(build, pins);\n"],
  ["K-41 orchestrator pins unchecked", OR, "  await requireDiana(reader);\n  assertContractsPinned(build, pins);\n", "  await requireDiana(reader);\n"],
  ["K-42 immutable positions not pinned", AR, '      "runtimeKeccak256",\n      "immutableReferencesKeccak256",\n', '      "runtimeKeccak256",\n'],
  ["K-43 mixed run labelled local", EV, "  return urls.every(local) ? \"T1\" : \"T3\";", "  return urls.some(local) ? \"T1\" : \"T3\";"],
  ["K-44 anchor block hash ignored", G, "  if (!same(hash, DIANA_ANCHOR.hash))", "  if (false)"],
  ["K-45 signature words parsed as fixed-width bytes", RD, '  const r = word("tx.r", t["r"]);', '  const r = hexOf("tx.r", t["r"]);'],
  ["K-30 plan may carry extra fields", RC, "  if (got !== [...keys].sort().join()) {", "  if (false) {"],
  ["K-46 demonstration marker accepted as vault owner", RC, "  if (plan.vaultOwner.toLowerCase() === DEMO_MARKER_OWNER.toLowerCase()) {", "  if (false) {"],
];

// Demonstration-stack sender (ADR-22)
const DP = "src/demo/plan.ts";
const DX = "src/demo/execute.ts";
const DS = "src/demo/scenarios.ts";
const DL = "src/demo/live.ts";
const DEMO = [
  ["S-01 identity check skipped", DP, "  await (deps.identity ?? assertDianaChain)(deps.reader);\n", ""],
  ["S-02 REST network unchecked", DP, "  if (cosmosId !== \"qorechain-diana\")\n", "  if (false)\n"],
  ["S-03 demo pins unchecked", DP, "    fail(msg`the demonstration's MaliciousV2 build differs from its pin`);", "    void 0;"],
  ["S-04 plan transactions trusted", DP, "  if (norm(plan.txs) !== norm(expected as PlannedDemoTx[])) {", "  if (false) {"],
  ["S-05 expiry ignored", DP, "  if (now > BigInt(plan.notAfter) || head.timestamp > BigInt(plan.notAfter)) {", "  if (false) {"],
  ["S-06 block binding ignored", DP, "  if (!same(planned.hash, plan.planBlock.hash)) {", "  if (false) {"],
  ["S-41 plan block time unchecked (DR-01)", DP, "  if (planned.timestamp !== BigInt(plan.planBlock.timestamp)) {", "  if (false) {"],
  ["S-42 record ProxyAdmin not derived (DR-02)", DP, "  if (typeof r!.proxyAdmin !== \"string\" || !same(r!.proxyAdmin, admin)) {", "  if (false) {"],
  ["S-43 final-state failure discards the run (DR-03)", DS, "    journal.write({ event: \"stopped\", step: \"lv09\" });\n    return {", "    journal.write({ event: \"stopped\", step: \"lv09\" });\n    throw e;\n    return {"],
  ["S-07 sequence mismatch ignored", DP, "  if (pending !== info.sequence) {", "  if (false) {"],
  ["S-08 expected nonce ignored", DP, "  if (expected !== undefined && pending !== expected) {", "  if (false) {"],
  ["S-09 window problems ignored", DP, "  if (problems.length > 0) fail(msg`window:", "  if (false) fail(msg`window:"],
  ["S-10 oversized window accepted", DP, "    if (w.remainingTxs > need.txs + 1n)\n", "    if (false)\n"],
  ["S-11 balance unchecked", DP, "  if (balance < need.valueUqor)\n", "  if (false)\n"],
  ["S-12 gas price above cap accepted", DP, "  if (price > i.maxFeePerGas) {", "  if (false) {"],
  ["S-13 guardian key unchecked", DP, "  if (!registered || alg !== 1 || !proven || !same(keccak256(key), keyHash)) {", "  if (false) {"],
  ["S-14 signed bytes unchecked", DX, "  if (mismatches.length) refuse(", "  if (false) refuse("],
  ["S-15 signer identity unchecked", DX, "  if (!same(signer, plan.deployer)) refuse(msg`a signature of another account`);\n", ""],
  ["S-16 other hash accepted", DX, "  if (typeof reported !== \"string\" || !same(reported, hash)) {", "  if (false) {"],
  ["S-17 send retried", DX, "    reported = await broadcaster.sendRaw(raw);", "    reported = await broadcaster.sendRaw(raw).catch(() => broadcaster.sendRaw(raw));"],
  ["S-18 arm without checks", DX, "  const before = await checkBeforeTransfer(d.reader, arming, b.build, head.number);", "  const before = { checks: [], block: head.number.toString(), chainId: \"9800\", slots: { admin: \"0x0\", implementation: \"0x0\", initializable: \"0x0\" } } as never;"],
  ["S-19 funded vault accepted", DX, "  if (!(await valueFree(d, deployed.proxy.address, head.number))) {", "  if (false) {"],
  ["S-44 value before the transfer unchecked (DR-05)", DX, "  if (!(await valueFree(deps, proxy, (await deps.reader.block()).number))) {", "  if (false) {"],
  ["S-45 value at the arming block unchecked (DR-05)", DX, "  if (!emptyWhenArmed) {", "  if (false) {"],
  ["S-46 result not journaled before the file (DR-06)", DX, "    journal.write({ event: \"result\", result });\n", "    void 0;\n"],
  ["S-47 stopped deployment leaves no partial record (DR-07)", DX, "    journal.write({ event: \"partial-record\", partial });\n    throw new DeployStopped(err, partial);", "    throw err;"],
  ["S-20 broadcaster follows redirects", DX, "        redirect: \"error\",\n", ""],
  ["S-21 demonstration marker unchecked", DX, "    throw new DemoError(\n      \"not-sent\",\n      msg`the vault does not carry the demonstration marker: refusing`,\n    );", "    void 0;"],
  ["S-22 foreign approval accepted", DP, "  if (wrong.length) fail(msg`the approval is not", "  if (false) fail(msg`the approval is not"],
  ["S-23 approval signature unchecked", DP, "  if (problem !== undefined) fail(", "  if (false) fail("],
  ["S-24 short approval margin accepted", DP, "  if (BigInt(approval.deadline) < headTimestamp + MIN_APPROVAL_MARGIN_SECONDS) {", "  if (false) {"],
  ["S-25 simulation ignored", DS, "  if (!simulatedAsExpected) {", "  if (false) {"],
  ["S-26 run continues after a mismatch", DS, "      if (!evidence.matches) {", "      if (false) {"],
  ["S-27 verification calls ignored", DS, "  if (run.calls.some((c) => !c.matches)) {", "  if (false) {"],
  ["S-28 vault value unbounded", DS, "  if (BigInt(state.vaultBalanceWei) > DEPOSIT_WEI) {", "  if (false) {"],
  ["S-29 any refusal counts as LV-08", DS, "      rejection.kind !== \"recipient-not-allowed\" ||\n      rejection.recipient.toLowerCase() !== LV08_RECIPIENT.toLowerCase()", "      false"],
  ["S-30 moved nonce ignored", DS, "  if (outcome === \"refused-by-window\" && pending !== BigInt(t.nonce)) {", "  if (false) {"],
  ["S-31 another stack's result reported", DS, "      part.meta.lock.toLowerCase() !== lock.toLowerCase()", "      false"],
  ["S-32 mixed sources reported", DS, "  if (metas.some((m) => m.tier !== first.tier || m.source !== first.source)) {", "  if (false) {"],
  ["S-33 send without --broadcast", DL, "  if (!gate.broadcast) refuse(msg`--broadcast was not given`);\n", ""],
  ["S-34 send without a terminal", DL, "  if (!gate.isTTY) refuse(msg`confirmation needs an interactive terminal`);\n", ""],
  ["S-35 send from a dirty tree", DL, "  if (gate.dirty().trim() !== \"\") refuse(", "  if (false) refuse("],
  ["S-36 phrase not required", DL, "  if (answer.trim() !== phrase) refuse(msg`the confirmation phrase does not match`);\n", ""],
  ["S-37 guardian key file accepted", DL, "  if (typeof role === \"string\" && role.toLowerCase().includes(\"guardian\")) {", "  if (false) {"],
  ["S-38 another account's key accepted", DL, "  if (account.address.toLowerCase() !== expected.toLowerCase()) {", "  if (false) {"],
  ["S-40 changed values not compared", DS, "    valuesAsExpected(step, plan, record, before, after, b);", "    true;"],
  ["S-39 mined revert state not compared", DS, "    changed.slice().sort().join() === spec.changes.slice().sort().join() &&\n", ""],
];

const DR = "src/demo/retry.ts";
const DC = "src/cli/demo.ts";
const DSAFE = "src/demo/safe.ts";
const DPIN = "src/demo/pinned.ts";
const DB = "src/demo/bound.ts";
// read retries and pre-hand-over classification (after attempt 1, 2026-11-28)
DEMO.push(
  ["R-01 every failure is transient", DR, "export function isTransient(e: unknown): boolean {\n", "export function isTransient(e: unknown): boolean {\n  if (e !== null) return true;\n"],
  ["R-02 redirect refusal retried", DR, "  if (links.some((l) => /redirect/i.test(text(l.message)))) return false;\n", ""],
  ["R-03 node answers retried", DR, "let reason: ReadFailure[\"reason\"] = !isTransient(e)\n", "let reason: ReadFailure[\"reason\"] = isTransient(null)\n"],
  ["R-04 a fourth attempt", DR, "[500, 1500];", "[500, 1500, 1500];"],
  ["R-05 time budget ignored", DR, ": nowMs() - started + delay > budget\n", ": false\n"],
  ["R-06 retry planned past expiry", DR, ": expired(delay)\n", ": false\n"],
  ["R-07 expiry during the wait ignored", DR, "if (expired(0)) reason = \"plan-expiry\";", "if (false) reason = \"plan-expiry\";"],
  ["R-08 other HTTP statuses retried", DR, "new Set([429, 502, 503, 504])", "new Set([400, 429, 500, 502, 503, 504])"],
  ["R-09 any system code retried", DR, "  if (codes.length > 0) return codes.every((c) => TRANSIENT_CODES.has(c));", "  if (codes.length > 0) return true;"],
  ["R-10 error text logged", DSAFE, "  return new SafeText(\n    `${parts.join(\" <- \") || \"unknown\"}", "  return new SafeText(\n    `${chainOf(e).map((l) => String(l.message)).join(\" \")}${parts.join(\" <- \") || \"unknown\"}"],
  ["R-11 a logger error escapes", DR, "    } catch {\n      // logging must never change", "    } finally {\n      // logging must never change"],
  ["R-12 expiry not re-checked before signing", DX, "  if (now > BigInt(plan.notAfter)) {", "  if (false) {"],
  ["R-13 check age ignored", DX, "  if (now - checkedAt > MAX_CHECK_AGE_SECONDS) {", "  if (false) {"],
  ["R-14 retries not limited by expiry", DX, "  deps.limitReads?.(BigInt(plan.notAfter));\n  try {\n    await beforeHandOver(msg`a pre-send check`", "  try {\n    await beforeHandOver(msg`a pre-send check`"],
  ["R-15 limit not lifted after the checks", DX, "must not shorten them\n    deps.limitReads?.(undefined);\n", "must not shorten them\n"],
  ["R-16 raw pre-hand-over errors pass", DX, "    if (e instanceof DemoError) throw e;\n    throw new DemoError(\n      \"not-sent\",\n      msg`${what} failed", "    throw e;\n    throw new DemoError(\n      \"not-sent\",\n      msg`${what} failed"],
  ["R-17 signer error text repeated", DX, "  } catch {\n    throw new DemoError(\n      \"not-sent\",\n      msg`${step}: the signer failed; nothing was sent for this step`,", "  } catch (e) {\n    throw new DemoError(\n      \"not-sent\",\n      new SafeText(`${step}: the signer failed ${String(e)}`),"],
  ["R-18 a step-0 stop not journalled", DX, "    journal.write({ step: t.step, event: \"stopped\", state: \"not-sent\", error: why.text });\n", ""],
  ["R-19 broadcast retried once", DX, "    reported = await broadcaster.sendRaw(raw);", "    reported = await broadcaster.sendRaw(raw).catch(() => broadcaster.sendRaw(raw));"],
  ["R-20 broadcast cause not journalled", DX, "      hash,\n      method: \"eth_sendRawTransaction\",\n", "      hash,\n"],
  ["R-21 LV-08 read loss after hand-over unclassified", DS, "  const pending = await afterHandOver(() => deps.evm.pendingNonce(plan.deployer));", "  const pending = await deps.evm.pendingNonce(plan.deployer);"],
  ["R-23 scenario pre-send read unclassified", DS, "  const { before, sim } = await openingCheck(\n    deps,", "  const { before, sim } = await (async (_d, _p, _w, f) => f())(\n    deps,"],
  ["R-22 command line without retries", DC, "      { rpc: need(values, \"rpc\"), rest: need(values, \"rest\"), log: logRead },\n", "      { rpc: need(values, \"rpc\"), rest: need(values, \"rest\"), log: logRead, delaysMs: [] },\n"],
  ["F1-1 arming age starts after the arming checks", DX, "    armCheckedFrom,\n  );", "    deps.clock(),\n  );"],
  ["F1-2 arming reads retried past expiry", DX, "    deps.limitReads?.(BigInt(plan.notAfter));\n    try {\n      return await beforeHandOver(what, run);", "    try {\n      return await beforeHandOver(what, run);"],
  ["F1-3 arming read limit never lifted", DX, "      return await beforeHandOver(what, run);\n    } finally {\n      deps.limitReads?.(undefined);\n", "      return await beforeHandOver(what, run);\n    } finally {\n"],
  ["F2-1 no check before the hand-over", DX, "  assertFreshForHandOver(deps, plan, checkedAt, journal, t.step, hash);\n", ""],
  ["F2-2 LV-08 no check before the hand-over", DS, "  assertFreshForHandOver(deps, plan, checkedAt, journal, \"lv08\", hash);\n", ""],
  ["F2-3 refused hand-over not journalled", DX, "journal.write({ step, event: \"not-handed-over\", hash });", "void 0;"],
  ["F3-1 library messages kept", DSAFE, "  return describeCause(e);\n}\n", "  return new SafeText(String((e as { message?: unknown })?.message ?? e));\n}\n"],
  ["F3-2 journal not scrubbed", DX, "JSON.stringify(entry, scrubbed)", "JSON.stringify(entry)"],
  ["F3-4 unknown error names kept", DSAFE, "NAMES.has(l.name) ? l.name : \"Error\"", "l.name !== \"\" ? l.name : \"Error\""],
  ["F3-6 network id repeated", DP, "    fail(msg`the REST node is not on qorechain-diana (its answer is not shown)`);", "    fail(new SafeText(`the REST node is on ${cosmosId}`));"],
  ["F3-7 window recipients repeated", DP, "${m[1]!.split(\", \")}`;", "${new SafeText(m[1]!)}`;"],
  ["F3-8 LV-08 stores the endpoint text", DS, "endpointMessage = `recognised refusal", "endpointMessage = (e as Error).message + `recognised refusal"],
  ["F3-9 CLI file errors unlabelled", DC, "throw new DemoError(\"not-sent\", msg`--${name}: not a readable JSON file (${describeCause(e)})`);", "throw e;"],
  ["F3-10 CLI prints raw errors", DC, "main().catch((e: unknown) => {\n  console.error(`error: ${safeError(e)}`);", "main().catch((e: unknown) => {\n  console.error(`error: ${(e as Error).message}`);"],
  ["F3-11 check report holds raw errors", DC, "const message = safeError(e);", "const message = (e as Error).message;"],
  ["F4-1 budget not rechecked on waking", DR, "            else if (nowMs() - started > budget) reason = \"time-budget\";\n", ""],
  ["F4-2 budget boundary excluded on waking", DR, "else if (nowMs() - started > budget)", "else if (nowMs() - started >= budget)"],
  ["M1-1 scenario opening age ignored", DS, "  const checkedAt = k === 0 ? opening.at : prechecked;", "  const checkedAt = prechecked;"],
  ["M1-2 opening reads not limited by expiry", DX, "  deps.limitReads?.(BigInt(plan.notAfter));\n  try {\n    return await beforeHandOver(what, run);", "  try {\n    return await beforeHandOver(what, run);"],
  ["M1-3 scenario state not revalidated", DS, "  assertScenarioState(spec.id, k, record, opening.state, before);\n", ""],
  ["M1-4 balance bound ignores the opening", DS, "const allowed = BigInt(opening.vaultBalanceWei) + (k === 0 ? 0n : DEPOSIT_WEI);", "const allowed = BigInt(opening.vaultBalanceWei) + DEPOSIT_WEI;"],
  ["M1-5 LV-08 age starts after provenance", DS, "  const checkedAt = deps.clock();\n  await openingCheck(deps, plan, msg`the provenance check`, () =>\n    checkProvenance(deps, b, record, plan),\n  );\n  await prechecks(deps, b, plan, plan.txs);", "  await openingCheck(deps, plan, msg`the provenance check`, () =>\n    checkProvenance(deps, b, record, plan),\n  );\n  const checkedAt = await prechecks(deps, b, plan, plan.txs);"],
  ["M1-6 LV-08 marker not re-read", DS, "  if (before.vaultOwner !== getAddress(DEMO_MARKER_OWNER)) {\n    throw new DemoError(\n      \"not-sent\",\n      msg`LV-08: the marker", "  if (false) {\n    throw new DemoError(\n      \"not-sent\",\n      msg`LV-08: the marker"],
  // review round 4 (2026-11-29): hex redaction (H-) and hash-bound arming snapshot reads (B-)
  ["H-1 hex shown verbatim", DSAFE, "    if (HEX.test(v)) return hexDigest(v);", "    if (HEX.test(v)) return v;"],
  ["H-2 digest shows the bytes", DSAFE, "keccak256 ${keccak256(v as Hex).slice(0, 18)}…]", "keccak256 ${v.slice(0, 18)}…]"],
  ["H-3 simulation data marked as the tool's own", DS, "with data ${sim.data ?? msg`(none)`}", "with data ${ours(sim.data ?? \"0x\")}"],
  ["H-4 unexpected revert data recorded verbatim", DS, "          : { revertDataDigest: hexDigest(revertData) }),", "          : { revertData }),"],
  ["H-5 ours admits any text", DSAFE, "  return new SafeText(HEX.test(v) && v.length <= MAX_HEX ? v : REDACTED);", "  return new SafeText(v);"],
  ["B-1 arming reads by number again", DX, "  const { reader: bound, support } = hashBound(deps, head);", "  const { support } = hashBound(deps, head);\n  const bound = deps.reader;"],
  ["B-2 hash support not required", DX, "    if (!refused) {", "    if (false) {"],
  ["B-3 hash support not awaited", DX, "  await Promise.all([\n    support,", "  await Promise.all([\n    undefined,"],
  ["B-4 no hash reads: fall back to reads by number", DX, "  if (deps.atHash === undefined) {\n    throw new DemoError(", "  if (deps.atHash === undefined) {\n    deps = { ...deps, atHash: (x) => ({ call: (f, t, d) => deps.reader.call(f, t, d, x.number), storageAt: (a, s) => deps.reader.storageAt(a, s, x.number), code: (a) => deps.reader.code(a, x.number), balance: (a) => deps.reader.balance(a, x.number), unknownHashRefused: async () => true }) };\n  }\n  if (false) {\n    throw new DemoError("],
  ["B-5 reads at another block admitted", DX, "    if (block !== head.number) {", "    if (false) {"],
  ["B-6 canonical block not requested", DB, "    const block = { blockHash: at.hash, requireCanonical: true };", "    const block = { blockHash: at.hash };"],
  ["B-7 hash reads sent by number", DB, "    const block = { blockHash: at.hash, requireCanonical: true };", "    const block = `0x${at.number.toString(16)}`;"],
  ["B-8 any eth_call error counted as a revert", DB, "        if (!isRevert(error)) refused(\"eth_call\");\n", ""],
  ["B-9 revert recognised anywhere in the text", DB, "/^execution reverted\\b/", "/execution reverted/"],
  ["B-10 an answered unknown hash counts as refused", DB, "        return error !== undefined && result === undefined;", "        return error !== undefined || result !== undefined;"],
  ["B-11 hash reads not retried", DR, "    ...(deps.atHash\n", "    ...(false && deps.atHash\n"],
  ["B-12 command line without hash reads", DC, "        atHash: rpcHashReads(need(values, \"rpc\")),\n", ""],
  ["M2-1 any string admitted", DSAFE, "    if (DECIMAL.test(v) || IDENTIFIERS.has(v)) return v;", "    return v;"],
  ["M2-2 list items not filtered", DSAFE, "  if (Array.isArray(v)) return v.map(value).join(\", \");", "  if (Array.isArray(v)) return v.join(\", \");"],
  ["M2-3 hex check too wide", DSAFE, "const HEX = /^0x[0-9a-fA-F]*$/;", "const HEX = /^0x/;"],
  ["M2-4 key-file messages verbatim", DSAFE, "KEY_FILE_MESSAGES.has(e.message) ? e.message :", "true ? e.message :"],
  ["M2-5 K2 messages verbatim", DSAFE, "    if (K2_MESSAGES.has(e.message)) return new SafeText(e.message);", "    return new SafeText(e.message);"],
  ["M2-6 arming detail kept", DSAFE, "  if (e instanceof ArmingError) return armingText(e);", "  if (e instanceof ArmingError) return new SafeText(e.message);"],
  ["M2-7 any endpoint host named", DSAFE, "    if (KNOWN_HOSTS.has(u.hostname) &&", "    if (true &&"],
  ["M2-8 result path repeated", DX, "the result could not be written to the --out file (", "the result could not be written to ${new SafeText(path)} ("],
  ["P-1 arming reads not prefetched", DX, "    shared\n      ? settleAll(armingReads(", "    false\n      ? settleAll(armingReads("],
  ["P-2 canonicality not re-checked", DX, "  if (!same((await deps.reader.block(head.number)).hash, head.hash)) {", "  if (false) {"],
  ["P-3 memo ignores the arguments", DPIN, "  const key = `${name}:${JSON.stringify(args,", "  const key = `${name}:${JSON.stringify([],"],
  ["P-4 head read shared", DPIN, "n === undefined ? r.block() : once(", "n === undefined ? once(\"head\", () => r.block())() : once("],
  ["P-5 concurrency unbounded", DPIN, "Array.from({ length: Math.min(limit, tasks.length) }, worker)", "Array.from({ length: tasks.length }, worker)"],
  ["P-6 a failed read stops the batch", DPIN, "      await task().catch(() => undefined);", "      await task();"],
  ["P-7 provenance reads repeated", DX, "  const r = pinnedReads(deps.reader).reader;", "  const r = deps.reader;"],
);

const SETS = {
  signing: [SIGNING, ["test/approve.test.ts", "test/keyfile.test.ts", "test/fixtures.test.ts"]],
  window: [WINDOW, ["test/window.test.ts", "test/reads.test.ts"]],
  arming: [ARMING, ["test/arming.test.ts", "test/e2e/arming.e2e.ts"]],
  demo: [DEMO, ["test/retry.test.ts", "test/bound.test.ts", "test/e2e/demo.e2e.ts"]],
  k2: [K2, ["test/k2.test.ts", "test/k2-review.test.ts", "test/e2e/k2.e2e.ts"]],
};
// `node tools-mutants.mjs check`: every definition must still match its source exactly once (run before a campaign).
if (process.argv[2] === "check") {
  let bad = 0;
  for (const [set, [list]] of Object.entries(SETS)) {
    for (const [name, file, from] of list) {
      const src = fs.readFileSync(file, "utf8");
      // counted exactly as applyOnce counts (a RegExp pattern is matched globally)
      const n = typeof from === "string" ? src.split(from).length - 1 : (src.match(new RegExp(from, "g")) ?? []).length;
      if (n !== 1) {
        bad++;
        console.log(`${set} | ${name} | pattern matched ${n} times in ${file}`);
      }
    }
    console.log(`${set}: ${list.length} definitions checked`);
  }
  process.exit(bad === 0 ? 0 : 1);
}
const chosen = SETS[process.argv[2]];
if (!chosen) throw new Error("usage: node tools-mutants.mjs signing|window|arming|k2 [name-filter-regex]");
const [mutants, tests] = chosen;
const limit = timeoutMs(600_000);
const only = process.argv[3] ? new RegExp(process.argv[3]) : undefined;
const selected = mutants.filter(([name]) => !only || only.test(name));
const testArgs = ["--no-install", "tsx", "--test", "--test-reporter=tap", "--test-timeout=300000", ...tests];

// baseline: the unmutated suite must pass, or no verdict means anything
const base = nodeVerdict(runChild("npx", testArgs, limit));
if (base.verdict !== "SURVIVED") {
  console.log(`BASELINE | ${base.verdict} ${base.detail}\nINCOMPLETE: the baseline did not pass; no mutant was run`);
  process.exit(1);
}
console.log(`BASELINE | ${base.detail} passed`);

const tally = new Tally();
withSources([...new Set(selected.map(([, f]) => f))], (original, restore) => {
  for (const [name, file, from, to] of selected) {
    restore();
    const m = applyOnce(original(file), from, to);
    if (m.error) {
      tally.record(name, { verdict: "INVALID", detail: m.error });
      continue;
    }
    fs.writeFileSync(file, m.out);
    const r = runChild("npx", testArgs, limit);
    restore();
    tally.record(name, nodeVerdict(r, base.summary), r.seconds);
  }
});
tally.finish();
