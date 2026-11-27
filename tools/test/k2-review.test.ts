// Regression tests for the adversarial K2 review (docs/reviews/2026-11-27-K2-adversarial.md), T1, no chain.
// Each test was written to fail on the reviewed code and pass after the fix.
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import { after, before, describe, test } from "node:test";
import type { Address, Hex } from "viem";
import { assertPinned, type PinnedBuild, pinsOf } from "../src/k2/artifacts.js";
import { K2Error } from "../src/k2/error.js";
import { tierOf } from "../src/k2/evidence.js";
import { deployStack, type Sender } from "../src/k2/orchestrate.js";
import { crossChecked, type EvidenceReader, rpcEvidenceReader } from "../src/k2/reader.js";

const gate =
  (g: string, re?: RegExp) =>
  (e: unknown): boolean => {
    assert.ok(e instanceof K2Error, String(e));
    assert.equal(e.gate, g, e.message);
    if (re) assert.match(e.message, re);
    return true;
  };
const A = (n: number): Address => `0x${n.toString(16).padStart(40, "0")}` as Address;
const H = (n: number): Hex => `0x${n.toString(16).padStart(64, "0")}` as Hex;

/** A fake source at `head`, reachable as `endpoint`. */
const source = (endpoint: string, head: bigint, over: Partial<EvidenceReader> = {}) =>
  ({
    endpoint,
    chainId: async () => 9800n,
    blockNumber: async () => head,
    block: async (n?: bigint) => {
      const number = n ?? head;
      return { number, timestamp: 1000n + number, hash: H(Number(number)) };
    },
    code: async () => "0xab" as Hex,
    ...over,
  }) as unknown as EvidenceReader;

describe("K2-R1 sources must not be one provider under two names", () => {
  test("same registrable domain, trailing dot, other port or other path is refused", () => {
    for (const [a, b] of [
      ["https://evm-testnet.qore.host", "https://evm-ws-testnet.qore.host"],
      ["https://evm-testnet.qore.host", "https://evm-testnet.qore.host./"],
      ["https://rpc.example.org", "https://rpc.example.org:8443"],
      ["https://a.rpc.example.org/x", "https://b.rpc.example.org/y"],
    ]) {
      assert.throws(
        () => crossChecked(rpcEvidenceReader(a!), rpcEvidenceReader(b!)),
        gate("K2-X", /same provider domain/),
        `${a} + ${b}`,
      );
    }
  });
  test("different providers, or a self-run local node, are accepted; a source without an endpoint is not", () => {
    crossChecked(
      rpcEvidenceReader("https://evm-testnet.qore.host"),
      rpcEvidenceReader("https://rpc.example.org"),
    );
    crossChecked(
      rpcEvidenceReader("https://evm-testnet.qore.host"),
      rpcEvidenceReader("http://127.0.0.1:8545"),
    );
    crossChecked(
      rpcEvidenceReader("http://127.0.0.1:8545"),
      rpcEvidenceReader("http://localhost:8545"),
    );
    const anonymous = { ...source("x", 1n) } as Record<string, unknown>;
    delete anonymous["endpoint"];
    assert.throws(
      () => crossChecked(source("https://a.example", 1n), anonymous as unknown as EvidenceReader),
      gate("K2-X", /endpoint/),
    );
  });
});

describe("K2-R2 a lagging source cannot hide recent blocks", () => {
  test("heads further apart than the limit abort; close heads give the lower one", async () => {
    const lagging = crossChecked(source("https://a.example", 100n), source("https://b.test", 50n));
    await assert.rejects(lagging.blockNumber(), gate("K2-F", /apart/));
    await assert.rejects(lagging.block(), gate("K2-F", /apart/));
    const close = crossChecked(source("https://a.example", 100n), source("https://b.test", 97n));
    assert.equal(await close.blockNumber(), 97n);
    assert.equal((await close.block()).number, 97n);
  });
});

describe("K2-R4 the orchestrator checks the chain and the pins before it sends anything", () => {
  const artifact = (n: number) => ({ creation: `0x6${n}00` as Hex, runtime: `0x6${n}01` as Hex });
  const build: PinnedBuild = {
    lock: artifact(1),
    proxy: artifact(2),
    proxyAdmin: artifact(3),
    v1: artifact(4),
    v2: artifact(5),
  };
  const plan = {
    schema: "qorsentinel.k2-plan/v1",
    deployer: A(0xd),
    guardian: A(0x9),
    vaultOwner: A(0xd),
    depositCap: "1",
  };
  test("another chain, or an unpinned build, sends nothing", async () => {
    let sent = 0;
    const sender: Sender = {
      address: A(0xd),
      send: async () => {
        sent++;
        return H(1);
      },
      wait: async () => {},
    };
    const pins = pinsOf(build, "probes");
    const other = source("https://a.example", 5n, { chainId: async () => 1n });
    await assert.rejects(
      deployStack(sender, other, plan, H(7), build, pins),
      gate("K2-3", /chain/),
    );
    const changed = { ...build, lock: { ...build.lock, creation: "0x6100ff" as Hex } };
    await assert.rejects(
      deployStack(sender, source("https://a.example", 5n), plan, H(7), changed, pins),
      gate("K2-1"),
    );
    assert.equal(sent, 0, "no transaction may be sent before the checks");
  });
});

