// The demonstration-stack sender on a LOCAL anvil node (T1: mocked precompiles; the network identity check is
// replaced, because anvil is not diana; the window and REST answers are stand-ins). The signer is a test key derived
// from a public label: it exists only for this local chain. Nothing leaves this machine.
import assert from "node:assert/strict";
import { type ChildProcess, execFile, spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer as createHttpServer } from "node:http";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { after, before, describe, test } from "node:test";
import { promisify } from "node:util";
import { evmToQor } from "@qorechain/sdk";
import type { EvmWindow } from "@qorechain/sdk";
import {
  createPublicClient,
  createTestClient,
  createWalletClient,
  defineChain,
  encodeFunctionData,
  getAddress,
  http,
  keccak256,
  parseAbi,
  parseGwei,
  parseTransaction,
  toHex,
  type Address,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { loadBuild, loadPins } from "../../src/k2/artifacts.js";
import { K2Error } from "../../src/k2/error.js";
import { parseRecord } from "../../src/k2/record.js";
import { rpcEvidenceReader } from "../../src/k2/reader.js";
import { loadDemoBuild } from "../../src/demo/build.js";
import {
  type Broadcaster,
  type DemoSigner,
  executeArm,
  executeDeploy,
  dryRunPlan,
  fileJournal,
  httpBroadcaster,
  verifySigned,
} from "../../src/demo/execute.js";
import {
  type DemoDeps,
  DemoError,
  type DemoInputs,
  type DemoPlan,
  type DemoRecord,
  dryRun,
  LABEL,
  makePlan,
  windowNeed,
} from "../../src/demo/plan.js";
import { keyStatusReturn, TOOLS_DIR } from "../helpers.js";

const REPO = resolve(TOOLS_DIR, "..");
const PORT = await new Promise<number>((done) => {
  const probe = createServer();
  probe.listen(0, "127.0.0.1", () => {
    const address = probe.address() as { port: number };
    probe.close(() => done(address.port));
  });
});
const RPC = `http://127.0.0.1:${PORT}`;
const KEY_STATUS: Address = "0x0000000000000000000000000000000000000a02";
const VERIFY: Address = "0x0000000000000000000000000000000000000a01";
const chain = defineChain({
  id: 9800,
  name: "local anvil",
  nativeCurrency: { name: "QOR", symbol: "QOR", decimals: 18 },
  rpcUrls: { default: { http: [RPC] } },
});
const pub = createPublicClient({ chain, transport: http(RPC) });
const wallet = createWalletClient({ chain, transport: http(RPC) });
const tester = createTestClient({ chain, mode: "anvil", transport: http(RPC) });

// a throwaway account for the LOCAL chain only, derived from a public label
const account = privateKeyToAccount(
  keccak256(toHex("qorsentinel demo test deployer (local only)")),
);
const GUARDIAN: Address = getAddress("0x00000000000000000000000000000000000c0de9");
const KEY = toHex(Uint8Array.from({ length: 2592 }, (_, i) => (i * 13 + 5) & 0xff));
const ABI = parseAbi([
  "function setByInput()",
  "function respond(bytes input, bytes raw)",
  "function setOracle()",
  "function pqcKeyStatus(address) view returns (bool,uint8,bytes,bool)",
  "function owner() view returns (address)",
  "function deposit() payable",
]);

const b = loadDemoBuild(REPO, loadBuild(REPO), loadPins(REPO));
const reader = rpcEvidenceReader(RPC);
let anvil: ChildProcess;
let sends = 0;

const inputs: DemoInputs = {
  deployer: account.address,
  guardian: GUARDIAN,
  guardianKeyHash: keccak256(KEY),
  maxFeePerGas: parseGwei("150"),
  maxPriorityFeePerGas: parseGwei("1"),
};

/** What the stand-in window currently grants (tests change it). */
let windowTargets: Address[] = [];
let windowOverride: Partial<EvmWindow> = {};
let restNetwork = "qorechain-diana";
let sequenceOffset = 0n;
let balanceUqor = 100_000_000n;
let used: { txs: bigint; value: bigint } = { txs: 0n, value: 0n };
let currentPlan: { txs: bigint; value: bigint } = { txs: 5n, value: 722_000n };

const nativeWindow = async (): Promise<EvmWindow> => ({
  found: true,
  live: true,
  openedHeight: 1n,
  expiryHeight: 10_000n,
  maxTxs: currentPlan.txs,
  usedTxs: 0n,
  maxValue: currentPlan.value,
  usedValue: 0n,
  remainingBlocks: 250n,
  remainingTxs: currentPlan.txs - used.txs,
  remainingValue: currentPlan.value - used.value,
  nativeOnly: false,
  allowedTargets: windowTargets.map((t) => t.toLowerCase()),
  ...windowOverride,
});

const deps = (over: Partial<DemoDeps> = {}): DemoDeps => ({
  reader,
  evm: {
    pendingNonce: async (a) =>
      BigInt(await pub.getTransactionCount({ address: a, blockTag: "pending" })),
    gasPrice: () => pub.getGasPrice(),
  },
  native: {
    network: async () => restNetwork,
    account: async (address) => {
      assert.equal(address, evmToQor(account.address));
      const n = BigInt(await pub.getTransactionCount({ address: account.address }));
      return { accountNumber: 1n, sequence: n + sequenceOffset };
    },
    window: nativeWindow,
    balanceUqor: async () => balanceUqor,
  },
  clock: () => BigInt(Math.floor(Date.now() / 1000)),
  identity: async (r) => {
    if ((await r.chainId()) !== 9800n) throw new DemoError("not-sent", "not 9800");
  },
  ...over,
});

const signer: DemoSigner = {
  address: account.address,
  sign: (tx) => account.signTransaction(tx),
};
const broadcaster: Broadcaster = {
  sendRaw: async (raw) => {
    sends++;
    const tx = parseTransaction(raw);
    used = {
      txs: used.txs + 1n,
      value: used.value + (tx.gas! * tx.maxFeePerGas! + 10n ** 12n - 1n) / 10n ** 12n,
    };
    return httpBroadcaster(RPC).sendRaw(raw);
  },
};

const tmp = mkdtempSync(join(tmpdir(), "qs-demo-"));
let journalCount = 0;
const journal = () => fileJournal(join(tmp, `journal-${++journalCount}.jsonl`));

async function onFork(body: () => Promise<void>): Promise<void> {
  const id = await tester.snapshot();
  try {
    await body();
  } finally {
    await tester.revert({ id });
    windowOverride = {};
    windowTargets = [];
    restNetwork = "qorechain-diana";
    sequenceOffset = 0n;
    balanceUqor = 100_000_000n;
  }
}

const refuses = async (p: Promise<unknown>, re: RegExp, state = "not-sent"): Promise<void> => {
  await assert.rejects(p, (e) => {
    assert.ok(e instanceof DemoError || e instanceof K2Error, `unexpected ${String(e)}`);
    if (e instanceof DemoError) assert.equal(e.state, state, e.message);
    assert.match(e.message, re);
    return true;
  });
};

before(async () => {
  anvil = spawn(
    "anvil",
    [
      "--chain-id",
      "9800",
      "--port",
      String(PORT),
      "--host",
      "127.0.0.1",
      "--silent",
      "--base-fee",
      "0",
      "--gas-price",
      "1000000000",
      "--timestamp",
      String(Math.floor(Date.now() / 1000)),
    ],
    { stdio: "ignore" },
  );
  for (let i = 0; ; i++) {
    try {
      assert.equal(await pub.getChainId(), 9800);
      break;
    } catch (e) {
      if (i > 100) throw e;
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  const mock = (
    JSON.parse(
      readFileSync(
        resolve(REPO, "contracts/out/MockPqcPrecompile.sol/MockPqcPrecompile.json"),
        "utf8",
      ),
    ) as { deployedBytecode: { object: Hex } }
  ).deployedBytecode.object;
  for (const address of [VERIFY, KEY_STATUS]) await tester.setCode({ address, bytecode: mock });
  const [funder] = await wallet.getAddresses();
  const send = async (to: Address, data: Hex) => {
    const hash = await wallet.sendTransaction({ account: funder!, to, data });
    await pub.waitForTransactionReceipt({ hash });
  };
  await send(VERIFY, encodeFunctionData({ abi: ABI, functionName: "setOracle" }));
  await send(KEY_STATUS, encodeFunctionData({ abi: ABI, functionName: "setByInput" }));
  await send(
    KEY_STATUS,
    encodeFunctionData({
      abi: ABI,
      functionName: "respond",
      args: [
        encodeFunctionData({ abi: ABI, functionName: "pqcKeyStatus", args: [GUARDIAN] }),
        keyStatusReturn(true, 1, KEY, true),
      ],
    }),
  );
  await tester.setBalance({ address: account.address, value: 10n ** 20n });
});
after(() => {
  anvil.kill();
  rmSync(tmp, { recursive: true, force: true });
});

const planDeploy = async (): Promise<DemoPlan> => {
  windowTargets = [];
  const plan = await makePlan(deps(), b, inputs, "deploy");
  currentPlan = { txs: BigInt(plan.window.txs), value: BigInt(plan.window.valueUqor) };
  used = { txs: 0n, value: 0n };
  return plan;
};

describe("demonstration-stack sender", () => {
  let record: DemoRecord;

  test("dry run and deployment preconditions refuse every mismatch, with nothing sent", async () => {
    const plan = await planDeploy();
    assert.equal(plan.label, LABEL);
    assert.deepEqual(
      plan.txs.map((t) => t.step),
      ["v1", "v2", "malicious", "proxy", "lock"],
    );
    const report = await dryRun(deps(), b, plan);
    assert.equal(report.sent, false);

    const check = (over: Partial<DemoDeps>, re: RegExp, p: DemoPlan = plan) =>
      refuses(dryRun(deps(over), b, p), re);
    // network identity
    await check(
      { identity: async () => Promise.reject(new DemoError("not-sent", "not diana")) },
      /not diana/,
    );
    restNetwork = "qorechain-vladi";
    await check({}, /REST node is on/);
    restNetwork = "qorechain-diana";
    // pins
    const tampered = {
      ...b,
      maliciousPins: { ...b.maliciousPins, runtimeKeccak256: keccak256("0x01") },
    };
    await refuses(dryRun(deps(), tampered, plan), /MaliciousV2 build differs/);
    const creationPin = {
      ...b,
      maliciousPins: { ...b.maliciousPins, creationKeccak256: keccak256("0x02") },
    };
    await refuses(dryRun(deps(), creationPin, plan), /MaliciousV2 build differs/);
    // plan contents are re-derived: any change is refused
    for (const change of [
      (p: DemoPlan) => (p.txs[0]!.data = `${p.txs[0]!.data}00` as Hex),
      (p: DemoPlan) => (p.txs[1]!.gas = "9000000"),
      (p: DemoPlan) => (p.txs[3]!.to = account.address),
      (p: DemoPlan) => (p.txs[4]!.nonce = "77"),
      (p: DemoPlan) => (p.txs[2]!.value = "1" as "0"),
      (p: DemoPlan) => (p.window.valueUqor = "1"),
      (p: DemoPlan) => (p.notAfter = "99999999999"),
      (p: DemoPlan) => (p.deployer = GUARDIAN),
    ]) {
      const copy = structuredClone(plan);
      change(copy);
      await refuses(dryRun(deps(), b, copy), /plan|guardian/);
    }
    // expiry and block binding
    await check({ clock: () => BigInt(plan.notAfter) + 1n }, /expired|differs from this clock/);
    const wrongBlock = structuredClone(plan);
    wrongBlock.planBlock.hash = `0x${"ab".repeat(32)}`;
    await refuses(dryRun(deps(), b, wrongBlock), /not canonical/);
    // account sequence
    sequenceOffset = 1n;
    await check({}, /in flight/);
    sequenceOffset = 0n;
    // window scope and size
    windowTargets = [account.address];
    await check({}, /window/);
    windowTargets = [];
    for (const [over, re] of [
      [{ found: false, live: false }, /window is none/],
      [{ remainingTxs: 4n }, /only 4 transactions/],
      [{ remainingValue: 10n }, /only 10 uqor/],
      [{ remainingBlocks: 10n }, /only 10 blocks/],
      [{ nativeOnly: true }, /native transfers only/],
      [{ remainingTxs: 8n }, /more transactions than needed/],
      [{ remainingValue: 5_000_000n }, /more value than needed/],
    ] as const) {
      windowOverride = over;
      await check({}, re);
    }
    windowOverride = {};
    // funds and fee budget
    balanceUqor = 10n;
    await check({}, /balance 10 uqor/);
    balanceUqor = 100_000_000n;
    await check(
      { evm: { pendingNonce: deps().evm.pendingNonce, gasPrice: async () => parseGwei("151") } },
      /gas price/,
    );
    await refuses(
      makePlan(deps(), b, { ...inputs, maxFeePerGas: parseGwei("301") }, "deploy"),
      /maxFeePerGas/,
    );
    await refuses(
      makePlan(deps(), b, { ...inputs, guardian: account.address }, "deploy"),
      /guardian/,
    );
    await refuses(
      makePlan(deps(), b, { ...inputs, guardianKeyHash: `0x${"22".repeat(32)}` }, "deploy"),
      /fingerprinted/,
    );
    assert.equal(sends, 0);
    assert.equal(await pub.getTransactionCount({ address: account.address }), 0, "nothing sent");
  });

  test("an expired plan is refused although the head and this clock agree", async () => {
    await onFork(async () => {
      const plan = await planDeploy();
      await tester.increaseTime({ seconds: 301 });
      await tester.mine({ blocks: 1 });
      const head = (await pub.getBlock()).timestamp;
      await refuses(dryRun(deps({ clock: () => head }), b, plan), /the plan has expired/);
    });
  });

  test("a signer that alters the transaction, or another key, sends nothing", async () => {
    const plan = await planDeploy();
    const alter = (change: object): DemoSigner => ({
      address: account.address,
      sign: (tx) => account.signTransaction({ ...tx, ...change }),
    });
    const other = privateKeyToAccount(keccak256(toHex("another local test key")));
    for (const bad of [
      alter({ data: "0x6000" }),
      alter({ to: GUARDIAN }),
      alter({ value: 1n }),
      alter({ nonce: 5 }),
      alter({ gas: 1_000_000n }),
      alter({ maxFeePerGas: parseGwei("200") }),
      alter({ chainId: 1 }),
      {
        address: account.address,
        sign: (tx: Parameters<DemoSigner["sign"]>[0]) => other.signTransaction(tx),
      },
      { address: account.address, sign: async () => "0x00" as Hex },
    ]) {
      await refuses(
        executeDeploy(deps(), b, plan, bad, broadcaster, journal()),
        /nothing was sent/,
      );
    }
    await refuses(
      executeDeploy(deps(), b, plan, { ...signer, address: GUARDIAN }, broadcaster, journal()),
      /not the planned deployer/,
    );
    assert.equal(sends, 0);
    // verifySigned accepts exactly the planned bytes
    const t = plan.txs[0]!;
    const raw = await account.signTransaction({
      type: "eip1559",
      chainId: 9800,
      nonce: Number(t.nonce),
      data: t.data,
      gas: BigInt(t.gas),
      maxFeePerGas: parseGwei("150"),
      maxPriorityFeePerGas: parseGwei("1"),
    });
    assert.equal(parseTransaction(raw).type, "eip1559");
    assert.equal(await verifySigned(raw, t, plan), keccak256(raw));
  });

  test("any doubt after the hand-over is outcome-unknown: one send, never a resend", async () => {
    await onFork(async () => {
      const plan = await planDeploy();
      for (const [lie, why] of [
        [
          async (): Promise<Hex> => {
            throw new Error("timeout");
          },
          /did not accept it clearly/,
        ],
        [async (): Promise<Hex> => `0x${"cd".repeat(32)}`, /answered about another transaction/],
      ] as const) {
        let calls = 0;
        const bad: Broadcaster = {
          sendRaw: async () => {
            calls++;
            return lie();
          },
        };
        const path = join(tmp, `unknown-${++journalCount}.jsonl`);
        await refuses(
          executeDeploy(deps(), b, plan, signer, bad, fileJournal(path), {
            receiptTimeoutMs: 600,
            pollMs: 100,
          }),
          why,
          "outcome-unknown",
        );
        assert.equal(calls, 1, "handed over exactly once");
        const lines = readFileSync(path, "utf8")
          .trim()
          .split("\n")
          .map((l) => JSON.parse(l));
        assert.equal(lines[0].event, "sending", "the hash was journalled before the send");
        assert.match(lines[0].hash, /^0x[0-9a-f]{64}$/);
      }
      // a receipt that never appears
      let calls = 0;
      const swallowed: Broadcaster = {
        sendRaw: async (raw) => {
          calls++;
          return keccak256(raw);
        },
      };
      await refuses(
        executeDeploy(deps(), b, plan, signer, swallowed, journal(), {
          receiptTimeoutMs: 600,
          pollMs: 100,
        }),
        /no readable receipt/,
        "outcome-unknown",
      );
      assert.equal(calls, 1);
      // an existing journal is refused, so a run is never repeated silently
      const used = join(tmp, "used.jsonl");
      writeFileSync(used, "x");
      assert.throws(() => fileJournal(used), /EEXIST/);
    });
  });

  test("the full deployment runs once on the local node and is recorded as a demonstration stack only", async () => {
    const plan = await planDeploy();
    const before = sends;
    record = await executeDeploy(deps(), b, plan, signer, broadcaster, journal());
    assert.equal(sends - before, 5);
    assert.equal(record.k2Gated, false);
    assert.equal(record.label, LABEL);
    // the K2 gate cannot take this record
    assert.throws(() => parseRecord(record), K2Error);
    // the plan cannot be replayed: the sequence has moved on
    await refuses(
      executeDeploy(deps(), b, plan, signer, broadcaster, journal()),
      /next nonce|expired/,
    );
    assert.equal(sends - before, 5, "nothing resent");
  });

  const planArm = async (r: DemoRecord = record): Promise<DemoPlan> => {
    windowTargets = [r.proxyAdmin];
    const need = windowNeed(
      [{ step: "arm", nonce: "0", to: r.proxyAdmin, data: "0x", value: "0", gas: "60000" }],
      inputs.maxFeePerGas,
    );
    currentPlan = { txs: need.txs, value: need.valueUqor };
    used = { txs: 0n, value: 0n };
    return makePlan(deps(), b, inputs, "arm", r);
  };

  test("arming refuses a wrong record, a funded vault, a wrong window scope and a replaced admin", async () => {
    const owner = () =>
      pub.readContract({ address: record.proxyAdmin, abi: ABI, functionName: "owner" });
    const plan = await planArm();
    assert.equal(plan.txs[0]!.to, record.proxyAdmin);
    // the record's admin must be the demo proxy's own
    await refuses(
      planArm({ ...record, proxyAdmin: GUARDIAN }),
      /ProxyAdmin is not the demo proxy's own/,
    );
    // another stack's lock in the record: the creation transaction does not match
    const swapped = structuredClone(record);
    swapped.creations.lock = swapped.creations.v2;
    const swappedPlan = await planArm(swapped);
    await refuses(
      executeArm(deps(), b, swappedPlan, signer, broadcaster, journal()),
      /does not match its creation|differs/,
    );
    // an unscoped (or differently scoped) window is refused
    windowTargets = [];
    await refuses(executeArm(deps(), b, plan, signer, broadcaster, journal()), /UNSCOPED|window/);
    windowTargets = [GUARDIAN];
    await refuses(
      executeArm(deps(), b, plan, signer, broadcaster, journal()),
      /window scope differs/,
    );
    windowTargets = [record.proxyAdmin];
    // native value that never went through deposit() (totalDeposits stays 0) still counts as value
    await onFork(async () => {
      windowTargets = [record.proxyAdmin];
      await tester.setBalance({ address: record.creations.proxy.address, value: 1n });
      await refuses(
        executeArm(deps(), b, await planArm(), signer, broadcaster, journal()),
        /holds value/,
      );
    });
    // a vault that holds value is not disposable
    await onFork(async () => {
      windowTargets = [record.proxyAdmin];
      const [funder] = await wallet.getAddresses();
      const hash = await wallet.sendTransaction({
        account: funder!,
        to: record.creations.proxy.address,
        data: encodeFunctionData({ abi: ABI, functionName: "deposit" }),
        value: 1n,
      });
      await pub.waitForTransactionReceipt({ hash });
      await refuses(
        executeArm(deps(), b, await planArm(), signer, broadcaster, journal()),
        /holds value/,
      );
    });
    assert.equal(await owner(), account.address, "still owned by the deployer");
  });

  test("the arm dry run also runs the arming checks, without sending", async () => {
    const plan = await planArm();
    const before = sends;
    const report = await dryRunPlan(deps(), b, plan);
    assert.ok("armingChecks" in report && report.armingChecks.some((c) => c.startsWith("ARM-8b")));
    const bad = structuredClone(plan);
    bad.record!.guardianKeyHash = `0x${"33".repeat(32)}`;
    await refuses(dryRunPlan(deps(), b, bad), /differ|record/);
    assert.equal(sends, before);
  });

  test("arming transfers only the demonstration ProxyAdmin, once, after ARM-1…ARM-8b, then ARM-10/11", async () => {
    const plan = await planArm();
    const before = sends;
    const result = await executeArm(deps(), b, plan, signer, broadcaster, journal());
    assert.equal(sends - before, 1);
    assert.ok(result.before.checks.some((c) => c.check.startsWith("ARM-8b")));
    assert.ok(result.after.checks.some((c) => c.check.startsWith("ARM-11")));
    assert.equal(
      await pub.readContract({ address: record.proxyAdmin, abi: ABI, functionName: "owner" }),
      record.creations.lock.address,
    );
    await refuses(
      executeArm(deps(), b, plan, signer, broadcaster, journal()),
      /ARM-|next nonce|expired|owner/,
    );
    assert.equal(sends - before, 1, "never resent");
  });

  test("a check failing after the transfer is reported as already transferred, never as not-sent", async () => {
    await onFork(async () => {
      // a second demonstration stack, armed while the verifier goes bad right after the transfer
      const second = await planDeploy();
      const r2 = await executeDeploy(deps(), b, second, signer, broadcaster, journal());
      const plan = await planArm(r2);
      const breaking: Broadcaster = {
        sendRaw: async (raw) => {
          const hash = await broadcaster.sendRaw(raw);
          await tester.setCode({ address: VERIFY, bytecode: "0x" }); // the precompile stops answering
          return hash;
        },
      };
      await refuses(
        executeArm(deps(), b, plan, signer, breaking, journal()),
        /was transferred .* but a check after it failed/,
        "failed-on-chain",
      );
    });
  });

  test("the broadcaster makes exactly one request: no retry on an error, a hang or a redirect", async () => {
    let requests = 0;
    let mode: "500" | "error" | "hang" | "redirect" = "500";
    // a redirect target that WOULD answer with a transaction hash
    let followed = 0;
    const target = createHttpServer((_q, res) => {
      followed++;
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ jsonrpc: "2.0", id: 1, result: `0x${"ee".repeat(32)}` }));
    });
    await new Promise<void>((ok) => target.listen(0, "127.0.0.1", ok));
    const targetUrl = `http://127.0.0.1:${(target.address() as { port: number }).port}`;
    const server = createHttpServer((_q, res) => {
      requests++;
      if (mode === "hang") return;
      if (mode === "redirect") {
        res.statusCode = 307;
        res.setHeader("location", targetUrl);
        res.end();
        return;
      }
      res.statusCode = mode === "500" ? 500 : 200;
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ jsonrpc: "2.0", id: 1, error: { code: -32000, message: "nope" } }));
    });
    await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
    const url = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    try {
      for (mode of ["500", "error", "hang", "redirect"] as const) {
        requests = 0;
        await assert.rejects(httpBroadcaster(url, 500).sendRaw("0x02"), mode);
        assert.equal(requests, 1, `${mode}: exactly one request`);
      }
      assert.equal(followed, 0, "the redirect was not followed");
    } finally {
      for (const s of [server, target]) {
        s.closeAllConnections();
        await new Promise<void>((ok) => s.close(() => ok()));
      }
    }
  });

  test("a run that stops midway says that earlier steps were sent", async () => {
    await onFork(async () => {
      const plan = await planDeploy();
      let n = 0;
      const stopping: Broadcaster = {
        sendRaw: async (raw) => {
          const hash = await broadcaster.sendRaw(raw);
          if (++n === 2) balanceUqor = 0n; // the third step's funds check now fails
          return hash;
        },
      };
      await refuses(
        executeDeploy(deps(), b, plan, signer, stopping, journal()),
        /stopped before malicious; 2 earlier step\(s\) WERE sent/,
      );
      assert.equal(n, 2);
    });
  });

  test("the command line refuses live sending and a node that is not diana", async () => {
    const run = async (args: string[]): Promise<string> => {
      try {
        const r = await promisify(execFile)(
          process.execPath,
          ["--import", "tsx", "src/cli/demo.ts", ...args],
          { cwd: TOOLS_DIR },
        );
        return `0 ${r.stdout}`;
      } catch (e) {
        return String((e as { stderr: string }).stderr);
      }
    };
    for (const flag of ["--broadcast", "--key-file=x", "--private-key", "--send"]) {
      assert.match(await run(["check", flag]), /live sending is not enabled/);
    }
    const fp = join(tmp, "fp.json");
    writeFileSync(
      fp,
      JSON.stringify({
        schema: "qorsentinel.guardian-fingerprint/v1",
        network: "qorechain-diana",
        guardianEvm: GUARDIAN,
        algorithmId: 1,
        publicKeyBytes: 2592,
        publicKeyKeccak256: keccak256(KEY),
      }),
    );
    const out = join(tmp, "plan.json");
    const text = await run([
      "plan",
      "--phase",
      "deploy",
      "--deployer",
      account.address,
      "--guardian",
      GUARDIAN,
      "--fingerprint",
      fp,
      "--rpc",
      RPC,
      "--rest",
      RPC,
      "--out",
      out,
    ]);
    assert.match(text, /anchor block|not on diana/);
    assert.match(await run(["budget", "--phase", "deploy"]), /window budget \d+ uqor/);
    assert.match(await run(["budget", "--phase", "arm"]), /DISPOSABLE DEMONSTRATION STACK/);
  });
});
