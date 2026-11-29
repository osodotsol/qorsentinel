// Scoped sender for the DISPOSABLE DEMONSTRATION STACK only (ADR-22). This module is read-only: it derives the
// exact transactions from the pinned build and checks every precondition. It is NOT a K2-gated deployment and the K2
// gate rejects its record. Every chain fact comes from ONE operator's endpoints (single-operator trust assumption,
// ARCHITECTURE §5.3): nothing here claims independent verification.
import { evmToQor } from "@qorechain/sdk";
import {
  concatHex,
  decodeFunctionResult,
  decodeFunctionData,
  encodeFunctionData,
  getAddress,
  getContractAddress,
  hexToBytes,
  isAddress,
  keccak256,
  parseAbi,
  type Address,
  type Hex,
} from "viem";
import { PQC_KEY_STATUS_ADDRESS } from "../chain.js";
import {
  assertContractsPinned,
  type PinnedArtifact,
  type PinnedBuild,
  type Pins,
} from "../k2/artifacts.js";
import {
  assertDianaChain,
  lockConstructorArgs,
  proxyConstructorArgs,
  proxyInitData,
} from "../k2/gate.js";
import { checkApprovalRecord, type SignedApproval } from "../approve.js";
import type { EvidenceReader } from "../k2/reader.js";
import type { BlockRef, HashReads } from "./bound.js";
import { DEMO_MARKER_OWNER } from "../k2/record.js";
import { planBudget } from "../window/policy.js";
import { windowProblems } from "../window/state.js";
import type { EvmReader, NativeReader } from "../window/native.js";
import { msg, ours, SafeText } from "./safe.js";

export class DemoError extends Error {
  override name = "DemoError";
  constructor(
    /** "not-sent": nothing was handed to any endpoint by the failing step. Otherwise do NOT resend. */
    readonly state: "not-sent" | "outcome-unknown" | "failed-on-chain",
    /** Built with `msg` (safe.ts): the only text an error of the sender may carry. */
    readonly safe: SafeText,
    readonly txHash?: Hex,
  ) {
    super(safe.text);
  }
}

export const PLAN_SCHEMA = "qorsentinel.demo-plan/v1";
export const RECORD_SCHEMA = "qorsentinel.demo-record/v1";
export const LABEL =
  "DISPOSABLE DEMONSTRATION STACK. Not K2-gated. Single-operator trust assumption: every chain fact is one operator's claim.";

export type Phase = "deploy" | "arm" | "scenarios" | "lv08";
export const DEPLOY_STEPS = ["v1", "v2", "malicious", "proxy", "lock"] as const;
/** The operations scenarios in execution order (DEPLOYMENT §4). LV-08 runs separately under a narrowed window. */
export const SCENARIO_STEPS = [
  "deposit",
  "lv03",
  "lv04",
  "lv05",
  "lv06",
  "lv02",
  "lv10",
  "lv07",
] as const;
export type ScenarioStep = (typeof SCENARIO_STEPS)[number];
export type Step = (typeof DEPLOY_STEPS)[number] | "arm" | ScenarioStep | "lv08";

/** Gas limits: local measurement (mocked precompiles) plus about 30 %; diana charges max(used, limit / 2). */
export const GAS_LIMITS: Record<Step, bigint> = {
  v1: 470_000n,
  v2: 620_000n,
  malicious: 510_000n,
  proxy: 860_000n,
  lock: 2_350_000n,
  arm: 60_000n,
  // executeUpgrade must leave pqcVerify its gas pre-check (about 95k) after a 4627-byte signature
  deposit: 120_000n,
  lv03: 120_000n,
  lv04: 600_000n,
  lv05: 600_000n,
  lv06: 600_000n,
  lv02: 700_000n,
  lv10: 120_000n,
  lv07: 600_000n,
  lv08: 30_000n,
};
/** The only value the demonstration ever places in its vault: 0.01 test QOR. */
export const DEPOSIT_WEI = 10_000_000_000_000_000n;
/** LV-08 sends 1 wei to this address, which a window scoped to the lock must refuse. */
export const LV08_RECIPIENT: Address = "0x000000000000000000000000000000000000dEaD";
/** The rehearsal approval must stay valid at least this long after planning. */
export const MIN_APPROVAL_MARGIN_SECONDS = 1800n;
/** Hard caps. diana's gas price was 112.5 gwei on 2026-11-27. */
export const MAX_FEE_CAP_WEI = 300_000_000_000n;
export const MAX_TOTAL_UQOR = 2_000_000n;
export const PLAN_LIFETIME_SECONDS = 300n;
/** Eight watched transactions with their reads: an expiry half-way would leave a stack that cannot be resumed. */
export const SCENARIO_PLAN_LIFETIME_SECONDS = 900n;
export const planLifetime = (phase: Phase): bigint =>
  phase === "scenarios" ? SCENARIO_PLAN_LIFETIME_SECONDS : PLAN_LIFETIME_SECONDS;
