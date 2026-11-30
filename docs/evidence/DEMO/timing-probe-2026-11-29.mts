// READ-ONLY timing probe of the committed sender modules (clone at the verified revision). No key, nothing signed or sent.
// Deploy: makePlan + the pre-send check set + reads after a creation (as the 2026-11-28 rounds).
// Arming: a proxy of checkDemoStack's network reads (no demonstration stack exists on diana): head; the unknown-hash
// probe in parallel with 23 hash-bound prefetch reads (READ_CONCURRENCY); 10 provenance reads (tx + receipt of five
// creations); the closing canonicality read. Same retry-wrapped readers as the CLI.
const T = "/home/user/qorsentinel-run/tools/src";
const { rpcEvidenceReader } = await import(`${T}/k2/reader.ts`);
const { restReader, evmReader, boundGlobalFetch, readTimeoutMs } = await import(`${T}/window/native.ts`);
const { rpcHashReads } = await import(`${T}/demo/bound.ts`);
const { withReadRetries } = await import(`${T}/demo/retry.ts`);
const { pinnedReads, settleAll, READ_CONCURRENCY } = await import(`${T}/demo/pinned.ts`);
const { hashBound } = await import(`${T}/demo/execute.ts`);
const P = await import(`${T}/demo/plan.ts`);
const { loadDemoBuild } = await import(`${T}/demo/build.ts`);
const { loadBuild, loadPins } = await import(`${T}/k2/artifacts.ts`);
const { PQC_KEY_STATUS_ADDRESS } = await import(`${T}/chain.ts`);
const { readFileSync } = await import("node:fs");
const { createRequire } = await import("node:module");
const { encodeFunctionData, parseAbi, pad, toHex } = await import(
  createRequire("/home/user/qorsentinel-run/tools/package.json").resolve("viem")
);

boundGlobalFetch(readTimeoutMs());
const E = "https://evm-testnet.qore.host", A = "https://api-testnet.qore.host", REPO = "/home/user/qorsentinel-run";
const retryLog: string[] = [];
const deps: any = withReadRetries(
  {
    reader: rpcEvidenceReader(E),
    atHash: rpcHashReads(E),
    evm: evmReader(E),
    native: restReader(A, readTimeoutMs()),
    clock: () => BigInt(Math.floor(Date.now() / 1000)),
  } as any,
  { rpc: E, rest: A, log: (e: any) => retryLog.push(`${e.event} ${e.method} attempt ${e.attempt} ${e.reason ?? ""}`) },
);
const b = loadDemoBuild(REPO, loadBuild(REPO), loadPins(REPO));
const fp = JSON.parse(readFileSync("/home/user/qorsentinel-demo/run1/guardian-fingerprint.json", "utf8"));
const D = "0x6807A9109DD5092926a6F67b7B7d08b9F1c95Df8";
const inputs = { deployer: D, guardian: fp.guardianEvm, guardianKeyHash: fp.publicKeyKeccak256, maxFeePerGas: 150000000000n, maxPriorityFeePerGas: 13000000000n };
const CREATE = "0xc979b61e3d00fa844a23bc6d8d1d376c9348f36af38ac623ac0be93db6ea39aa";

// setup (not timed): a real contract and five distinct mined EVM transactions for the provenance reads
const created = (await deps.reader.receipt(CREATE)).contractAddress as `0x${string}`;
const txs: string[] = [];
{
  let n = (await deps.reader.block()).number;
  const raw = async (m: string, p: unknown[]) => (await (await fetch(E, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: m, params: p }) })).json()).result;
  for (let i = 0; i < 400 && txs.length < 5; i++, n--) {
    const blk = await raw("eth_getBlockByNumber", [toHex(n), false]);
    for (const h of blk?.transactions ?? []) if (txs.length < 5) txs.push(h);
  }
  while (txs.length < 5) txs.push(CREATE);
}
const KS = parseAbi(["function pqcKeyStatus(address) view returns (bool, uint8, bool, bytes)"]);
const ks = (i: number) => encodeFunctionData({ abi: KS, functionName: "pqcKeyStatus", args: [i === 0 ? fp.guardianEvm : pad(toHex(i + 1), { size: 20 })] });

