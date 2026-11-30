// READ-ONLY: the sender's own provenance and arming checks (checkDemoStack, hash-bound, parallel) against the real stack.
const T = "/home/user/qorsentinel-run/tools/src";
const { rpcEvidenceReader } = await import(`${T}/k2/reader.ts`);
const { restReader, evmReader, boundGlobalFetch, readTimeoutMs } = await import(`${T}/window/native.ts`);
const { rpcHashReads } = await import(`${T}/demo/bound.ts`);
const { withReadRetries } = await import(`${T}/demo/retry.ts`);
const X = await import(`${T}/demo/execute.ts`);
const { loadDemoBuild } = await import(`${T}/demo/build.ts`);
const { loadBuild, loadPins } = await import(`${T}/k2/artifacts.ts`);
const { parseDemoRecord } = await import(`${T}/demo/plan.ts`);
const { readFileSync, readdirSync } = await import("node:fs");
boundGlobalFetch(readTimeoutMs());
const E = "https://evm-testnet.qore.host", A = "https://api-testnet.qore.host", REPO = "/home/user/qorsentinel-run";
const log: string[] = [];
const deps: any = withReadRetries(
  { reader: rpcEvidenceReader(E), atHash: rpcHashReads(E), evm: evmReader(E), native: restReader(A, readTimeoutMs()), clock: () => BigInt(Math.floor(Date.now() / 1000)) } as any,
  { rpc: E, rest: A, log: (e: any) => log.push(`${e.event} ${e.method} attempt ${e.attempt}`) },
);
const b = loadDemoBuild(REPO, loadBuild(REPO), loadPins(REPO));
const base = "/home/user/qorsentinel-demo";
const dir = readdirSync(base).filter((d) => d.startsWith("rehearsal-arm-")).sort().pop()!;
const plan = JSON.parse(readFileSync(`${base}/${dir}/plan-arm.json`, "utf8"));
const record = parseDemoRecord(JSON.parse(readFileSync(`${base}/run2/record.json`, "utf8")));
for (const parallel of [true, false]) {
  const t = Date.now();
  try {
    const { before } = await X.checkDemoStack(deps, b, record, plan, { parallel });
    console.log(`checkDemoStack parallel=${parallel}: PASSED in ${((Date.now() - t) / 1000).toFixed(1)}s; before=${JSON.stringify(before, (_k, v) => (typeof v === "bigint" ? v.toString() : v)).slice(0, 700)}`);
  } catch (e) {
    console.log(`checkDemoStack parallel=${parallel}: FAILED in ${((Date.now() - t) / 1000).toFixed(1)}s: ${(e as Error).message.slice(0, 300)}`);
  }
}
console.log(`retries/failed reads logged: ${log.length}`); for (const l of log) console.log(`  ${l}`);