export const MAX_HEAD_SKEW_SECONDS = 120n;
/** A window must still have this many blocks (about 80 s on diana) before a transaction is sent. */
export const MIN_WINDOW_BLOCKS = 60n;

const ABI = parseAbi([
  "function transferOwnership(address newOwner)",
  "function deposit() payable",
  "function upgradeAndCall(address proxy, address implementation, bytes data) payable",
  "function executeUpgrade(address implementation, bytes data, uint256 deadline, bytes mldsaSignature)",
  "function initializeV2(uint256 cap_)",
  "function owner() view returns (address)",
  "function totalDeposits() view returns (uint256)",
  "function pqcKeyStatus(address account) view returns (bool, uint8, bytes, bool)",
]);

export interface DemoInputs {
  deployer: Address;
  guardian: Address;
  /** From the guardian's own fingerprint file. */
  guardianKeyHash: Hex;
  maxFeePerGas: bigint;
  maxPriorityFeePerGas: bigint;
}

export interface DemoBuild {
  build: PinnedBuild;
  pins: Pins;
  malicious: PinnedArtifact;
  maliciousPins: { creationKeccak256: Hex; runtimeKeccak256: Hex };
}

export interface PlannedDemoTx {
  step: Step;
  nonce: string;
  to: Address | null;
  data: Hex;
  /** wei, decimal */
  value: string;
  gas: string;
  /** Contract creations only: CREATE(deployer, nonce). */
  expectedAddress?: Address;
}

export interface DemoRecord {
  schema: typeof RECORD_SCHEMA;
  label: typeof LABEL;
  k2Gated: false;
  deployer: Address;
  guardian: Address;
  guardianKeyHash: Hex;
  creations: Record<(typeof DEPLOY_STEPS)[number], { address: Address; txHash: Hex }>;
  proxyAdmin: Address;
}

export interface DemoPlan {
  schema: typeof PLAN_SCHEMA;
  label: typeof LABEL;
  phase: Phase;
  chainId: "9800";
  deployer: Address;
  guardian: Address;
  guardianKeyHash: Hex;
  maxFeePerGas: string;
  maxPriorityFeePerGas: string;
  planBlock: { number: string; hash: Hex; timestamp: string };
  notAfter: string;
  nonceStart: string;
  txs: PlannedDemoTx[];
  window: { targets: Address[]; txs: string; valueUqor: string; largestUqor: string };
  /** All phases but deploy: the record of the demonstration stack. */
  record?: DemoRecord;
  /** Scenario phase only: the guardian's signed approval of the V1->V2 upgrade of the demonstration lock. */
  approval?: SignedApproval;
}

export interface DemoDeps {
  reader: EvidenceReader;
  evm: Pick<EvmReader, "pendingNonce" | "gasPrice">;
  native: NativeReader;
  clock: () => bigint;
  /** Network identity. The default is the diana anchor check; tests on a local node replace it. */
  identity?: (reader: EvidenceReader) => Promise<void>;
  /** eth_call with value and gas at `block`; a revert returns its data. Needed for the scenarios. */
  simulate?: (
    tx: { from: Address; to: Address; data: Hex; value: bigint; gas: bigint },
    block: bigint,
  ) => Promise<{ reverted: boolean; data: Hex | undefined }>;
  /** Set by the pre-send checks: no read is retried beyond this plan expiry (see retry.ts). */
  limitReads?: (notAfter: bigint | undefined) => void;
  /**
   * State reads at one block named by its hash (EIP-1898, bound.ts). The arming checks need it: without it they
   * refuse, never falling back to reads by number.
   */
  atHash?: (at: BlockRef) => HashReads;
  /** Gas used and effective price of a mined transaction, for evidence. */
  receiptCost?: (hash: Hex) => Promise<{ gasUsed: bigint; effectiveGasPrice: bigint }>;
}

