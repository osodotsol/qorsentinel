// Mutation definitions for the command-line tools. Run by run.sh inside a throwaway copy of tools/ (cwd).
//   node tools-mutants.mjs signing|window [name-filter-regex]
// A mutant is KILLED only when at least one named test fails with it applied. A run that exceeds the time
// limit is TIMEOUT and a run that fails without a named failing test (for example a load error) is BROKEN;
// neither counts as a kill. Each pattern must match exactly once.
import fs from "node:fs";
import cp from "node:child_process";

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
  ["J-20 unknown outcome treated as a plain error", LC, "throw new UnknownOutcomeError(", "throw new WindowError("],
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
  ["F01-e second hand-over allowed", LC, 'if (hash !== undefined) throw new Error("refusing to hand over a second transaction");', ""],
  ["F01-f unknown outcome reported as not sent", LC, "    if (hash === undefined) {\n      throw new BroadcastError(\"not-sent\"", "    if (hash === undefined || text.length > 0) {\n      throw new BroadcastError(\"not-sent\""],
  ["F01-g endpoint hash mismatch ignored", LC, "if (result.transactionHash.toUpperCase() !== hash) {", 'if (result.transactionHash === "") {'],
  ["F01-h command line omits the report", WC, "  if (e instanceof BroadcastError) {", "  if (e instanceof BroadcastError && e.state === undefined) {"],
  ["F01-i command line omits exit code 3", WC, 'if (e.state === "outcome-unknown" || e.state === "applied-unconfirmed") process.exitCode = 3;', ""],
  ["F01-j hash not announced before the node is asked", LC, "        wire.onSubmit?.(hash);\n", ""],
  ["F01-k hash computed wrongly", LC, 'createHash("sha256")', 'createHash("sha3-256")'],
];

const SETS = {
  signing: [SIGNING, ["test/approve.test.ts", "test/keyfile.test.ts"]],
  window: [WINDOW, ["test/window.test.ts"]],
};
const chosen = SETS[process.argv[2]];
if (!chosen) throw new Error("usage: node tools-mutants.mjs signing|window");
const [mutants, tests] = chosen;
const LIMIT_MS = 600_000;
const count = { KILLED: 0, SURVIVED: 0, TIMEOUT: 0, BROKEN: 0, INVALID: 0 };
const only = process.argv[3] ? new RegExp(process.argv[3]) : undefined;
const selected = mutants.filter(([name]) => !only || only.test(name));
for (const [name, file, from, to] of selected) {
  const src = fs.readFileSync(file, "utf8");
  const matches = typeof from === "string" ? src.split(from).length - 1 : (src.match(new RegExp(from, "g")) ?? []).length;
  if (matches !== 1) {
    count.INVALID++;
    console.log(`${name} | INVALID (matched ${matches})`);
    continue;
  }
  fs.writeFileSync(file, typeof from === "string" ? src.replace(from, () => to) : src.replace(from, to));
  const started = Date.now();
  const r = cp.spawnSync("npx", ["--no-install", "tsx", "--test", "--test-reporter=tap", "--test-timeout=300000", ...tests], {
    encoding: "utf8",
    timeout: LIMIT_MS,
    maxBuffer: 1 << 28,
  });
  fs.writeFileSync(file, src);
  const seconds = Math.round((Date.now() - started) / 1000);
  const out = `${r.stdout ?? ""}${r.stderr ?? ""}`;
  // Leaf failures only: suites that fail because a child failed are reported with "subtestsFailed".
  const failed = [...out.matchAll(/^ *not ok \d+ - (.*)\n *---\n([\s\S]*?)\n *\.\.\.$/gm)]
    .filter(([, title, body]) => !body.includes("subtestsFailed") && !/\.test\.ts$/.test(title))
    .map(([, title, body]) => ({ title, timedOut: /testTimeoutFailure|cancelledByParent/.test(body) }));
  const asserted = failed.filter((f) => !f.timedOut);
  let verdict;
  if (r.error || r.status === null) verdict = "TIMEOUT";
  else if (r.status === 0) verdict = "SURVIVED";
  else if (asserted.length > 0) verdict = "KILLED";
  else if (failed.length > 0) verdict = "TIMEOUT";
  else verdict = "BROKEN";
  count[verdict]++;
  const by = asserted.length > 0 ? ` by ${asserted.length} test(s), first: ${asserted[0].title}` : "";
  const hung = failed.length - asserted.length;
  console.log(`${name} | ${verdict}${by}${hung > 0 ? ` (${hung} timed out)` : ""} [${seconds}s]`);
}
console.log(
  `TOTAL ${selected.length}: killed ${count.KILLED}, survived ${count.SURVIVED}, timeout ${count.TIMEOUT}, ` +
    `broken ${count.BROKEN}, invalid ${count.INVALID}`,
);
