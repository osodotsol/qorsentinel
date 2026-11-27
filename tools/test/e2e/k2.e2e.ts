// K2 / TC-D07 on a LOCAL anvil node (T1: mocked precompiles; the guardian signature is a genuine ML-DSA-87 signature
// under a PUBLIC, fixed-label test key, verified offline by the SDK). The orchestrator deploys D2…D4r, the gate runs
// K2-1…K2-9 and the arming checks, and every negative case must abort. The real ProxyAdmin is NEVER transferred.
import assert from "node:assert/strict";
import { type ChildProcess, execFile, spawn } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { delimiter, join, resolve } from "node:path";
import { after, before, describe, test } from "node:test";
import { promisify } from "node:util";
import { pqcSign } from "@qorechain/sdk";
import {
  concatHex,
  encodeAbiParameters,
  createPublicClient,
  createWalletClient,
  defineChain,
  encodeFunctionData,
  getAddress,
  http,
  keccak256,
  pad,
  parseAbi,
  parseAbiParameters,
  parseEther,
  toHex,
  type Address,
  type Hex,
} from "viem";
import { APPROVAL_SCHEMA, type SignedApproval } from "../../src/approve.js";
import { toHexBytes, upgradeMessage } from "../../src/approval-message.js";
import { ArmingError, checkRehearsal } from "../../src/arming.js";
import { FINGERPRINT_SCHEMA } from "../../src/fingerprint.js";
import { assertPinned, fixturePath, loadBuild, loadPins } from "../../src/k2/artifacts.js";
import { K2Error } from "../../src/k2/error.js";
import { writePassed } from "../../src/k2/evidence.js";
import {
  type K2Input,
  lockConstructorArgs,
  parseProbes,
  prepareTransfer,
  proxyConstructorArgs,
  proxyInitData,
  rehearsalCalldata,
  runK2Gate,
} from "../../src/k2/gate.js";
import {
  buildRecord,
  deployStack,
  type Sender,
  snapshotTwinV1,
  submitRehearsal,
} from "../../src/k2/orchestrate.js";
import { type EvidenceReader, rpcEvidenceReader } from "../../src/k2/reader.js";
import type { K2Plan, K2Record } from "../../src/k2/record.js";
import {
  keyStatusReturn,
  makeTestKey,
  secretStrings,
  type TestKey,
  TOOLS_DIR,
} from "../helpers.js";

const REPO = resolve(TOOLS_DIR, "..");
const PORT = await new Promise<number>((done) => {
  const probe = createServer();
  probe.listen(0, "127.0.0.1", () => {
    const address = probe.address() as { port: number };
    probe.close(() => done(address.port));
  });
});
const RPC = `http://127.0.0.1:${PORT}`;
const VERIFY: Address = "0x0000000000000000000000000000000000000a01";
const KEY_STATUS: Address = "0x0000000000000000000000000000000000000a02";
const chain = defineChain({
  id: 9800,
  name: "local anvil",
  nativeCurrency: { name: "QOR", symbol: "QOR", decimals: 18 },
  rpcUrls: { default: { http: [RPC] } },
});
const pub = createPublicClient({ chain, transport: http(RPC) });
const wallet = createWalletClient({ chain, transport: http(RPC) });
const ABI = parseAbi([
  "function setOracle()",
  "function accept(bytes input)",
  "function setReturn(bytes raw)",
  "function setByInput()",
  "function respond(bytes input, bytes raw)",
  "function pqcVerify(bytes pubkey, bytes signature, bytes message) view returns (bool)",
  "function pqcKeyStatus(address account) view returns (bool, uint8, bytes, bool)",
  "function owner() view returns (address)",
  "function transferOwnership(address newOwner)",
  "function upgradeAndCall(address proxy, address implementation, bytes data) payable",
  "function deposit() payable",
]);

const build = loadBuild(REPO);
const pins = loadPins(REPO);
const probeText = readFileSync(fixturePath(REPO), "utf8");
const primary = rpcEvidenceReader(RPC);
const second = rpcEvidenceReader(`http://localhost:${PORT}`);
const CAP = parseEther("100");

let anvil: ChildProcess;
let deployer: Address;
let other: Address;
let key: TestKey;
let plan: K2Plan;
let record: K2Record;
let input: K2Input;
let publicKey: Hex;

const rpc = (method: string, params: unknown[] = []): Promise<unknown> =>
  pub.request({ method: method as never, params: params as never });