const fail = (message: SafeText): never => {
  throw new DemoError("not-sent", message);
};
const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

export function assertDemoBuild(b: DemoBuild): void {
  assertContractsPinned(b.build, b.pins);
  if (
    keccak256(b.malicious.creation) !== b.maliciousPins.creationKeccak256 ||
    keccak256(b.malicious.runtime) !== b.maliciousPins.runtimeKeccak256
  ) {
    fail(msg`the demonstration's MaliciousV2 build differs from its pin`);
  }
}

function checkInputs(i: DemoInputs): void {
  for (const [name, a] of [
    ["deployer", i.deployer],
    ["guardian", i.guardian],
  ] as const) {
    if (!isAddress(a, { strict: false }) || BigInt(a) === 0n)
      fail(msg`${name}: not a non-zero address`);
  }
  if (same(i.deployer, i.guardian)) fail(msg`the guardian must not be the deployer`);
  if (!/^0x[0-9a-f]{64}$/.test(i.guardianKeyHash)) fail(msg`no guardian key fingerprint`);
  if (i.maxFeePerGas <= 0n || i.maxFeePerGas > MAX_FEE_CAP_WEI) {
    fail(msg`maxFeePerGas must be between 1 wei and ${MAX_FEE_CAP_WEI} wei`);
  }
  if (i.maxPriorityFeePerGas < 0n || i.maxPriorityFeePerGas > i.maxFeePerGas) {
    fail(msg`maxPriorityFeePerGas must be between 0 and maxFeePerGas`);
  }
}

const creationData = (
  b: DemoBuild,
  step: (typeof DEPLOY_STEPS)[number],
  i: DemoInputs,
  a: (s: (typeof DEPLOY_STEPS)[number]) => Address,
): Hex => {
  switch (step) {
    case "v1":
      return b.build.v1.creation;
    case "v2":
      return b.build.v2.creation;
    case "malicious":
      return b.malicious.creation;
    case "proxy":
      return concatHex([
        b.build.proxy.creation,
        proxyConstructorArgs(a("v1"), i.deployer, proxyInitData(DEMO_MARKER_OWNER)),
      ]);
    case "lock":
      return concatHex([
        b.build.lock.creation,
        lockConstructorArgs(
          i.guardian,
          i.guardianKeyHash,
          a("proxy"),
          getContractAddress({ from: a("proxy"), nonce: 1n }),
        ),
      ]);
  }
};

/** The exact deployment transactions: a pure function of the inputs, the pinned build and the first nonce. */
export function deployTxs(b: DemoBuild, i: DemoInputs, nonceStart: bigint): PlannedDemoTx[] {
  const addressAt = (s: (typeof DEPLOY_STEPS)[number]): Address =>
    getAddress(
      getContractAddress({ from: i.deployer, nonce: nonceStart + BigInt(DEPLOY_STEPS.indexOf(s)) }),
    );
  return DEPLOY_STEPS.map((step, k) => ({
    step,
    nonce: (nonceStart + BigInt(k)).toString(),
    to: null,
    data: creationData(b, step, i, addressAt).toLowerCase() as Hex,
    value: "0",
    gas: GAS_LIMITS[step].toString(),
    expectedAddress: addressAt(step),
  }));
}

