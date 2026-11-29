// The demonstration scenarios (DEPLOYMENT §4: LV-01…LV-10) on the DISPOSABLE stack only. Each transaction is first
// simulated; it is sent only if the simulation gives the expected outcome, then its receipt and the state change are
// compared with the expectation. The first mismatch or doubt stops the run; nothing is ever resent.
// Single-operator trust assumption (ADR-22): every chain fact is one operator's claim.
import { pqcVerify } from "@qorechain/sdk";
import {
  decodeFunctionResult,
  encodeFunctionData,
  getAddress,
  hexToBytes,
  keccak256,
  parseAbi,
  toFunctionSelector,
  type Address,
  type Hex,
} from "viem";
import { IMPLEMENTATION_SLOT, INITIALIZABLE_SLOT } from "../arming.js";
import { PQC_VERIFY_ADDRESS } from "../chain.js";
import { DEMO_MARKER_OWNER } from "../k2/record.js";
import { boundedFetch, requireHttps } from "../window/native.js";
import { classifyRejection } from "../window/rejection.js";
import {
  checkProvenance,
  type Broadcaster,
  type DemoSigner,
  type ExecuteOptions,
  type Journal,
  prechecks,
  sendOnce,
  verifySigned,
  assertFreshForHandOver,
  assertStillFresh,
  beforeHandOver,
  openingCheck,
  signOnce,
} from "./execute.js";
import { describeCause, hexDigest, msg, ours, safeError, type SafeText } from "./safe.js";
import {
  approvedCap,
  assertPlanIntact,
  checkScenarioApproval,
  DEPOSIT_WEI,
  type DemoBuild,
  type DemoDeps,
  DemoError,
  type DemoPlan,
  type DemoRecord,
  dryRun,
  LABEL,
  LV08_RECIPIENT,
  parseDemoRecord,
  type PlannedDemoTx,
  registryKey,
  SCENARIO_STEPS,
  type ScenarioStep,
} from "./plan.js";

export const EVIDENCE_SCHEMA = "qorsentinel.demo-evidence/v1";

const ABI = parseAbi([
  "function version() view returns (string)",
  "function owner() view returns (address)",
  "function totalDeposits() view returns (uint256)",
  "function depositCap() view returns (uint256)",
  "function nonce() view returns (uint256)",
  "function status() view returns (bool, bool, bool, uint8, bool, uint256, bool, uint256)",
  "function pqcVerify(bytes pubkey, bytes signature, bytes message) view returns (bool)",
]);

export interface Snapshot {
  implementation: Address;
  implementationCodehash: Hex;
  version: string;
  initializedVersion: string;
  lockNonce: string;
  proxyAdminOwner: Address;
  vaultOwner: Address;
  totalDeposits: string;
  vaultBalanceWei: string;
  /** null while the implementation has no cap (V1). */
  depositCap: string | null;
}
export type StateKey = keyof Snapshot;

export interface Expectation {
  outcome: "success" | "reverted" | "refused-by-window";
  errorName?: string;
}

export interface ScenarioSpec {
  id: string;
  title: string;
  actor: string;
  expected: Expectation;
  /** Exactly these state fields change; every other field must be identical. */
  changes: StateKey[];
}

export const SCENARIOS: Record<ScenarioStep | "lv08", ScenarioSpec> = {
  deposit: {
    id: "D0",
    title: "A user deposits 0.01 test QOR in the demonstration vault",
    actor: "demo depositor (deployer account)",
    expected: { outcome: "success" },
    changes: ["totalDeposits", "vaultBalanceWei"],
  },
  lv03: {
    id: "LV-03",
    title: "The classical admin key tries to upgrade directly through the ProxyAdmin",
    actor: "attacker with the former classical admin key",
    expected: { outcome: "reverted", errorName: "OwnableUnauthorizedAccount" },
    changes: [],
  },
  lv04: {
    id: "LV-04",
    title: "A forged signature is submitted to the lock",
    actor: "attacker",
    expected: { outcome: "reverted", errorName: "InvalidPqcSignature" },
    changes: [],
  },
  lv05: {
    id: "LV-05",
    title: "The guardian's genuine approval is reused for the malicious implementation",
    actor: "attacker",
    expected: { outcome: "reverted", errorName: "InvalidPqcSignature" },
    changes: [],
  },
  lv06: {
    id: "LV-06",
    title: "The genuine approval is submitted with modified init calldata",
    actor: "attacker",
    expected: { outcome: "reverted", errorName: "InvalidPqcSignature" },
    changes: [],
  },
  lv02: {
    id: "LV-02",
    title: "The post-quantum-approved upgrade to V2 is submitted by a relayer (not the guardian)",
    actor: "relayer (permitted submission); authorised by the guardian's ML-DSA-87 signature",
    expected: { outcome: "success" },
    changes: [
      "implementation",
      "implementationCodehash",
      "version",
      "initializedVersion",
      "lockNonce",
      "depositCap",
    ],
  },
  lv10: {
    id: "LV-10",
    title: "The initialiser of V2 is called directly after the upgrade",
    actor: "attacker",
    expected: { outcome: "reverted", errorName: "InvalidInitialization" },
    changes: [],
  },
  lv07: {
    id: "LV-07",
    title: "The same approval is submitted again (replay)",
    actor: "attacker",
    expected: { outcome: "reverted", errorName: "InvalidPqcSignature" },
    changes: [],
  },
  lv08: {
    id: "LV-08",
    title: "A transfer to an address outside the scoped window is refused by the chain",
    actor: "deployer account under a window scoped to the lock",
    expected: { outcome: "refused-by-window" },
    changes: [],
  },
};

