// K2 unit tests (T1, no network, no build artifacts): preflight, strict inputs, pins, cross-checking, evidence and
// the command line's refusals (TC-D04, TC-D07).
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, test } from "node:test";
import { promisify } from "node:util";
import type { Hex } from "viem";
import { assertPinned, type PinnedBuild, pinsOf } from "../src/k2/artifacts.js";
import { K2Error } from "../src/k2/error.js";
import { tierOf, writeFailed } from "../src/k2/evidence.js";
import { ArmingError } from "../src/arming.js";
import { prepareTransfer } from "../src/k2/gate.js";
import { preflight } from "../src/k2/preflight.js";
import { crossChecked, type EvidenceReader } from "../src/k2/reader.js";
import { parsePlan, parseRecord } from "../src/k2/record.js";
import { TOOLS_DIR } from "./helpers.js";

const gate =
  (g: string, re?: RegExp) =>
  (e: unknown): boolean => {
    assert.ok(e instanceof K2Error, String(e));
    assert.equal(e.gate, g, e.message);
    assert.match(e.message, /Do NOT transfer ownership/);
    if (re) assert.match(e.message, re);
    return true;
  };

const A = (n: number): string => `0x${n.toString(16).padStart(40, "0")}`;
const H = (n: number): string => `0x${n.toString(16).padStart(64, "0")}`;

describe("K2 preflight (ARM-5b)", () => {
  const code = (...parts: string[]): Hex => `0x${parts.join("")}`;
  test("clean code passes; each hazard opcode, selector and slot constant fails", () => {
    assert.deepEqual(preflight(code("6001600201")).findings, []);
    assert.equal(preflight(code("6001600201")).passed, true);
    for (const [bytes, finding] of [
      ["f4", /DELEGATECALL/],
      ["f2", /CALLCODE/],
      ["ff", /SELFDESTRUCT/],
      ["f0", /CREATE/],
      ["f5", /CREATE/],
      ["634f1ef286", /upgrade selector/],
      ["6352d1902d", /upgrade selector/],
      ["633659cfe6", /upgrade selector/],
      ["7f360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc", /implementation slot/],
      ["7fa3f0ad74e5423aebfd80d3ef4346578335a9a72aeaee59ff6cb3582b35133d50", /beacon slot/],
    ] as const) {
      const r = preflight(code("6001", bytes, "00"));
      assert.equal(r.passed, false, bytes);
      assert.match(r.findings.join(";"), finding, bytes);
    }
  });
  test("PUSH data is not code; the admin slot (a read) is allowed; empty or odd input fails", () => {
    assert.equal(preflight("0x60f4600100").passed, true);
    assert.equal(
      preflight("0x7fb53127684a568b3173ae13b9f8a6016e243e63b6e8ee1178d6a717850b5d610300").passed,
      true,
    );
    assert.equal(preflight("0x").passed, false);
    assert.equal(preflight("0xabc" as Hex).passed, false);
  });
});

const plan = {
  schema: "qorsentinel.k2-plan/v1",
  deployer: A(0xd),
  guardian: A(0x9),
  vaultOwner: A(0xd),
  depositCap: "100",
};
const record = {
  schema: "qorsentinel.k2-record/v1",
  creations: Object.fromEntries(
    ["v1", "v2", "proxy", "lock", "twinProxy", "twinLock"].map((k, i) => [
      k,
      { address: A(100 + i), txHash: H(200 + i) },
    ]),
  ),
  proxyAdmin: A(300),
  twinProxyAdmin: A(301),
  twinV1: {
    block: "5",
    nonce: "0",
    version: "1",
    initializedVersion: "1",
    implementation: A(100),
    owner: A(0xd),
    totalDeposits: "0",
    balance: "0",
  },
  approval: {},
  rehearsalTxHash: H(1),
};