async function send(to: Address | undefined, data: Hex, from = deployer, value = 0n): Promise<Hex> {
  const hash = await wallet.sendTransaction({ account: from, to, data, value });
  assert.equal((await pub.waitForTransactionReceipt({ hash })).status, "success");
  return hash;
}
const created = async (data: Hex, from = deployer): Promise<{ address: Address; txHash: Hex }> => {
  const txHash = await send(undefined, data, from);
  const receipt = await pub.getTransactionReceipt({ hash: txHash });
  return { address: getAddress(receipt.contractAddress!), txHash };
};

const verifyInput = (pk: Hex, sig: Hex, message: Hex): Hex =>
  encodeFunctionData({ abi: ABI, functionName: "pqcVerify", args: [pk, sig, message] });
const accept = (pk: Hex, sig: Hex, message: Hex) =>
  send(
    VERIFY,
    encodeFunctionData({
      abi: ABI,
      functionName: "accept",
      args: [verifyInput(pk, sig, message)],
    }),
  );
async function setRegistry(guardian: Address, keyBytes: Hex): Promise<void> {
  await send(
    KEY_STATUS,
    encodeFunctionData({
      abi: ABI,
      functionName: "respond",
      args: [
        encodeFunctionData({ abi: ABI, functionName: "pqcKeyStatus", args: [guardian] }),
        keyStatusReturn(true, 1, keyBytes, true),
      ],
    }),
  );
}

/** A genuine ML-DSA-87 approval under the public test key, and the mock told to accept exactly that triple. */
async function approve(
  lock: Address,
  proxy: Address,
  implementation: Address,
  calldata: Hex,
): Promise<SignedApproval> {
  const deadline = (await pub.getBlock()).timestamp + 3600n;
  const fields = {
    evmChainId: 9800n,
    lock,
    proxy,
    implementation,
    implementationCodehash: keccak256(build.v2.runtime),
    calldataHash: keccak256(calldata),
    nonce: 0n,
    deadline,
  };
  const message = upgradeMessage(fields);
  const signature = toHexBytes(pqcSign(key.secretKey, message, { hedged: true })) as Hex;
  await accept(publicKey, signature, toHexBytes(message) as Hex);
  return {
    schema: APPROVAL_SCHEMA,
    evmChainId: "9800",
    lock,
    proxy,
    implementation,
    implementationCodehash: fields.implementationCodehash,
    calldata,
    calldataHash: fields.calldataHash,
    nonce: "0",
    deadline: deadline.toString(),
    guardian: plan.guardian,
    guardianKeyHash: keccak256(publicKey),
    message: toHexBytes(message) as Hex,
    signature,
  };
}

before(async () => {
  assertPinned(build, probeText, pins); // the local build is the pinned, reviewed one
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
  [deployer, other] = (await wallet.getAddresses()) as [Address, Address];
  key = makeTestKey({}, "qorsentinel-k2-e2e-public-test-key");
  publicKey = toHex(key.publicKey);
  plan = {
    schema: "qorsentinel.k2-plan/v1",
    deployer,
    guardian: key.evm,
    vaultOwner: deployer,
    depositCap: CAP.toString(),
  };

  // precompile stand-ins: an oracle verifier (accepts only registered exact triples) and a per-account registry
  const mock = (
    JSON.parse(
      readFileSync(
        resolve(REPO, "contracts/out/MockPqcPrecompile.sol/MockPqcPrecompile.json"),
        "utf8",
      ),
    ) as { deployedBytecode: { object: Hex } }
  ).deployedBytecode.object;
  for (const address of [VERIFY, KEY_STATUS]) await rpc("anvil_setCode", [address, mock]);
  await send(VERIFY, encodeFunctionData({ abi: ABI, functionName: "setOracle" }));
  await send(KEY_STATUS, encodeFunctionData({ abi: ABI, functionName: "setByInput" }));
  await setRegistry(plan.guardian, publicKey);
  for (const t of parseProbes(probeText).triples.filter((x) => x.valid)) {
    await accept(t.publicKey, t.signature, t.message);
  }

  // ---- the orchestrated deployment and rehearsal
  const sender: Sender = {
    address: deployer,
    send: (tx) => wallet.sendTransaction({ account: deployer, to: tx.to, data: tx.data }),
    wait: async (hash) => void (await pub.waitForTransactionReceipt({ hash })),
  };
  const stack = await deployStack(sender, primary, plan, keccak256(publicKey), build, pins);
  const twinV1 = await snapshotTwinV1(primary, stack);
  const approval = await approve(
    stack.creations.twinLock.address,
    stack.creations.twinProxy.address,
    stack.creations.v2.address,
    rehearsalCalldata(CAP),
  );
  const rehearsal = await submitRehearsal(sender, primary, plan, stack, approval, key.publicKey);
  record = buildRecord(stack, twinV1, approval, rehearsal);
  input = { plan, record, guardianKeyHash: keccak256(publicKey), build, pins, probeText };
});
after(() => {
  anvil.kill();
  key?.cleanup();
});