const selector = (sig: string): Hex => toFunctionSelector(sig);

/** The exact revert data each refusal must produce. */
export function expectedRevert(step: ScenarioStep, deployer: Address): Hex | undefined {
  const bare: Partial<Record<ScenarioStep, string>> = {
    lv04: "InvalidPqcSignature()",
    lv05: "InvalidPqcSignature()",
    lv06: "InvalidPqcSignature()",
    lv07: "InvalidPqcSignature()",
    lv10: "InvalidInitialization()",
  };
  if (step === "lv03") {
    return `${selector("OwnableUnauthorizedAccount(address)")}${deployer.slice(2).toLowerCase().padStart(64, "0")}`;
  }
  const sig = bare[step];
  return sig === undefined ? undefined : selector(sig);
}

export interface ScenarioEvidence {
  id: string;
  title: string;
  actor: string;
  expected: Expectation;
  actual: {
    outcome: "success" | "reverted" | "refused-by-window" | "accepted-by-window";
    errorName?: string;
    /** Only when it is the expected revert: bytes the tool knew beforehand. */
    revertData?: Hex;
    /** Any other revert data, from the endpoint: its length and digest, never the bytes (INV-16). */
    revertDataDigest?: string;
    txHash?: Hex;
    block?: string;
    gasLimit: string;
    gasUsed?: string;
    effectiveGasPriceWei?: string;
    feeWei?: string;
    endpointMessage?: string;
  };
  simulation?: { outcome: "success" | "reverted"; revertData?: Hex };
  stateBefore: Snapshot;
  stateAfter: Snapshot;
  changed: StateKey[];
  matches: boolean;
}

export interface CallEvidence {
  id: string;
  title: string;
  expected: string;
  actual: string;
  matches: boolean;
  block: string;
}

export interface ScenarioRun {
  result: "passed" | "failed";
  error?: string;
  calls: CallEvidence[];
  scenarios: ScenarioEvidence[];
  finalState?: Snapshot;
}

export async function snapshot(
  deps: DemoDeps,
  record: DemoRecord,
  block: bigint,
): Promise<Snapshot> {
  const proxy = getAddress(record.creations.proxy.address);
  const lock = getAddress(record.creations.lock.address);
  const view = async <T>(
    to: Address,
    functionName: "version" | "owner" | "totalDeposits" | "depositCap" | "nonce",
    optional = false,
  ): Promise<T | null> => {
    const data = encodeFunctionData({ abi: ABI, functionName });
    const res = await deps.reader.call(to, to, data, block);
    if (res.reverted || res.data === "0x") {
      if (optional) return null;
      throw new DemoError("not-sent", msg`${functionName}() gave no answer on ${ours(to)}`);
    }
    return decodeFunctionResult({ abi: ABI, functionName, data: res.data }) as T;
  };
  const impl = BigInt(await deps.reader.storageAt(proxy, IMPLEMENTATION_SLOT, block));
  const implementation = getAddress(`0x${impl.toString(16).padStart(40, "0")}`);
  const cap = await view<bigint>(proxy, "depositCap", true);
  return {
    implementation,
    implementationCodehash: keccak256(await deps.reader.code(implementation, block)),
    version: (await view<string>(proxy, "version"))!,
    initializedVersion: String(
      BigInt(await deps.reader.storageAt(proxy, INITIALIZABLE_SLOT, block)),
    ),
    lockNonce: String(await view<bigint>(lock, "nonce")),
    proxyAdminOwner: getAddress((await view<Address>(getAddress(record.proxyAdmin), "owner"))!),
    vaultOwner: getAddress((await view<Address>(proxy, "owner"))!),
    totalDeposits: String(await view<bigint>(proxy, "totalDeposits")),
    vaultBalanceWei: String(await deps.reader.balance(proxy, block)),
    depositCap: cap === null ? null : String(cap),
  };
}