describe("K2 strict inputs (TC-D04)", () => {
  test("the plan cannot name a lock, and unknown or missing fields abort", () => {
    assert.equal(parsePlan(plan).depositCap, "100");
    assert.throws(() => parsePlan({ ...plan, lock: A(1) }), gate("K2-X", /unexpected or missing/));
    const { guardian: _g, ...without } = plan;
    void _g;
    assert.throws(() => parsePlan(without), gate("K2-X"));
    assert.throws(() => parsePlan({ ...plan, guardian: plan.deployer }), gate("K2-X", /guardian/));
    // a demonstration stack can never pass for a real deployment (ADR-22)
    assert.throws(
      () => parsePlan({ ...plan, vaultOwner: "0x00000000000000000000000000000000de300001" }),
      gate("K2-X", /demonstration marker/),
    );
    assert.throws(() => parsePlan({ ...plan, depositCap: "0x64" }), gate("K2-X"));
    assert.throws(() => parsePlan({ ...plan, deployer: A(0) }), gate("K2-X"));
  });
  test("an incomplete or ambiguous deployment record aborts", () => {
    assert.equal(parseRecord(record).rehearsalTxHash, H(1));
    for (const key of Object.keys(record)) {
      const copy: Record<string, unknown> = { ...record };
      delete copy[key];
      assert.throws(() => parseRecord(copy), gate("K2-X"), `missing ${key}`);
    }
    const noTwin = { ...record.creations } as Record<string, unknown>;
    delete noTwin["twinLock"];
    assert.throws(() => parseRecord({ ...record, creations: noTwin }), gate("K2-X"));
    assert.throws(() => parseRecord({ ...record, approval: null }), gate("K2-X", /approval/));
    assert.throws(() => parseRecord({ ...record, rehearsalTxHash: "0x12" }), gate("K2-X"));
    assert.throws(
      () => parseRecord({ ...record, proxyAdmin: record.twinProxyAdmin }),
      gate("K2-X", /share one address/),
    );
  });
});

describe("K2 build pins", () => {
  const artifact = (n: number) => ({ creation: `0x6${n}00` as Hex, runtime: `0x6${n}01` as Hex });
  const build: PinnedBuild = {
    lock: artifact(1),
    proxy: artifact(2),
    proxyAdmin: artifact(3),
    v1: artifact(4),
    v2: artifact(5),
  };
  const probes = '{"a":1}\n';
  test("any changed bytecode, probe file or missing pin aborts; line endings do not matter", () => {
    const pins = pinsOf(build, probes);
    assertPinned(build, probes.replace("\n", "\r\n"), pins);
    for (const role of ["lock", "proxy", "proxyAdmin", "v1", "v2"] as const) {
      for (const k of ["creation", "runtime"] as const) {
        const changed = { ...build, [role]: { ...build[role], [k]: "0x00" } };
        assert.throws(() => assertPinned(changed, probes, pins), gate("K2-1"), `${role}.${k}`);
      }
    }
    assert.throws(() => assertPinned(build, '{"a":2}', pins), gate("K2-9"));
    assert.throws(() => assertPinned(build, probes, {} as never), gate("K2-1"));
  });
  test("the committed pin file is complete", () => {
    const pins = JSON.parse(
      readFileSync(resolve(TOOLS_DIR, "pins/build-pins.json"), "utf8"),
    ) as ReturnType<typeof pinsOf>;
    assert.deepEqual(Object.keys(pins.contracts), ["lock", "proxy", "proxyAdmin", "v1", "v2"]);
    for (const c of Object.values(pins.contracts)) {
      assert.match(c.creationKeccak256, /^0x[0-9a-f]{64}$/);
      assert.match(c.runtimeKeccak256, /^0x[0-9a-f]{64}$/);
    }
  });
});

