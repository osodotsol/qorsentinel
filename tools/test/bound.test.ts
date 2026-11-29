// Hash-bound snapshot reads (EIP-1898) of the demonstration sender. T1: a local stand-in node only.
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import { after, before, describe, test } from "node:test";
import type { Hex } from "viem";
import { HashReadError, rpcHashReads, UNKNOWN_BLOCK_HASH } from "../src/demo/bound.js";

type Req = { method: string; params: unknown[] };
let answer: (r: Req) => { result?: unknown; error?: unknown } = () => ({ result: "0x" });
const seen: Req[] = [];
let server: Server;
let url = "";

before(async () => {
  server = createServer((req, res) => {
    let body = "";
    req.on("data", (c: Buffer) => (body += c.toString()));
    req.on("end", () => {
      const r = JSON.parse(body) as Req & { id: number };
      seen.push({ method: r.method, params: r.params });
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ jsonrpc: "2.0", id: r.id, ...answer(r) }));
    });
  });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  const a = server.address();
  url = `http://127.0.0.1:${typeof a === "object" && a ? a.port : 0}`;
});
after(() => server.close());

const A: Hex = `0x${"a1".repeat(32)}`;
const at = { number: 100n, hash: A };
const ADDR = "0x00000000000000000000000000000000000000aa" as const;

describe("hash-bound snapshot reads", () => {
  test("every state read names the snapshot's hash and asks for the canonical block", async () => {
    seen.length = 0;
    answer = (r) => ({ result: r.method === "eth_getBalance" ? "0x2a" : "0x60" });
    const h = rpcHashReads(url)(at);
    assert.equal(await h.code(ADDR), "0x60");
    assert.equal(await h.storageAt(ADDR, "0x01"), "0x60");
    assert.equal(await h.balance(ADDR), 42n);
    assert.deepEqual(await h.call(ADDR, ADDR, "0x1234"), { reverted: false, data: "0x60" });
    assert.deepEqual(
      seen.map((s) => s.method),
      ["eth_getCode", "eth_getStorageAt", "eth_getBalance", "eth_call"],
    );
    for (const s of seen) {
      // the block is the last parameter, always the hash object, never a number or a tag
      assert.deepEqual(s.params.at(-1), { blockHash: A, requireCanonical: true }, s.method);
    }
    assert.deepEqual(seen[1]!.params, [ADDR, "0x01", { blockHash: A, requireCanonical: true }]);
  });

  test("an unknown or non-canonical block is a failed read, never a revert or an empty answer", async () => {
    answer = () => ({ error: { code: -32000, message: "header not found for hash 0x11" } });
    const h = rpcHashReads(url)(at);
    for (const read of [
      () => h.code(ADDR),
      () => h.storageAt(ADDR, "0x00"),
      () => h.balance(ADDR),
      () => h.call(ADDR, ADDR, "0x"),
    ]) {
      await assert.rejects(read(), (e) => {
        assert.ok(e instanceof HashReadError);
        assert.doesNotMatch(e.message, /header not found|0x11/); // the node's words are not repeated
        return true;
      });
    }
  });

  test("a revert is an answer, with its data, and nothing else is", async () => {
    const h = rpcHashReads(url)(at);
    answer = () => ({ error: { code: 3, message: "execution reverted", data: "0xdeadbeef" } });
    assert.deepEqual(await h.call(ADDR, ADDR, "0x"), { reverted: true, data: "0xdeadbeef" });
    answer = () => ({ error: { code: -32000, message: "execution reverted" } }); // diana's form
    assert.deepEqual(await h.call(ADDR, ADDR, "0x"), { reverted: true, data: undefined });
    answer = () => ({ error: { code: -32000, message: "invalid block: execution reverted" } });
    await assert.rejects(h.call(ADDR, ADDR, "0x"), HashReadError);
    answer = () => ({ error: { code: -32602, message: "invalid argument 1" } });
    await assert.rejects(h.call(ADDR, ADDR, "0x"), HashReadError);
  });

  test("malformed answers fail", async () => {
    const h = rpcHashReads(url)(at);
    for (const result of [null, 5, "60", "0xzz", undefined]) {
      answer = () => (result === undefined ? {} : { result });
      await assert.rejects(h.code(ADDR), HashReadError, String(result));
      await assert.rejects(h.call(ADDR, ADDR, "0x"), HashReadError, String(result));
    }
    answer = () => ({ result: "0x" });
    await assert.rejects(h.balance(ADDR), HashReadError);
  });

  test("support: a node must refuse a read at a hash no chain has", async () => {
    seen.length = 0;
    const h = rpcHashReads(url)(at);
    answer = () => ({ error: { code: -32000, message: "header not found" } });
    assert.equal(await h.unknownHashRefused(), true);
    assert.deepEqual(seen[0]!.params[1], {
      blockHash: UNKNOWN_BLOCK_HASH,
      requireCanonical: true,
    });
    assert.notEqual(UNKNOWN_BLOCK_HASH.toLowerCase(), A);
    // a node that ignores the hash answers from its head: unsupported
    answer = () => ({ result: "0x0" });
    assert.equal(await h.unknownHashRefused(), false);
    answer = () => ({ result: "0x0", error: { code: 1, message: "x" } });
    assert.equal(await h.unknownHashRefused(), false);
  });

  test("a gateway failure propagates for the retry layer; a malformed hash or a remote http URL is refused", async () => {
    const down = createServer((_q, res) => {
      res.statusCode = 503;
      res.end();
    });
    await new Promise<void>((ok) => down.listen(0, "127.0.0.1", ok));
    const a = down.address();
    const port = typeof a === "object" && a ? a.port : 0;
    try {
      await assert.rejects(rpcHashReads(`http://127.0.0.1:${port}`)(at).code(ADDR), /HTTP 503/);
      await assert.rejects(
        rpcHashReads(`http://127.0.0.1:${port}`)(at).unknownHashRefused(),
        /HTTP 503/,
      );
    } finally {
      down.close();
    }
    assert.throws(() => rpcHashReads(url)({ number: 1n, hash: "0x1234" }), HashReadError);
    assert.throws(() => rpcHashReads("http://evm-testnet.qore.host"), /https/);
  });
});