const diff = (a: Snapshot, b: Snapshot): StateKey[] =>
  (Object.keys(a) as StateKey[]).filter((k) => String(a[k]) !== String(b[k]));

/** The new values of every changed field, for the two scenarios that change state. */
function valuesAsExpected(
  step: ScenarioStep,
  plan: DemoPlan,
  record: DemoRecord,
  before: Snapshot,
  after: Snapshot,
  b: DemoBuild,
): boolean {
  if (step === "deposit") {
    return (
      BigInt(after.totalDeposits) === BigInt(before.totalDeposits) + DEPOSIT_WEI &&
      BigInt(after.vaultBalanceWei) === BigInt(before.vaultBalanceWei) + DEPOSIT_WEI
    );
  }
  if (step === "lv02") {
    return (
      after.implementation.toLowerCase() === record.creations.v2.address.toLowerCase() &&
      after.implementationCodehash === keccak256(b.build.v2.runtime) &&
      after.version === "2" &&
      after.initializedVersion === "2" &&
      BigInt(after.lockNonce) === BigInt(before.lockNonce) + 1n &&
      after.depositCap === approvedCap(plan.approval!).toString()
    );
  }
  return true;
}

function simulator(deps: DemoDeps) {
  if (!deps.simulate || !deps.receiptCost) {
    throw new DemoError("not-sent", msg`no simulation or receipt reader configured`);
  }
  return { simulate: deps.simulate, receiptCost: deps.receiptCost };
}

/** Record, provenance, armed state, approval and a value-bounded vault: the preconditions of the scenarios. */
export async function checkScenarioStack(deps: DemoDeps, b: DemoBuild, plan: DemoPlan) {
  const record = parseDemoRecord(plan.record);
  await checkProvenance(deps, b, record, plan);
  const head = await deps.reader.block();
  const state = await snapshot(deps, record, head.number);
  if (state.proxyAdminOwner.toLowerCase() !== record.creations.lock.address.toLowerCase()) {
    throw new DemoError("not-sent", msg`the demonstration stack is not armed`);
  }
  if (state.vaultOwner !== getAddress(DEMO_MARKER_OWNER)) {
    throw new DemoError("not-sent", msg`the vault does not carry the demonstration marker`);
  }
  if (BigInt(state.vaultBalanceWei) > DEPOSIT_WEI) {
    throw new DemoError(
      "not-sent",
      msg`the vault holds more than the demonstration deposit: refusing`,
    );
  }
  return { record, state, head };
}

async function approvalCalls(
  deps: DemoDeps,
  b: DemoBuild,
  plan: DemoPlan,
  record: DemoRecord,
): Promise<CallEvidence[]> {
  const head = await deps.reader.block();
  const publicKey = await registryKey(deps, plan.guardian, plan.guardianKeyHash, head.number);
  const a = plan.approval!;
  checkScenarioApproval(b, record, a, publicKey, head.timestamp);
  const message = hexToBytes(a.message);
  const signature = hexToBytes(a.signature);
  const offline = pqcVerify(publicKey, message, signature);
  const ask = async (sig: Uint8Array): Promise<string> => {
    const data = encodeFunctionData({
      abi: ABI,
      functionName: "pqcVerify",
      args: [
        `0x${Buffer.from(publicKey).toString("hex")}`,
        `0x${Buffer.from(sig).toString("hex")}`,
        a.message,
      ],
    });
    const res = await deps.reader.call(plan.deployer, PQC_VERIFY_ADDRESS, data, head.number);
    if (res.reverted) return "reverted";
    return decodeFunctionResult({ abi: ABI, functionName: "pqcVerify", data: res.data })
      ? "true"
      : "false";
  };
  const flipped = Uint8Array.from(signature);
  flipped[0] = flipped[0]! ^ 1;
  const call = (id: string, title: string, expected: string, actual: string): CallEvidence => ({
    id,
    title,
    expected,
    actual,
    matches: expected === actual,
    block: head.number.toString(),
  });
  return [
    call(
      "LV-01-offline",
      "The SDK verifies the guardian's signature offline",
      "true",
      String(offline),
    ),
    call(
      "LV-01",
      "The chain's pqcVerify accepts the genuine guardian signature",
      "true",
      await ask(signature),
    ),
    call(
      "LV-01-negative",
      "The chain's pqcVerify refuses the signature with one bit changed",
      "false",
      await ask(flipped),
    ),
  ];
}

