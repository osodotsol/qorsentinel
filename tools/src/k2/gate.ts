// K2 pre-transfer gates (ARCHITECTURE §5.3; INV-20). Read-only: nothing here signs or sends. `runK2Gate` returns
// only if K2-1…K2-9 and the arming checks all pass at ONE pinned block, read through two sources that agree. Any
// missing or inconsistent item aborts. `prepareTransfer` then re-checks freshness and returns the UNSIGNED
// `transferOwnership` call; sending it is the owner's separate, explicit act (D5) and is not done by this code.
import {
  decodeFunctionResult,
  encodeAbiParameters,
  encodeEventTopics,
  encodeFunctionData,
  getContractAddress,
  hexToBytes,
  keccak256,
  parseAbi,
  parseAbiParameters,
  type Address,
  type Hex,
} from "viem";
import {
  ADMIN_SLOT,
  type ArmingPlan,
  type ArmingRecord,
  checkBeforeTransfer,
  checkRehearsal,
  IMPLEMENTATION_SLOT,
  INITIALIZABLE_SLOT,
  maskedRuntimeEqual,
} from "../arming.js";
import { checkApprovalRecord } from "../approve.js";
import { DIANA_EVM_CHAIN_ID, PQC_KEY_STATUS_ADDRESS, PQC_VERIFY_ADDRESS } from "../chain.js";
import { assertPinned, type PinnedBuild, type Pins } from "./artifacts.js";
import { K2Error } from "./error.js";
import { preflight, type PreflightResult } from "./preflight.js";
import { crossChecked, type EvidenceReader, type Log, type Receipt, type Tx } from "./reader.js";
import { type Created, type K2Plan, type K2Record, parsePlan, parseRecord } from "./record.js";

export { K2Error };

/**
 * K2-R14: chain id 9800 is not identity (any local node can use it). A run recorded as live diana evidence must
 * find this public diana block (the Phase 0C probe deployment, SOURCES E-32) with this hash.
 */
export const DIANA_ANCHOR = {
  number: 10_752_329n,
  hash: "0x422f29e96ffa0571cea889ec71e197bfdbb4472f9720f3129b9d98dabc27bf30" as Hex,
} as const;

export async function assertDianaChain(r: EvidenceReader): Promise<void> {
  if ((await r.chainId()) !== DIANA_EVM_CHAIN_ID) fail("K2-X", "the node is not chain 9800");
  let hash: Hex | undefined;
  try {
    hash = (await r.block(DIANA_ANCHOR.number)).hash;
  } catch {
    fail("K2-X", `the diana anchor block ${DIANA_ANCHOR.number} is not available from the sources`);
  }
  if (!same(hash, DIANA_ANCHOR.hash))
    fail("K2-X", "the sources are not on diana (anchor block hash differs)");
}

/** Freshness limits (seconds). The deployment, rehearsal, gate and transfer belong to one session. */
export const MAX_HEAD_SKEW_SECONDS = 120n;
export const MAX_SESSION_SECONDS = 4n * 3600n;
export const MAX_REHEARSAL_AGE_SECONDS = 2n * 3600n;
export const MAX_GATE_AGE_SECONDS = 300n;

const ABI = parseAbi([
  "constructor(address guardian_, bytes32 guardianKeyHash_, address proxy_, address proxyAdmin_, uint256 expectedChainId_)",
  "function initialize(address owner_)",
  "function initializeV2(uint256 cap_)",
  "function executeUpgrade(address implementation, bytes data, uint256 deadline, bytes mldsaSignature)",
  "function transferOwnership(address newOwner)",
  "function nonce() view returns (uint256)",
  "function owner() view returns (address)",
  "function version() view returns (string)",
  "function depositCap() view returns (uint256)",
  "function totalDeposits() view returns (uint256)",
  "function pqcKeyStatus(address account) view returns (bool, uint8, bytes, bool)",
  "function pqcVerify(bytes pubkey, bytes signature, bytes message) view returns (bool)",
  "event UpgradeExecuted(uint256 indexed nonce, address indexed implementation, bytes32 codehash, bytes32 dataHash, address indexed submitter)",
  "event Upgraded(address indexed implementation)",
  "event AdminChanged(address previousAdmin, address newAdmin)",
  "event OwnershipTransferred(address indexed previousOwner, address indexed newOwner)",
  "event Initialized(uint64 version)",
  "event DepositCapSet(uint256 cap)",
]);

const topic = (eventName: "UpgradeExecuted" | "Upgraded" | "AdminChanged"): Hex =>
  encodeEventTopics({ abi: ABI, eventName })[0] as Hex;