/** The single arming transaction: the DEMO proxy's own ProxyAdmin to the DEMO lock. */
export function armTxs(record: DemoRecord, nonce: bigint): PlannedDemoTx[] {
  const admin = getContractAddress({ from: record.creations.proxy.address, nonce: 1n });
  if (!same(admin, record.proxyAdmin))
    fail(msg`the record's ProxyAdmin is not the demo proxy's own`);
  return [
    {
      step: "arm",
      nonce: nonce.toString(),
      to: getAddress(admin),
      data: encodeFunctionData({
        abi: ABI,
        functionName: "transferOwnership",
        args: [record.creations.lock.address],
      }).toLowerCase() as Hex,
      value: "0",
      gas: GAS_LIMITS.arm.toString(),
    },
  ];
}

export function windowNeed(txs: readonly PlannedDemoTx[], maxFeePerGas: bigint) {
  const budget = planBudget(
    txs.map((t) => ({ gasLimit: BigInt(t.gas), maxFeePerGas, value: BigInt(t.value) })),
  );
  return {
    txs: budget.maxTxs,
    valueUqor: budget.maxValueUqor,
    largestUqor: budget.perTxUqor.reduce((a, c) => (c > a ? c : a), 0n),
    perTxUqor: budget.perTxUqor,
  };
}

/** The exact recipient list each phase's window must have. Empty means unscoped (contract creation only). */
export function windowTargets(phase: Phase, record?: DemoRecord): Address[] {
  if (phase === "deploy") return [];
  const r = record ?? fail(msg`this phase needs the demonstration record`);
  const lock = getAddress(r.creations.lock.address);
  const admin = getAddress(r.proxyAdmin);
  const proxy = getAddress(r.creations.proxy.address);
  if (phase === "arm") return [admin];
  if (phase === "scenarios") return [lock, admin, proxy];
  return [lock];
}

/** Deterministic 4627 bytes that no guardian produced (the forged signature of LV-04). */
export function forgedSignature(seed: Hex): Hex {
  let out = "";
  let h = keccak256(seed);
  while (out.length < 9254) {
    out += h.slice(2);
    h = keccak256(h);
  }
  return `0x${out.slice(0, 9254)}`;
}

export function approvedCap(approval: SignedApproval): bigint {
  let decoded: ReturnType<typeof decodeFunctionData>;
  try {
    decoded = decodeFunctionData({ abi: ABI, data: approval.calldata });
  } catch {
    return fail(msg`the approval's calldata is not initializeV2(cap)`);
  }
  if (decoded.functionName !== "initializeV2")
    fail(msg`the approval's calldata is not initializeV2(cap)`);
  const cap = (decoded.args as readonly [bigint])[0];
  if (cap < DEPOSIT_WEI) fail(msg`the approved cap is below the demonstration deposit`);
  return cap;
}

/** The operations transactions: a pure function of the record, the approval and the first nonce. */
export function scenarioTxs(
  record: DemoRecord,
  approval: SignedApproval,
  nonceStart: bigint,
): PlannedDemoTx[] {
  const lock = getAddress(record.creations.lock.address);
  const proxy = getAddress(record.creations.proxy.address);
  const admin = getAddress(record.proxyAdmin);
  const v2 = record.creations.v2.address;
  const malicious = record.creations.malicious.address;
  const deadline = BigInt(approval.deadline);
  const cap = approvedCap(approval);
  const execute = (implementation: Address, data: Hex, signature: Hex): Hex =>
    encodeFunctionData({
      abi: ABI,
      functionName: "executeUpgrade",
      args: [implementation, data, deadline, signature],
    });
  const init = (c: bigint): Hex =>
    encodeFunctionData({ abi: ABI, functionName: "initializeV2", args: [c] });
  const genuine = execute(v2, approval.calldata, approval.signature);
  const calls: Record<ScenarioStep, [Address, Hex, bigint]> = {
    deposit: [proxy, encodeFunctionData({ abi: ABI, functionName: "deposit" }), DEPOSIT_WEI],
    lv03: [
      admin,
      encodeFunctionData({
        abi: ABI,
        functionName: "upgradeAndCall",
        args: [proxy, malicious, "0x"],
      }),
      0n,
    ],
    lv04: [
      lock,
      execute(malicious, "0x", forgedSignature(`0x${approval.nonce.padStart(64, "0")}`)),
      0n,
    ],
    lv05: [lock, execute(malicious, approval.calldata, approval.signature), 0n],
    lv06: [lock, execute(v2, init(cap + 1n), approval.signature), 0n],
    lv02: [lock, genuine, 0n],
    lv10: [proxy, init(cap), 0n],
    lv07: [lock, genuine, 0n],
  };
  return SCENARIO_STEPS.map((step, k) => ({
    step,
    nonce: (nonceStart + BigInt(k)).toString(),
    to: calls[step][0],
    data: calls[step][1].toLowerCase() as Hex,
    value: calls[step][2].toString(),
    gas: GAS_LIMITS[step].toString(),
  }));
}