/** Dry run: every check, the read-only calls, and a simulation of each scenario valid in the current state. */
export async function dryRunScenarios(deps: DemoDeps, b: DemoBuild, plan: DemoPlan) {
  if (plan.phase !== "scenarios") throw new DemoError("not-sent", msg`not a scenario plan`);
  const report = await dryRun(deps, b, plan);
  const { record, head } = await checkScenarioStack(deps, b, plan);
  const calls = await approvalCalls(deps, b, plan, record);
  const { simulate } = simulator(deps);
  const simulations: { id: string; expected: string; actual: string; matches: boolean }[] = [];
  // LV-07 and LV-10 depend on the state after the upgrade, so they cannot be simulated now
  for (const step of ["deposit", "lv03", "lv04", "lv05", "lv06", "lv02"] as const) {
    const t = plan.txs[SCENARIO_STEPS.indexOf(step)]!;
    const res = await simulate(txCall(plan, t), head.number);
    const want = expectedRevert(step, plan.deployer);
    const actual = res.reverted ? (res.data ?? "no data") : "success";
    const expected = want ?? "success";
    simulations.push({
      id: SCENARIOS[step].id,
      expected,
      actual,
      matches: actual.toLowerCase() === expected.toLowerCase(),
    });
  }
  const bad = [...calls.filter((c) => !c.matches), ...simulations.filter((s) => !s.matches)];
  if (bad.length) {
    throw new DemoError("not-sent", msg`dry run mismatch: ${bad.map((x) => x.id)}`);
  }
  return { ...report, calls, simulations };
}

const txCall = (plan: DemoPlan, t: PlannedDemoTx) => ({
  from: plan.deployer,
  to: t.to!,
  data: t.data,
  value: BigInt(t.value),
  gas: BigInt(t.gas),
});

/**
 * The opening preconditions, again on the state the send will act on: armed, the demonstration marker, and no value
 * beyond the opening's plus this run's own deposit. Before the first send the stack must still be the fresh V1.
 */
export function assertScenarioState(
  id: string,
  k: number,
  record: DemoRecord,
  opening: Snapshot,
  now: Snapshot,
): void {
  const refuse = (why: SafeText): never => {
    throw new DemoError("not-sent", msg`${id}: ${why} since the opening checks: nothing sent`);
  };
  if (now.proxyAdminOwner.toLowerCase() !== record.creations.lock.address.toLowerCase()) {
    refuse(msg`the stack is no longer armed`);
  }
  if (now.vaultOwner !== getAddress(DEMO_MARKER_OWNER)) refuse(msg`the marker changed`);
  const allowed = BigInt(opening.vaultBalanceWei) + (k === 0 ? 0n : DEPOSIT_WEI);
  if (BigInt(now.vaultBalanceWei) > allowed) refuse(msg`the vault received value`);
  if (
    k === 0 &&
    (now.version !== "1" ||
      now.lockNonce !== "0" ||
      now.totalDeposits !== "0" ||
      now.implementation !== opening.implementation)
  ) {
    refuse(msg`the stack changed`);
  }
}

