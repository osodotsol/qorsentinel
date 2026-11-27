// Scoped sender for the DISPOSABLE DEMONSTRATION STACK only (ADR-22). This module is read-only: it derives the
// exact transactions from the pinned build and checks every precondition. It is NOT a K2-gated deployment and the K2
// gate rejects its record. Every chain fact comes from ONE operator's endpoints (single-operator trust assumption,
// ARCHITECTURE §5.3): nothing here claims independent verification.
import { evmToQor } from "@qorechain/sdk";
import {
  concatHex,
  decodeFunctionResult,
  encodeFunctionData,
  getAddress,
  getContractAddress,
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
import type { EvidenceReader } from "../k2/reader.js";
import { planBudget } from "../window/policy.js";
import { windowProblems } from "../window/state.js";
import type { EvmReader, NativeReader } from "../window/native.js";

export class DemoError extends Error {
  override name = "DemoError";
  constructor(
    /** "not-sent": nothing was handed to any endpoint by the failing step. Otherwise do NOT resend. */
    readonly state: "not-sent" | "outcome-unknown" | "failed-on-chain",
    message: string,
    readonly txHash?: Hex,
  ) {
    super(message);
  }
}

export const PLAN_SCHEMA = "qorsentinel.demo-plan/v1";
export const RECORD_SCHEMA = "qorsentinel.demo-record/v1";
export const LABEL =
  "DISPOSABLE DEMONSTRATION STACK. Not K2-gated. Single-operator trust assumption: every chain fact is one operator's claim.";

export type Phase = "deploy" | "arm";
export const DEPLOY_STEPS = ["v1", "v2", "malicious", "proxy", "lock"] as const;
export type Step = (typeof DEPLOY_STEPS)[number] | "arm";

/** Gas limits: local measurement (mocked precompiles) plus about 30 %; diana charges max(used, limit / 2). */
export const GAS_LIMITS: Record<Step, bigint> = {
  v1: 470_000n,
  v2: 620_000n,
  malicious: 510_000n,
  proxy: 860_000n,
  lock: 2_350_000n,
  arm: 60_000n,
};
/** Hard caps. diana's gas price was 112.5 gwei on 2026-11-27. */
export const MAX_FEE_CAP_WEI = 300_000_000_000n;
export const MAX_TOTAL_UQOR = 2_000_000n;
export const PLAN_LIFETIME_SECONDS = 300n;
export const MAX_HEAD_SKEW_SECONDS = 120n;
/** A window must still have this many blocks (about 80 s on diana) before a transaction is sent. */
export const MIN_WINDOW_BLOCKS = 60n;

const ABI = parseAbi([
  "function transferOwnership(address newOwner)",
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
  value: "0";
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
  /** Arm phase only: the record of the stack to arm. */
  record?: DemoRecord;
}

export interface DemoDeps {
  reader: EvidenceReader;
  evm: Pick<EvmReader, "pendingNonce" | "gasPrice">;
  native: NativeReader;
  clock: () => bigint;
  /** Network identity. The default is the diana anchor check; tests on a local node replace it. */
  identity?: (reader: EvidenceReader) => Promise<void>;
}

const fail = (message: string): never => {
  throw new DemoError("not-sent", message);
};
const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

export function assertDemoBuild(b: DemoBuild): void {
  assertContractsPinned(b.build, b.pins);
  if (
    keccak256(b.malicious.creation) !== b.maliciousPins.creationKeccak256 ||
    keccak256(b.malicious.runtime) !== b.maliciousPins.runtimeKeccak256
  ) {
    fail("the demonstration's MaliciousV2 build differs from its pin");
  }
}

function checkInputs(i: DemoInputs): void {
  for (const [name, a] of [
    ["deployer", i.deployer],
    ["guardian", i.guardian],
  ] as const) {
    if (!isAddress(a, { strict: false }) || BigInt(a) === 0n)
      fail(`${name}: not a non-zero address`);
  }
  if (same(i.deployer, i.guardian)) fail("the guardian must not be the deployer");
  if (!/^0x[0-9a-f]{64}$/.test(i.guardianKeyHash)) fail("no guardian key fingerprint");
  if (i.maxFeePerGas <= 0n || i.maxFeePerGas > MAX_FEE_CAP_WEI) {
    fail(`maxFeePerGas must be between 1 wei and ${MAX_FEE_CAP_WEI} wei`);
  }
  if (i.maxPriorityFeePerGas < 0n || i.maxPriorityFeePerGas > i.maxFeePerGas) {
    fail("maxPriorityFeePerGas must be between 0 and maxFeePerGas");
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
        proxyConstructorArgs(a("v1"), i.deployer, proxyInitData(i.deployer)),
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
  if (!same(admin, record.proxyAdmin)) fail("the record's ProxyAdmin is not the demo proxy's own");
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
  const budget = planBudget(txs.map((t) => ({ gasLimit: BigInt(t.gas), maxFeePerGas, value: 0n })));
  return {
    targets: txs[0]!.to === null ? [] : [txs[0]!.to as Address],
    txs: budget.maxTxs,
    valueUqor: budget.maxValueUqor,
    largestUqor: budget.perTxUqor.reduce((a, c) => (c > a ? c : a), 0n),
    perTxUqor: budget.perTxUqor,
  };
}

/** Network identity, pins, and a fresh head. Used by planning and before every send. */
export async function checkNetwork(deps: DemoDeps, b: DemoBuild) {
  assertDemoBuild(b);
  await (deps.identity ?? assertDianaChain)(deps.reader);
  const cosmosId = await deps.native.network();
  if (cosmosId !== "qorechain-diana")
    fail(`the REST node is on "${cosmosId}", not qorechain-diana`);
  const head = await deps.reader.block();
  const now = deps.clock();
  const skew = head.timestamp > now ? head.timestamp - now : now - head.timestamp;
  if (skew > MAX_HEAD_SKEW_SECONDS)
    fail(`the head block's time differs from this clock by ${skew} s`);
  return head;
}

/** The account's sequence and pending nonce must agree and equal the expected next nonce. */
export async function checkSequence(deps: DemoDeps, deployer: Address, expected?: bigint) {
  const info = await deps.native.account(evmToQor(deployer));
  const pending = await deps.evm.pendingNonce(deployer);
  if (pending !== info.sequence) {
    fail(
      `pending EVM nonce ${pending} differs from the account sequence ${info.sequence}: a transaction is in flight`,
    );
  }
  if (expected !== undefined && pending !== expected) {
    fail(
      `the account's next nonce is ${pending}, the plan expects ${expected}: plan again, never resend`,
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
): Promise<void> {
  const need = windowNeed(remaining, maxFeePerGas);
  const w = await deps.native.window(evmToQor(deployer));
  const problems = windowProblems(w, {
    targets: need.targets,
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
  if (problems.length > 0) fail(`window: ${problems.join("; ")}`);
}

export async function checkFunds(deps: DemoDeps, i: DemoInputs, txs: readonly PlannedDemoTx[]) {
  const need = windowNeed(txs, i.maxFeePerGas);
  if (need.valueUqor > MAX_TOTAL_UQOR) {
    fail(`maximum cost ${need.valueUqor} uqor exceeds the sender's cap ${MAX_TOTAL_UQOR} uqor`);
  }
  const price = await deps.evm.gasPrice();
  if (price > i.maxFeePerGas) {
    fail(`the current gas price ${price} wei exceeds maxFeePerGas ${i.maxFeePerGas} wei`);
  }
  const balance = await deps.native.balanceUqor(evmToQor(i.deployer));
  if (balance < need.valueUqor)
    fail(`balance ${balance} uqor is below the maximum cost ${need.valueUqor} uqor`);
}

/** The guardian's registered key must equal the fingerprint, or the lock's constructor would revert (A-06 aside). */
async function checkGuardianKey(deps: DemoDeps, i: DemoInputs, block: bigint): Promise<void> {
  const data = encodeFunctionData({ abi: ABI, functionName: "pqcKeyStatus", args: [i.guardian] });
  const res = await deps.reader.call(i.guardian, PQC_KEY_STATUS_ADDRESS, data, block);
  if (res.reverted || res.data === "0x") fail("pqcKeyStatus gave no answer");
  const [registered, alg, key, proven] = decodeFunctionResult({
    abi: ABI,
    functionName: "pqcKeyStatus",
    data: (res as { data: Hex }).data,
  }) as readonly [boolean, number, Hex, boolean];
  if (!registered || alg !== 1 || !proven || !same(keccak256(key), i.guardianKeyHash)) {
    fail("the registry does not hold the guardian's fingerprinted key");
  }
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
): Promise<DemoPlan> {
  checkInputs(inputs);
  const head = await checkNetwork(deps, b);
  const nonce = await checkSequence(deps, inputs.deployer);
  let txs: PlannedDemoTx[];
  if (phase === "deploy") {
    await checkGuardianKey(deps, inputs, head.number);
    txs = deployTxs(b, inputs, nonce);
    for (const t of txs) {
      if ((await deps.reader.code(t.expectedAddress!, head.number)) !== "0x") {
        fail(`${t.step}: there is already code at ${t.expectedAddress}`);
      }
    }
  } else {
    if (record === undefined) fail("arming needs the demonstration record");
    parseDemoRecord(record);
    txs = armTxs(record!, nonce);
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
    notAfter: (head.timestamp + PLAN_LIFETIME_SECONDS).toString(),
    nonceStart: nonce.toString(),
    txs,
    window: {
      targets: need.targets,
      txs: need.txs.toString(),
      valueUqor: need.valueUqor.toString(),
      largestUqor: need.largestUqor.toString(),
    },
    ...(phase === "arm" ? { record: record! } : {}),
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
    fail("not a demonstration record");
  }
  if (r!.schema !== RECORD_SCHEMA || r!.label !== LABEL || r!.k2Gated !== false) {
    fail("not a demonstration record (schema, label or k2Gated)");
  }
  for (const step of DEPLOY_STEPS) {
    const c = r!.creations?.[step];
    if (!c || !isAddress(c.address, { strict: false }) || !/^0x[0-9a-f]{64}$/.test(c.txHash)) {
      fail(`demonstration record: ${step} is missing or malformed`);
    }
  }
  return r as DemoRecord;
}

/**
 * A plan file is never trusted: its transactions, window need and expiry are re-derived and must be identical.
 */
export function assertPlanIntact(b: DemoBuild, plan: DemoPlan): void {
  if (plan?.schema !== PLAN_SCHEMA || plan.label !== LABEL || plan.chainId !== "9800") {
    fail("not a demonstration plan");
  }
  const inputs = inputsOf(plan);
  checkInputs(inputs);
  const nonce = BigInt(plan.nonceStart);
  const expected =
    plan.phase === "deploy"
      ? deployTxs(b, inputs, nonce)
      : plan.phase === "arm"
        ? armTxs(parseDemoRecord(plan.record), nonce)
        : fail("unknown phase");
  const norm = (t: PlannedDemoTx[]): string => JSON.stringify(t).toLowerCase();
  if (norm(plan.txs) !== norm(expected as PlannedDemoTx[])) {
    fail("the plan's transactions differ from what the pinned build and inputs give");
  }
  const need = windowNeed(expected as PlannedDemoTx[], inputs.maxFeePerGas);
  if (
    plan.window.valueUqor !== need.valueUqor.toString() ||
    plan.window.txs !== need.txs.toString() ||
    JSON.stringify(plan.window.targets).toLowerCase() !== JSON.stringify(need.targets).toLowerCase()
  ) {
    fail("the plan's window requirement was changed");
  }
  if (BigInt(plan.notAfter) !== BigInt(plan.planBlock.timestamp) + PLAN_LIFETIME_SECONDS) {
    fail("the plan's expiry was changed");
  }
}

/** Expiry, block binding and identity: re-checked before every single send. */
export async function checkBinding(deps: DemoDeps, b: DemoBuild, plan: DemoPlan) {
  const head = await checkNetwork(deps, b);
  const now = deps.clock();
  if (now > BigInt(plan.notAfter) || head.timestamp > BigInt(plan.notAfter)) {
    fail("the plan has expired: plan again");
  }
  const number = BigInt(plan.planBlock.number);
  if (head.number < number) fail("the head is before the plan's block");
  if (!same((await deps.reader.block(number)).hash, plan.planBlock.hash)) {
    fail("the plan's block is not canonical on this endpoint");
  }
  return head;
}

/** Everything a send would check, without signing or sending anything. */
export async function dryRun(deps: DemoDeps, b: DemoBuild, plan: DemoPlan) {
  assertPlanIntact(b, plan);
  const head = await checkBinding(deps, b, plan);
  const inputs = inputsOf(plan);
  await checkSequence(deps, plan.deployer, BigInt(plan.nonceStart));
  await checkWindow(deps, plan.deployer, plan.txs, inputs.maxFeePerGas);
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
