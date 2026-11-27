// End to end on a LOCAL anvil node (T2): the real `approve` CLI reads a deployed UpgradeLock, signs with a throwaway
// key, the SDK verifies the signature, the fixture verifier is told about that one verified triple, and the contract
// accepts it. No private keys are used for transactions (anvil's unlocked accounts), nothing leaves this machine.
//   npm run test:e2e        (needs `forge build` and `anvil` on PATH)
import assert from "node:assert/strict";
import { type ChildProcess, spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createServer } from "node:net";
import { join, resolve } from "node:path";
import { after, before, test } from "node:test";
import {
  createPublicClient,
  createWalletClient,
  defineChain,
  encodeFunctionData,
  getAddress,
  hexToBytes,
  http,
  keccak256,
  parseAbi,
  parseEther,
  toHex,
  type Abi,
  type Address,
  type Hex,
} from "viem";
import { initV2Calldata } from "../../fixtures/gen.js";
import { type SignedApproval, verifySignedApproval } from "../../src/approve.js";
import {
  keyStatusReturn,
  makeTestKey,
  runCli,
  secretStrings,
  TOOLS_DIR,
  type TestKey,
} from "../helpers.js";

// Deterministic apart from two things chosen at run time: a free port (so the test cannot talk to some other node) and
// the genesis time, set to now because `approve` refuses a chain whose clock differs from this machine's (K1-F02).
// The key is a fixed public test key and the accounts are anvil's fixed development accounts.
const PORT = await new Promise<number>((done) => {
  const probe = createServer();
  probe.listen(0, "127.0.0.1", () => {
    const address = probe.address() as { port: number };
    probe.close(() => done(address.port));
  });
});
const RPC = `http://127.0.0.1:${PORT}`;
const GENESIS_TIME = Math.floor(Date.now() / 1000);
const VERIFY: Address = "0x0000000000000000000000000000000000000a01";
const KEY_STATUS: Address = "0x0000000000000000000000000000000000000a02";
const IMPL_SLOT = "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc";
const ADMIN_SLOT = "0xb53127684a568b3173ae13b9f8a6016e243e63b6e8ee1178d6a717850b5d6103";

const chain = defineChain({
  id: 9800,
  name: "local anvil",
  nativeCurrency: { name: "QOR", symbol: "QOR", decimals: 18 },
  rpcUrls: { default: { http: [RPC] } },
});
const pub = createPublicClient({ chain, transport: http(RPC) });
const wallet = createWalletClient({ chain, transport: http(RPC) });

function artifact(file: string, name: string): { abi: Abi; bytecode: Hex; runtime: Hex } {
  const path = resolve(TOOLS_DIR, `../contracts/out/${file}/${name}.json`);
  const a = JSON.parse(readFileSync(path, "utf8")) as {
    abi: Abi;
    bytecode: { object: Hex };
    deployedBytecode: { object: Hex };
  };
  return { abi: a.abi, bytecode: a.bytecode.object, runtime: a.deployedBytecode.object };
}

let anvil: ChildProcess;
let key: TestKey;
let sender: Address;

before(async () => {
  key = makeTestKey({}, "qorsentinel-e2e-guardian-v1");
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
      String(GENESIS_TIME),
    ],
    {
      stdio: "ignore",
    },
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
  sender = (await wallet.getAddresses())[0]!;
});

after(() => {
  anvil.kill();
  key.cleanup();
});