async function oneScenario(
  deps: DemoDeps,
  b: DemoBuild,
  plan: DemoPlan,
  record: DemoRecord,
  k: number,
  signer: DemoSigner,
  broadcaster: Broadcaster,
  journal: Journal,
  options: ExecuteOptions,
  opening: { at: bigint; state: Snapshot },
): Promise<ScenarioEvidence> {
  const step = SCENARIO_STEPS[k]!;
  const spec = SCENARIOS[step];
  const t = plan.txs[k]!;
  const { simulate, receiptCost } = simulator(deps);
  const prechecked = await prechecks(deps, b, plan, plan.txs.slice(k));
  // the first send also rests on the opening checks (stack, provenance, verification calls): its age starts there
  const checkedAt = k === 0 ? opening.at : prechecked;
  const { before, sim } = await openingCheck(
    deps,
    plan,
    msg`${spec.id}: a read before the send`,
    async () => {
      const head = await deps.reader.block();
      return {
        before: await snapshot(deps, record, head.number),
        sim: await simulate(txCall(plan, t), head.number),
      };
    },
  );
  assertScenarioState(spec.id, k, record, opening.state, before);
  const want = expectedRevert(step, plan.deployer);
  const simulation = {
    outcome: sim.reverted ? ("reverted" as const) : ("success" as const),
    ...(sim.data === undefined || !sim.reverted ? {} : { revertData: sim.data }),
  };
  const simulatedAsExpected =
    spec.expected.outcome === "success"
      ? !sim.reverted
      : sim.reverted && sim.data?.toLowerCase() === want!.toLowerCase();
  if (!simulatedAsExpected) {
    throw new DemoError(
      "not-sent",
      msg`${spec.id}: the simulation gives ${simulation.outcome} with data ${sim.data ?? msg`(none)`}, not the expected outcome: nothing sent`,
    );
  }
  // 0n: a revert is returned, not thrown, so the actual outcome is recorded either way
  const sent = await sendOnce(deps, signer, broadcaster, plan, t, journal, options, checkedAt, 0n);
  let after: Snapshot;
  let revertData: Hex | undefined;
  let cost: { gasUsed: bigint; effectiveGasPrice: bigint };
  try {
    after = await snapshot(deps, record, sent.blockNumber);
    if (sent.status === 0n) {
      // replay on the state before the block to record why it reverted
      const replay = await simulate(txCall(plan, t), sent.blockNumber - 1n);
      revertData = replay.reverted ? replay.data : undefined;
    }
    cost = await receiptCost(sent.hash);
  } catch (e) {
    throw new DemoError(
      "outcome-unknown",
      msg`${spec.id}: ${ours(sent.hash)} WAS mined (status ${sent.status}) but its evidence could not be read: ${message(e)}. Do NOT resend`,
      sent.hash,
    );
  }
  const changed = diff(before, after);
  const outcome = sent.status === 1n ? ("success" as const) : ("reverted" as const);
  const errorOk =
    spec.expected.outcome === "success" || revertData?.toLowerCase() === want!.toLowerCase();
  const matches =
    outcome === spec.expected.outcome &&
    errorOk &&
    changed.slice().sort().join() === spec.changes.slice().sort().join() &&
    valuesAsExpected(step, plan, record, before, after, b);
  return {
    id: spec.id,
    title: spec.title,
    actor: spec.actor,
    expected: spec.expected,
    actual: {
      outcome,
      ...(outcome === "reverted" && errorOk ? { errorName: spec.expected.errorName! } : {}),
      // unexpected bytes came from the endpoint and could carry anything: only their digest is recorded
      ...(revertData === undefined
        ? {}
        : want !== undefined && revertData.toLowerCase() === want.toLowerCase()
          ? { revertData }
          : { revertDataDigest: hexDigest(revertData) }),
      txHash: sent.hash,
      block: sent.blockNumber.toString(),
      gasLimit: t.gas,
      gasUsed: cost.gasUsed.toString(),
      effectiveGasPriceWei: cost.effectiveGasPrice.toString(),
      feeWei: (cost.gasUsed * cost.effectiveGasPrice).toString(),
    },
    simulation,
    stateBefore: before,
    stateAfter: after,
    changed,
    matches,
  };
}

const message = safeError;

