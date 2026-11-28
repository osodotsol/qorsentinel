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
  http,
  keccak256,
  parseAbi,
  parseEther,
  parseGwei,
  parseTransaction,
  toHex,
  type Address,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { upgradeMessage } from "../../src/approval-message.js";
import { type PreparedApproval, signApproval, type SignedApproval } from "../../src/approve.js";
import { approvalGate, confirmationPhrase, loadDemoSigner } from "../../src/demo/live.js";
import {
  buildEvidence,
  dryRunScenarios,
  executeLv08,
  executeScenarios,
  rpcScenarioIo,
  type RunFile,
  type RunMeta,
  RUN_SCHEMA,
  type ScenarioEvidence,
  type ScenarioRun,
} from "../../src/demo/scenarios.js";
import { loadBuild, loadPins } from "../../src/k2/artifacts.js";
import { K2Error } from "../../src/k2/error.js";
import { parseRecord } from "../../src/k2/record.js";
import { rpcEvidenceReader } from "../../src/k2/reader.js";
import { loadDemoBuild } from "../../src/demo/build.js";
import {
  type Broadcaster,
  type DemoSigner,
  DeployStopped,
  executeArm,
  executeDeploy,
  dryRunPlan,
  fileJournal,
  httpBroadcaster,
  type Journal,
  saveResult,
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
  parseDemoRecord,
  windowNeed,
} from "../../src/demo/plan.js";
import { keyStatusReturn, makeTestKey, secretStrings, TOOLS_DIR } from "../helpers.js";

const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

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
// a deterministic ML-DSA-87 test key, public by construction: local node only
const guardianKey = makeTestKey({}, "qorsentinel demo guardian (local only)");
const GUARDIAN: Address = guardianKey.evm;
const KEY = toHex(guardianKey.publicKey);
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
  ...rpcScenarioIo(RPC),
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
      value:
        used.value + ((tx.value ?? 0n) + tx.gas! * tx.maxFeePerGas! + 10n ** 12n - 1n) / 10n ** 12n,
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
  guardianKey.cleanup();
});