const TRUE_WORD = `0x${"0".repeat(63)}1`;
const FALSE_WORD = `0x${"0".repeat(64)}`;

const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

export function proxyInitData(vaultOwner: Address): Hex {
  return encodeFunctionData({ abi: ABI, functionName: "initialize", args: [vaultOwner] });
}
export function rehearsalCalldata(depositCap: bigint): Hex {
  return encodeFunctionData({ abi: ABI, functionName: "initializeV2", args: [depositCap] });
}
export function lockConstructorArgs(
  guardian: Address,
  keyHash: Hex,
  proxy: Address,
  proxyAdmin: Address,
): Hex {
  return encodeAbiParameters(parseAbiParameters("address, bytes32, address, address, uint256"), [
    guardian,
    keyHash,
    proxy,
    proxyAdmin,
    DIANA_EVM_CHAIN_ID,
  ]);
}
export function proxyConstructorArgs(logic: Address, owner: Address, init: Hex): Hex {
  return encodeAbiParameters(parseAbiParameters("address, address, bytes"), [logic, owner, init]);
}

export interface ProbeSet {
  triples: { name: string; publicKey: Hex; message: Hex; signature: Hex; valid: boolean }[];
  upgradeName: string;
}

/** The committed public FX-2 file (its hash is pinned). */
export function parseProbes(text: string): ProbeSet {
  const f = JSON.parse(text) as {
    tripleNames: string[];
    triples: Record<string, { publicKey: Hex; message: Hex; signature: Hex; valid: boolean }>;
  };
  const triples = f.tripleNames.map((name) => ({ name, ...f.triples[name]! }));
  if (!triples.some((t) => t.valid) || !triples.some((t) => !t.valid) || !f.triples["upgrade"]) {
    throw new K2Error("K2-9", "the probe set lacks valid and invalid cases");
  }
  return { triples, upgradeName: "upgrade" };
}

export interface K2Input {
  plan: unknown;
  record: unknown;
  /** `keccak256` of the guardian's public key, from the guardian's own fingerprint file (INV-19e). */
  guardianKeyHash: Hex;
  build: PinnedBuild;
  pins: Pins;
  probeText: string;
}

export interface CreationEvidence {
  role: Created;
  address: Address;
  txHash: Hex;
  block: string;
  from: Address;
  inputKeccak256: Hex;
  constructorArgs: Hex;
}

export interface K2Evidence {
  schema: "qorsentinel.k2-evidence/v1";
  result: "passed";
  chainId: string;
  gateBlock: string;
  gateBlockTime: string;
  gateBlockHash: Hex;
  pins: Pins;
  plan: K2Plan;
  guardianKeyHash: Hex;
  creations: CreationEvidence[];
  proxyAdmin: Address;
  twinProxyAdmin: Address;
  twinV1: K2Record["twinV1"];
  approval: {
    messageKeccak256: Hex;
    signatureKeccak256: Hex;
    nonce: string;
    deadline: string;
    implementation: Address;
    implementationCodehash: Hex;
    calldata: Hex;
  };
  rehearsal: { txHash: Hex; block: string; submitter: Address; events: string[] };
  preflight: Record<"v1" | "v2", PreflightResult>;
  probes: { agreed: number; sdkArgumentOrderRejected: boolean };
  arming: { deployment: ArmingRecord; rehearsal: ArmingRecord };
  checks: { gate: string; detail: string }[];
}

interface Passed {
  gateBlock: bigint;
  gateBlockTime: bigint;
  gateBlockHash: Hex;
  evidence: K2Evidence;
  reader: EvidenceReader;
  realPlan: ArmingPlan;
  build: PinnedBuild;
  record: K2Record;
}
/** Only results produced by `runK2Gate` in this process can be used to prepare the transfer. */
const PASSED = new WeakMap<object, Passed>();

export interface K2Result {
  readonly evidence: K2Evidence;
}

function fail(gate: string, message: string): never {
  throw new K2Error(gate, message);
}

async function viewOf<T>(
  r: EvidenceReader,
  to: Address,
  functionName: "nonce" | "owner" | "version" | "depositCap" | "totalDeposits",
  block: bigint,
  gate: string,
): Promise<T> {
  const data = encodeFunctionData({ abi: ABI, functionName });
  const res = await r.call(to, to, data, block);
  if (res.reverted || res.data === "0x") fail(gate, `${functionName}() gave no answer on ${to}`);
  return decodeFunctionResult({ abi: ABI, functionName, data: res.data }) as T;
}