/** Runs the operations scenarios. Returns the evidence even when it stops: a stop is a result, never retried. */
export async function executeScenarios(
  deps: DemoDeps,
  b: DemoBuild,
  plan: DemoPlan,
  signer: DemoSigner,
  broadcaster: Broadcaster,
  journal: Journal,
  options: ExecuteOptions = {},
): Promise<ScenarioRun> {
  assertPlanIntact(b, plan);
  if (plan.phase !== "scenarios") throw new DemoError("not-sent", msg`not a scenario plan`);
  if (signer.address.toLowerCase() !== plan.deployer.toLowerCase()) {
    throw new DemoError("not-sent", msg`the signer is not the planned deployer`);
  }
  // the age of the checks the first send rests on starts here, before the opening checks
  const openedAt = deps.clock();
  const { record, state } = await openingCheck(deps, plan, msg`the stack check`, () =>
    checkScenarioStack(deps, b, plan),
  );
  if (state.version !== "1" || state.lockNonce !== "0" || state.totalDeposits !== "0") {
    throw new DemoError("not-sent", msg`the scenarios need the freshly armed V1 stack`);
  }
  const run: ScenarioRun = { result: "passed", calls: [], scenarios: [] };
  run.calls = await openingCheck(deps, plan, msg`a verification call`, () =>
    approvalCalls(deps, b, plan, record),
  );
  if (run.calls.some((c) => !c.matches)) {
    return { ...run, result: "failed", error: "the read-only verification calls did not match" };
  }
  for (let k = 0; k < SCENARIO_STEPS.length; k++) {
    try {
      const evidence = await oneScenario(
        deps,
        b,
        plan,
        record,
        k,
        signer,
        broadcaster,
        journal,
        options,
        { at: openedAt, state },
      );
      run.scenarios.push(evidence);
      journal.write({ event: "scenario", id: evidence.id, matches: evidence.matches });
      if (!evidence.matches) {
        return {
          ...run,
          result: "failed",
          error: `${evidence.id}: actual differs from expected; stopped`,
        };
      }
    } catch (e) {
      journal.write({ event: "stopped", step: SCENARIO_STEPS[k] });
      return { ...run, result: "failed", error: message(e).text };
    }
  }
  const lock = getAddress(record.creations.lock.address);
  let head: Awaited<ReturnType<DemoDeps["reader"]["block"]>>;
  let s: readonly [boolean, boolean, boolean, number, boolean, bigint, boolean, bigint] | undefined;
  try {
    head = await deps.reader.block();
    run.finalState = await snapshot(deps, record, head.number);
    const data = encodeFunctionData({ abi: ABI, functionName: "status" });
    const res = await deps.reader.call(lock, lock, data, head.number);
    s = res.reverted
      ? undefined
      : (decodeFunctionResult({ abi: ABI, functionName: "status", data: res.data }) as NonNullable<
          typeof s
        >);
  } catch (e) {
    // the evidence of the mined transactions is returned, never lost (review DR-03)
    journal.write({ event: "stopped", step: "lv09" });
    return {
      ...run,
      result: "failed",
      error:
        msg`LV-09: the final state could not be read (${message(e)}); all ${run.scenarios.length} transactions above WERE sent. Do NOT resend`
          .text,
    };
  }
  const green =
    s !== undefined && s[0] && s[1] && s[2] && s[3] === 1 && s[4] && s[6] && s[7] === 1n;
  const good =
    green &&
    run.finalState.proxyAdminOwner.toLowerCase() === lock.toLowerCase() &&
    run.finalState.version === "2";
  run.calls.push({
    id: "LV-09",
    title: "Final state: lock status all green, owns the ProxyAdmin, nonce 1, V2 installed",
    expected: "green",
    actual: good ? "green" : "not green",
    matches: good,
    block: head.number.toString(),
  });
  return good ? run : { ...run, result: "failed", error: "LV-09: the final state is wrong" };
}