export function lv08Txs(nonce: bigint): PlannedDemoTx[] {
  return [
    {
      step: "lv08",
      nonce: nonce.toString(),
      to: LV08_RECIPIENT,
      data: "0x",
      value: "1",
      gas: GAS_LIMITS.lv08.toString(),
    },
  ];
}

/** The approval must be genuine and be exactly the V1->V2 upgrade of THIS demonstration lock. */
export function checkScenarioApproval(
  b: DemoBuild,
  record: DemoRecord,
  approval: SignedApproval,
  publicKey: Uint8Array,
  headTimestamp: bigint,
): void {
  const problem = checkApprovalRecord(approval, publicKey);
  if (problem !== undefined) fail(msg`the approval is invalid: ${problem}`);
  const wrong: string[] = [];
  if (!same(approval.lock, record.creations.lock.address)) wrong.push("lock");
  if (!same(approval.proxy, record.creations.proxy.address)) wrong.push("proxy");
  if (!same(approval.implementation, record.creations.v2.address)) wrong.push("implementation");
  if (!same(approval.implementationCodehash, keccak256(b.build.v2.runtime))) wrong.push("codehash");
  if (approval.nonce !== "0") wrong.push("nonce");
  if (!same(approval.guardian, record.guardian)) wrong.push("guardian");
  if (!same(approval.guardianKeyHash, record.guardianKeyHash)) wrong.push("guardianKeyHash");
  if (wrong.length) fail(msg`the approval is not for this demonstration stack: ${wrong}`);
  approvedCap(approval);
  if (BigInt(approval.deadline) < headTimestamp + MIN_APPROVAL_MARGIN_SECONDS) {
    fail(msg`the approval expires too soon: sign a new one`);
  }
}

/** Network identity, pins, and a fresh head. Used by planning and before every send. */
export async function checkNetwork(deps: DemoDeps, b: DemoBuild) {
  assertDemoBuild(b);
  await (deps.identity ?? assertDianaChain)(deps.reader);
  const cosmosId = await deps.native.network();
  if (cosmosId !== "qorechain-diana")
    fail(msg`the REST node is not on qorechain-diana (its answer is not shown)`);
  const head = await deps.reader.block();
  const now = deps.clock();
  const skew = head.timestamp > now ? head.timestamp - now : now - head.timestamp;
  if (skew > MAX_HEAD_SKEW_SECONDS)
    fail(msg`the head block's time differs from this clock by ${skew} s`);
  return head;
}

/** The account's sequence and pending nonce must agree and equal the expected next nonce. */
export async function checkSequence(deps: DemoDeps, deployer: Address, expected?: bigint) {
  const info = await deps.native.account(evmToQor(deployer));
  const pending = await deps.evm.pendingNonce(deployer);
  if (pending !== info.sequence) {
    fail(
      msg`pending EVM nonce ${pending} differs from the account sequence ${info.sequence}: a transaction is in flight`,
    );
  }
  if (expected !== undefined && pending !== expected) {
    fail(
      msg`the account's next nonce is ${pending}, the plan expects ${expected}: plan again, never resend`,
    );
  }
  return pending;
}

