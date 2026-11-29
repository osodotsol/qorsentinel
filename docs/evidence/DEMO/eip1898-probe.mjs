// Read-only EIP-1898 probe of diana (review round 4). No keys, no signing, no sending. Prints public chain data only.
// Run: node --dns-result-order=ipv4first --no-network-family-autoselection docs/evidence/DEMO/eip1898-probe.mjs
const URL_ = "https://evm-testnet.qore.host";
let id = 0;
async function rpc(method, params) {
  const res = await fetch(URL_, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }),
    redirect: "error",
  });
  const body = await res.json().catch(() => ({ parseError: true }));
  return { http: res.status, ...body };
}
const short = (r) =>
  r.error
    ? { error: { code: r.error.code, message: String(r.error.message).slice(0, 160) } }
    : { result: typeof r.result === "string" ? r.result.slice(0, 80) : r.result === null ? null : typeof r.result };
const out = { utc: new Date().toISOString(), endpoint: URL_ };
out.clientVersion = short(await rpc("web3_clientVersion", []));
out.chainId = short(await rpc("eth_chainId", []));
const headN = BigInt((await rpc("eth_blockNumber", [])).result);
const H = headN - 5n;
const old = H - 300n;
const tag = (n) => "0x" + n.toString(16);
const blk = (await rpc("eth_getBlockByNumber", [tag(H), true])).result;
const oldBlk = (await rpc("eth_getBlockByNumber", [tag(old), false])).result;
out.H = { number: H.toString(), hash: blk.hash, txs: blk.transactions.length };
out.old = { number: old.toString(), hash: oldBlk.hash };
out.getBlockByHash = { matches: (await rpc("eth_getBlockByHash", [blk.hash, false])).result?.number === tag(H) };
// an account that sends often: the sender of a recent transaction, else the probe contract's deployer from 0C evidence
let sender = blk.transactions[0]?.from;
for (let k = 1n; !sender && k < 60n; k++) {
  const b = (await rpc("eth_getBlockByNumber", [tag(H - k), true])).result;
  sender = b.transactions[0]?.from;
}
out.sender = sender ?? null;
const probe = "0x55368af1c12589083a036d8f9b85d7b89da369bf";
const BOGUS = "0x" + "11".repeat(32);
const forms = (hash) => ({
  number: tag(H),
  hashCanonical: { blockHash: hash, requireCanonical: true },
  hashNoFlag: { blockHash: hash },
  hashNonCanonicalOk: { blockHash: hash, requireCanonical: false },
  numberObject: { blockNumber: tag(H) },
});
const methods = {
  eth_getBalance: (b) => [sender ?? probe, b],
  eth_getTransactionCount: (b) => [sender ?? probe, b],
  eth_getCode: (b) => [probe, b],
  eth_getStorageAt: (b) => [probe, "0x0", b],
  eth_call: (b) => [{ from: probe, to: probe, data: "0x" }, b],
};
out.atH = {};
for (const [m, p] of Object.entries(methods)) {
  out.atH[m] = {};
  for (const [f, b] of Object.entries(forms(blk.hash))) out.atH[m][f] = short(await rpc(m, p(b)));
  out.atH[m].oldByHash = short(await rpc(m, p({ blockHash: oldBlk.hash, requireCanonical: true })));
  out.atH[m].oldByNumber = short(await rpc(m, p(tag(old))));
  out.atH[m].bogusHashCanonical = short(await rpc(m, p({ blockHash: BOGUS, requireCanonical: true })));
  out.atH[m].bogusHashNoFlag = short(await rpc(m, p({ blockHash: BOGUS })));
}
console.log(JSON.stringify(out, null, 1));