/** LV-08: one transfer outside the window's list. Expected: the chain refuses it and the nonce does not move. */
export async function executeLv08(
  deps: DemoDeps,
  b: DemoBuild,
  plan: DemoPlan,
  signer: DemoSigner,
  broadcaster: Broadcaster,
  journal: Journal,
  options: ExecuteOptions & { settleMs?: number } = {},
): Promise<ScenarioEvidence> {
  assertPlanIntact(b, plan);
  if (plan.phase !== "lv08") throw new DemoError("not-sent", msg`not an LV-08 plan`);
  if (signer.address.toLowerCase() !== plan.deployer.toLowerCase()) {
    throw new DemoError("not-sent", msg`the signer is not the planned deployer`);
  }
  const record = parseDemoRecord(plan.record);
  // the age of the checks the send rests on starts before the provenance check
  const checkedAt = deps.clock();
  await openingCheck(deps, plan, msg`the provenance check`, () =>
    checkProvenance(deps, b, record, plan),
  );
  await prechecks(deps, b, plan, plan.txs);
  const t = plan.txs[0]!;
  const to = t.to;
  if (to !== LV08_RECIPIENT) throw new DemoError("not-sent", msg`unexpected LV-08 recipient`);
  const before = await openingCheck(deps, plan, msg`the state read`, async () =>
    snapshot(deps, record, (await deps.reader.block()).number),
  );
  if (before.vaultOwner !== getAddress(DEMO_MARKER_OWNER)) {
    throw new DemoError(
      "not-sent",
      msg`LV-08: the marker changed since the provenance check: nothing sent`,
    );
  }
  const { raw, hash } = await beforeHandOver(msg`lv08: signing`, async () => {
    assertStillFresh(deps, plan, checkedAt);
    const signed = await signOnce(signer, "lv08", {
      type: "eip1559",
      chainId: 9800,
      nonce: Number(t.nonce),
      to,
      value: BigInt(t.value),
      gas: BigInt(t.gas),
      maxFeePerGas: BigInt(plan.maxFeePerGas),
      maxPriorityFeePerGas: BigInt(plan.maxPriorityFeePerGas),
    });
    const computed = await verifySigned(signed, t, plan);
    journal.write({ step: "lv08", event: "sending", hash: computed, nonce: t.nonce });
    return { raw: signed, hash: computed };
  });
  const spec = SCENARIOS.lv08;
  let outcome: "refused-by-window" | "accepted-by-window";
  let endpointMessage: string | undefined;
  assertFreshForHandOver(deps, plan, checkedAt, journal, "lv08", hash);
  try {
    await broadcaster.sendRaw(raw);
    outcome = "accepted-by-window"; // unexpected: the window should refuse it
  } catch (e) {
    const rejection = classifyRejection(e);
    // only the scope refusal naming this recipient proves the claim (an exhausted window would not)
    if (
      rejection.kind !== "recipient-not-allowed" ||
      rejection.recipient.toLowerCase() !== LV08_RECIPIENT.toLowerCase()
    ) {
      journal.write({ step: "lv08", event: "unknown", hash });
      throw new DemoError(
        "outcome-unknown",
        msg`LV-08: not a window refusal (${rejection.kind}; ${describeCause(e)}). Do NOT resend: look up ${ours(hash)}`,
        hash,
      );
    }
    outcome = "refused-by-window";
    // rebuilt from the recognised refusal, never the endpoint's own text
    endpointMessage = `recognised refusal (not verbatim): the window does not list ${LV08_RECIPIENT} as an allowed recipient`;
  }
  await new Promise((done) => setTimeout(done, options.settleMs ?? 5000));
  // after the hand-over a failed read leaves the outcome open: it must never read as "nothing sent"
  const afterHandOver = async <T>(run: () => Promise<T>): Promise<T> => {
    try {
      return await run();
    } catch (e) {
      journal.write({ step: "lv08", event: "unknown", hash });
      throw new DemoError(
        "outcome-unknown",
        msg`LV-08: the signed transaction WAS handed over and the state could not be read (${message(e)}). Do NOT resend: look up ${ours(hash)}`,
        hash,
      );
    }
  };
  const pending = await afterHandOver(() => deps.evm.pendingNonce(plan.deployer));
  if (outcome === "refused-by-window" && pending !== BigInt(t.nonce)) {
    throw new DemoError(
      "outcome-unknown",
      msg`LV-08: refused, yet the account nonce moved to ${pending}. Do NOT resend: look up ${ours(hash)}`,
      hash,
    );
  }
  const after = await afterHandOver(async () =>
    snapshot(deps, record, (await deps.reader.block()).number),
  );
  const changed = diff(before, after);
  journal.write({ step: "lv08", event: outcome, hash });
  return {
    id: spec.id,
    title: spec.title,
    actor: spec.actor,
    expected: spec.expected,
    actual: {
      outcome,
      txHash: hash,
      gasLimit: t.gas,
      ...(endpointMessage === undefined ? {} : { endpointMessage }),
    },
    stateBefore: before,
    stateAfter: after,
    changed,
    matches: outcome === "refused-by-window" && changed.length === 0,
  };
}

export interface DemoEvidenceFile {
  schema: typeof EVIDENCE_SCHEMA;
  label: typeof LABEL;
  trust: string;
  tier: "T1" | "T3";
  commit: string;
  utc: string;
  source: string;
  chainId: "9800";
  stack: {
    deployer: Address;
    guardian: Address;
    guardianKeyHash: Hex;
    proxy: Address;
    proxyAdmin: Address;
    lock: Address;
    implementations: { v1: Address; v2: Address; malicious: Address };
    creationTxs: Record<string, Hex>;
  };
  arming?: { txHash: Hex; checksBefore: string[]; checksAfter: string[] };
  calls: CallEvidence[];
  scenarios: ScenarioEvidence[];
  finalState?: Snapshot;
  summary: {
    total: number;
    matched: number;
    notRun: string[];
    result: "passed" | "failed" | "incomplete";
  };
}

export const RUN_SCHEMA = "qorsentinel.demo-run/v1";

/** Written by `send` around every result: where and how the facts in it were obtained. */
export interface RunMeta {
  schema: typeof RUN_SCHEMA;
  phase: "arm" | "scenarios" | "lv08";
  tier: "T1" | "T3";
  source: string;
  commit: string;
  utc: string;
  lock: Address;
  planDigest: Hex;
}
export interface RunFile<T> {
  meta: RunMeta;
  result: T;
}

