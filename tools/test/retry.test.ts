// Bounded read retries of the demonstration sender. T1: stand-in dependencies and local servers only.
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, test } from "node:test";
import { keccak256, toHex, type Hex } from "viem";
import type { DemoDeps } from "../src/demo/plan.js";
import {
  describeCause,
  isTransient,
  ReadError,
  type ReadFailure,
  RETRY_DELAYS_MS,
  withReadRetries,
} from "../src/demo/retry.js";
import { fileJournal } from "../src/demo/execute.js";
import { DemoError } from "../src/demo/plan.js";
import {
  endpointLabel,
  hexDigest,
  IDENTIFIERS,
  KEY_FILE_MESSAGES,
  msg,
  ours,
  safeError,
  SafeError,
  SafeText,
} from "../src/demo/safe.js";
import { ArmingError } from "../src/arming.js";
import { K2Error } from "../src/k2/error.js";
import { pinnedReads, settleAll } from "../src/demo/pinned.js";
import type { EvidenceReader } from "../src/k2/reader.js";
import { KeyFileError } from "../src/keyfile.js";

const fetchFailed = (code?: string, why = "connect failed"): Error => {
  const cause = Object.assign(new Error(why), code === undefined ? {} : { code });
  return Object.assign(new TypeError("fetch failed"), { cause });
};

/** A read that fails `times` times with `error`, then answers. */
function flaky<R>(
  times: number,
  answer: R,
  error: () => unknown = () => fetchFailed("ECONNRESET"),
) {
  const calls = { n: 0 };
  const read = async (): Promise<R> => {
    if (++calls.n <= times) throw error();
    return answer;
  };
  return { calls, read };
}

function harness(
  reads: { block?: () => Promise<unknown>; receipt?: () => Promise<unknown> },
  over: { clock?: () => bigint; nowMs?: () => number; log?: (e: ReadFailure) => void } = {},
) {
  const entries: ReadFailure[] = [];
  const slept: number[] = [];
  const never = async (): Promise<never> => {
    throw new Error("not used");
  };
  const base = {
    reader: { endpoint: "x", chainId: never, block: never, receipt: never, ...reads },
    evm: { pendingNonce: never, gasPrice: never },
    native: { network: never, account: never, window: never, balanceUqor: never },
    clock: over.clock ?? (() => 1000n),
  } as unknown as DemoDeps;
  const deps = withReadRetries(base, {
    rpc: "https://user:secret@rpc.example.test:8443/v1/key-abc?token=tkn",
    rest: "https://rest.example.test/path",
    log: over.log ?? ((e) => entries.push(e)),
    sleep: async (ms) => {
      slept.push(ms);
    },
    ...(over.nowMs ? { nowMs: over.nowMs } : {}),
  });
  return { deps, entries, slept };
}