/** The window must admit exactly what remains, with no more room than needed (one spare slot and its cost). */
export async function checkWindow(
  deps: DemoDeps,
  deployer: Address,
  remaining: readonly PlannedDemoTx[],
  maxFeePerGas: bigint,
  targets: readonly Address[],
): Promise<void> {
  const need = windowNeed(remaining, maxFeePerGas);
  const answered = await deps.native.window(evmToQor(deployer));
  // the recipient list is endpoint text and ends up in messages: anything but an address is not repeated
  const w = {
    ...answered,
    allowedTargets: answered.allowedTargets.map((t) =>
      isAddress(t, { strict: false }) ? t : "[not an address]",
    ),
  };
  const problems = windowProblems(w, {
    targets,
    txs: need.txs,
    valueUqor: need.valueUqor,
    minBlocks: MIN_WINDOW_BLOCKS,
  });
  if (problems.length === 0) {
    if (w.remainingTxs > need.txs + 1n)
      problems.push("window allows more transactions than needed");
    if (w.remainingValue > need.valueUqor + need.largestUqor) {
      problems.push("window allows more value than needed");
    }
  }
  if (problems.length > 0) fail(msg`window: ${problems.map(windowProblem)}`);
}

/** A window problem (window/state.ts) restated from its known forms; values are re-admitted only as numbers or addresses. */
export function windowProblem(p: string): SafeText {
  const fixed = [
    "window is UNSCOPED but a recipient list was expected",
    "window admits native transfers only",
    "window allows more transactions than needed",
    "window allows more value than needed",
  ];
  if (fixed.includes(p)) return msg`${new SafeText(p)}`;
  let m = /^window is ([a-z-]+)$/.exec(p);
  if (m) return msg`window is ${m[1]}`;
  m = /^window scope differs from the expected list: (.*)$/.exec(p);
  if (m) return msg`window scope differs from the expected list: ${m[1]!.split(", ")}`;
  m = /^only ([0-9]+) (transactions|uqor|blocks) left, ([0-9]+) (needed|required)$/.exec(p);
  if (m) {
    const unit = new SafeText(m[2]!);
    return msg`only ${m[1]} ${unit} left, ${m[3]} ${new SafeText(m[4]!)}`;
  }
  return msg`an unrecognised window problem`;
}

export async function checkFunds(deps: DemoDeps, i: DemoInputs, txs: readonly PlannedDemoTx[]) {
  const need = windowNeed(txs, i.maxFeePerGas);
  if (need.valueUqor > MAX_TOTAL_UQOR) {
    fail(msg`maximum cost ${need.valueUqor} uqor exceeds the sender's cap ${MAX_TOTAL_UQOR} uqor`);
  }
  const price = await deps.evm.gasPrice();
  if (price > i.maxFeePerGas) {
    fail(msg`the current gas price ${price} wei exceeds maxFeePerGas ${i.maxFeePerGas} wei`);
  }
  const balance = await deps.native.balanceUqor(evmToQor(i.deployer));
  if (balance < need.valueUqor)
    fail(msg`balance ${balance} uqor is below the maximum cost ${need.valueUqor} uqor`);
}

/** The registered key, which must be the fingerprinted, proven ML-DSA-87 key (the lock reads it from here). */
export async function registryKey(
  deps: DemoDeps,
  guardian: Address,
  keyHash: Hex,
  block: bigint,
): Promise<Uint8Array> {
  const data = encodeFunctionData({ abi: ABI, functionName: "pqcKeyStatus", args: [guardian] });
  const res = await deps.reader.call(guardian, PQC_KEY_STATUS_ADDRESS, data, block);
  if (res.reverted || res.data === "0x") fail(msg`pqcKeyStatus gave no answer`);
  const [registered, alg, key, proven] = decodeFunctionResult({
    abi: ABI,
    functionName: "pqcKeyStatus",
    data: (res as { data: Hex }).data,
  }) as readonly [boolean, number, Hex, boolean];
  if (!registered || alg !== 1 || !proven || !same(keccak256(key), keyHash)) {
    fail(msg`the registry does not hold the guardian's fingerprinted key`);
  }
  return hexToBytes(key);
}

export function inputsOf(plan: DemoPlan): DemoInputs {
  return {
    deployer: plan.deployer,
    guardian: plan.guardian,
    guardianKeyHash: plan.guardianKeyHash,
    maxFeePerGas: BigInt(plan.maxFeePerGas),
    maxPriorityFeePerGas: BigInt(plan.maxPriorityFeePerGas),
  };
}

