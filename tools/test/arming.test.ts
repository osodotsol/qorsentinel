// SG2-M04: unit tests of the arming helpers that the local-node test cannot reach (T1, no network).
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import { after, before, describe, test } from "node:test";
import {
  ADMIN_NOT_OWNED_BY_LOCK,
  immutableValues,
  INVALID_PQC_SIGNATURE,
  isExactError,
  maskedRuntimeEqual,
  rpcArmingReader,
} from "../src/arming.js";

describe("arming: masked runtime comparison (ARM-3)", () => {
  const build = {
    runtime: "0x6001aaaaaaaa6002" as const,
    immutableReferences: { "7": [{ start: 2, length: 4 }] },
  };
  test("equal outside immutables, any value inside", () => {
    assert.ok(maskedRuntimeEqual("0x6001aaaaaaaa6002", build));
    assert.ok(maskedRuntimeEqual("0x6001123456786002", build));
    assert.ok(maskedRuntimeEqual("0x6001FFFFFFFF6002", build), "case-insensitive");
  });
  test("refuses any other difference, length change or malformed reference", () => {
    assert.equal(
      maskedRuntimeEqual("0x6001aaaaaaaa6003", build),
      false,
      "byte after the immutable",
    );
    assert.equal(
      maskedRuntimeEqual("0x6101aaaaaaaa6002", build),
      false,
      "byte before the immutable",
    );
    assert.equal(maskedRuntimeEqual("0x6001aaaaaaaa600200", build), false, "longer");
    assert.equal(maskedRuntimeEqual("0x6001aaaaaaaa60", build), false, "shorter");
    assert.equal(maskedRuntimeEqual("0x", { runtime: "0x" }), false, "no code is never a match");
    for (const ref of [
      { start: 6, length: 4 },
      { start: -1, length: 2 },
      { start: 1, length: 0 },
    ]) {
      assert.equal(
        maskedRuntimeEqual("0x6001aaaaaaaa6002", { ...build, immutableReferences: { "7": [ref] } }),
        false,
        JSON.stringify(ref),
      );
    }
    // without immutables, an exact match is required
    assert.equal(maskedRuntimeEqual("0x6001bbbbbbbb6002", { runtime: build.runtime }), false);
  });
});

describe("arming: RPC reader fails closed", () => {
  let server: Server;
  let url: string;
  let answer: unknown;
  before(async () => {
    server = createServer((req, res) => {
      req.resume();
      req.on("end", () => {
        res.setHeader("content-type", "application/json");
        res.end(JSON.stringify(answer));
      });
    });
    await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
    url = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  });
  after(async () => {
    await new Promise<void>((ok) => server.close(() => ok()));
  });
  const A = "0x0000000000000000000000000000000000000001" as const;

  test("a revert keeps its data; a revert without data is reported as such", async () => {
    const r = rpcArmingReader(url);
    answer = {
      jsonrpc: "2.0",
      id: 1,
      error: { code: 3, message: "execution reverted", data: "0x1234abcd" },
    };
    assert.deepEqual(await r.call(A, A, "0x", 1n), { reverted: true, data: "0x1234abcd" });
    answer = { jsonrpc: "2.0", id: 1, error: { code: -32000, message: "execution reverted" } };
    assert.deepEqual(await r.call(A, A, "0x", 1n), { reverted: true, data: undefined });
    answer = { jsonrpc: "2.0", id: 1, error: { code: 3, data: "not hex" } };
    assert.deepEqual(await r.call(A, A, "0x", 1n), { reverted: true, data: undefined });
  });

  test("malformed results are refused, not interpreted", async () => {
    const r = rpcArmingReader(url);
    for (const result of [undefined, 7, "0xzz", "abc"]) {
      answer = { jsonrpc: "2.0", id: 1, result };
      await assert.rejects(r.call(A, A, "0x", 1n), /no valid result/);
      await assert.rejects(r.storageAt(A, "0x00", 1n), /no valid result/);
      await assert.rejects(r.blockNumber(), /no valid result/);
    }
    answer = { jsonrpc: "2.0", id: 1, result: "0x2648" };
    assert.equal(await r.chainId(), 9800n);
  });

  test("only https, or http to localhost", () => {
    assert.throws(() => rpcArmingReader("http://evm-testnet.qore.host"), /must be https/);
    rpcArmingReader("https://evm-testnet.qore.host");
  });
});

describe("arming: immutable values (ARM-4, SG2R R-M04-A)", () => {
  const w1 = "11".repeat(32);
  const w2 = "22".repeat(32);
  const build = {
    runtime: `0x6001${"00".repeat(32)}6002${"00".repeat(32)}` as const,
    immutableReferences: {
      "9": [
        { start: 2, length: 32 },
        { start: 36, length: 32 },
      ],
    },
  };
  test("reads each immutable once all of its references agree", () => {
    const v = immutableValues(`0x6001${w1}6002${w1}`, build);
    assert.deepEqual([...(v ?? new Map())], [["9", `0x${w1}`]]);
  });
  test("fails closed on disagreement, wrong length, out-of-range or non-word references", () => {
    assert.equal(immutableValues(`0x6001${w1}6002${w2}`, build), undefined, "references disagree");
    assert.equal(immutableValues(`0x6001${w1}6002${w1}00`, build), undefined, "longer code");
    for (const ref of [
      { start: 2, length: 20 },
      { start: 50, length: 32 },
      { start: -1, length: 32 },
    ]) {
      assert.equal(
        immutableValues(`0x6001${w1}6002${w1}`, { ...build, immutableReferences: { "9": [ref] } }),
        undefined,
        JSON.stringify(ref),
      );
    }
    assert.equal(
      immutableValues(`0x6001${w1}6002${w1}`, { ...build, immutableReferences: { "9": [] } }),
      undefined,
      "an immutable without references",
    );
    assert.equal(
      immutableValues(`0x6001${w1}6002${w1}`, { runtime: build.runtime })?.size,
      0,
      "no immutables",
    );
  });
});

describe("arming: exact probe errors (ARM-8b, ARM-9, ARM-11; SG2R R-M04-C)", () => {
  test("only the bare selector of the argument-free error matches", () => {
    assert.ok(isExactError(ADMIN_NOT_OWNED_BY_LOCK, ADMIN_NOT_OWNED_BY_LOCK));
    assert.ok(
      isExactError(
        INVALID_PQC_SIGNATURE.toUpperCase().replace("0X", "0x") as never,
        INVALID_PQC_SIGNATURE,
      ),
    );
    assert.equal(
      isExactError(`${INVALID_PQC_SIGNATURE}00`, INVALID_PQC_SIGNATURE),
      false,
      "extra byte",
    );
    assert.equal(
      isExactError(`${ADMIN_NOT_OWNED_BY_LOCK}${"00".repeat(32)}`, ADMIN_NOT_OWNED_BY_LOCK),
      false,
      "an argument word",
    );
    assert.equal(
      isExactError(ADMIN_NOT_OWNED_BY_LOCK, INVALID_PQC_SIGNATURE),
      false,
      "another error",
    );
    assert.equal(isExactError("0x", INVALID_PQC_SIGNATURE), false, "empty");
  });
});