describe("K2 two sources (T-31)", () => {
  let provider = 0;
  const source = (over: Partial<Record<keyof EvidenceReader, unknown>> = {}): EvidenceReader =>
    ({
      endpoint: `https://rpc.provider${++provider}.test`,
      chainId: async () => 9800n,
      blockNumber: async () => 10n,
      block: async (n?: bigint) => ({
        number: n ?? 10n,
        timestamp: 1000n + (n ?? 10n),
        hash: H(Number(n ?? 10n)),
      }),
      code: async () => "0xAB" as Hex,
      ...over,
    }) as EvidenceReader;

  test("agreement passes (case-insensitive); any difference or the same object aborts", async () => {
    const a = source();
    assert.equal(
      await crossChecked(a, source({ code: async () => "0xab" })).code(A(1) as never, 1n),
      "0xAB",
    );
    await assert.rejects(
      crossChecked(a, source({ code: async () => "0xac" })).code(A(1) as never, 1n),
      gate("K2-X", /disagree/),
    );
    assert.throws(() => crossChecked(a, a), gate("K2-X"));
  });
  test("the lower head is used, and a source that cannot answer aborts", async () => {
    const behind = source({
      blockNumber: async () => 8n,
      block: async (n?: bigint) => ({
        number: n ?? 8n,
        timestamp: 1000n + (n ?? 8n),
        hash: H(Number(n ?? 8n)),
      }),
    });
    assert.equal(await crossChecked(source(), behind).blockNumber(), 8n);
    assert.equal((await crossChecked(source(), behind).block()).number, 8n);
    await assert.rejects(
      crossChecked(source(), source({ code: async () => Promise.reject(new Error("down")) })).code(
        A(1) as never,
        1n,
      ),
      /down/,
    );
  });
});

describe("K2 command line and results", () => {
  const run = async (...args: string[]): Promise<string> => {
    const child = promisify(execFile)(
      process.execPath,
      ["--import", "tsx", "src/cli/k2.ts", ...args],
      { cwd: TOOLS_DIR },
    );
    try {
      await child;
      return "exit 0";
    } catch (e) {
      return String((e as { stderr: string }).stderr);
    }
  };
  test("there is no --lock option, and the gate needs an independent second endpoint", async () => {
    assert.match(await run("gate", "--lock", A(1)), /Unknown option '--lock'/);
    assert.match(
      await run("gate", "--rpc", "https://a.example/x", "--second-rpc", "https://a.example/y"),
      /independent endpoint/,
    );
    assert.match(await run("gate", "--rpc", "https://a.example"), /--second-rpc is required/);
    assert.match(await run("transfer"), /usage/);
  });
  test("a hand-built result cannot prepare a transfer", async () => {
    await assert.rejects(
      prepareTransfer({ evidence: {} as never }),
      gate("K2-X", /not a gate result/),
    );
  });
  test("only an all-local run is recorded as local (K2-R7)", () => {
    assert.equal(tierOf("https://a.example", "https://b.example"), "T3");
    for (const local of ["http://127.0.0.1:8545", "http://localhost:1"]) {
      assert.equal(
        tierOf("https://a.example", local),
        "T3",
        "agreement with a remote chain is live",
      );
    }
    assert.equal(tierOf("http://127.0.0.1:8545", "http://localhost:1"), "T1");
  });
  test("a failed run is recorded as not authorised, and evidence is never overwritten", () => {
    const dir = mkdtempSync(join(tmpdir(), "qs-k2-"));
    try {
      const path = join(dir, "e.json");
      const context = {
        tier: "T1" as const,
        commit: "c",
        sources: ["a", "b"] as [string, string],
        utc: "u",
      };
      writeFailed(path, context, new K2Error("K2-7", "missing event"));
      const written = JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
      assert.equal(written["result"], "failed");
      assert.equal(written["gate"], "K2-7");
      assert.equal(written["transferAuthorised"], false);
      assert.throws(() => writeFailed(path, context, new Error("again")), /EEXIST/);
      const arm = join(dir, "arm.json");
      writeFailed(arm, context, new ArmingError("ARM-4 (deployment)", "wrong admin"));
      assert.equal(JSON.parse(readFileSync(arm, "utf8")).gate, "ARM-4 (deployment)");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