async function headFresh(r: EvidenceReader, clock: () => bigint) {
  const head = await r.block();
  const now = clock();
  const skew = head.timestamp > now ? head.timestamp - now : now - head.timestamp;
  if (skew > MAX_HEAD_SKEW_SECONDS) {
    fail("K2-F", `the head block's time differs from this machine's clock by ${skew} s`);
  }
  return head;
}

/** K2-1, K2-2, K2-3 for one creation. */
async function creation(
  r: EvidenceReader,
  role: Created,
  item: { address: Address; txHash: Hex },
  bytecode: Hex,
  args: Hex,
  deployer: Address,
  gateBlock: bigint,
): Promise<{ evidence: CreationEvidence; receipt: Receipt; tx: Tx }> {
  const tx = await r.tx(item.txHash);
  const receipt = await r.receipt(item.txHash);
  if (!same(tx.hash, item.txHash) || !same(receipt.transactionHash, item.txHash)) {
    fail("K2-3", `${role}: the endpoint answered about another transaction`);
  }
  if (tx.to !== null) fail("K2-3", `${role}: not a direct contract creation (factory or call)`);
  if (!same(tx.from, deployer))
    fail("K2-3", `${role}: created by ${tx.from}, not the planned deployer`);
  if (receipt.status !== 1n) fail("K2-3", `${role}: the creation did not succeed`);
  if (receipt.blockNumber !== tx.blockNumber || receipt.blockNumber > gateBlock) {
    fail("K2-3", `${role}: inconsistent or future creation block`);
  }
  await canonical(r, "K2-3", role, tx, receipt);
  const derived = getContractAddress({ from: tx.from, nonce: tx.nonce });
  if (
    receipt.contractAddress === null ||
    !same(receipt.contractAddress, item.address) ||
    !same(derived, item.address)
  ) {
    fail("K2-3", `${role}: the transaction did not create ${item.address}`);
  }
  if (!tx.input.startsWith(bytecode.toLowerCase())) {
    fail("K2-1", `${role}: creation bytecode differs from the pinned build`);
  }
  if (tx.input !== `${bytecode}${args.slice(2)}`.toLowerCase()) {
    fail("K2-2", `${role}: constructor arguments differ from the plan`);
  }
  return {
    evidence: {
      role,
      address: item.address,
      txHash: item.txHash,
      block: receipt.blockNumber.toString(),
      from: deployer,
      inputKeccak256: keccak256(tx.input),
      constructorArgs: args,
    },
    receipt,
    tx,
  };
}

const canonicalTopics = (l: Log): string => l.topics.join().toLowerCase();

/** K2-R3: the transaction and its receipt belong to the canonical block at that height (same hash everywhere). */
async function canonical(r: EvidenceReader, gate: string, what: string, tx: Tx, receipt: Receipt) {
  const block = await r.block(receipt.blockNumber);
  if (!same(tx.blockHash, block.hash) || !same(receipt.blockHash, block.hash)) {
    fail(
      gate,
      `${what}: the transaction or receipt is not in the canonical block ${receipt.blockNumber}`,
    );
  }
}

/** K2-3: the ProxyAdmin is the one this proxy's own creation made, owned by the deployer at birth. */
function adminProvenance(
  role: string,
  proxy: Address,
  admin: Address,
  deployer: Address,
  receipt: Receipt,
): void {
  if (!same(getContractAddress({ from: proxy, nonce: 1n }), admin)) {
    fail("K2-3", `${role}: ${admin} is not the contract the proxy's constructor creates`);
  }
  const word = (a: Address): string => a.slice(2).toLowerCase().padStart(64, "0");
  const changed = receipt.logs.filter(
    (l) => same(l.address, proxy) && l.topics[0] === topic("AdminChanged"),
  );
  if (changed.length !== 1 || changed[0]!.data !== `0x${"0".repeat(64)}${word(admin)}`) {
    fail("K2-3", `${role}: the creation receipt does not set exactly this ProxyAdmin`);
  }
  const ownership = encodeEventTopics({
    abi: ABI,
    eventName: "OwnershipTransferred",
    args: { previousOwner: "0x0000000000000000000000000000000000000000", newOwner: deployer },
  });
  const owned = receipt.logs.filter(
    (l) => same(l.address, admin) && canonicalTopics(l) === ownership.join().toLowerCase(),
  );
  if (owned.length !== 1)
    fail("K2-3", `${role}: the ProxyAdmin was not born owned by the deployer`);
}

/** A log as one comparable string. */
const logKey = (address: string, topics: readonly unknown[], data: string): string =>
  `${address}|${topics.join(",")}|${data}`.toLowerCase();