const gateWith = (over: Partial<K2Input> = {}, tamper: Tamper = {}, clock?: () => bigint) =>
  runK2Gate(
    { primary: tampered(primary, tamper), second: tampered(second, tamper) },
    { ...input, ...over },
    clock,
  );

/** Both sources lie in the same way (a colluding or compromised provider). */
type Tamper = { [K in keyof EvidenceReader]?: (real: EvidenceReader) => EvidenceReader[K] };
function tampered(real: EvidenceReader, tamper: Tamper): EvidenceReader {
  const out = { ...real };
  for (const [k, make] of Object.entries(tamper)) {
    (out as Record<string, unknown>)[k] = (make as (r: EvidenceReader) => unknown)(real);
  }
  return out;
}

const aborts = async (p: Promise<unknown>, g: string, re?: RegExp): Promise<void> => {
  await assert.rejects(p, (e) => {
    assert.ok(e instanceof K2Error, `not a K2Error: ${String(e)}`);
    assert.equal(e.gate, g, e.message);
    if (re) assert.match(e.message, re);
    assert.match(e.message, /Do NOT transfer ownership/);
    return true;
  });
};

/** Runs `body` on a copy of the chain state and restores it. */
async function onFork(body: () => Promise<void>): Promise<void> {
  const id = await rpc("evm_snapshot");
  try {
    await body();
  } finally {
    await rpc("evm_revert", [id]);
  }
}

const withRecord = (change: (r: K2Record) => void): Partial<K2Input> => {
  const copy = structuredClone(record);
  change(copy);
  return { record: copy };
};
const onTx = (hash: () => Hex, change: object): Tamper => ({
  tx: (r) => async (h) => {
    const t = await r.tx(h);
    return h === hash() ? { ...t, ...change } : t;
  },
});
const onReceipt = (
  hash: () => Hex,
  change: (x: Awaited<ReturnType<EvidenceReader["receipt"]>>) => object,
): Tamper => ({
  receipt: (r) => async (h) => {
    const x = await r.receipt(h);
    return h === hash() ? { ...x, ...change(x) } : x;
  },
});
const ownerOf = (admin: Address) =>
  pub.readContract({ address: admin, abi: ABI, functionName: "owner" });