/** The file the console reads (docs/evidence/DEMO/SCHEMA.md). A scenario not run is listed, never implied. */
export function buildEvidence(input: {
  utc: string;
  record: DemoRecord;
  arm?: RunFile<NonNullable<DemoEvidenceFile["arming"]>>;
  scenarios?: RunFile<ScenarioRun>;
  lv08?: RunFile<ScenarioEvidence>;
}): DemoEvidenceFile {
  const r = parseDemoRecord(input.record);
  const lock = r.creations.lock.address;
  const metas: RunMeta[] = [];
  for (const phase of ["arm", "scenarios", "lv08"] as const) {
    const part = input[phase];
    if (part === undefined) continue;
    if (
      part.meta?.schema !== RUN_SCHEMA ||
      part.meta.phase !== phase ||
      part.meta.lock.toLowerCase() !== lock.toLowerCase()
    ) {
      throw new DemoError(
        "not-sent",
        msg`the ${phase} result is not a run of this demonstration stack`,
      );
    }
    metas.push(part.meta);
  }
  const first = metas[0];
  if (!first) throw new DemoError("not-sent", msg`no run result to report`);
  if (metas.some((m) => m.tier !== first.tier || m.source !== first.source)) {
    throw new DemoError("not-sent", msg`the results come from different sources or tiers`);
  }
  const run = input.scenarios?.result;
  const scenarios = [...(run?.scenarios ?? []), ...(input.lv08 ? [input.lv08.result] : [])];
  const calls = run?.calls ?? [];
  const wanted = [...SCENARIO_STEPS, "lv08" as const].map((s) => SCENARIOS[s].id);
  const done = new Set(scenarios.map((s) => s.id));
  const notRun = wanted.filter((id) => !done.has(id));
  const matched = scenarios.filter((s) => s.matches).length;
  const failed =
    run?.result === "failed" || matched !== scenarios.length || calls.some((c) => !c.matches);
  return {
    schema: EVIDENCE_SCHEMA,
    label: LABEL,
    trust:
      "Single operator: every chain fact is one operator's claim; not independently verified. Disposable stack, not K2-gated.",
    tier: first.tier,
    commit: metas[metas.length - 1]!.commit,
    utc: input.utc,
    source: first.source,
    chainId: "9800",
    stack: {
      deployer: r.deployer,
      guardian: r.guardian,
      guardianKeyHash: r.guardianKeyHash,
      proxy: r.creations.proxy.address,
      proxyAdmin: r.proxyAdmin,
      lock,
      implementations: {
        v1: r.creations.v1.address,
        v2: r.creations.v2.address,
        malicious: r.creations.malicious.address,
      },
      creationTxs: Object.fromEntries(Object.entries(r.creations).map(([k, v]) => [k, v.txHash])),
    },
    ...(input.arm ? { arming: input.arm.result } : {}),
    calls,
    scenarios,
    ...(run?.finalState ? { finalState: run.finalState } : {}),
    summary: {
      total: scenarios.length,
      matched,
      notRun,
      result: failed ? "failed" : notRun.length ? "incomplete" : "passed",
    },
  };
}

/** eth_call with value and gas, and receipt gas facts. Read-only; no retry, no redirect. */
export function rpcScenarioIo(rpcUrl: string, timeoutMs = 60_000) {
  const url = requireHttps(rpcUrl);
  const f = boundedFetch(timeoutMs);
  const rpc = async (method: string, params: unknown[]) => {
    const res = await f(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      redirect: "error",
    });
    if (!res.ok) throw new Error(`${method}: HTTP ${res.status}`);
    return (await res.json()) as { result?: unknown; error?: { data?: unknown } };
  };
  const hex = (n: bigint): string => `0x${n.toString(16)}`;
  const simulate: NonNullable<DemoDeps["simulate"]> = async (tx, block) => {
    const { result, error } = await rpc("eth_call", [
      { from: tx.from, to: tx.to, data: tx.data, value: hex(tx.value), gas: hex(tx.gas) },
      hex(block),
    ]);
    if (error !== undefined) {
      const raw = error.data;
      return {
        reverted: true,
        data: typeof raw === "string" && /^0x[0-9a-fA-F]*$/.test(raw) ? (raw as Hex) : undefined,
      };
    }
    if (typeof result !== "string") throw new Error("eth_call: no result");
    return { reverted: false, data: result as Hex };
  };
  const receiptCost: NonNullable<DemoDeps["receiptCost"]> = async (hash) => {
    const { result } = await rpc("eth_getTransactionReceipt", [hash]);
    const r = result as { gasUsed?: string; effectiveGasPrice?: string } | null;
    if (!r?.gasUsed || !r.effectiveGasPrice) throw new Error("receipt without gas facts");
    return { gasUsed: BigInt(r.gasUsed), effectiveGasPrice: BigInt(r.effectiveGasPrice) };
  };
  return { simulate, receiptCost };
}
