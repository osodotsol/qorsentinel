// SG-2 residual "SDK fetchEvmWindow has no timeout": every read the window tooling makes is bounded. T1: local
// servers only; nothing leaves this machine.
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import { after, before, describe, test } from "node:test";
import {
  boundedFetch,
  boundGlobalFetch,
  READ_TIMEOUT_MS,
  readTimeoutMs,
  restReader,
} from "../src/window/native.js";

describe("bounded reads", () => {
  let server: Server;
  let url: string;
  let answered = 0;
  before(async () => {
    // "/stall" accepts the request and never answers; anything else answers at once
    server = createServer((req, res) => {
      if (req.url?.includes("stall")) return;
      answered++;
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ found: false, live: false }));
    });
    await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
    url = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  });
  after(async () => {
    server.closeAllConnections();
    await new Promise<void>((ok) => server.close(() => ok()));
  });

  /** Settles `p` or gives up after `ms`: a read that hangs fails this assertion by name. */
  const within = async (ms: number, p: Promise<unknown>): Promise<unknown> => {
    let timer: NodeJS.Timeout | undefined;
    const hung = Symbol("hung");
    const outcome = await Promise.race([
      p.then(
        () => "resolved",
        (e: unknown) => e,
      ),
      new Promise((done) => (timer = setTimeout(() => done(hung), ms))),
    ]);
    clearTimeout(timer);
    assert.notEqual(outcome, hung, `still pending after ${ms} ms: the read is not bounded`);
    return outcome;
  };

  test("the SDK window read fails within its deadline when the endpoint stalls", async () => {
    const stalled = restReader(`${url}/stall`, 300);
    const outcome = await within(5_000, stalled.window("qor1stalled"));
    assert.ok(outcome instanceof Error, "rejected, not resolved");
    // control: the same reader shape answers normally from a live endpoint
    const live = restReader(url, 5_000);
    assert.deepEqual(await live.window("qor1live"), await live.window("qor1live"));
    assert.ok(answered >= 2);
  });

  test("the reader's own REST queries are bounded too", async () => {
    const stalled = restReader(`${url}/stall`, 300);
    for (const read of [
      () => stalled.network(),
      () => stalled.account("qor1x"),
      () => stalled.balanceUqor("qor1x"),
    ]) {
      assert.ok((await within(5_000, read())) instanceof Error);
    }
  });

  test("boundedFetch aborts a stalled request, keeps a caller's signal and refuses a bad timeout", async () => {
    const bounded = boundedFetch(300);
    assert.ok((await within(5_000, bounded(`${url}/stall`))) instanceof Error);
    // a long deadline, so only the caller's own abort can end this request in time
    const mine = new AbortController();
    const pending = boundedFetch(60_000)(`${url}/stall`, { signal: mine.signal });
    mine.abort();
    assert.ok((await within(1_000, pending)) instanceof Error, "the caller's abort still works");
    assert.equal((await boundedFetch(5_000)(url)).status, 200);
    for (const bad of [0, -1, 1.5, Number.NaN])
      assert.throws(() => boundedFetch(bad), /positive integer/);
  });

  test("SG2R R-L02: a Request's own abort signal is kept by both wrappers, together with the deadline", async () => {
    const original = globalThis.fetch;
    try {
      // the wrappers under test, with long deadlines so that only the Request's own signal can end them in time
      const local = boundedFetch(60_000);
      boundGlobalFetch(60_000);
      const global = globalThis.fetch;
      for (const [name, f] of [
        ["boundedFetch", local],
        ["boundGlobalFetch", global],
      ] as const) {
        const done = new AbortController();
        done.abort();
        assert.ok(
          (await within(1_000, f(new Request(`${url}/stall`, { signal: done.signal })))) instanceof
            Error,
          `${name}: pre-aborted Request`,
        );
        const later = new AbortController();
        const pending = f(new Request(`${url}/stall`, { signal: later.signal }));
        later.abort();
        assert.ok(
          (await within(1_000, pending)) instanceof Error,
          `${name}: Request aborted later`,
        );
        // an explicit init.signal still takes precedence over the Request's own, as with plain fetch
        const mine = new AbortController();
        const explicit = f(new Request(`${url}/stall`), { signal: mine.signal });
        mine.abort();
        assert.ok(
          (await within(1_000, explicit)) instanceof Error,
          `${name}: explicit init.signal`,
        );
        assert.equal((await f(new Request(url))).status, 200, `${name}: control`);
      }
      // and the deadline still applies to a Request with its own (never aborted) signal
      boundGlobalFetch(300);
      const quiet = new AbortController();
      assert.ok(
        (await within(
          5_000,
          globalThis.fetch(new Request(`${url}/stall`, { signal: quiet.signal })),
        )) instanceof Error,
      );
      assert.ok(
        (await within(
          5_000,
          boundedFetch(300)(new Request(`${url}/stall`, { signal: quiet.signal })),
        )) instanceof Error,
      );
    } finally {
      globalThis.fetch = original;
    }
  });

  test("the read deadline can only be shortened from the environment", () => {
    assert.equal(readTimeoutMs({}), READ_TIMEOUT_MS);
    assert.equal(READ_TIMEOUT_MS, 60_000);
    assert.equal(readTimeoutMs({ QORSENTINEL_READ_TIMEOUT_MS: "500" }), 500);
    for (const raw of ["0", "-5", "1e3", "abc", "", "600000", "99999999999"]) {
      assert.equal(readTimeoutMs({ QORSENTINEL_READ_TIMEOUT_MS: raw }), READ_TIMEOUT_MS, raw);
    }
  });

  test("boundGlobalFetch bounds libraries that call the global fetch without a deadline", async () => {
    const original = globalThis.fetch;
    try {
      boundGlobalFetch(300);
      assert.notEqual(globalThis.fetch, original);
      // what @cosmjs/tendermint-rpc does when no timeout is configured: fetch(url, settings) with no signal
      assert.ok((await within(5_000, fetch(`${url}/stall`, { method: "POST" }))) instanceof Error);
      assert.equal((await fetch(url)).status, 200);
    } finally {
      globalThis.fetch = original;
    }
  });
});
