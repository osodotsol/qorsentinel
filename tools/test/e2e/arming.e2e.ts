// SG2-M04 / TC-D01…D03 on a LOCAL anvil node (T1: mocked precompiles). The whole pre-arming sequence in its real
// owner state: the real lock is unarmed (its owner pre-check answers first), the rehearsal twin is armed and
// exercised, the gate passes only then, the transfer is sent, and the post-transfer checks pass. Every wrong
// binding aborts BEFORE the transfer. Nothing leaves this machine; anvil's unlocked accounts send.
import assert from "node:assert/strict";
import { type ChildProcess, spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createServer } from "node:net";
import { resolve } from "node:path";
import { after, before, test } from "node:test";
import {
  createPublicClient,
  createWalletClient,
  defineChain,
  encodeAbiParameters,
  encodeFunctionData,
  getAddress,
  http,
  keccak256,
  parseAbi,
  parseAbiParameters,
  parseEther,
  toFunctionSelector,
  toHex,
  type Abi,
  type Address,
  type Hex,
} from "viem";
import {
  ADMIN_NOT_OWNED_BY_LOCK,
  INITIALIZABLE_SLOT,
  ArmingError,
  armingGate,
  type ArmingReader,
  type CallResult,
  type ArmingPlan,
  type Artifact,
  type Build,
  checkAfterTransfer,
  checkBeforeTransfer,
  checkRehearsal,
  rpcArmingReader,
} from "../../src/arming.js";
import { initV2Calldata } from "../../fixtures/gen.js";
import { keyStatusReturn, TOOLS_DIR } from "../helpers.js";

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
const ADMIN_SLOT: Hex = "0xb53127684a568b3173ae13b9f8a6016e243e63b6e8ee1178d6a717850b5d6103";
const GUARDIAN: Address = getAddress("0x00000000000000000000000000000000000c0de9");
const chain = defineChain({
  id: 9800,
  name: "local anvil",
  nativeCurrency: { name: "QOR", symbol: "QOR", decimals: 18 },
  rpcUrls: { default: { http: [RPC] } },
});
const pub = createPublicClient({ chain, transport: http(RPC) });
const wallet = createWalletClient({ chain, transport: http(RPC) });
const reader = rpcArmingReader(RPC);

function artifact(file: string, name: string): { abi: Abi; bytecode: Hex; runtime: Artifact } {
  const a = JSON.parse(
    readFileSync(resolve(TOOLS_DIR, `../contracts/out/${file}/${name}.json`), "utf8"),
  ) as {
    abi: Abi;
    bytecode: { object: Hex };
    deployedBytecode: { object: Hex; immutableReferences?: Artifact["immutableReferences"] };
  };
  return {
    abi: a.abi,
    bytecode: a.bytecode.object,
    runtime: {
      runtime: a.deployedBytecode.object,
      immutableReferences: a.deployedBytecode.immutableReferences ?? {},
    },
  };
}
const build: Build = {
  lock: artifact("UpgradeLock.sol", "UpgradeLock").runtime,
  proxy: artifact("TransparentUpgradeableProxy.sol", "TransparentUpgradeableProxy").runtime,
  proxyAdmin: artifact("ProxyAdmin.sol", "ProxyAdmin").runtime,
};

const MOCK = parseAbi([
  "function setOracle()",
  "function accept(bytes input)",
  "function setReturn(bytes raw)",
  "function setByInput()",
  "function respond(bytes input, bytes raw)",
]);
const PQC = parseAbi([
  "function pqcVerify(bytes pubkey, bytes signature, bytes message) view returns (bool)",
  "function pqcKeyStatus(address account) view returns (bool, uint8, bytes, bool)",
]);
const LOCK = parseAbi([
  "function approvalMessage(address implementation, bytes data, uint256 nonce, uint256 deadline) view returns (bytes)",
  "function executeUpgrade(address implementation, bytes data, uint256 deadline, bytes mldsaSignature)",
  "function nonce() view returns (uint256)",
]);
const OWNABLE = parseAbi([
  "function transferOwnership(address newOwner)",
  "function owner() view returns (address)",
]);
const VAULT = parseAbi([
  "function initialize(address owner_)",
  "function version() view returns (string)",
]);