export async function makePlan(
  deps: DemoDeps,
  b: DemoBuild,
  inputs: DemoInputs,
  phase: Phase,
  record?: DemoRecord,
  approval?: SignedApproval,
): Promise<DemoPlan> {
  checkInputs(inputs);
  const head = await checkNetwork(deps, b);
  const nonce = await checkSequence(deps, inputs.deployer);
  let txs: PlannedDemoTx[];
  if (phase === "deploy") {
    await registryKey(deps, inputs.guardian, inputs.guardianKeyHash, head.number);
    txs = deployTxs(b, inputs, nonce);
    for (const t of txs) {
      if ((await deps.reader.code(t.expectedAddress!, head.number)) !== "0x") {
        fail(msg`${t.step}: there is already code at ${ours(t.expectedAddress!)}`);
      }
    }
  } else {
    const r = record ?? fail(msg`this phase needs the demonstration record`);
    parseDemoRecord(r);
    if (phase === "arm") txs = armTxs(r, nonce);
    else if (phase === "lv08") txs = lv08Txs(nonce);
    else {
      const a = approval ?? fail(msg`the scenarios need the guardian's signed approval`);
      const key = await registryKey(deps, inputs.guardian, inputs.guardianKeyHash, head.number);
      checkScenarioApproval(b, r, a, key, head.timestamp);
      txs = scenarioTxs(r, a, nonce);
    }
  }
  const need = windowNeed(txs, inputs.maxFeePerGas);
  return {
    schema: PLAN_SCHEMA,
    label: LABEL,
    phase,
    chainId: "9800",
    deployer: getAddress(inputs.deployer),
    guardian: getAddress(inputs.guardian),
    guardianKeyHash: inputs.guardianKeyHash,
    maxFeePerGas: inputs.maxFeePerGas.toString(),
    maxPriorityFeePerGas: inputs.maxPriorityFeePerGas.toString(),
    planBlock: {
      number: head.number.toString(),
      hash: head.hash,
      timestamp: head.timestamp.toString(),
    },
    notAfter: (head.timestamp + planLifetime(phase)).toString(),
    nonceStart: nonce.toString(),
    txs,
    window: {
      targets: windowTargets(phase, record),
      txs: need.txs.toString(),
      valueUqor: need.valueUqor.toString(),
      largestUqor: need.largestUqor.toString(),
    },
    ...(phase === "deploy" ? {} : { record: record! }),
    ...(phase === "scenarios" ? { approval: approval! } : {}),
  };
}

export function parseDemoRecord(value: unknown): DemoRecord {
  const r = value as Partial<DemoRecord> | null;
  const keys = [
    "schema",
    "label",
    "k2Gated",
    "deployer",
    "guardian",
    "guardianKeyHash",
    "creations",
    "proxyAdmin",
  ];
  if (
    typeof r !== "object" ||
    r === null ||
    Object.keys(r).sort().join() !== [...keys].sort().join()
  ) {
    fail(msg`not a demonstration record`);
  }
  if (r!.schema !== RECORD_SCHEMA || r!.label !== LABEL || r!.k2Gated !== false) {
    fail(msg`not a demonstration record (schema, label or k2Gated)`);
  }
  for (const step of DEPLOY_STEPS) {
    const c = r!.creations?.[step];
    if (!c || !isAddress(c.address, { strict: false }) || !/^0x[0-9a-f]{64}$/.test(c.txHash)) {
      fail(msg`demonstration record: ${step} is missing or malformed`);
    }
  }
  // the ProxyAdmin is the demo proxy's own, never an address taken from the file (review DR-02)
  const admin = getContractAddress({ from: r!.creations!.proxy.address, nonce: 1n });
  if (typeof r!.proxyAdmin !== "string" || !same(r!.proxyAdmin, admin)) {
    fail(msg`demonstration record: the ProxyAdmin is not the demo proxy's own`);
  }
  return r as DemoRecord;
}

/**
 * A plan file is never trusted: its transactions, window need and expiry are re-derived and must be identical.
 */