const upgradedKey = (proxy: Address, impl: Address): string =>
  logKey(
    proxy,
    encodeEventTopics({ abi: ABI, eventName: "Upgraded", args: { implementation: impl } }),
    "0x",
  );

/** The proxy's whole upgrade and admin history since its creation must be exactly `expected`. */
async function history(
  r: EvidenceReader,
  gate: string,
  what: string,
  proxy: Address,
  from: bigint,
  to: bigint,
  expected: { key: string; txHash: Hex }[],
): Promise<void> {
  const logs = await r.logs(proxy, from, to);
  const upgrades = logs.filter((l) => l.topics[0] === topic("Upgraded"));
  const got = upgrades.map((l) => `${logKey(l.address, l.topics, l.data)}@${l.transactionHash}`);
  const want = expected.map((e) => `${e.key}@${e.txHash.toLowerCase()}`);
  if (got.join(";") !== want.join(";")) {
    fail(
      gate,
      `${what}: its Upgraded history is not exactly the expected one (${got.length} events)`,
    );
  }
  if (logs.filter((l) => l.topics[0] === topic("AdminChanged")).length !== 1) {
    fail(gate, `${what}: its admin changed after creation, or the creation log is missing`);
  }
}

async function registryKey(r: EvidenceReader, guardian: Address, keyHash: Hex, block: bigint) {
  const data = encodeFunctionData({ abi: ABI, functionName: "pqcKeyStatus", args: [guardian] });
  const res = await r.call(guardian, PQC_KEY_STATUS_ADDRESS, data, block);
  if (res.reverted || res.data === "0x") fail("K2-5", "pqcKeyStatus gave no answer");
  const [registered, alg, key, proven] = decodeFunctionResult({
    abi: ABI,
    functionName: "pqcKeyStatus",
    data: res.data,
  }) as readonly [boolean, number, Hex, boolean];
  if (!registered || alg !== 1 || !proven || !same(keccak256(key), keyHash)) {
    fail("K2-5", "the registry does not hold the guardian's fingerprinted ML-DSA-87 key");
  }
  return hexToBytes(key);
}

/** ARM-9d, run by the gate itself in the same session: the live verifier agrees with the SDK on every triple. */
async function liveProbes(r: EvidenceReader, probes: ProbeSet, block: bigint) {
  const ask = async (publicKey: Hex, signature: Hex, message: Hex): Promise<string> => {
    const data = encodeFunctionData({
      abi: ABI,
      functionName: "pqcVerify",
      args: [publicKey, signature, message],
    });
    const res = await r.call(PQC_VERIFY_ADDRESS, PQC_VERIFY_ADDRESS, data, block);
    return res.reverted ? "reverted" : res.data.toLowerCase();
  };
  for (const t of probes.triples) {
    const got = await ask(t.publicKey, t.signature, t.message);
    if (got !== (t.valid ? TRUE_WORD : FALSE_WORD)) {
      fail("K2-9", `ARM-9d: the live verifier disagrees with the SDK on "${t.name}"`);
    }
  }
  const good = probes.triples.find((t) => t.name === probes.upgradeName)!;
  if ((await ask(good.publicKey, good.message, good.signature)) === TRUE_WORD) {
    fail("K2-9", "ARM-9d: the verifier accepts the SDK argument order");
  }
  return { agreed: probes.triples.length, sdkArgumentOrderRejected: true };
}