const planDeploy = async (): Promise<DemoPlan> => {
  // anvil mines only on demand: after a slow test its head can lag this clock by more than the 120 s the sender
  // accepts, which the sender rightly refuses. A fresh block keeps the test about the plan, not the idle time.
  await tester.mine({ blocks: 1 });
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
      // review 2026-11-27 DR-01: moving the plan block's time and the expiry together must not extend the plan
      const extended = structuredClone(plan);
      extended.planBlock.timestamp = (BigInt(plan.planBlock.timestamp) + 600n).toString();
      extended.notAfter = (BigInt(plan.notAfter) + 600n).toString();
      await refuses(dryRun(deps({ clock: () => head }), b, extended), /plan's block time/);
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

  /** A genuine ML-DSA-87 approval of V1->V2 for the armed stack, which the mock verifier is told to accept. */
  async function approve(
    change: Partial<PreparedApproval["fields"]> = {},
  ): Promise<SignedApproval> {
    const calldata = encodeFunctionData({
      abi: parseAbi(["function initializeV2(uint256 cap_)"]),
      functionName: "initializeV2",
      args: [parseEther("1")],
    });
    const head = await pub.getBlock();
    const fields: PreparedApproval["fields"] = {
      evmChainId: 9800n,
      lock: record.creations.lock.address,
      proxy: record.creations.proxy.address,
      implementation: record.creations.v2.address,
      implementationCodehash: keccak256(b.build.v2.runtime),
      calldataHash: keccak256(calldata),
      nonce: 0n,
      deadline: head.timestamp + 3600n,
      ...change,
    };
    const message = upgradeMessage(fields);
    const approval = signApproval(
      { fields, calldata, guardian: GUARDIAN, guardianKeyHash: keccak256(KEY), message, text: "" },
      {
        evmAddress: GUARDIAN,
        publicKeyHash: keccak256(KEY),
        publicKey: guardianKey.publicKey,
        secretKey: guardianKey.secretKey,
      } as Parameters<typeof signApproval>[1],
    );
    const [funder] = await wallet.getAddresses();
    const input = encodeFunctionData({
      abi: parseAbi(["function pqcVerify(bytes pubkey, bytes signature, bytes message)"]),
      functionName: "pqcVerify",
      args: [KEY, approval.signature, approval.message],
    });
    const hash = await wallet.sendTransaction({
      account: funder!,
      to: VERIFY,
      data: encodeFunctionData({
        abi: parseAbi(["function accept(bytes input)"]),
        functionName: "accept",
        args: [input],
      }),
    });
    await pub.waitForTransactionReceipt({ hash });
    return approval;
  }

  /** A plan for an operations phase, with the stand-in window set to exactly what it asks for. */
  async function planPhase(phase: "scenarios" | "lv08", a?: SignedApproval): Promise<DemoPlan> {
    const plan = await makePlan(deps(), b, inputs, phase, record, a);
    windowTargets = plan.window.targets;
    currentPlan = { txs: BigInt(plan.window.txs), value: BigInt(plan.window.valueUqor) };
    used = { txs: 0n, value: 0n };
    return plan;
  }

  const implementationSlot = () =>
    pub.getStorageAt({
      address: record.creations.proxy.address,
      slot: "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc",
    });

  test("scenario planning refuses a foreign approval and anything but this demonstration stack", async () => {
    await onFork(async () => {
      const good = await approve();
      const before = sends;
      for (const [change, why] of [
        [{ lock: record.creations.v1.address }, /not for this demonstration stack: lock/],
        [{ proxy: record.creations.v1.address }, /stack: proxy/],
        [{ implementation: record.creations.malicious.address }, /stack: implementation/],
        [{ nonce: 1n }, /stack: nonce/],
        [{ deadline: (await pub.getBlock()).timestamp + 60n }, /expires too soon/],
      ] as const) {
        const bad = await approve(change);
        await refuses(planPhase("scenarios", bad), why);
      }
      const forged = { ...good, signature: `0x${"11".repeat(4627)}` as Hex };
      await refuses(planPhase("scenarios", forged), /approval is invalid/);
      await refuses(makePlan(deps(), b, inputs, "scenarios", record), /signed approval/);
      // a K2 record is not accepted
      await refuses(
        makePlan(deps(), b, inputs, "lv08", { schema: "qorsentinel.k2-record/v1" } as never),
        /not a demonstration record/,
      );

      const plan = await planPhase("scenarios", good);
      // a stack whose vault owner is not the marker (a real deployment) is refused
      const unmarked = {
        ...reader,
        call: async (from: Address, to: Address, data: Hex, block: bigint) =>
          data === encodeFunctionData({ abi: ABI, functionName: "owner" }) &&
          to === record.creations.proxy.address
            ? { reverted: false, data: `0x${account.address.slice(2).padStart(64, "0")}` as Hex }
            : reader.call(from, to, data, block),
      };
      await refuses(
        executeScenarios(deps({ reader: unmarked }), b, plan, signer, broadcaster, journal()),
        /demonstration marker/,
      );
      // the LV-08 path and its dry run rely on the provenance check alone
      const narrow = await planPhase("lv08");
      await refuses(
        executeLv08(deps({ reader: unmarked }), b, narrow, signer, broadcaster, journal()),
        /demonstration marker/,
      );
      await refuses(dryRunPlan(deps({ reader: unmarked }), b, narrow), /demonstration marker/);
      // review 2026-11-27 DR-02: the ProxyAdmin is derived from the proxy, never taken from the record
      for (const phase of ["scenarios", "lv08"] as const) {
        await refuses(
          makePlan(
            deps(),
            b,
            inputs,
            phase,
            { ...record, proxyAdmin: record.creations.v1.address },
            good,
          ),
          /ProxyAdmin/,
        );
      }
      await planPhase("scenarios", good);
      // a record pointing at contracts this sender did not create
      const swapped = structuredClone(plan);
      swapped.record!.creations.v1 = swapped.record!.creations.v2;
      await assert.rejects(
        executeScenarios(deps(), b, swapped, signer, broadcaster, journal()),
        DemoError,
      );
      // more value in the vault than the demonstration deposit
      await tester.setBalance({
        address: record.creations.proxy.address,
        value: parseEther("0.02"),
      });
      await refuses(
        executeScenarios(deps(), b, plan, signer, broadcaster, journal()),
        /more than the demonstration deposit/,
      );
      assert.equal(sends, before, "nothing sent");
    });
  });

  test("the scenario dry run simulates and verifies without sending", async () => {
    await onFork(async () => {
      const plan = await planPhase("scenarios", await approve());
      const before = sends;
      assert.equal(BigInt(plan.notAfter) - BigInt(plan.planBlock.timestamp), 900n);
      const report = await dryRunScenarios(deps(), b, plan);
      assert.equal(sends, before);
      assert.equal(report.sent, false);
      assert.deepEqual(
        report.calls.map((c) => [c.id, c.actual]),
        [
          ["LV-01-offline", "true"],
          ["LV-01", "true"],
          ["LV-01-negative", "false"],
        ],
      );
      assert.deepEqual(
        report.simulations.map((x) => x.id),
        ["D0", "LV-03", "LV-04", "LV-05", "LV-06", "LV-02"],
      );
      assert.ok(report.simulations.every((x) => x.matches));
    });
  });

  test("an unexpected simulation or a verifier that rejects the guardian stops with nothing sent", async () => {
    await onFork(async () => {
      const plan = await planPhase("scenarios", await approve());
      const before = sends;
      const wrong = deps({ simulate: async () => ({ reverted: true, data: "0xdeadbeef" }) });
      const run = await executeScenarios(wrong, b, plan, signer, broadcaster, journal());
      assert.equal(run.result, "failed");
      assert.match(run.error!, /D0: the simulation gives reverted .*nothing sent/);
      assert.equal(run.scenarios.length, 0);
      await tester.setCode({ address: VERIFY, bytecode: "0x600060005260206000f3" }); // always false
      const rejected = await executeScenarios(deps(), b, plan, signer, broadcaster, journal());
      assert.equal(rejected.result, "failed");
      assert.match(rejected.error!, /verification calls did not match/);
      assert.equal(sends, before, "nothing sent");
    });
  });

  test("an attack that succeeds on chain is recorded as it happened and stops the run", async () => {
    await onFork(async () => {
      const plan = await planPhase("scenarios", await approve());
      const before = sends;
      let n = 0;
      // after the simulation of LV-04 and before it is mined, the verifier starts accepting everything
      const sabotaged: Broadcaster = {
        sendRaw: async (raw) => {
          if (++n === 3) {
            await tester.setCode({ address: VERIFY, bytecode: "0x600160005260206000f3" });
          }
          return broadcaster.sendRaw(raw);
        },
      };
      const run = await executeScenarios(deps(), b, plan, signer, sabotaged, journal());
      assert.equal(run.result, "failed");
      const last = run.scenarios.at(-1)!;
      assert.equal(last.id, "LV-04");
      assert.equal(last.expected.outcome, "reverted");
      assert.equal(last.actual.outcome, "success");
      assert.equal(last.matches, false);
      assert.ok(last.changed.includes("implementation"));
      assert.match(run.error!, /^LV-04: actual differs from expected; stopped$/);
      assert.equal(sends - before, 3, "no further transaction after the mismatch");
    });
  });

  test("the expected outcome with an unexpected state change is a mismatch", async () => {
    // a third party's 1 wei deposit lands before the n-th transaction of the run
    for (const [nth, id, outcome] of [
      [2, "LV-03", "reverted"], // an extra changed field
      [1, "D0", "success"], // the expected fields, wrong amounts
    ] as const) {
      await onFork(async () => {
        const plan = await planPhase("scenarios", await approve());
        let n = 0;
        const crowded: Broadcaster = {
          sendRaw: async (raw) => {
            if (++n === nth) {
              const [funder] = await wallet.getAddresses();
              const hash = await wallet.sendTransaction({
                account: funder!,
                to: record.creations.proxy.address,
                data: encodeFunctionData({ abi: ABI, functionName: "deposit" }),
                value: 1n,
              });
              await pub.waitForTransactionReceipt({ hash });
            }
            return broadcaster.sendRaw(raw);
          },
        };
        const run = await executeScenarios(deps(), b, plan, signer, crowded, journal());
        const last = run.scenarios.at(-1)!;
        assert.deepEqual([last.id, last.actual.outcome, last.matches], [id, outcome, false]);
        assert.equal(run.result, "failed");
      });
    }
  });

  test("evidence that cannot be read after mining says the transaction was sent", async () => {
    await onFork(async () => {
      const plan = await planPhase("scenarios", await approve());
      const before = sends;
      const blind = deps({
        receiptCost: async () => {
          throw new Error("gone");
        },
      });
      const run = await executeScenarios(blind, b, plan, signer, broadcaster, journal());
      assert.equal(run.result, "failed");
      assert.match(run.error!, /D0: 0x[0-9a-f]{64} WAS mined .*Do NOT resend/);
      assert.equal(sends - before, 1);
    });
  });

  test("an unclear answer during a scenario is never resent", async () => {
    await onFork(async () => {
      const plan = await planPhase("scenarios", await approve());
      let calls = 0;
      const silent: Broadcaster = {
        sendRaw: async () => {
          calls++;
          throw new Error("timeout");
        },
      };
      const run = await executeScenarios(deps(), b, plan, signer, silent, journal());
      assert.equal(run.result, "failed");
      assert.match(run.error!, /Do NOT resend/);
      assert.equal(calls, 1);
    });
  });

  test("a final state that cannot be read still returns the evidence of every sent transaction", async () => {
    // review 2026-11-27 DR-03: a failing LV-09 read must not discard eight mined transactions
    await onFork(async () => {
      const plan = await planPhase("scenarios", await approve());
      const before = sends;
      const blind = {
        ...reader,
        call: async (from: Address, to: Address, data: Hex, block: bigint) =>
          data === "0x200d2ed2" // status()
            ? Promise.reject(new Error("endpoint gone"))
            : reader.call(from, to, data, block),
      };
      const run = await executeScenarios(
        deps({ reader: blind }),
        b,
        plan,
        signer,
        broadcaster,
        journal(),
      );
      assert.equal(sends - before, 8);
      assert.equal(run.result, "failed");
      assert.match(run.error!, /LV-09: .*could not be read.*WERE sent/);
      assert.equal(run.scenarios.length, 8);
      assert.ok(run.scenarios.every((x) => x.matches && /^0x[0-9a-f]{64}$/.test(x.actual.txHash!)));
    });
  });

  let scenarioRun: ScenarioRun;
  let lv08Result: ScenarioEvidence;
  const windowRefusal = new Error(
    "the transaction does not admit this transaction: the window does not list " +
      "0x000000000000000000000000000000000000dEaD as an allowed recipient",
  );

  test("all scenarios run once: attacks refused, the approved upgrade succeeds, state recorded", async () => {
    const plan = await planPhase("scenarios", await approve());
    const before = sends;
    const path = join(tmp, "scenarios.jsonl");
    scenarioRun = await executeScenarios(deps(), b, plan, signer, broadcaster, fileJournal(path));
    assert.equal(scenarioRun.result, "passed", scenarioRun.error);
    assert.equal(sends - before, 8);
    console.log(
      `scenario gas used: ${scenarioRun.scenarios.map((x) => `${x.id}=${x.actual.gasUsed}`).join(" ")}`,
    );
    assert.deepEqual(
      scenarioRun.scenarios.map((x) => [x.id, x.actual.outcome, x.actual.errorName]),
      [
        ["D0", "success", undefined],
        ["LV-03", "reverted", "OwnableUnauthorizedAccount"],
        ["LV-04", "reverted", "InvalidPqcSignature"],
        ["LV-05", "reverted", "InvalidPqcSignature"],
        ["LV-06", "reverted", "InvalidPqcSignature"],
        ["LV-02", "success", undefined],
        ["LV-10", "reverted", "InvalidInitialization"],
        ["LV-07", "reverted", "InvalidPqcSignature"],
      ],
    );
    for (const x of scenarioRun.scenarios) {
      assert.ok(x.matches, x.id);
      assert.match(x.actual.txHash!, /^0x[0-9a-f]{64}$/);
      assert.equal(
        BigInt(x.actual.feeWei!),
        BigInt(x.actual.gasUsed!) * BigInt(x.actual.effectiveGasPriceWei!),
      );
      if (x.actual.outcome === "reverted") assert.deepEqual(x.changed, [], x.id);
    }
    const upgrade = scenarioRun.scenarios[5]!;
    assert.equal(upgrade.stateBefore.version, "1");
    assert.equal(upgrade.stateAfter.version, "2");
    assert.equal(upgrade.stateBefore.depositCap, null);
    assert.equal(upgrade.stateAfter.depositCap, parseEther("1").toString());
    assert.equal(upgrade.stateAfter.totalDeposits, parseEther("0.01").toString(), "preserved");
    assert.equal(scenarioRun.calls.at(-1)!.id, "LV-09");
    assert.ok(scenarioRun.calls.every((c) => c.matches));
    assert.match(
      (await implementationSlot())!,
      new RegExp(record.creations.v2.address.slice(2), "i"),
    );
    const text = readFileSync(path, "utf8") + JSON.stringify(scenarioRun);
    for (const secret of secretStrings(guardianKey)) assert.ok(!text.includes(secret));
    // the same plan cannot run again
    await assert.rejects(
      executeScenarios(deps(), b, plan, signer, broadcaster, journal()),
      DemoError,
    );
    assert.equal(sends - before, 8, "nothing resent");
  });

  test("LV-08 passes only on the scope refusal with an unchanged nonce", async () => {
    const plan = await planPhase("lv08");
    assert.deepEqual(plan.window.targets, [record.creations.lock.address]);
    let calls = 0;
    const answering = (f: (raw: Hex) => Promise<Hex>): Broadcaster => ({
      sendRaw: async (raw) => {
        calls++;
        return f(raw);
      },
    });
    const run = (b2: Broadcaster, over: Partial<DemoDeps> = {}) =>
      executeLv08(deps(over), b, plan, signer, b2, journal(), { settleMs: 0 });
    // a window that is not narrowed to the lock: nothing handed over
    windowTargets = [record.creations.lock.address, account.address];
    await refuses(run(answering(async (r) => keccak256(r))), /window/);
    assert.equal(calls, 0);
    windowTargets = plan.window.targets;
    // any other error, an exhausted window or a refusal about another recipient proves nothing
    for (const e of [
      new Error("timeout"),
      new Error("EVM authorisation window exhausted"),
      new Error(windowRefusal.message.replace("dEaD", "bEEF")),
    ]) {
      await refuses(
        run(answering(async () => Promise.reject(e))),
        /not a window refusal/,
        "outcome-unknown",
      );
    }
    const moved = { ...deps().evm };
    let reads = 0;
    const nonce = moved.pendingNonce;
    await refuses(
      run(
        answering(async () => Promise.reject(windowRefusal)),
        {
          evm: {
            ...moved,
            // the last read, after the refusal, sees a consumed nonce
            pendingNonce: async (a) => (await nonce(a)) + (++reads > 1 ? 1n : 0n),
          },
        },
      ),
      /nonce moved/,
      "outcome-unknown",
    );
    // accepted although it should be refused: reported as a failed scenario
    const accepted = await run(answering(async (r) => keccak256(r)));
    assert.equal(accepted.matches, false);
    assert.equal(accepted.actual.outcome, "accepted-by-window");
    calls = 0;
    lv08Result = await run(answering(async () => Promise.reject(windowRefusal)));
    assert.equal(calls, 1);
    assert.equal(lv08Result.matches, true);
    assert.equal(lv08Result.actual.outcome, "refused-by-window");
    assert.deepEqual(lv08Result.changed, []);
  });

  test("the evidence file reports expected against actual and never mixes sources or stacks", () => {
    const meta = (phase: RunMeta["phase"], over: Partial<RunMeta> = {}): RunMeta => ({
      schema: RUN_SCHEMA,
      phase,
      tier: "T1",
      source: RPC,
      commit: "0".repeat(40),
      utc: "2026-11-27T00:00:00.000Z",
      lock: record.creations.lock.address,
      planDigest: `0x${"00".repeat(32)}`,
      ...over,
    });
    const scenarios: RunFile<ScenarioRun> = { meta: meta("scenarios"), result: scenarioRun };
    const lv08: RunFile<ScenarioEvidence> = { meta: meta("lv08"), result: lv08Result };
    const utc = "2026-11-27T00:00:00.000Z";
    const all = buildEvidence({ utc, record, scenarios, lv08 });
    assert.equal(all.tier, "T1");
    assert.deepEqual(all.summary, { total: 9, matched: 9, notRun: [], result: "passed" });
    assert.match(all.trust, /Single operator/);
    assert.equal(all.stack.lock, record.creations.lock.address);
    const partial = buildEvidence({ utc, record, scenarios });
    assert.equal(partial.summary.result, "incomplete");
    assert.deepEqual(partial.summary.notRun, ["LV-08"]);
    const failed = buildEvidence({
      utc,
      record,
      scenarios,
      lv08: { meta: meta("lv08"), result: { ...lv08Result, matches: false } },
    });
    assert.equal(failed.summary.result, "failed");
    for (const bad of [
      meta("lv08", { tier: "T3" }),
      meta("lv08", { source: "https://other.example" }),
      meta("lv08", { lock: record.creations.v1.address }),
      meta("scenarios"),
    ]) {
      assert.throws(
        () => buildEvidence({ utc, record, scenarios, lv08: { meta: bad, result: lv08Result } }),
        DemoError,
      );
    }
    assert.throws(() => buildEvidence({ utc, record }), /no run result/);
  });

  test("live sending needs every gate; the phrase is bound to the exact plan", async () => {
    const plan = await planDeploy();
    const phrase = confirmationPhrase(plan);
    let asked = 0;
    const gate = {
      broadcast: true,
      isTTY: true,
      dirty: () => "",
      ask: async () => {
        asked++;
        return phrase;
      },
    };
    await approvalGate(plan, gate);
    for (const [over, why] of [
      [{ broadcast: false }, /--broadcast/],
      [{ isTTY: false }, /interactive terminal/],
      [{ dirty: () => " M tools/src/demo/plan.ts\n" }, /not clean/],
    ] as const) {
      asked = 0;
      await refuses(approvalGate(plan, { ...gate, ...over }), why);
      assert.equal(asked, 0, "not even asked");
    }
    for (const answer of ["", "yes", "SEND deploy", `${phrase}x`]) {
      await refuses(approvalGate(plan, { ...gate, ask: async () => answer }), /does not match/);
    }
    const other = structuredClone(plan);
    other.maxFeePerGas = "1";
    assert.notEqual(confirmationPhrase(other), phrase);
  });

  test("the deployer key loader refuses the guardian, other accounts and unsafe files, silently", () => {
    const secret = keccak256(toHex("qorsentinel demo test deployer (local only)"));
    const good = makeTestKey({ role: "deployer-test", privateKey: secret });
    const guardian = makeTestKey({ privateKey: secret });
    const wrongNetwork = makeTestKey({
      role: "deployer-test",
      privateKey: secret,
      network: "qorechain-vladi",
    });
    const noKey = makeTestKey({ role: "deployer-test", privateKey: "0x1234" });
    try {
      assert.equal(loadDemoSigner(good.path, account.address).address, account.address);
      const refusesKey = (path: string, expected: Address, why: RegExp, root?: string) =>
        assert.throws(
          () => loadDemoSigner(path, expected, root ? { forbiddenRoot: root } : {}),
          (e: Error) => {
            assert.match(e.message, why);
            assert.ok(!e.message.includes(secret.slice(2)), "never echoes the key");
            return true;
          },
        );
      refusesKey(guardian.path, account.address, /guardian/);
      refusesKey(good.path, GUARDIAN, /another account/);
      refusesKey(wrongNetwork.path, account.address, /testnet only/);
      refusesKey(noKey.path, account.address, /no usable privateKey/);
      refusesKey(good.path, account.address, /./, good.dir);
    } finally {
      for (const k of [good, guardian, wrongNetwork, noKey]) k.cleanup();
    }
  });

  test("the send command stops at its gates before any key file is read", async () => {
    const plan = await planDeploy();
    const file = join(tmp, "send-plan.json");
    writeFileSync(file, JSON.stringify(plan));
    const send = async (extra: string[], out = join(tmp, "never.json")): Promise<string> => {
      const args = ["send", "--plan", file, "--rpc", RPC, "--rest", RPC, "--out", out];
      args.push("--journal", join(tmp, "never.jsonl"), "--key-file", join(tmp, "missing-key.json"));
      try {
        const r = await promisify(execFile)(
          process.execPath,
          ["--import", "tsx", "src/cli/demo.ts", ...args, ...extra],
          { cwd: TOOLS_DIR },
        );
        return `0 ${r.stdout}`;
      } catch (e) {
        return String((e as { stderr: string }).stderr);
      }
    };
    const before = sends;
    assert.match(await send([]), /--broadcast was not given/);
    assert.match(await send(["--broadcast"]), /interactive terminal/);
    assert.match(await send(["--broadcast"], file), /must be new files/);
    assert.equal(sends, before);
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

  test("value arriving after the arming checks refuses the transfer, or marks an armed stack unusable", async () => {
    // review DR-05: balance reads during arming are 1 the arming checks, 2 just before the send, 3 the arming block
    for (const [funded, re, state, transferred] of [
      [2, /received value before arming/, "not-sent", false],
      [3, /was transferred .* not shown empty/, "failed-on-chain", true],
    ] as const) {
      await onFork(async () => {
        const second = await planDeploy();
        const r2 = await executeDeploy(deps(), b, second, signer, broadcaster, journal());
        const plan = await planArm(r2);
        const before = sends;
        let reads = 0;
        const funding = {
          ...reader,
          balance: async (a: Address, block: bigint) =>
            same(a, r2.creations.proxy.address) && ++reads === funded
              ? 1n
              : reader.balance(a, block),
        };
        await refuses(
          executeArm(deps({ reader: funding }), b, plan, signer, broadcaster, journal()),
          re,
          state,
        );
        assert.equal(sends - before, transferred ? 1 : 0);
        const owner = await pub.readContract({
          address: r2.proxyAdmin,
          abi: ABI,
          functionName: "owner",
        });
        assert.equal(same(owner, r2.creations.lock.address), transferred);
      });
    }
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
      const path = join(tmp, "stopped-deploy.jsonl");
      const stopped = executeDeploy(deps(), b, plan, signer, stopping, fileJournal(path));
      await refuses(stopped, /stopped before malicious; 2 earlier step\(s\) WERE sent/);
      assert.equal(n, 2);
      // review DR-07: the verified creations are written down as a partial record, not a demonstration record
      const e = (await stopped.catch((x: unknown) => x)) as DeployStopped;
      assert.ok(e instanceof DeployStopped);
      assert.deepEqual(Object.keys(e.partial.verified), ["v1", "v2"]);
      assert.equal(e.partial.stoppedAt, "malicious");
      assert.equal(e.partial.unverified, undefined);
      assert.equal(e.partial.label, LABEL);
      assert.throws(() => parseDemoRecord(e.partial), DemoError);
      const lines = readFileSync(path, "utf8")
        .trim()
        .split("\n")
        .map((l) => JSON.parse(l));
      assert.deepEqual(lines.at(-1).partial, JSON.parse(JSON.stringify(e.partial)));
    });
  });

  test("a deployment stopped by an unclear hand-over records the unverified step", async () => {
    await onFork(async () => {
      const plan = await planDeploy();
      let n = 0;
      const unclear: Broadcaster = {
        sendRaw: async (raw) => {
          const hash = await broadcaster.sendRaw(raw);
          if (++n === 3) throw new Error("connection reset");
          return hash;
        },
      };
      const e = (await executeDeploy(deps(), b, plan, signer, unclear, journal()).catch(
        (x: unknown) => x,
      )) as DeployStopped;
      assert.ok(e instanceof DeployStopped, String(e));
      assert.equal(e.state, "outcome-unknown");
      assert.match(e.message, /Do NOT resend/);
      assert.deepEqual(Object.keys(e.partial.verified), ["v1", "v2"]);
      assert.equal(e.partial.unverified?.step, "malicious");
      assert.match(e.partial.unverified!.txHash, /^0x[0-9a-f]{64}$/);
      assert.equal(n, 3, "never resent");
    });
  });

  test("a result that cannot be written stays in the journal and says it was sent", () => {
    // review DR-06
    const entries: Record<string, unknown>[] = [];
    const journalOk: Journal = { write: (x) => void entries.push(x), close: () => undefined };
    const result = { meta: { phase: "scenarios" }, result: { result: "passed" } };
    assert.throws(
      () =>
        saveResult(journalOk, "/nowhere/r.json", result, () => {
          throw new Error("EROFS");
        }),
      /could not be written .* in the journal .* WERE sent: do NOT resend/,
    );
    assert.deepEqual(entries, [{ event: "result", result }]);
    let written: unknown;
    const journalBroken: Journal = {
      write: () => {
        throw new Error("ENOSPC");
      },
      close: () => undefined,
    };
    assert.throws(
      () => saveResult(journalBroken, "r.json", result, (_p, v) => void (written = v)),
      /written to r.json, but the journal could not record it/,
    );
    assert.deepEqual(written, result);
    assert.throws(
      () =>
        saveResult(journalBroken, "r.json", result, () => {
          throw new Error("EROFS");
        }),
      /nor could it be journaled.*WERE sent/,
    );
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
    for (const flag of ["--private-key", "--send", "--yes"]) {
      assert.match(await run(["send", flag]), /unsupported option/);
    }
    for (const command of ["budget", "plan", "check", "evidence"]) {
      for (const flag of ["--broadcast", "--key-file=x"]) {
        assert.match(await run([command, flag]), /only the send command can broadcast/);
      }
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
    const budget = await run(["budget"]);
    assert.match(budget, /DISPOSABLE DEMONSTRATION STACK/);
    for (const phase of ["deploy", "arm", "scenarios", "lv08"]) {
      assert.match(
        budget,
        new RegExp(`${phase}: \\d+ transaction\\(s\\), window budget \\d+ uqor`),
      );
    }
  });
});