describe("bounded read retries", () => {
  test("only connection failures and gateway answers are transient", () => {
    const yes = [
      fetchFailed("ECONNRESET"),
      fetchFailed("ENOTFOUND"),
      fetchFailed("UND_ERR_CONNECT_TIMEOUT"),
      fetchFailed(),
      new DOMException("timed out", "TimeoutError"),
      new Error("eth_call: HTTP 503"),
      new Error("evm_window query failed: HTTP 429 from https://x"),
      Object.assign(new Error("HTTP request failed."), { name: "HttpRequestError", status: 502 }),
      Object.assign(new Error("HTTP request failed."), { cause: fetchFailed("EAI_AGAIN") }),
    ];
    const no = [
      fetchFailed(undefined, "unexpected redirect"),
      fetchFailed("CERT_HAS_EXPIRED"),
      fetchFailed("ERR_TLS_CERT_ALTNAME_INVALID"),
      new K2Error("K2-X", "eth_getBlockByNumber: no result (missing evidence)"),
      new Error("eth_call: HTTP 400"),
      new Error("account query failed (HTTP 500)"),
      new Error("pqcKeyStatus gave no answer"),
      new SyntaxError("Unexpected token < in JSON"),
      new TypeError("cannot read properties of undefined"),
      "a string",
      undefined,
    ];
    for (const [i, e] of yes.entries()) assert.equal(isTransient(e), true, `yes[${i}]`);
    for (const [i, e] of no.entries()) assert.equal(isTransient(e), false, `no[${i}]`);
  });

  test("a transient failure is retried and the read's own answer is returned", async () => {
    const f = flaky(2, "block");
    const h = harness({ block: f.read });
    assert.equal(await h.deps.reader.block(), "block" as never);
    assert.equal(f.calls.n, 3);
    assert.deepEqual(h.slept, [...RETRY_DELAYS_MS]);
    assert.deepEqual(
      h.entries.map((e) => [e.event, e.method, e.attempt]),
      [
        ["read-retry", "eth_getBlockByNumber", 1],
        ["read-retry", "eth_getBlockByNumber", 2],
      ],
    );
  });

  test("exhausted retries stop after three attempts and name the request and cause", async () => {
    const f = flaky(99, "never");
    const h = harness({ block: f.read });
    await assert.rejects(h.deps.reader.block(), (e) => {
      assert.ok(e instanceof ReadError);
      assert.match(e.message, /eth_getBlockByNumber at the --rpc endpoint /);
      assert.match(e.message, /ECONNRESET.*3 attempt\(s\), attempts-exhausted/);
      return true;
    });
    assert.equal(f.calls.n, 3);
    assert.equal(h.entries.at(-1)!.event, "read-failed");
    assert.equal(h.entries.at(-1)!.reason, "attempts-exhausted");
  });

  test("an answer from the node is never retried and reaches the caller unchanged", async () => {
    const refusal = new K2Error("K2-X", "no result (missing evidence)");
    const f = flaky(99, "never", () => refusal);
    const h = harness({ block: f.read });
    await assert.rejects(h.deps.reader.block(), (e) => e === refusal);
    assert.equal(f.calls.n, 1);
    assert.equal(h.entries[0]!.reason, "not-transient");
    // waiting for a receipt is normal: it is not logged as a failure
    const g = flaky(99, "never", () => refusal);
    const w = harness({ receipt: g.read });
    await assert.rejects(w.deps.reader.receipt("0x00" as Hex), (e) => e === refusal);
    assert.deepEqual(w.entries, []);
  });

  test("no attempt starts after the time budget", async () => {
    let now = 0;
    const calls = { n: 0 };
    const h = harness(
      {
        block: async () => {
          calls.n++;
          now += 31_000; // one slow failure uses the whole budget
          throw fetchFailed("ETIMEDOUT");
        },
      },
      { nowMs: () => now },
    );
    await assert.rejects(h.deps.reader.block(), /time-budget/);
    assert.equal(calls.n, 1);
    // nothing is waited for or announced as a retry that could not start in time
    assert.deepEqual(h.slept, []);
    assert.deepEqual(
      h.entries.map((e) => e.event),
      ["read-failed"],
    );
  });

  test("a wait that ends late starts no further attempt: the budget is checked on waking", async () => {
    for (const [woke, attempts] of [
      [30_000, 2], // exactly at the budget: still allowed to start
      [30_001, 1],
    ] as const) {
      let now = 0;
      const f = flaky(1, "ok");
      const h = harness(
        { block: f.read },
        {
          nowMs: () => now,
          log: (e) => {
            if (e.event === "read-retry") now = woke; // a suspended machine or a starved scheduler
          },
        },
      );
      const result = h.deps.reader.block();
      if (attempts === 2) assert.equal(await result, "ok" as never);
      else await assert.rejects(result, /after 1 attempt\(s\), time-budget/);
      assert.equal(f.calls.n, attempts);
    }
  });

  test("only this tool's own errors keep a message; everything else is names and codes", () => {
    const planted = "PLANTEDmarker";
    const url = `https://user:${planted}@rpc.example.test/v3/${planted}?token=${planted}`;
    const foreign = [
      new Error(`request to ${url} failed: ${planted}`),
      Object.assign(new Error(planted), { name: planted, code: planted, details: planted }),
      Object.assign(new TypeError("fetch failed"), { cause: new Error(`connect ${url}`) }),
      new SyntaxError(`Unexpected token in JSON: {"privateKey":"${planted}"`),
      Object.assign(new Error(planted), { code: `ERR_${planted}`, status: planted }),
      planted,
      { message: planted },
    ];
    for (const [i, e] of foreign.entries()) {
      assert.ok(!safeError(e).text.includes(planted), `foreign[${i}]: ${safeError(e).text}`);
    }
    // the sender's own errors are built from allow-listed values: the URL never got in
    for (const own of [
      new DemoError("not-sent", msg`refused at ${url}`),
      new SafeError(msg`refused at ${url}`),
    ]) {
      assert.equal(safeError(own).text, "refused at [redacted]");
    }
  });

  test("a message admits only numbers, hex digests, listed identifiers and safe text", () => {
    const token = ["a8f3", "k2m9", "q7z1", "x4c6"].join(""); // a lowercase credential-like token
    const credentials = [
      token,
      "password=hunter2",
      "hunter2",
      "Bearer eyJhbGciOiJIUzI1NiJ9",
      "/home/user/qorsentinel-keys/deployer.json",
      "C:\\Users\\USER\\keys\\deployer.json",
      "qorechain-diana-x", // close to an identifier
      "deposit ", // a listed identifier with extra text
      ["QRC1", "ABCD", "EFGH"].join("-"),
      "0xg1",
      "12a",
    ];
    for (const c of credentials) {
      assert.equal(msg`value ${c} here`.text, "value [redacted] here", c);
      assert.equal(msg`list ${["v1", c]}`.text, "list v1, [redacted]", c);
    }
    assert.equal(msg`${42} ${7n} ${true} ${"123"} ${undefined}`.text, "42 7 true 123 ");
    assert.equal(msg`${NaN}`.text, "[redacted]");
    // hex is shown only as its length and digest (review round 4)
    assert.equal(
      msg`${"0xAbC1"}`.text,
      `[2 bytes, keccak256 ${keccak256("0xabc1").slice(0, 18)}…]`,
    );
    assert.equal(msg`${"0x"}`.text, "[0 bytes]");
    assert.equal(msg`${"0xabc"}`.text, "[malformed hex]");
    assert.match(
      msg`${`0x${"ab".repeat(200)}`}`.text,
      /^\[200 bytes, keccak256 0x[0-9a-f]{16}…\]$/,
    );
    assert.equal(ours("0xAbC1").text, "0xAbC1");
    assert.equal(ours("not hex").text, "[redacted]");
    assert.equal(ours(`0x${"ab".repeat(100)}`).text, "[redacted]");
    assert.equal(msg`${"lv03"} ${"eth_call"}`.text, "lv03 eth_call");
    assert.equal(msg`a ${msg`b ${token}`} c`.text, "a b [redacted] c");
    assert.ok(!IDENTIFIERS.has(token));
  });

  test("other modules' errors become fixed texts, however their message reads", () => {
    const token = ["a8f3", "k2m9", "q7z1", "x4c6"].join("");
    for (const e of [
      new KeyFileError(`key file not found at /home/user/keys/${token}.json`),
      new ArmingError("ARM-4 (deployment)", `ProxyAdmin.owner() is ${token}`),
      new ArmingError(`ARM-4 (${token})`, "x"),
      new K2Error("K2-X", `eth_call: no result ${token}`),
      new K2Error(token, "x"),
    ]) {
      const text = safeError(e).text;
      assert.ok(!text.includes(token), text);
      assert.ok(!text.includes("/home/user"), text);
    }
    assert.equal(
      safeError(new ArmingError("ARM-4 (deployment)", "anything")).text,
      "arming check ARM-4 (deployment) failed (detail not shown). Do NOT transfer ownership",
    );
    assert.equal(safeError(new KeyFileError("key file not found")).text, "key file not found");
    assert.equal(
      safeError(new K2Error("K2-X", "the node is not chain 9800")).text,
      "K2-X: the node is not chain 9800. Do NOT transfer ownership",
    );
  });

  test("the key-file messages shown verbatim are exactly the loaders' fixed messages", () => {
    // what the sender can meet: the shared file checks of keyfile.ts (not its guardian loader) and demo/live.ts
    const keyfile = readFileSync(new URL("../src/keyfile.ts", import.meta.url), "utf8");
    const src = [
      keyfile.slice(0, keyfile.indexOf("export function loadGuardianKey")),
      readFileSync(new URL("../src/demo/live.ts", import.meta.url), "utf8"),
    ].join("\n");
    const literal = [...src.matchAll(/new KeyFileError\(\s*"((?:[^"\\]|\\.)*)"\s*\)/g)].map(
      (m) => m[1]!,
    );
    const templates = [...src.matchAll(/new KeyFileError\(\s*`([^`]*)`/g)].map((m) =>
      m[1]!.replace("${NETWORK_ID}", "qorechain-diana"),
    );
    const all = [...literal, ...templates].filter((m) => !m.includes("${"));
    for (const m of all) assert.ok(KEY_FILE_MESSAGES.has(m), `not listed: ${m}`);
    // keyfile.ts messages that only the guardian loader uses need not be listed; nothing listed is unknown
    for (const m of KEY_FILE_MESSAGES)
      assert.ok(all.includes(m), `listed but not in the sources: ${m}`);
  });

  test("a credential that is valid hex never reaches a message: only its digest does", () => {
    // built at run time: 32 random-looking bytes, the shape of an API key or a private key
    const credential = keccak256(toHex("synthetic credential for the leak regression"));
    for (const c of [
      credential,
      credential.toUpperCase().replace("0X", "0x"),
      credential.slice(0, 42),
    ]) {
      for (const text of [
        msg`the simulation gives reverted with data ${c}`.text,
        msg`list ${[c, "v1"]}`.text,
        msg`nested ${msg`${c}`}`.text,
        hexDigest(c),
      ]) {
        assert.ok(!text.toLowerCase().includes(c.slice(2).toLowerCase()), text);
        assert.ok(!text.toLowerCase().includes(c.slice(2, 18).toLowerCase()), text);
      }
    }
    assert.equal(
      msg`data ${credential}`.text,
      `data [32 bytes, keccak256 ${keccak256(credential).slice(0, 18)}…]`,
    );
  });

  test("hex is shown verbatim only for values this tool produced itself", () => {
    // every `ours(...)` names a hash the tool computed from bytes it signed, or an address of its own plan or record
    const allowed = new Set(["hash", "sent.hash", "to", "t.expectedAddress!"]);
    const files = [
      "execute.ts",
      "scenarios.ts",
      "plan.ts",
      "retry.ts",
      "live.ts",
      "bound.ts",
      "pinned.ts",
    ];
    let seen = 0;
    for (const f of files) {
      const src = readFileSync(new URL(`../src/demo/${f}`, import.meta.url), "utf8");
      for (const m of src.matchAll(/\bours\(((?:[^()]|\([^()]*\))*)\)/g)) {
        assert.ok(allowed.has(m[1]!), `${f}: ours(${m[1]})`);
        seen++;
      }
    }
    const cli = readFileSync(new URL("../src/cli/demo.ts", import.meta.url), "utf8");
    assert.equal(cli.match(/\bours\(/g), null);
    assert.equal(seen, 11);
  });

  test("the command line gives the sender hash-bound reads of its --rpc endpoint", () => {
    // without them the arming checks refuse (fail closed); this pins that the CLI wires them, once, to --rpc
    const cli = readFileSync(new URL("../src/cli/demo.ts", import.meta.url), "utf8");
    assert.equal(cli.match(/\batHash: rpcHashReads\(need\(values, "rpc"\)\),/g)?.length, 1);
    assert.equal(cli.match(/\batHash:/g)?.length, 1);
  });

  test("SafeText is made only by the formatter and its two fixed restatements", () => {
    const dir = new URL("../src/demo/", import.meta.url);
    for (const f of readdirSync(dir).filter((x) => x.endsWith(".ts"))) {
      const n = (readFileSync(new URL(f, dir), "utf8").match(/new SafeText\(/g) ?? []).length;
      const allowed = f === "safe.ts" ? n : f === "plan.ts" ? 3 : 0;
      assert.equal(n, allowed, f);
    }
    const cli = readFileSync(new URL("../src/cli/demo.ts", import.meta.url), "utf8");
    assert.equal((cli.match(/new SafeText\(/g) ?? []).length, 0);
    assert.ok(new SafeText("x") instanceof SafeText);
  });

  test("only known diana hosts are named; any other endpoint by its role", () => {
    assert.equal(
      endpointLabel("https://evm-testnet.qore.host/x?k=1", "rpc").text,
      "https://evm-testnet.qore.host",
    );
    assert.equal(endpointLabel("http://127.0.0.1:8545", "rpc").text, "http://127.0.0.1:8545");
    for (const u of [
      `https://${["a8f3", "k2m9", "q7z1", "x4c6"].join("")}.rpc.example.test`,
      "https://user:pw@evm-testnet.qore.host.evil.test",
      "not a url",
    ]) {
      assert.equal(endpointLabel(u, "rest").text, "the --rest endpoint", u);
    }
  });

  test("a pinned snapshot makes each read once, keeps blocks apart and never shares the head", async () => {
    const calls: string[] = [];
    const r = {
      chainId: async () => {
        calls.push("chainId");
        return 9800n;
      },
      block: async (n?: bigint) => {
        calls.push(`block:${n}`);
        return { number: n ?? 99n, timestamp: 0n, hash: "0x00" };
      },
      code: async (a: string, block: bigint) => {
        calls.push(`code:${a}:${block}`);
        if (a === "0xbad") throw new Error("gone");
        return "0x60";
      },
    } as unknown as EvidenceReader;
    const p = pinnedReads(r);
    await Promise.all([
      p.reader.code("0xAA", 5n),
      p.reader.code("0xaa", 5n),
      p.reader.code("0xaa", 6n),
    ]);
    await p.reader.chainId();
    await p.reader.chainId();
    await p.reader.block(5n);
    await p.reader.block(5n);
    await p.reader.block();
    await p.reader.block();
    assert.deepEqual(calls, [
      "code:0xAA:5",
      "code:0xaa:6",
      "chainId",
      "block:5",
      "block:undefined",
      "block:undefined",
    ]);
    assert.equal(p.made(), 4);
    // a failed read stays failed for the snapshot, and is reported to every reader that needs it
    await assert.rejects(p.reader.code("0xbad", 5n), /gone/);
    await assert.rejects(p.reader.code("0xbad", 5n), /gone/);
    assert.equal(calls.filter((c) => c.startsWith("code:0xbad")).length, 1);
  });

  test("parallel reads are bounded and a failure does not stop the others", async () => {
    let inFlight = 0;
    let peak = 0;
    let done = 0;
    const tasks = Array.from({ length: 20 }, (_, i) => async () => {
      inFlight++;
      peak = Math.max(peak, inFlight);
      await new Promise((ok) => setTimeout(ok, 5));
      inFlight--;
      done++;
      if (i === 3) throw new Error("one read failed");
    });
    await settleAll(tasks, 6);
    assert.equal(peak, 6);
    assert.equal(done, 20);
  });

  test("the journal reduces every URL it is given to its origin", () => {
    const dir = mkdtempSync(join(tmpdir(), "qs-journal-"));
    try {
      const path = join(dir, "j.jsonl");
      const journal = fileJournal(path);
      journal.write({
        error: "see https://u:pw@h.test/key-abc?t=tkn now",
        nested: ["ws://h.test/p"],
      });
      journal.close();
      assert.equal(
        readFileSync(path, "utf8").trim(),
        JSON.stringify({ error: "see https://h.test now", nested: ["ws://h.test"] }),
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("no attempt starts beyond the plan's expiry, and the limit can be lifted", async () => {
    let clock = 1000n;
    const f = flaky(99, "never");
    const h = harness({ block: f.read }, { clock: () => clock });
    h.deps.limitReads!(1000n); // a delay would end after the expiry
    await assert.rejects(h.deps.reader.block(), /plan-expiry/);
    assert.equal(f.calls.n, 1);
    // the expiry passes while waiting between attempts
    const g = flaky(99, "never");
    const late = harness(
      { block: g.read },
      {
        clock: () => clock,
        log: (e) => {
          if (e.event === "read-retry") clock = 2000n;
        },
      },
    );
    late.deps.limitReads!(1500n);
    await assert.rejects(late.deps.reader.block(), /plan-expiry/);
    assert.equal(g.calls.n, 1);
    // after a hand-over the limit is lifted: reconciliation reads are retried again
    const k = flaky(1, "ok");
    const after = harness({ block: k.read }, { clock: () => clock });
    after.deps.limitReads!(1n);
    after.deps.limitReads!(undefined);
    assert.equal(await after.deps.reader.block(), "ok" as never);
  });

  test("the log holds no path, query, credential or error text", async () => {
    const secret = "0xdeadbeefprivate";
    const f = flaky(99, "never", () =>
      Object.assign(new TypeError("fetch failed"), {
        cause: Object.assign(new Error(`connect to ${secret}?token=tkn`), { code: "ECONNRESET" }),
      }),
    );
    const h = harness({ block: f.read });
    const error = (await h.deps.reader.block().catch((e: unknown) => e)) as Error;
    const logged = JSON.stringify(h.entries) + error.message;
    for (const s of [secret, "tkn", "secret", "key-abc", "/v1"]) {
      assert.ok(!logged.includes(s), `leaked ${s}`);
    }
    assert.equal(h.entries[0]!.endpoint, "the --rpc endpoint");
    assert.equal(h.entries[0]!.cause, "TypeError <- Error/ECONNRESET");
    assert.equal(describeCause(new Error("boom HTTP 503")).text, "Error (HTTP 503)");
  });

  test("a logger that throws does not change the read", async () => {
    const f = flaky(1, "ok");
    const h = harness(
      { block: f.read },
      {
        log: () => {
          throw new Error("disk full");
        },
      },
    );
    assert.equal(await h.deps.reader.block(), "ok" as never);
  });

  test("a real redirect refused by fetch is not retried", async () => {
    let hits = 0;
    const server = createServer((_req, res) => {
      hits++;
      res.writeHead(307, { location: "/elsewhere" });
      res.end();
    });
    await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
    const url = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    try {
      const h = harness({ block: async () => (await fetch(url, { redirect: "error" })).text() });
      await assert.rejects(h.deps.reader.block(), /fetch failed/);
      assert.equal(hits, 1);
      assert.equal(h.entries[0]!.reason, "not-transient");
    } finally {
      server.closeAllConnections();
      await new Promise<void>((ok) => server.close(() => ok()));
    }
  });

  test("a real dropped connection from fetch is recognised as transient", async () => {
    let hits = 0;
    const server = createServer((req, res) => {
      if (++hits === 1) return void req.socket.destroy();
      res.end("ok");
    });
    await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
    const url = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    try {
      const h = harness({ block: async () => (await fetch(url)).text() });
      assert.equal(await h.deps.reader.block(), "ok" as never);
      assert.equal(hits, 2);
      assert.equal(h.entries[0]!.event, "read-retry");
    } finally {
      server.closeAllConnections();
      await new Promise<void>((ok) => server.close(() => ok()));
    }
  });
});