let anvil: ChildProcess;
let sender: Address;
let other: Address;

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
  [sender, other] = (await wallet.getAddresses()) as [Address, Address];
});
after(() => anvil.kill());

async function send(to: Address, data: Hex): Promise<void> {
  const hash = await wallet.sendTransaction({ account: sender, to, data });
  assert.equal((await pub.waitForTransactionReceipt({ hash })).status, "success");
}

async function deploy(file: string, name: string, args: unknown[] = []): Promise<Address> {
  const a = artifact(file, name);
  const hash = await wallet.deployContract({
    abi: a.abi,
    bytecode: a.bytecode,
    args,
    account: sender,
  });
  const receipt = await pub.waitForTransactionReceipt({ hash });
  assert.equal(receipt.status, "success");
  return getAddress(receipt.contractAddress!);
}

async function adminOf(proxy: Address): Promise<Address> {
  const w = await pub.getStorageAt({ address: proxy, slot: ADMIN_SLOT });
  return getAddress(`0x${w!.slice(-40)}`);
}

async function ownerOf(admin: Address): Promise<Address> {
  return pub.readContract({ address: admin, abi: OWNABLE, functionName: "owner" });
}

const pk = toHex(Uint8Array.from({ length: 2592 }, (_, i) => (i * 7 + 3) & 0xff));
const otherPk = toHex(Uint8Array.from({ length: 2592 }, (_, i) => (i * 5 + 1) & 0xff));

async function setRegistry(key: Hex, registered = true, alg = 1, proven = true): Promise<void> {
  await send(
    KEY_STATUS,
    encodeFunctionData({
      abi: MOCK,
      functionName: "respond",
      args: [
        encodeFunctionData({ abi: PQC, functionName: "pqcKeyStatus", args: [GUARDIAN] }),
        keyStatusReturn(registered, alg, key, proven),
      ],
    }),
  );
}

/**
 * A proxy over `impl`, initialised (or not) by the deployer, and its ProxyAdmin. OpenZeppelin 5.6 refuses empty init
 * data (ERC1967ProxyUninitialized), so "not initialised" is a constructor call that runs something else.
 */
async function stack(
  impl: Address,
  initialised = true,
): Promise<{ proxy: Address; admin: Address }> {
  const init = initialised
    ? encodeFunctionData({ abi: VAULT, functionName: "initialize", args: [sender] })
    : encodeFunctionData({ abi: VAULT, functionName: "version" });
  const proxy = await deploy("TransparentUpgradeableProxy.sol", "TransparentUpgradeableProxy", [
    impl,
    sender,
    init,
  ]);
  return { proxy, admin: await adminOf(proxy) };
}

async function lockFor(proxy: Address, admin: Address): Promise<Address> {
  return deploy("UpgradeLock.sol", "UpgradeLock", [GUARDIAN, keccak256(pk), proxy, admin, 9800n]);
}

const rejects = async (p: Promise<unknown>, check: RegExp): Promise<void> => {
  await assert.rejects(p, (e) => {
    assert.ok(e instanceof ArmingError, `not an ArmingError: ${String(e)}`);
    assert.match(e.check, check);
    assert.match(e.message, /Do NOT transfer ownership/);
    return true;
  });
};