export async function runK2Gate(
  sources: { primary: EvidenceReader; second: EvidenceReader },
  input: K2Input,
  clock: () => bigint = () => BigInt(Math.floor(Date.now() / 1000)),
): Promise<K2Result> {
  if (!sources.second) fail("K2-X", "no second source: the evidence cannot be cross-checked");
  const r = crossChecked(sources.primary, sources.second);
  const plan = parsePlan(input.plan);
  const record = parseRecord(input.record);
  const { build, pins, guardianKeyHash } = input;
  if (!/^0x[0-9a-f]{64}$/.test(guardianKeyHash)) fail("K2-X", "no guardian fingerprint");
  assertPinned(build, input.probeText, pins);
  const probes = parseProbes(input.probeText);
  const checks: { gate: string; detail: string }[] = [];
  const pass = (gate: string, detail: string): void => void checks.push({ gate, detail });

  if ((await r.chainId()) !== DIANA_EVM_CHAIN_ID) fail("K2-X", "the node is not chain 9800");
  const head = await headFresh(r, clock);
  const gateBlock = head.number;
  const c = record.creations;
  const cap = BigInt(plan.depositCap);
  const init = proxyInitData(plan.vaultOwner);

  // ---- K2-1, K2-2, K2-3: how every contract came to exist
  const spec: [Created, Hex, Hex][] = [
    ["v1", build.v1.creation, "0x"],
    ["v2", build.v2.creation, "0x"],
    ["proxy", build.proxy.creation, proxyConstructorArgs(c.v1.address, plan.deployer, init)],
    [
      "lock",
      build.lock.creation,
      lockConstructorArgs(plan.guardian, guardianKeyHash, c.proxy.address, record.proxyAdmin),
    ],
    ["twinProxy", build.proxy.creation, proxyConstructorArgs(c.v1.address, plan.deployer, init)],
    [
      "twinLock",
      build.lock.creation,
      lockConstructorArgs(
        plan.guardian,
        guardianKeyHash,
        c.twinProxy.address,
        record.twinProxyAdmin,
      ),
    ],
  ];
  const made = {} as Record<Created, Awaited<ReturnType<typeof creation>>>;
  for (const [role, bytecode, args] of spec) {
    made[role] = await creation(r, role, c[role], bytecode, args, plan.deployer, gateBlock);
  }
  adminProvenance("proxy", c.proxy.address, record.proxyAdmin, plan.deployer, made.proxy.receipt);
  adminProvenance(
    "twinProxy",
    c.twinProxy.address,
    record.twinProxyAdmin,
    plan.deployer,
    made.twinProxy.receipt,
  );
  for (const [role, artifact] of [
    ["v1", build.v1],
    ["v2", build.v2],
  ] as const) {
    if (!maskedRuntimeEqual(await r.code(c[role].address, gateBlock), artifact)) {
      fail("K2-1", `${role}: the code on chain differs from the pinned build`);
    }
  }
  pass("K2-1", "creation bytecode equals the pinned build for V1, V2, both proxies and both locks");
  pass("K2-2", "constructor arguments equal the ABI encoding of the plan");
  pass("K2-3", "direct creations by the planned deployer; ProxyAdmins born from their own proxies");

  const oldest = Object.values(made).reduce(
    (a, m) => (m.receipt.blockNumber < a ? m.receipt.blockNumber : a),
    gateBlock,
  );
  if (head.timestamp - (await r.block(oldest)).timestamp > MAX_SESSION_SECONDS) {
    fail("K2-F", "the deployment is older than one session: redeploy");
  }

  // ---- K2-6 (transaction facts first: K2-4 and K2-7 need them)
  const rehearsalTx = await r.tx(record.rehearsalTxHash);
  const rehearsalReceipt = await r.receipt(record.rehearsalTxHash);

  // ---- K2-4: the rehearsal started from a genuine V1 state, and the real stack was never upgraded
  const s = record.twinV1;
  const snapshotBlock = BigInt(s.block);
  const R = c.twinLock.address;
  const Pt = c.twinProxy.address;
  if (
    snapshotBlock < made.twinLock.receipt.blockNumber ||
    snapshotBlock >= rehearsalReceipt.blockNumber
  ) {
    fail("K2-4", "the V1 snapshot was not taken after the twin existed and before the rehearsal");
  }
  if (
    s.nonce !== "0" ||
    s.version !== "1" ||
    s.initializedVersion !== "1" ||
    !same(s.implementation, c.v1.address) ||
    !same(s.owner, plan.vaultOwner)
  ) {
    fail("K2-4", "the recorded V1 snapshot is not the planned initial state");
  }
  const at = async (account: Address, slotId: Hex): Promise<bigint> =>
    BigInt(await r.storageAt(account, slotId, snapshotBlock));
  const onChain: [string, boolean][] = [
    ["nonce", (await viewOf<bigint>(r, R, "nonce", snapshotBlock, "K2-4")).toString() === s.nonce],
    ["version", (await viewOf<string>(r, Pt, "version", snapshotBlock, "K2-4")) === s.version],
    ["initializedVersion", (await at(Pt, INITIALIZABLE_SLOT)).toString() === s.initializedVersion],
    ["implementation", (await at(Pt, IMPLEMENTATION_SLOT)) === BigInt(s.implementation)],
    ["owner", same(await viewOf<Address>(r, Pt, "owner", snapshotBlock, "K2-4"), s.owner)],
    [
      "totalDeposits",
      (await viewOf<bigint>(r, Pt, "totalDeposits", snapshotBlock, "K2-4")).toString() ===
        s.totalDeposits,
    ],
    ["balance", (await r.balance(Pt, snapshotBlock)).toString() === s.balance],
  ];
  const differs = onChain.filter(([, ok]) => !ok).map(([k]) => k);
  if (differs.length) {
    fail(
      "K2-4",
      `the recorded V1 snapshot differs from the chain at its block: ${differs.join(", ")}`,
    );
  }
  await history(r, "K2-4", "twin proxy", Pt, made.twinProxy.receipt.blockNumber, gateBlock, [
    { key: upgradedKey(Pt, c.v1.address), txHash: c.twinProxy.txHash },
    { key: upgradedKey(Pt, c.v2.address), txHash: record.rehearsalTxHash },
  ]);
  await history(
    r,
    "K2-4",
    "real proxy",
    c.proxy.address,
    made.proxy.receipt.blockNumber,
    gateBlock,
    [{ key: upgradedKey(c.proxy.address, c.v1.address), txHash: c.proxy.txHash }],
  );
  const executed = async (lock: Address, from: bigint): Promise<Log[]> =>
    (await r.logs(lock, from, gateBlock)).filter((l) => l.topics[0] === topic("UpgradeExecuted"));
  const twinRuns = await executed(R, made.twinLock.receipt.blockNumber);
  if (twinRuns.length !== 1 || !same(twinRuns[0]!.transactionHash, record.rehearsalTxHash)) {
    fail(
      "K2-4",
      `the twin lock executed ${twinRuns.length} upgrades; exactly the rehearsal is allowed`,
    );
  }
  if ((await executed(c.lock.address, made.lock.receipt.blockNumber)).length !== 0) {
    fail("K2-4", "the real lock already executed an upgrade");
  }
  pass("K2-4", "twin started at V1 with nonce 0; the real proxy was never upgraded");

  // ---- K2-5: the approval is a genuine V1->V2 approval of exactly the planned upgrade
  const publicKey = await registryKey(r, plan.guardian, guardianKeyHash, gateBlock);
  const calldata = rehearsalCalldata(cap);
  const codehash = keccak256(build.v2.runtime);
  const a = record.approval;
  const problem = checkApprovalRecord(a, publicKey);
  if (problem !== undefined) fail("K2-5", `the signed approval is invalid: ${problem}`);
  const expected: [string, boolean][] = [
    ["lock", same(a.lock, R)],
    ["proxy", same(a.proxy, Pt)],
    ["implementation", same(a.implementation, c.v2.address)],
    ["implementationCodehash", same(a.implementationCodehash, codehash)],
    ["calldata", same(a.calldata, calldata)],
    ["nonce", a.nonce === "0"],
    ["guardian", same(a.guardian, plan.guardian)],
    ["guardianKeyHash", same(a.guardianKeyHash, guardianKeyHash)],
  ];
  const wrong = expected.filter(([, ok]) => !ok).map(([k]) => k);
  if (wrong.length)
    fail("K2-5", `the approval is not for the planned upgrade: ${wrong.join(", ")}`);
  pass("K2-5", "genuine ML-DSA-87 approval of V1->V2 on the twin, verified offline");

  // ---- K2-6: that approval, and nothing else, was executed
  const call = encodeFunctionData({
    abi: ABI,
    functionName: "executeUpgrade",
    args: [c.v2.address, calldata, BigInt(a.deadline), a.signature],
  });
  if (!same(rehearsalTx.hash, record.rehearsalTxHash))
    fail("K2-6", "another transaction was returned");
  if (!same(rehearsalReceipt.transactionHash, record.rehearsalTxHash)) {
    fail("K2-6", "another receipt was returned");
  }
  if (rehearsalReceipt.status !== 1n) fail("K2-6", "the rehearsal transaction did not succeed");
  if (rehearsalTx.to === null || !same(rehearsalTx.to, R)) {
    fail("K2-6", "the rehearsal transaction was not sent to the twin lock");
  }
  if (!same(rehearsalTx.input, call)) {
    fail("K2-6", "the rehearsal calldata is not exactly the signed approval");
  }
  if (
    rehearsalReceipt.blockNumber !== rehearsalTx.blockNumber ||
    rehearsalReceipt.blockNumber > gateBlock
  ) {
    fail("K2-6", "inconsistent or future rehearsal block");
  }
  await canonical(r, "K2-6", "rehearsal", rehearsalTx, rehearsalReceipt);
  const ranAt = (await r.block(rehearsalReceipt.blockNumber)).timestamp;
  if (ranAt > BigInt(a.deadline)) fail("K2-6", "the rehearsal ran after the approval's deadline");
  if (head.timestamp - ranAt > MAX_REHEARSAL_AGE_SECONDS) {
    fail("K2-F", "the rehearsal is too old: rehearse again in this session");
  }
  pass(
    "K2-6",
    `rehearsal ${record.rehearsalTxHash} succeeded at block ${rehearsalReceipt.blockNumber}`,
  );

  // ---- K2-7: exactly the expected events
  const wantLogs = [
    logKey(
      R,
      encodeEventTopics({
        abi: ABI,
        eventName: "UpgradeExecuted",
        args: { nonce: 0n, implementation: c.v2.address, submitter: rehearsalTx.from },
      }),
      encodeAbiParameters(parseAbiParameters("bytes32, bytes32"), [codehash, keccak256(calldata)]),
    ),
    upgradedKey(Pt, c.v2.address),
    logKey(
      Pt,
      encodeEventTopics({ abi: ABI, eventName: "Initialized" }),
      encodeAbiParameters(parseAbiParameters("uint64"), [2n]),
    ),
    logKey(
      Pt,
      encodeEventTopics({ abi: ABI, eventName: "DepositCapSet" }),
      encodeAbiParameters(parseAbiParameters("uint256"), [cap]),
    ),
  ];
  const gotLogs = rehearsalReceipt.logs.map((l) => logKey(l.address, l.topics, l.data));
  if ([...gotLogs].sort().join(";") !== [...wantLogs].sort().join(";")) {
    fail(
      "K2-7",
      `the receipt's events are not exactly the four expected (${gotLogs.length} found)`,
    );
  }
  pass("K2-7", "UpgradeExecuted, Upgraded, Initialized(2), DepositCapSet and nothing else");

  // ---- K2-8: the resulting V2 state
  const slot = async (account: Address, at: Hex): Promise<bigint> =>
    BigInt(await r.storageAt(account, at, gateBlock));
  if ((await slot(Pt, IMPLEMENTATION_SLOT)) !== BigInt(c.v2.address)) {
    fail("K2-8", "the twin proxy does not run V2");
  }
  if ((await slot(Pt, ADMIN_SLOT)) !== BigInt(record.twinProxyAdmin)) {
    fail("K2-8", "the twin proxy's admin slot changed");
  }
  if ((await slot(Pt, INITIALIZABLE_SLOT)) !== 2n) fail("K2-8", "Initializable is not 2");
  const state: [string, boolean][] = [
    ["version", (await viewOf<string>(r, Pt, "version", gateBlock, "K2-8")) === "2"],
    ["depositCap", (await viewOf<bigint>(r, Pt, "depositCap", gateBlock, "K2-8")) === cap],
    ["owner", same(await viewOf<Address>(r, Pt, "owner", gateBlock, "K2-8"), plan.vaultOwner)],
    [
      "totalDeposits",
      (await viewOf<bigint>(r, Pt, "totalDeposits", gateBlock, "K2-8")) === BigInt(s.totalDeposits),
    ],
    ["balance", (await r.balance(Pt, gateBlock)) === BigInt(s.balance)],
    ["nonce", (await viewOf<bigint>(r, R, "nonce", gateBlock, "K2-8")) === 1n],
  ];
  const broken = state.filter(([, ok]) => !ok).map(([k]) => k);
  if (broken.length) fail("K2-8", `unexpected resulting state: ${broken.join(", ")}`);
  pass(
    "K2-8",
    "V2 installed and initialised; cap as signed; owner and balances preserved; nonce 1",
  );

  // ---- K2-9: preflight bound to the code on chain, and live probes in this session
  const scan = async (role: "v1" | "v2"): Promise<PreflightResult> => {
    const result = preflight(await r.code(c[role].address, gateBlock));
    if (!result.passed) {
      fail("K2-9", `preflight of ${role} failed: ${result.findings.join("; ")}`);
    }
    if (result.codeKeccak256 !== keccak256(build[role].runtime)) {
      fail("K2-9", `preflight of ${role} was not run on the pinned code`);
    }
    return result;
  };
  const scans = { v1: await scan("v1"), v2: await scan("v2") };
  const probeResult = await liveProbes(r, probes, gateBlock);
  pass("K2-9", `preflight clean on the pinned V1 and V2; ${probeResult.agreed} live probes agree`);

  // ---- arming checks at the same block (ARM-1…ARM-9c)
  const common = {
    guardian: plan.guardian,
    guardianKeyHash,
    deployer: plan.deployer,
    vaultOwner: plan.vaultOwner,
  };
  const reference = (p: PreflightResult): { passed: true; reference: string } => ({
    passed: true,
    reference: `K2 preflight of code ${p.codeKeccak256}`,
  });
  const realPlan: ArmingPlan = {
    ...common,
    lock: c.lock.address,
    proxy: c.proxy.address,
    proxyAdmin: record.proxyAdmin,
    implementation: c.v1.address,
    implementation_runtime: build.v1.runtime,
    version: "1",
    initializedVersion: 1n,
    preflight: reference(scans.v1),
  };
  const twinPlan: ArmingPlan = {
    ...common,
    lock: R,
    proxy: Pt,
    proxyAdmin: record.twinProxyAdmin,
    implementation: c.v2.address,
    implementation_runtime: build.v2.runtime,
    version: "2",
    initializedVersion: 2n,
    preflight: reference(scans.v2),
  };
  const rehearsalArm = await checkRehearsal(r, twinPlan, realPlan, build, gateBlock);
  const deploymentArm = await checkBeforeTransfer(r, realPlan, build, gateBlock);
  if (!same((await r.block(gateBlock)).hash, head.hash)) {
    fail(
      "K2-F",
      "the gate block changed while the gate ran (reorganisation or inconsistent sources)",
    );
  }

  const evidence: K2Evidence = {
    schema: "qorsentinel.k2-evidence/v1",
    result: "passed",
    chainId: DIANA_EVM_CHAIN_ID.toString(),
    gateBlock: gateBlock.toString(),
    gateBlockTime: head.timestamp.toString(),
    gateBlockHash: head.hash,
    pins,
    plan,
    guardianKeyHash,
    creations: spec.map(([role]) => made[role].evidence),
    proxyAdmin: record.proxyAdmin,
    twinProxyAdmin: record.twinProxyAdmin,
    twinV1: s,
    approval: {
      messageKeccak256: keccak256(a.message),
      signatureKeccak256: keccak256(a.signature),
      nonce: a.nonce,
      deadline: a.deadline,
      implementation: c.v2.address,
      implementationCodehash: codehash,
      calldata,
    },
    rehearsal: {
      txHash: record.rehearsalTxHash,
      block: rehearsalReceipt.blockNumber.toString(),
      submitter: rehearsalTx.from,
      events: ["UpgradeExecuted", "Upgraded", "Initialized", "DepositCapSet"],
    },
    preflight: scans,
    probes: probeResult,
    arming: { deployment: deploymentArm, rehearsal: rehearsalArm },
    checks,
  };
  const result: K2Result = Object.freeze({ evidence });
  PASSED.set(result, {
    gateBlock,
    gateBlockTime: head.timestamp,
    gateBlockHash: head.hash,
    evidence,
    reader: r,
    realPlan,
    build,
    record,
  });
  return result;
}