describe("K2 gate on a local node", () => {
  test("the genuine deployment passes; evidence is public only; the transfer is prepared, not sent", async () => {
    const result = await gateWith();
    const gates = result.evidence.checks.map((c) => c.gate);
    assert.deepEqual(gates, [
      "K2-1",
      "K2-2",
      "K2-3",
      "K2-4",
      "K2-5",
      "K2-6",
      "K2-7",
      "K2-8",
      "K2-9",
    ]);
    assert.ok(result.evidence.arming.deployment.checks.some((c) => c.check.startsWith("ARM-8b")));
    assert.ok(result.evidence.arming.rehearsal.checks.some((c) => c.check.startsWith("ARM-9c")));
    assert.equal(result.evidence.creations.length, 6);

    const dir = mkdtempSync(join(tmpdir(), "qs-k2-evidence-"));
    try {
      const path = join(dir, "k2.json");
      writePassed(
        path,
        { tier: "T1", commit: "local", sources: ["a", "b"], utc: "now" },
        result.evidence,
      );
      const text = readFileSync(path, "utf8");
      for (const secret of secretStrings(key)) assert.ok(!text.includes(secret), "no secret");
      assert.ok(!text.includes(record.approval.signature.slice(2, 200)), "signature only hashed");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }

    const call = await prepareTransfer(result);
    assert.equal(call.to, getAddress(record.proxyAdmin));
    assert.equal(call.from, plan.deployer);
    // simulate only: the call would succeed, and nothing was sent
    await pub.call({ account: call.from, to: call.to, data: call.data });
    assert.equal(
      await ownerOf(record.proxyAdmin),
      plan.deployer,
      "the real ProxyAdmin is untouched",
    );
    assert.equal(await ownerOf(record.twinProxyAdmin), record.creations.twinLock.address);
  });

  test("the gate command records T1 evidence, refuses a dirty tree and sends nothing", async () => {
    const dir = mkdtempSync(join(tmpdir(), "qs-k2-cli-"));
    try {
      const file = (name: string, value: unknown): string => {
        writeFileSync(join(dir, name), JSON.stringify(value));
        return join(dir, name);
      };
      const planFile = file("plan.json", plan);
      const recordFile = file("record.json", record);
      const fingerprint = file("fingerprint.json", {
        schema: FINGERPRINT_SCHEMA,
        network: "qorechain-diana",
        guardianEvm: plan.guardian,
        algorithmId: 1,
        publicKeyBytes: 2592,
        publicKeyKeccak256: keccak256(publicKey),
      });
      // a stand-in git: this test runs from copies that are not repositories
      const git = join(dir, "git");
      const script = [
        "#!/bin/sh",
        'case "$*" in *rev-parse*) echo local-test ;; *status*) printf "%s" "$QS_DIRTY" ;; esac',
        "",
      ];
      writeFileSync(git, script.join("\n"));
      chmodSync(git, 0o755);
      const run = async (out: string, dirty: string): Promise<{ code: number; text: string }> => {
        const env = {
          ...process.env,
          PATH: `${dir}${delimiter}${process.env["PATH"]}`,
          QS_DIRTY: dirty,
        };
        const args = ["--import", "tsx", "src/cli/k2.ts", "gate", "--plan", planFile];
        args.push("--record", recordFile, "--fingerprint", fingerprint, "--rpc", RPC);
        args.push("--second-rpc", `http://localhost:${PORT}`, "--out", join(dir, out));
        try {
          const r = await promisify(execFile)(process.execPath, args, { cwd: TOOLS_DIR, env });
          return { code: 0, text: r.stdout };
        } catch (e) {
          const x = e as { code: number; stderr: string };
          return { code: x.code, text: x.stderr };
        }
      };
      const nonce = await pub.getTransactionCount({ address: deployer });
      const dirtyRun = await run("dirty.json", " M file");
      assert.equal(dirtyRun.code, 1);
      assert.match(dirtyRun.text, /working tree is not clean/);

      const ok = await run("passed.json", "");
      assert.equal(ok.code, 0, ok.text);
      assert.match(ok.text, /K2 gate PASSED/);
      assert.match(ok.text, /NOT sent/);
      const evidence = JSON.parse(readFileSync(join(dir, "passed.json"), "utf8"));
      assert.equal(evidence.tier, "T1");
      assert.equal(evidence.result, "passed");
      for (const secret of secretStrings(key)) assert.ok(!ok.text.includes(secret));

      const bad = { ...record, rehearsalTxHash: record.creations.v1.txHash };
      writeFileSync(recordFile, JSON.stringify(bad));
      const failed = await run("failed.json", "");
      assert.equal(failed.code, 1);
      const recorded = JSON.parse(readFileSync(join(dir, "failed.json"), "utf8"));
      assert.equal(recorded.result, "failed");
      assert.equal(recorded.transferAuthorised, false);

      assert.equal(await pub.getTransactionCount({ address: deployer }), nonce, "nothing was sent");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("sources: none, or two that disagree, abort", async () => {
    await aborts(
      runK2Gate({ primary, second: undefined as unknown as EvidenceReader }, input),
      "K2-X",
      /no second source/,
    );
    const lying = tampered(
      second,
      onReceipt(
        () => record.rehearsalTxHash,
        () => ({ status: 0n }),
      ),
    );
    await aborts(runK2Gate({ primary, second: lying }, input), "K2-X", /disagree/);
  });

  test("K2-1: a twin whose creation code preset `nonce` passes the arming checks but not the gate", async () => {
    await onFork(async () => {
      // a second throwaway stack, upgraded to V2 by the CLASSICAL key (no signature), then handed to a forged lock
      const init = proxyInitData(plan.vaultOwner);
      const proxy = await created(
        concatHex([
          build.proxy.creation,
          proxyConstructorArgs(record.creations.v1.address, deployer, init),
        ]),
      );
      const adminSlot = "0xb53127684a568b3173ae13b9f8a6016e243e63b6e8ee1178d6a717850b5d6103";
      const word = (await pub.getStorageAt({ address: proxy.address, slot: adminSlot }))!;
      const admin = getAddress(`0x${word.slice(-40)}`);
      await send(
        admin,
        encodeFunctionData({
          abi: ABI,
          functionName: "upgradeAndCall",
          args: [proxy.address, record.creations.v2.address, rehearsalCalldata(CAP)],
        }),
      );
      const args = lockConstructorArgs(plan.guardian, keccak256(publicKey), proxy.address, admin);
      const genuine = await created(concatHex([build.lock.creation, args]));
      const runtime = (await pub.getCode({ address: genuine.address }))!;
      const length = (runtime.length - 2) / 2;
      // PUSH1 1 PUSH0 SSTORE; PUSH2 len PUSH1 0x13 PUSH0 CODECOPY; PUSH2 len PUSH0 RETURN, padded to 0x13 bytes
      const l = toHex(length, { size: 2 }).slice(2);
      const head = `0x60015f5561${l}60135f3961${l}5ff3`;
      const forged = await created(
        concatHex([pad(head as Hex, { dir: "right", size: 19 }), runtime]),
      );
      assert.equal(await pub.getCode({ address: forged.address }), runtime, "genuine runtime");
      await send(
        admin,
        encodeFunctionData({ abi: ABI, functionName: "transferOwnership", args: [forged.address] }),
      );

      // the arming checks alone accept it: this is the gap K2 closes
      const common = {
        guardian: plan.guardian,
        guardianKeyHash: keccak256(publicKey),
        deployer: plan.deployer,
        vaultOwner: plan.vaultOwner,
        preflight: { passed: true as const, reference: "test" },
      };
      const twin = {
        ...common,
        lock: forged.address,
        proxy: proxy.address,
        proxyAdmin: admin,
        implementation: record.creations.v2.address,
        implementation_runtime: build.v2.runtime,
        version: "2",
        initializedVersion: 2n,
      };
      const real = {
        ...common,
        lock: record.creations.lock.address,
        proxy: record.creations.proxy.address,
        proxyAdmin: record.proxyAdmin,
        implementation: record.creations.v1.address,
        implementation_runtime: build.v1.runtime,
        version: "1",
        initializedVersion: 1n,
      };
      const arm = await checkRehearsal(primary, twin, real, build);
      assert.ok(
        arm.checks.some((c) => c.check.startsWith("ARM-9c")),
        "ARM-9c passes: nonce is 1",
      );

      await aborts(
        gateWith(
          withRecord((r) => {
            r.creations.twinProxy = proxy;
            r.creations.twinLock = forged;
            r.twinProxyAdmin = admin;
          }),
        ),
        "K2-1",
        /twinLock: creation bytecode/,
      );
    });
  });

  test("K2-1 and K2-2: other bytecode or other constructor arguments abort", async () => {
    await aborts(
      gateWith(
        {},
        onTx(() => record.creations.v1.txHash, { input: "0x6000" }),
      ),
      "K2-1",
    );
    // the plan names another vault owner: the proxies were not created with that init data
    await aborts(gateWith({ plan: { ...plan, vaultOwner: other } }), "K2-2", /proxy: constructor/);
    await aborts(
      gateWith({ guardianKeyHash: `0x${"11".repeat(32)}` }),
      "K2-2",
      /lock: constructor/,
    );
    // pins: a local build that is not the reviewed one
    const changed = {
      ...build,
      lock: { ...build.lock, creation: `${build.lock.creation}00` as Hex },
    };
    await aborts(gateWith({ build: changed }), "K2-1", /differs from the pin/);
  });

  test("K2-3: factory, other sender, failure, wrong address or missing ProxyAdmin birth abort", async () => {
    const v2 = () => record.creations.v2.txHash;
    const proxy = () => record.creations.proxy.txHash;
    await aborts(gateWith({}, onTx(v2, { to: other })), "K2-3", /not a direct/);
    await aborts(gateWith({}, onTx(v2, { from: other })), "K2-3", /not the planned deployer/);
    await aborts(gateWith({}, onTx(v2, { nonce: 99999n })), "K2-3", /did not create/);
    await aborts(
      gateWith(
        {},
        onReceipt(v2, () => ({ status: 0n })),
      ),
      "K2-3",
      /did not succeed/,
    );
    await aborts(
      gateWith(
        {},
        onReceipt(v2, () => ({ contractAddress: other })),
      ),
      "K2-3",
      /did not create/,
    );
    await aborts(
      gateWith(
        {},
        onReceipt(proxy, () => ({ logs: [] })),
      ),
      "K2-3",
      /ProxyAdmin/,
    );
    await aborts(
      gateWith(
        {},
        onReceipt(v2, (x) => ({ blockNumber: x.blockNumber + 1n })),
      ),
      "K2-3",
      /creation block/,
    );
    // only the AdminChanged log removed, or naming another admin: the other receipt facts stay genuine
    const adminChanged = "0x7e644d79422f17c01e4894b5f4f588d331ebfa28653d42ae832dc59e38c9798f";
    for (const change of [
      (x: { logs: { topics: Hex[]; data: Hex }[] }) => ({
        logs: x.logs.filter((l) => l.topics[0] !== adminChanged),
      }),
      (x: { logs: { topics: Hex[]; data: Hex }[] }) => ({
        logs: x.logs.map((l) =>
          l.topics[0] === adminChanged ? { ...l, data: `0x${"00".repeat(63)}01` as Hex } : l,
        ),
      }),
    ]) {
      await aborts(gateWith({}, onReceipt(proxy, change)), "K2-3", /does not set exactly/);
    }
    // a real creation by another account
    await onFork(async () => {
      const foreign = await created(build.v2.creation, other);
      await aborts(
        gateWith(withRecord((r) => (r.creations.v2 = foreign))),
        "K2-3",
        /not the planned deployer/,
      );
    });
    // an unknown transaction is missing evidence
    await aborts(
      gateWith(withRecord((r) => (r.creations.v1.txHash = `0x${"ab".repeat(32)}`))),
      "K2-X",
      /no result/,
    );
  });

  test("K2-4: a false V1 snapshot, or a real proxy upgraded and put back, aborts", async () => {
    for (const change of [
      (r: K2Record) => (r.twinV1.nonce = "1"),
      (r: K2Record) => (r.twinV1.version = "2"),
      (r: K2Record) => (r.twinV1.initializedVersion = "2"),
      (r: K2Record) => (r.twinV1.implementation = r.creations.v2.address),
      (r: K2Record) => (r.twinV1.owner = other),
      (r: K2Record) => (r.twinV1.block = "1000000"),
      (r: K2Record) => (r.twinV1.block = "0"),
    ]) {
      await aborts(gateWith(withRecord(change)), "K2-4");
    }
    await onFork(async () => {
      for (const impl of [record.creations.v2.address, record.creations.v1.address]) {
        await send(
          record.proxyAdmin,
          encodeFunctionData({
            abi: ABI,
            functionName: "upgradeAndCall",
            args: [record.creations.proxy.address, impl, "0x"],
          }),
        );
      }
      await aborts(gateWith(), "K2-4", /real proxy/);
    });
  });

  test("K2-5: an approval for another upgrade, a bad signature or a rotated key aborts", async () => {
    await onFork(async () => {
      const otherCap = await approve(
        record.creations.twinLock.address,
        record.creations.twinProxy.address,
        record.creations.v2.address,
        rehearsalCalldata(CAP + 1n),
      );
      await aborts(gateWith(withRecord((r) => (r.approval = otherCap))), "K2-5", /calldata/);
      const forRealLock = await approve(
        record.creations.lock.address,
        record.creations.proxy.address,
        record.creations.v2.address,
        rehearsalCalldata(CAP),
      );
      await aborts(gateWith(withRecord((r) => (r.approval = forRealLock))), "K2-5", /lock, proxy/);
    });
    const sig = record.approval.signature;
    const flipped = `${sig.slice(0, 20)}${sig[20] === "0" ? "1" : "0"}${sig.slice(21)}` as Hex;
    await aborts(
      gateWith(withRecord((r) => (r.approval.signature = flipped))),
      "K2-5",
      /signature does not verify/,
    );
    await onFork(async () => {
      await setRegistry(
        plan.guardian,
        toHex(Uint8Array.from({ length: 2592 }, (_, i) => i & 0xff)),
      );
      await aborts(gateWith(), "K2-5", /registry/);
    });
  });

  test("K2-6: another calldata, recipient, status or block aborts", async () => {
    const hash = () => record.rehearsalTxHash;
    await aborts(gateWith({}, onTx(hash, { input: "0x12345678" })), "K2-6", /calldata/);
    await aborts(gateWith({}, onTx(hash, { to: other })), "K2-6", /not sent to the twin/);
    await aborts(
      gateWith(
        {},
        onReceipt(hash, () => ({ status: 0n })),
      ),
      "K2-6",
      /did not succeed/,
    );
    await aborts(
      gateWith(
        {},
        onReceipt(hash, (x) => ({ blockNumber: x.blockNumber + 1n })),
      ),
      "K2-6",
      /block/,
    );
  });

  test("K2-7: a missing, extra, altered or foreign event aborts", async () => {
    const hash = () => record.rehearsalTxHash;
    for (const index of [0, 1, 2, 3]) {
      await aborts(
        gateWith(
          {},
          onReceipt(hash, (x) => ({ logs: x.logs.filter((_, i) => i !== index) })),
        ),
        "K2-7",
      );
    }
    await aborts(
      gateWith(
        {},
        onReceipt(hash, (x) => ({ logs: [...x.logs, x.logs[0]!] })),
      ),
      "K2-7",
    );
    await aborts(
      gateWith(
        {},
        onReceipt(hash, (x) => ({
          logs: x.logs.map((l, i) => (i === 0 ? { ...l, address: other } : l)),
        })),
      ),
      "K2-7",
    );
  });

  test("K2-8: a resulting state that is not the signed V2 state aborts", async () => {
    await onFork(async () => {
      await send(
        record.creations.twinProxy.address,
        encodeFunctionData({ abi: ABI, functionName: "deposit" }),
        deployer,
        1n,
      );
      await aborts(gateWith(), "K2-8", /totalDeposits, balance/);
    });
    await onFork(async () => {
      await rpc("anvil_setStorageAt", [
        record.creations.twinProxy.address,
        "0xf0c57e16840df040f15088dc2f81fe391c3923bec73e23a9662efc9c229c6a00",
        pad("0x03"),
      ]);
      await aborts(gateWith(), "K2-8", /Initializable/);
    });
  });

  test("K2-9: a live verifier that disagrees with the SDK aborts", async () => {
    await onFork(async () => {
      // a verifier that accepts everything
      await send(
        VERIFY,
        encodeFunctionData({ abi: ABI, functionName: "setReturn", args: [pad("0x01")] }),
      );
      await aborts(gateWith(), "K2-9", /disagrees with the SDK/);
    });
    await onFork(async () => {
      // a verifier that knows none of the public triples
      await send(
        VERIFY,
        encodeFunctionData({ abi: ABI, functionName: "setReturn", args: [pad("0x00")] }),
      );
      await aborts(gateWith(), "K2-9", /disagrees with the SDK/);
    });
  });

  test("arming checks still apply inside the gate", async () => {
    await onFork(async () => {
      await send(
        record.proxyAdmin,
        encodeFunctionData({ abi: ABI, functionName: "transferOwnership", args: [other] }),
      );
      await assert.rejects(gateWith(), (e) => e instanceof ArmingError && /ARM-4/.test(e.check));
    });
  });

  test("freshness: a stale head, an old rehearsal, an old result or a changed chain aborts", async () => {
    const now = () => BigInt(Math.floor(Date.now() / 1000));
    await aborts(
      gateWith({}, {}, () => now() + 600n),
      "K2-F",
      /clock/,
    );
    await onFork(async () => {
      await rpc("evm_increaseTime", [3 * 3600]);
      await rpc("evm_mine");
      const later = (await pub.getBlock()).timestamp;
      await aborts(
        gateWith({}, {}, () => later),
        "K2-F",
        /rehearsal is too old/,
      );
    });
    await onFork(async () => {
      await rpc("evm_increaseTime", [5 * 3600]);
      await rpc("evm_mine");
      const later = (await pub.getBlock()).timestamp;
      await aborts(
        gateWith({}, {}, () => later),
        "K2-F",
        /older than one session/,
      );
    });
    const result = await gateWith();
    await aborts(
      prepareTransfer(result, () => BigInt(result.evidence.gateBlockTime) + 301n),
      "K2-F",
      /stale/,
    );
    await onFork(async () => {
      for (const impl of [record.creations.v2.address, record.creations.v1.address]) {
        await send(
          record.proxyAdmin,
          encodeFunctionData({
            abi: ABI,
            functionName: "upgradeAndCall",
            args: [record.creations.proxy.address, impl, "0x"],
          }),
        );
      }
      await aborts(prepareTransfer(result), "K2-F", /real proxy/);
    });
    await onFork(async () => {
      await setRegistry(plan.guardian, toHex(new Uint8Array(2592)));
      await assert.rejects(prepareTransfer(result), ArmingError);
    });
    assert.equal(await ownerOf(record.proxyAdmin), plan.deployer, "never transferred");
  });
});

describe("adversarial K2 review regressions", () => {
  test("K2-R3: a receipt from another block than the canonical one aborts", async () => {
    const fake = `0x${"ee".repeat(32)}` as Hex;
    await aborts(
      gateWith(
        {},
        onReceipt(
          () => record.creations.v1.txHash,
          () => ({ blockHash: fake }),
        ),
      ),
      "K2-3",
      /canonical block/,
    );
    await aborts(
      gateWith(
        {},
        onReceipt(
          () => record.rehearsalTxHash,
          () => ({ blockHash: fake }),
        ),
      ),
      "K2-6",
      /canonical block/,
    );
  });

  test("K2-4: a snapshot that is not the planned V1 state aborts even if both sources confirm it", async () => {
    const at = BigInt(record.twinV1.block);
    const twin = record.creations.twinProxy.address.toLowerCase();
    const says2: Tamper = {
      call: (r) => async (from, to, data, block) => {
        const real = await r.call(from, to, data, block);
        const version = encodeFunctionData({
          abi: parseAbi(["function version()"]),
          functionName: "version",
        });
        if (block !== at || to.toLowerCase() !== twin || data !== version) return real;
        return { reverted: false, data: encodeAbiParameters(parseAbiParameters("string"), ["2"]) };
      },
    };
    await aborts(
      gateWith(
        withRecord((r) => (r.twinV1.version = "2")),
        says2,
      ),
      "K2-4",
      /not the planned initial state/,
    );
  });

  test("K2-4: a snapshot outside [twin creation, rehearsal) aborts for that reason", async () => {
    for (const block of ["0", "1000000", record.twinV1.block === "0" ? "1" : "0"]) {
      await aborts(
        gateWith(withRecord((r) => (r.twinV1.block = block))),
        "K2-4",
        /was not taken after the twin existed and before the rehearsal/,
      );
    }
  });

  test("K2-R8: a recorded V1 snapshot that the chain contradicts aborts, even if the end state agrees with it", async () => {
    await onFork(async () => {
      // after the rehearsal: a deposit, and a record that claims it was there before
      await send(
        record.creations.twinProxy.address,
        encodeFunctionData({ abi: ABI, functionName: "deposit" }),
        deployer,
        1n,
      );
      await aborts(
        gateWith(
          withRecord((r) => {
            r.twinV1.totalDeposits = "1";
            r.twinV1.balance = "1";
          }),
        ),
        "K2-4",
        /snapshot differs from the chain/,
      );
    });
  });

  test("K2-R9: the stored gate time cannot be changed to revive a stale result", async () => {
    const result = await gateWith();
    await onFork(async () => {
      await rpc("evm_increaseTime", [600]);
      await rpc("evm_mine");
      const later = (await pub.getBlock()).timestamp;
      (result.evidence as { gateBlockTime: string }).gateBlockTime = later.toString();
      await aborts(
        prepareTransfer(result, () => later),
        "K2-F",
        /stale/,
      );
    });
  });

  test("K2-R10: the unsigned call is bound to the gated chain and expires", async () => {
    const result = await gateWith();
    const call = await prepareTransfer(result);
    const block = await pub.getBlock({ blockNumber: BigInt(call.gateBlock) });
    assert.equal(call.chainId, "9800");
    assert.equal(call.gateBlockHash, block.hash);
    assert.equal(BigInt(call.notAfter), BigInt(result.evidence.gateBlockTime) + 300n);
  });

  test("K2-R13: a gate block whose hash changes while the gate runs aborts", async () => {
    await onFork(async () => {
      await rpc("evm_mine"); // the gate block is then not the rehearsal's block
      const fake = `0x${"dd".repeat(32)}` as Hex;
      const moving: Tamper = {
        block: (r) => {
          let head: bigint | undefined;
          let seen = 0;
          return async (n) => {
            const b = await r.block(n);
            head ??= b.number;
            return b.number === head && ++seen > 1 ? { ...b, hash: fake } : b;
          };
        },
      };
      await aborts(gateWith({}, moving), "K2-F", /gate block changed/);
    });
  });

  test("K2-R11: an extra UpgradeExecuted of either lock aborts (both sources agreeing)", async () => {
    const extra = (lock: () => Address): Tamper => ({
      logs: (r) => async (address, from, to) => {
        const logs = await r.logs(address, from, to);
        if (address.toLowerCase() !== lock().toLowerCase()) return logs;
        const twinRun = (await r.logs(record.creations.twinLock.address, from, to)).find(
          (l) => l.topics.length === 4,
        )!;
        return [...logs, { ...twinRun, address: lock() }];
      },
    });
    await aborts(
      gateWith(
        {},
        extra(() => record.creations.twinLock.address),
      ),
      "K2-4",
      /executed 2/,
    );
    await aborts(
      gateWith(
        {},
        extra(() => record.creations.lock.address),
      ),
      "K2-4",
      /real lock/,
    );
  });
});