test("SG2-M04: pre-arming rehearsal, gate, transfer and post-transfer checks on a local node", async () => {
  // ---- precompile stand-ins: an oracle verifier and a per-account registry
  const mock = artifact("MockPqcPrecompile.sol", "MockPqcPrecompile").runtime.runtime;
  for (const address of [VERIFY, KEY_STATUS]) {
    await pub.request({ method: "anvil_setCode" as never, params: [address, mock] as never });
  }
  await send(VERIFY, encodeFunctionData({ abi: MOCK, functionName: "setOracle" }));
  await send(KEY_STATUS, encodeFunctionData({ abi: MOCK, functionName: "setByInput" }));
  await setRegistry(pk);

  // ---- D1-D4: implementations, the real stack and the real (unarmed) lock
  const v1 = await deploy("DemoVaultV1.sol", "DemoVaultV1");
  const v2 = await deploy("DemoVaultV2.sol", "DemoVaultV2");
  const real = await stack(v1);
  const lock = await lockFor(real.proxy, real.admin);

  // ---- ARM-9 twin: a throwaway stack, armed, then a guardian approval executed through it
  const t = await stack(v1);
  const twinLock = await lockFor(t.proxy, t.admin);
  await send(
    t.admin,
    encodeFunctionData({ abi: OWNABLE, functionName: "transferOwnership", args: [twinLock] }),
  );
  const deadline = BigInt(Math.floor(Date.now() / 1000) + 3600);
  const initData = initV2Calldata(parseEther("100"));
  const message = await pub.readContract({
    address: twinLock,
    abi: LOCK,
    functionName: "approvalMessage",
    args: [v2, initData, 0n, deadline],
  });
  const sig = toHex(Uint8Array.from({ length: 4627 }, (_, i) => (i * 11) & 0xff));
  // T1: the oracle is told this one triple is valid. On diana this is a genuine guardian signature (approve CLI).
  await send(
    VERIFY,
    encodeFunctionData({
      abi: MOCK,
      functionName: "accept",
      args: [encodeFunctionData({ abi: PQC, functionName: "pqcVerify", args: [pk, sig, message] })],
    }),
  );
  await send(
    twinLock,
    encodeFunctionData({
      abi: LOCK,
      functionName: "executeUpgrade",
      args: [v2, initData, deadline, sig],
    }),
  );

  const runtimeOf = async (a: Address): Promise<Hex> => (await pub.getCode({ address: a }))!;
  const plan: ArmingPlan = {
    lock,
    guardian: GUARDIAN,
    guardianKeyHash: keccak256(pk),
    proxy: real.proxy,
    proxyAdmin: real.admin,
    deployer: sender,
    implementation: v1,
    implementation_runtime: artifact("DemoVaultV1.sol", "DemoVaultV1").runtime.runtime,
    version: "1",
    initializedVersion: 1n,
    vaultOwner: sender,
    preflight: { passed: true, reference: "T1 stub: preflight not built (ARM-5b)" },
  };
  const twin: ArmingPlan = {
    ...plan,
    lock: twinLock,
    proxy: t.proxy,
    proxyAdmin: t.admin,
    implementation: v2,
    implementation_runtime: artifact("DemoVaultV2.sol", "DemoVaultV2").runtime.runtime,
    version: "2",
    initializedVersion: 2n,
  };
  assert.equal(
    keccak256(await runtimeOf(v1)),
    keccak256(plan.implementation_runtime),
    "control: local build",
  );

  // ---- every wrong binding aborts before the transfer (TC-D02)
  const { preflight: _preflight, ...withoutPreflight } = plan;
  void _preflight;
  await rejects(checkBeforeTransfer(reader, { ...plan, proxy: t.proxy }, build), /^ARM-2/);
  await rejects(
    checkBeforeTransfer(reader, { ...plan, guardianKeyHash: keccak256(otherPk) }, build),
    /^ARM-2/,
  );
  await rejects(
    checkBeforeTransfer(reader, { ...plan, guardian: sender, deployer: sender }, build),
    /^ARM-2/,
  );
  await rejects(checkBeforeTransfer(reader, { ...plan, lock: twinLock }, build), /^ARM-2/);
  // a lock bound to a ProxyAdmin that is not the proxy's real admin
  // ProxyAdmin of another, still deployer-owned stack: only the admin slot differs
  const spare = await stack(v1);
  const wrongAdmin = await lockFor(real.proxy, spare.admin);
  await rejects(
    checkBeforeTransfer(reader, { ...plan, lock: wrongAdmin, proxyAdmin: spare.admin }, build),
    /^ARM-4/,
  );
  // SG2R R-M04-A: OZ v5's proxy obeys its IMMUTABLE admin, not the ERC-1967 admin slot. A proxy whose slot was
  // rewritten (here with anvil_setStorageAt, as an earlier incompatible implementation could) to name another
  // deployer-owned ProxyAdmin, with a lock bound to that one, must be refused: arming it would leave the proxy's
  // real admin, still owned by the deployer, in control.
  const diverged = await stack(v1);
  const decoy = (await stack(v1)).admin;
  await pub.request({
    method: "anvil_setStorageAt" as never,
    params: [
      diverged.proxy,
      ADMIN_SLOT,
      `0x${decoy.slice(2).toLowerCase().padStart(64, "0")}`,
    ] as never,
  });
  assert.equal(await adminOf(diverged.proxy), decoy, "control: the slot now names the decoy");
  const decoyLock = await lockFor(diverged.proxy, decoy);
  await assert.rejects(
    checkBeforeTransfer(
      reader,
      { ...plan, lock: decoyLock, proxy: diverged.proxy, proxyAdmin: decoy },
      build,
    ),
    (e) =>
      e instanceof ArmingError &&
      /^ARM-4/.test(e.check) &&
      e.message.includes(`immutable admin is ${diverged.admin}, not the bound ProxyAdmin`),
  );
  // ... and the slot check stays (defence in depth): a lock bound to the proxy's REAL (immutable) admin is still
  // refused while the slot names something else, since a rewritten slot means an implementation wrote ERC-1967
  // state and tools that read the slot would be misled
  const realAdminLock = await lockFor(diverged.proxy, diverged.admin);
  await assert.rejects(
    checkBeforeTransfer(
      reader,
      { ...plan, lock: realAdminLock, proxy: diverged.proxy, proxyAdmin: diverged.admin },
      build,
    ),
    (e) =>
      e instanceof ArmingError &&
      /^ARM-4/.test(e.check) &&
      e.message.includes("admin slot holds") &&
      e.message.includes("not the bound ProxyAdmin"),
  );
  await rejects(checkBeforeTransfer(reader, { ...plan, deployer: other }, build), /^ARM-4/);
  await rejects(
    checkBeforeTransfer(
      reader,
      { ...plan, implementation_runtime: twin.implementation_runtime },
      build,
    ),
    /^ARM-5 /,
  );
  await rejects(checkBeforeTransfer(reader, { ...plan, implementation: v2 }, build), /^ARM-5 /);
  await rejects(checkBeforeTransfer(reader, withoutPreflight, build), /^ARM-5b/);
  // an uninitialised proxy (anyone could take its owner role)
  const bare = await stack(v1, false);
  const bareLock = await lockFor(bare.proxy, bare.admin);
  await rejects(
    checkBeforeTransfer(
      reader,
      {
        ...plan,
        lock: bareLock,
        proxy: bare.proxy,
        proxyAdmin: bare.admin,
      },
      build,
    ),
    /^ARM-6/,
  );
  await rejects(checkBeforeTransfer(reader, { ...plan, vaultOwner: other }, build), /^ARM-6/);
  // the registry no longer holds the fingerprinted key
  await setRegistry(otherPk);
  await rejects(checkBeforeTransfer(reader, plan, build), /^ARM-7/);
  await rejects(checkRehearsal(reader, twin, plan, build), /^ARM-7/);
  for (const [registered, alg, proven] of [
    [false, 1, true],
    [true, 2, true],
    [true, 1, false],
  ] as const) {
    await setRegistry(pk, registered, alg, proven);
    await rejects(checkBeforeTransfer(reader, plan, build), /^ARM-7/);
  }
  await setRegistry(pk);

  // ---- the rehearsal must prove the signature path (TC-D03)
  await rejects(checkRehearsal(reader, { ...twin, proxy: real.proxy }, plan, build), /^ARM-9/);
  await rejects(
    checkRehearsal(reader, { ...twin, guardianKeyHash: keccak256(otherPk) }, plan, build),
    /^ARM-9/,
  );
  // a verifier that accepts everything is not live, and would let a junk approval through
  await send(
    VERIFY,
    encodeFunctionData({ abi: MOCK, functionName: "setReturn", args: [toHex(1n, { size: 32 })] }),
  );
  await rejects(checkRehearsal(reader, twin, plan, build), /^ARM-8 \(rehearsal/);
  await rejects(checkBeforeTransfer(reader, plan, build), /^ARM-8 /);
  await send(VERIFY, encodeFunctionData({ abi: MOCK, functionName: "setOracle" }));
  // a twin that was armed but never exercised by a guardian approval
  const t2 = await stack(v1);
  const idleTwin = await lockFor(t2.proxy, t2.admin);
  await send(
    t2.admin,
    encodeFunctionData({ abi: OWNABLE, functionName: "transferOwnership", args: [idleTwin] }),
  );
  await rejects(
    checkRehearsal(
      reader,
      { ...plan, lock: idleTwin, proxy: t2.proxy, proxyAdmin: t2.admin },
      plan,
      build,
    ),
    /^ARM-9c/,
  );
  // an unarmed twin proves nothing
  const t3 = await stack(v1);
  const unarmedTwin = await lockFor(t3.proxy, t3.admin);
  await rejects(
    checkRehearsal(
      reader,
      { ...plan, lock: unarmedTwin, proxy: t3.proxy, proxyAdmin: t3.admin },
      plan,
      build,
    ),
    /^ARM-4 \(rehearsal/,
  );
  assert.equal(await ownerOf(real.admin), sender, "nothing above transferred the real ProxyAdmin");

  // ---- a probe answer other than the expected one fails ARM-8b / ARM-9 (a node that lies about this one call)
  const EXECUTE =
    "0x" +
    encodeFunctionData({
      abi: LOCK,
      functionName: "executeUpgrade",
      args: [v1, "0x", 0n, "0x"],
    }).slice(2, 10);
  const lying = (answer: CallResult): ArmingReader => ({
    ...reader,
    call: (from, to, data, block) =>
      data.startsWith(EXECUTE) ? Promise.resolve(answer) : reader.call(from, to, data, block),
  });
  for (const [answer, check] of [
    [{ reverted: true, data: "0xdeadbeef" }, /^ARM-8b/],
    [{ reverted: true, data: "0x8baa579f" }, /^ARM-8b/],
    [{ reverted: false, data: "0x" }, /^probe/],
    [{ reverted: true, data: undefined }, /^probe/],
  ] as const) {
    await rejects(checkBeforeTransfer(lying(answer), plan, build), check);
  }
  await rejects(
    checkRehearsal(lying({ reverted: true, data: ADMIN_NOT_OWNED_BY_LOCK }), twin, plan, build),
    /^ARM-9 /,
  );
  await rejects(
    checkRehearsal(lying({ reverted: false, data: "0x" }), twin, plan, build),
    /^probe/,
  );

  // ---- reads that only a lying or faulty node would give: each check must still be able to fail
  const liar = (over: Partial<ArmingReader>): ArmingReader => ({ ...reader, ...over });
  const flipped = (code: Hex): Hex =>
    `${code.slice(0, -2)}${code.endsWith("00") ? "01" : "00"}` as Hex;
  await rejects(
    checkBeforeTransfer(
      liar({
        code: async (a, b) => (a === lock ? flipped(await reader.code(a, b)) : reader.code(a, b)),
      }),
      plan,
      build,
    ),
    /^ARM-3/,
  );
  await rejects(
    checkBeforeTransfer(
      liar({
        code: async (a, b) =>
          a === real.proxy ? flipped(await reader.code(a, b)) : reader.code(a, b),
      }),
      plan,
      build,
    ),
    /^ARM-4/,
  );
  // the proxy's Initializable slot reports another version: only ARM-6's proxy check differs
  await rejects(
    checkBeforeTransfer(
      liar({
        storageAt: async (a, slot, b) =>
          a === real.proxy && slot === INITIALIZABLE_SLOT
            ? `0x${"0".repeat(63)}2`
            : reader.storageAt(a, slot, b),
      }),
      plan,
      build,
    ),
    /^ARM-6/,
  );
  // status() claims the unarmed lock is armed: only ARM-8's armed-state comparison differs
  const STATUS = toFunctionSelector("status()");
  const armedStatus = encodeAbiParameters(
    parseAbiParameters("bool, bool, bool, uint8, bool, uint256, bool, uint256"),
    [true, true, true, 1, true, 2592n, true, 0n],
  );
  await rejects(
    checkBeforeTransfer(
      liar({
        call: (from, to, data, b) =>
          to === lock && data === STATUS
            ? Promise.resolve({ reverted: false, data: armedStatus })
            : reader.call(from, to, data, b),
      }),
      plan,
      build,
    ),
    /^ARM-8 /,
  );
  await rejects(
    checkBeforeTransfer(
      liar({
        storageAt: async (a, slot, b) =>
          a === v1
            ? "0x0000000000000000000000000000000000000000000000000000000000000000"
            : reader.storageAt(a, slot, b),
      }),
      plan,
      build,
    ),
    /^ARM-6/,
  );

  // ---- the gate passes in the correct state, at one block (TC-D01)
  const gate = await armingGate(reader, plan, twin, build);
  assert.equal(gate.deployment.block, gate.rehearsal.block, "one pinned block");
  const ids = [...gate.rehearsal.checks, ...gate.deployment.checks].map(
    (c) => c.check.split(" ")[0],
  );
  for (const id of [
    "ARM-1",
    "ARM-2",
    "ARM-3",
    "ARM-4",
    "ARM-5",
    "ARM-6",
    "ARM-7",
    "ARM-8",
    "ARM-8b",
    "ARM-9",
    "ARM-9c",
  ]) {
    assert.ok(ids.includes(id), `${id} recorded`);
  }

  // ---- D5: the irreversible transfer, then ARM-10/11
  await send(
    real.admin,
    encodeFunctionData({ abi: OWNABLE, functionName: "transferOwnership", args: [lock] }),
  );
  const afterRecord = await checkAfterTransfer(reader, plan, build, gate.deployment);
  assert.deepEqual(afterRecord.checks.map((c) => c.check.split(" ")[0]).slice(-2), [
    "ARM-10",
    "ARM-11",
  ]);
  // ARM-10 reads must come after the gate's block; ARM-11 must see the verifier refuse the junk approval
  await rejects(
    checkAfterTransfer(
      liar({ blockNumber: async () => BigInt(gate.deployment.block) }),
      plan,
      build,
      gate.deployment,
    ),
    /^ARM-10/,
  );
  await rejects(
    checkAfterTransfer(
      lying({ reverted: true, data: ADMIN_NOT_OWNED_BY_LOCK }),
      plan,
      build,
      gate.deployment,
    ),
    /^ARM-11/,
  );
  // the gate cannot be run again on an armed lock
  await rejects(checkBeforeTransfer(reader, plan, build), /^ARM-4/);
  // a verifier fault after the transfer is detected (but cannot be undone: residual risk)
  await send(
    VERIFY,
    encodeFunctionData({ abi: MOCK, functionName: "setReturn", args: [toHex(1n, { size: 32 })] }),
  );
  await rejects(checkAfterTransfer(reader, plan, build, gate.deployment), /^ARM-8 \(after/);
  await send(VERIFY, encodeFunctionData({ abi: MOCK, functionName: "setOracle" }));
  // the real lock's nonce is untouched: the twin's approval cannot be used on it (INV-05)
  assert.equal(await pub.readContract({ address: lock, abi: LOCK, functionName: "nonce" }), 0n);
});