let failures = 0;
const q = async (name: string, f: () => Promise<unknown>, expected?: string) => {
  const t = Date.now();
  try { const v = await f(); return { v: v as any, ms: Date.now() - t }; }
  catch (e) {
    const m = (e as Error).message.slice(0, 160);
    if (expected && m.includes(expected)) return { v: undefined, ms: Date.now() - t };
    failures++; console.log(`  FAIL ${name} after ${Date.now() - t}ms: ${m}`);
    return { v: undefined, ms: Date.now() - t };
  }
};
const sec = (ms: number) => (ms / 1000).toFixed(1);

async function armingProxy(): Promise<number> {
  const t0 = Date.now();
  const head = await deps.reader.block();
  const { reader: bound, support } = hashBound(deps, head);
  const shared = pinnedReads(bound);
  const r = shared.reader, n = head.number;
  const reads = [
    () => r.chainId(),
    ...Array.from({ length: 12 }, (_, i) => () => r.call(created, PQC_KEY_STATUS_ADDRESS, ks(i), n)),
    ...[created, PQC_KEY_STATUS_ADDRESS, D, fp.guardianEvm].map((a) => () => r.code(a, n)),
    ...[0, 1, 2, 3].map((s) => () => r.storageAt(created, pad(toHex(s), { size: 32 }), n)),
    () => r.balance(created, n),
    () => r.balance(D, n),
  ]; // 1 + 12 + 4 + 4 + 2 = 23, as armingReads
  await Promise.all([support, settleAll(reads)]);
  for (const f of reads) await f(); // checks consume memoised answers
  const prov = pinnedReads(r).reader;
  await settleAll(txs.flatMap((h) => [() => prov.tx(h), () => prov.receipt(h)]));
  const again = await deps.reader.block(n);
  if (again.hash.toLowerCase() !== head.hash.toLowerCase()) throw new Error("snapshot no longer canonical");
  return Date.now() - t0;
}

console.log(`setup: contract ${created}, ${new Set(txs).size} distinct provenance txs, concurrency ${READ_CONCURRENCY}`);
for (let i = 1; i <= 5; i++) {
  const before = failures;
  console.log(`== round ${i} ${new Date().toISOString()}`);
  const plan = await q("makePlan", () => P.makePlan(deps, b, inputs, "deploy"));
  const p: any = plan.v;
  let set = 0;
  if (p) {
    for (const [n, f, x] of [
      ["checkBinding", () => P.checkBinding(deps, b, p), undefined],
      ["checkSequence", () => P.checkSequence(deps, p.deployer, BigInt(p.nonceStart)), undefined],
      ["checkWindow", () => P.checkWindow(deps, p.deployer, p.txs, inputs.maxFeePerGas, []), "window is none"],
      ["checkFunds", () => P.checkFunds(deps, inputs, p.txs), undefined],
    ] as const) set += (await q(n, f, x)).ms;
  }
  let after = 0;
  const rc = await q("receipt", () => deps.reader.receipt(CREATE)); after += rc.ms;
  if (rc.v) {
    after += (await q("block", () => deps.reader.block(rc.v.blockNumber))).ms;
    after += (await q("tx", () => deps.reader.tx(CREATE))).ms;
    after += (await q("code", () => deps.reader.code(rc.v.contractAddress, rc.v.blockNumber))).ms;
  }
  const arm = await q("armingProxy", armingProxy);
  console.log(`  RESULT plan=${p ? sec(plan.ms) : "FAILED"}s checks=${p ? sec(set) : "-"}s postReads=${sec(after)}s arming=${arm.v !== undefined ? sec(arm.v) : "FAILED"}s newFailures=${failures - before}`);
}
console.log(`TOTAL failures=${failures} retries/failed-read log entries=${retryLog.length}`);
for (const l of retryLog) console.log(`  ${l}`);