export function assertPlanIntact(b: DemoBuild, plan: DemoPlan): void {
  if (plan?.schema !== PLAN_SCHEMA || plan.label !== LABEL || plan.chainId !== "9800") {
    fail(msg`not a demonstration plan`);
  }
  const inputs = inputsOf(plan);
  checkInputs(inputs);
  const nonce = BigInt(plan.nonceStart);
  const expected =
    plan.phase === "deploy"
      ? deployTxs(b, inputs, nonce)
      : plan.phase === "arm"
        ? armTxs(parseDemoRecord(plan.record), nonce)
        : plan.phase === "scenarios"
          ? scenarioTxs(
              parseDemoRecord(plan.record),
              plan.approval ?? fail(msg`the plan has no approval`),
              nonce,
            )
          : plan.phase === "lv08"
            ? lv08Txs(nonce)
            : fail(msg`unknown phase`);
  const norm = (t: PlannedDemoTx[]): string => JSON.stringify(t).toLowerCase();
  if (norm(plan.txs) !== norm(expected as PlannedDemoTx[])) {
    fail(msg`the plan's transactions differ from what the pinned build and inputs give`);
  }
  const need = windowNeed(expected as PlannedDemoTx[], inputs.maxFeePerGas);
  if (
    plan.window.valueUqor !== need.valueUqor.toString() ||
    plan.window.txs !== need.txs.toString() ||
    JSON.stringify(plan.window.targets).toLowerCase() !==
      JSON.stringify(
        windowTargets(
          plan.phase,
          plan.phase === "deploy" ? undefined : parseDemoRecord(plan.record),
        ),
      ).toLowerCase()
  ) {
    fail(msg`the plan's window requirement was changed`);
  }
  if (BigInt(plan.notAfter) !== BigInt(plan.planBlock.timestamp) + planLifetime(plan.phase)) {
    fail(msg`the plan's expiry was changed`);
  }
}

/** Expiry, block binding and identity: re-checked before every single send. */
export async function checkBinding(deps: DemoDeps, b: DemoBuild, plan: DemoPlan) {
  const head = await checkNetwork(deps, b);
  const now = deps.clock();
  if (now > BigInt(plan.notAfter) || head.timestamp > BigInt(plan.notAfter)) {
    fail(msg`the plan has expired: plan again`);
  }
  const number = BigInt(plan.planBlock.number);
  if (head.number < number) fail(msg`the head is before the plan's block`);
  const planned = await deps.reader.block(number);
  if (!same(planned.hash, plan.planBlock.hash)) {
    fail(msg`the plan's block is not canonical on this endpoint`);
  }
  // the expiry is derived from this time: it must be the chain's, not the plan file's (review DR-01)
  if (planned.timestamp !== BigInt(plan.planBlock.timestamp)) {
    fail(msg`the plan's block time differs from the chain's`);
  }
  return head;
}

/** Everything a send would check, without signing or sending anything. */
export async function dryRun(deps: DemoDeps, b: DemoBuild, plan: DemoPlan) {
  assertPlanIntact(b, plan);
  const head = await checkBinding(deps, b, plan);
  const inputs = inputsOf(plan);
  await checkSequence(deps, plan.deployer, BigInt(plan.nonceStart));
  await checkWindow(deps, plan.deployer, plan.txs, inputs.maxFeePerGas, plan.window.targets);
  await checkFunds(deps, inputs, plan.txs);
  const estimatedMaxUqor = windowNeed(plan.txs, inputs.maxFeePerGas).valueUqor;
  return {
    label: LABEL,
    phase: plan.phase,
    checkedBlock: head.number.toString(),
    notAfter: plan.notAfter,
    nonceStart: plan.nonceStart,
    transactions: plan.txs.map((t) => ({
      step: t.step,
      nonce: t.nonce,
      to: t.to,
      dataKeccak256: keccak256(t.data),
      gas: t.gas,
      ...(t.expectedAddress ? { expectedAddress: t.expectedAddress } : {}),
    })),
    maximumCostUqor: estimatedMaxUqor.toString(),
    sent: false as const,
  };
}