export interface TransferCall {
  from: Address;
  to: Address;
  data: Hex;
  chainId: string;
  gateBlock: string;
  /** The sender must confirm its own endpoint has this hash at `gateBlock` (the same chain the gate verified). */
  gateBlockHash: Hex;
  checkedBlock: string;
  /** Unix seconds (chain time). The sender must refuse to send after this; run the gate again instead. */
  notAfter: string;
}

/**
 * Immediately before D5: refuses an old or forged gate result, re-runs the real lock's checks at a new head, and
 * confirms the real proxy still has its creation history only. Returns the unsigned call. It does NOT send it.
 */
export async function prepareTransfer(
  result: K2Result,
  clock: () => bigint = () => BigInt(Math.floor(Date.now() / 1000)),
): Promise<TransferCall> {
  const passed = PASSED.get(result);
  if (passed === undefined) fail("K2-X", "this is not a gate result produced in this session");
  const { gateBlock, gateBlockTime, gateBlockHash, reader: r, realPlan, build, record } = passed;
  const now = clock();
  if (now - gateBlockTime > MAX_GATE_AGE_SECONDS) {
    fail("K2-F", "the gate result is stale: run the gate again");
  }
  const head = await headFresh(r, clock);
  if (head.number < gateBlock) fail("K2-F", "the head is before the gate block");
  if (!same((await r.block(gateBlock)).hash, gateBlockHash)) {
    fail("K2-F", "the gate block is no longer canonical");
  }
  await checkBeforeTransfer(r, realPlan, build, head.number);
  const proxy = record.creations.proxy;
  await history(
    r,
    "K2-F",
    "real proxy",
    proxy.address,
    (await r.tx(proxy.txHash)).blockNumber,
    head.number,
    [{ key: upgradedKey(proxy.address, record.creations.v1.address), txHash: proxy.txHash }],
  );
  return {
    from: realPlan.deployer,
    to: realPlan.proxyAdmin,
    data: encodeFunctionData({
      abi: ABI,
      functionName: "transferOwnership",
      args: [realPlan.lock],
    }),
    chainId: DIANA_EVM_CHAIN_ID.toString(),
    gateBlock: gateBlock.toString(),
    gateBlockHash,
    checkedBlock: head.number.toString(),
    notAfter: (gateBlockTime + MAX_GATE_AGE_SECONDS).toString(),
  };
}