describe("K2-R5 the masks used for runtime comparison are pinned", () => {
  test("changed immutable references abort", () => {
    const build = {
      lock: { creation: "0x6100" as Hex, runtime: "0x6101" as Hex, immutableReferences: {} },
      proxy: {
        creation: "0x6200" as Hex,
        runtime: `0x62${"00".repeat(40)}` as Hex,
        immutableReferences: { "7": [{ start: 1, length: 32 }] },
      },
      proxyAdmin: { creation: "0x6300" as Hex, runtime: "0x6301" as Hex },
      v1: { creation: "0x6400" as Hex, runtime: "0x6401" as Hex },
      v2: { creation: "0x6500" as Hex, runtime: "0x6501" as Hex },
    } satisfies PinnedBuild;
    const pins = pinsOf(build, "p");
    const wider = {
      ...build,
      proxy: { ...build.proxy, immutableReferences: { "7": [{ start: 0, length: 41 }] } },
    };
    assert.throws(() => assertPinned(wider, "p", pins), gate("K2-1", /immutable/));
  });
});

describe("K2-R6 an endpoint cannot redirect to another one", () => {
  let target: Server;
  let redirector: Server;
  let to = "";
  let from = "";
  before(async () => {
    // a valid answer for every method the test uses, so a followed redirect would SUCCEED
    target = createServer((q, s) => {
      let body = "";
      q.on("data", (d) => (body += d));
      q.on("end", () => {
        const { method } = JSON.parse(body) as { method: string };
        const block = { number: "0x10", timestamp: "0x20", hash: H(16) };
        s.setHeader("content-type", "application/json");
        s.end(
          JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            result: method === "eth_getBlockByNumber" ? block : "0x2648",
          }),
        );
      });
    });
    await new Promise<void>((ok) => target.listen(0, "127.0.0.1", ok));
    to = `http://127.0.0.1:${(target.address() as { port: number }).port}`;
    redirector = createServer((_q, s) => {
      s.statusCode = 307;
      s.setHeader("location", to);
      s.end();
    });
    await new Promise<void>((ok) => redirector.listen(0, "127.0.0.1", ok));
    from = `http://127.0.0.1:${(redirector.address() as { port: number }).port}`;
  });
  after(async () => {
    for (const s of [target, redirector]) {
      s.closeAllConnections();
      await new Promise<void>((ok) => s.close(() => ok()));
    }
  });
  test("a redirected request is an error, not an answer", async () => {
    assert.equal(await rpcEvidenceReader(to).chainId(), 9800n, "control");
    assert.equal((await rpcEvidenceReader(to).block()).hash, H(16), "control");
    await assert.rejects(rpcEvidenceReader(from).chainId());
    await assert.rejects(rpcEvidenceReader(from).block());
  });
});

describe("K2-R7 a live run with one local source is not labelled local", () => {
  test("T1 only when every source is local", () => {
    assert.equal(tierOf("https://a.example", "http://127.0.0.1:8545"), "T3");
    assert.equal(tierOf("http://127.0.0.1:8545", "http://localhost:8545"), "T1");
  });
});