async function send(to: Address, data: Hex): Promise<void> {
  const hash = await wallet.sendTransaction({ account: sender, to, data });
  const receipt = await pub.waitForTransactionReceipt({ hash });
  assert.equal(receipt.status, "success");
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

async function slotAddress(address: Address, slot: Hex): Promise<Address> {
  const word = await pub.getStorageAt({ address, slot });
  return getAddress("0x" + word!.slice(-40));
}

test("approve CLI → SDK verification → contract acceptance, on a local node", async () => {
  // precompile stand-ins
  for (const [address, file, name] of [
    [VERIFY, "FixturePqcVerifier.sol", "FixturePqcVerifier"],
    [KEY_STATUS, "MockPqcPrecompile.sol", "MockPqcPrecompile"],
  ] as const) {
    await pub.request({
      method: "anvil_setCode" as never,
      params: [address, artifact(file, name).runtime] as never,
    });
  }
  const mockAbi = parseAbi(["function setReturn(bytes raw)"]);
  const registry = keyStatusReturn(true, 1, toHex(key.publicKey), true);
  await send(
    KEY_STATUS,
    encodeFunctionData({ abi: mockAbi, functionName: "setReturn", args: [registry] }),
  );

  const v1 = await deploy("DemoVaultV1.sol", "DemoVaultV1");
  const v2 = await deploy("DemoVaultV2.sol", "DemoVaultV2");
  const vaultAbi = parseAbi([
    "function initialize(address owner_)",
    "function version() view returns (string)",
    "function depositCap() view returns (uint256)",
  ]);
  const proxy = await deploy("TransparentUpgradeableProxy.sol", "TransparentUpgradeableProxy", [
    v1,
    sender,
    encodeFunctionData({ abi: vaultAbi, functionName: "initialize", args: [sender] }),
  ]);
  const admin = await slotAddress(proxy, ADMIN_SLOT);
  const lock = await deploy("UpgradeLock.sol", "UpgradeLock", [
    key.evm,
    keccak256(key.publicKey),
    proxy,
    admin,
    9800n,
  ]);
  await send(
    admin,
    encodeFunctionData({
      abi: parseAbi(["function transferOwnership(address newOwner)"]),
      functionName: "transferOwnership",
      args: [lock],
    }),
  );

  const initData = initV2Calldata(parseEther("100"));
  // the expected code hash comes from the local build, never from the node
  const codehash = keccak256(artifact("DemoVaultV2.sol", "DemoVaultV2").runtime);
  assert.equal(keccak256((await pub.getCode({ address: v2 }))!), codehash);
  const out = join(key.dir, "approval.json");
  const r = await runCli("approve", [
    "--rpc",
    RPC,
    "--lock",
    lock,
    "--proxy",
    proxy,
    "--implementation",
    v2,
    "--data",
    initData,
    "--expect-nonce",
    "0",
    "--ttl",
    "600",
    "--expect-codehash",
    codehash,
    "--key-file",
    key.path,
    "--out",
    out,
    "--yes",
  ]);
  assert.equal(r.code, 0, r.stderr);
  const record = JSON.parse(r.stdout) as SignedApproval;
  for (const s of secretStrings(key))
    assert.ok(!(r.stdout + r.stderr).includes(s), "no secret output");

  // exact agreement with the deployed contract, then genuine verification with the SDK
  const lockAbi = artifact("UpgradeLock.sol", "UpgradeLock").abi;
  const onChainMessage = await pub.readContract({
    address: lock,
    abi: lockAbi,
    functionName: "approvalMessage",
    args: [v2, initData, 0n, BigInt(record.deadline)],
  });
  assert.equal(record.message, onChainMessage);
  assert.ok(verifySignedApproval(record, key.publicKey));

  const execute = (signature: Hex): Promise<unknown> =>
    pub.simulateContract({
      account: sender,
      address: lock,
      abi: lockAbi,
      functionName: "executeUpgrade",
      args: [v2, initData, BigInt(record.deadline), signature],
    });

  await assert.rejects(
    execute(record.signature),
    /InvalidPqcSignature/,
    "verifier does not know it yet",
  );

  // fixture-verifier rule: register ONLY what the SDK verified
  const verifierAbi = parseAbi(["function allow(bytes pubkey, bytes signature, bytes message)"]);
  await send(
    VERIFY,
    encodeFunctionData({
      abi: verifierAbi,
      functionName: "allow",
      args: [toHex(key.publicKey), record.signature, record.message],
    }),
  );
  const tampered = hexToBytes(record.signature);
  tampered[100] = (tampered[100] ?? 0) ^ 1;
  await assert.rejects(execute(toHex(tampered)), /InvalidPqcSignature/);

  await send(
    lock,
    encodeFunctionData({
      abi: lockAbi,
      functionName: "executeUpgrade",
      args: [v2, initData, BigInt(record.deadline), record.signature],
    }),
  );
  assert.equal(await slotAddress(proxy, IMPL_SLOT), v2);
  assert.equal(
    await pub.readContract({ address: proxy, abi: vaultAbi, functionName: "version" }),
    "2",
  );
  assert.equal(
    await pub.readContract({ address: proxy, abi: vaultAbi, functionName: "depositCap" }),
    parseEther("100"),
  );
  assert.equal(await pub.readContract({ address: lock, abi: lockAbi, functionName: "nonce" }), 1n);
  await assert.rejects(execute(record.signature), /InvalidPqcSignature/, "replay fails");

  // the fingerprint tool against this node's registry
  const fpFile = join(key.dir, "fp.json");
  const fp = await runCli("fingerprint", ["--key-file", key.path, "--out", fpFile]);
  assert.equal(fp.code, 0, fp.stderr);
  const check = await runCli("fingerprint", ["--verify", fpFile, "--rpc", RPC]);
  assert.equal(check.code, 0, check.stderr);
});