describe("K2-R12 transactions are authenticated by their own hash and signature", async () => {
  const { generatePrivateKey, privateKeyToAccount } = await import("viem/accounts");
  const { parseTransaction, keccak256: k } = await import("viem");
  // an ephemeral key, generated here and never stored: it only signs this test's transaction
  const account = privateKeyToAccount(generatePrivateKey());
  const raw = await account.signTransaction({
    type: "eip1559",
    chainId: 9800,
    nonce: 3,
    gas: 750_000n,
    maxFeePerGas: 112_500_000_000n,
    maxPriorityFeePerGas: 1n,
    value: 0n,
    data: "0x6080604052",
  });
  const p = parseTransaction(raw);
  const rpcShape = (): Record<string, unknown> => ({
    hash: k(raw),
    from: account.address.toLowerCase(),
    to: null,
    type: "0x2",
    chainId: "0x2648",
    nonce: "0x3",
    gas: `0x${p.gas!.toString(16)}`,
    maxFeePerGas: `0x${p.maxFeePerGas!.toString(16)}`,
    maxPriorityFeePerGas: "0x1",
    value: "0x0",
    input: "0x6080604052",
    accessList: [],
    r: p.r,
    s: p.s,
    yParity: `0x${p.yParity!.toString(16)}`,
    blockNumber: "0x10",
    blockHash: `0x${"ab".repeat(32)}`,
  });
  test("the genuine fields pass; any altered field, sender or unknown type fails", async () => {
    const { authenticateTransaction } = await import("../src/k2/reader.js");
    assert.equal((await authenticateTransaction(rpcShape())).from, account.address.toLowerCase());
    for (const [field, value] of [
      ["input", "0x6080604053"],
      ["nonce", "0x4"],
      ["value", "0x1"],
      ["to", A(5)],
      ["gas", "0x1"],
      ["from", A(6)],
      ["s", `0x${"11".repeat(32)}`],
      ["type", "0x4"],
    ] as const) {
      await assert.rejects(
        authenticateTransaction({ ...rpcShape(), [field]: value }),
        gate("K2-X"),
        field,
      );
    }
  });
  test("signature values are quantities: stripped leading zeros are accepted", async () => {
    const { authenticateTransaction } = await import("../src/k2/reader.js");
    // sign until r or s begins with a zero nibble (about 1 in 4), as nodes then return it shortened
    for (let nonce = 0; nonce < 200; nonce++) {
      const signed = parseTransaction(
        await account.signTransaction({
          type: "eip1559",
          chainId: 9800,
          nonce,
          gas: 21_000n,
          maxFeePerGas: 1n,
          maxPriorityFeePerGas: 1n,
          to: A(7),
          value: 0n,
        }),
      );
      const leading = [signed.r!, signed.s!].some((x) => x.startsWith("0x0"));
      if (!leading) continue;
      const minimal = (h: Hex): string => `0x${h.slice(2).replace(/^0+(?=.)/, "")}`;
      const raw2 = await account.signTransaction({
        type: "eip1559",
        chainId: 9800,
        nonce,
        gas: 21_000n,
        maxFeePerGas: 1n,
        maxPriorityFeePerGas: 1n,
        to: A(7),
        value: 0n,
      });
      const fields = {
        hash: k(raw2),
        from: account.address.toLowerCase(),
        to: A(7),
        type: "0x2",
        chainId: "0x2648",
        nonce: `0x${nonce.toString(16)}`,
        gas: "0x5208",
        maxFeePerGas: "0x1",
        maxPriorityFeePerGas: "0x1",
        value: "0x0",
        input: "0x",
        accessList: [],
        r: minimal(signed.r!),
        s: minimal(signed.s!),
        yParity: `0x${signed.yParity!.toString(16)}`,
      };
      assert.equal((await authenticateTransaction(fields)).from, account.address.toLowerCase());
      return;
    }
    assert.fail("no signature with a leading zero nibble in 200 tries");
  });

  test("the reader refuses an endpoint that alters a transaction", async () => {
    const server = createServer((q, s) => {
      let body = "";
      q.on("data", (d) => (body += d));
      q.on("end", () => {
        const { method } = JSON.parse(body) as { method: string };
        const tx = { ...rpcShape(), input: "0x6080604053" }; // what the endpoint claims was sent
        s.setHeader("content-type", "application/json");
        s.end(
          JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            result: method === "eth_getTransactionByHash" ? tx : null,
          }),
        );
      });
    });
    await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
    try {
      const url = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
      await assert.rejects(rpcEvidenceReader(url).tx(k(raw)), gate("K2-X", /do not hash/));
    } finally {
      server.closeAllConnections();
      await new Promise<void>((ok) => server.close(() => ok()));
    }
  });
});

describe("K2-R14 a live record must come from diana, not from any chain that says 9800", () => {
  test("the anchor block hash decides", async () => {
    const { assertDianaChain, DIANA_ANCHOR } = await import("../src/k2/gate.js");
    const chain = (hash: Hex) =>
      source("https://x.example", 10_900_000n, {
        block: async (n?: bigint) => ({ number: n ?? 1n, timestamp: 1n, hash }),
      });
    await assertDianaChain(chain(DIANA_ANCHOR.hash));
    await assert.rejects(assertDianaChain(chain(H(1))), gate("K2-X", /not on diana/));
    const pruned = source("https://x.example", 1n, {
      block: async () => Promise.reject(new Error("pruned")),
    });
    await assert.rejects(assertDianaChain(pruned), gate("K2-X", /anchor block/));
    const other = source("https://x.example", 1n, { chainId: async () => 1n });
    await assert.rejects(assertDianaChain(other), gate("K2-X", /9800/));
  });
});

describe("K2-R15 known preflight false negatives (a heuristic, not a proof)", () => {
  test("an arbitrary storage write and a caller-chosen call pass the preflight", async () => {
    const { preflight } = await import("../src/k2/preflight.js");
    // PUSH1 0x24 CALLDATALOAD PUSH1 0x04 CALLDATALOAD SSTORE: can overwrite the ERC-1967 slots (CI-2)
    assert.equal(preflight("0x602435600435550000").passed, true);
    // CALL to a caller-chosen target with caller-chosen value (CI-7 class)
    assert.equal(preflight("0x5f5f5f5f600435600035f100").passed, true);
  });
});
