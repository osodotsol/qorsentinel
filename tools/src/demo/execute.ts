// Execution of a demonstration plan with an INJECTED signer and broadcaster. No key is loaded here, and the command
// line does not offer this path: it is exercised only on a local node (live sending needs the owner's approval).
// One send per transaction, never a resend: any doubt stops the run with "outcome-unknown".
import { closeSync, fsyncSync, openSync, writeSync } from "node:fs";
import {
  decodeFunctionResult,
  encodeFunctionData,
  getAddress,
  getContractAddress,
  keccak256,
  parseAbi,
  parseTransaction,
  recoverTransactionAddress,
  type Address,
  type Hex,
  type TransactionSerializableEIP1559,
} from "viem";
import {
  ArmingError,
  type ArmingPlan,
  type ArmingRecord,
  checkAfterTransfer,
  checkBeforeTransfer,
  maskedRuntimeEqual,
} from "../arming.js";
import { preflight } from "../k2/preflight.js";
import { DEMO_MARKER_OWNER } from "../k2/record.js";
import { boundedFetch, requireHttps } from "../window/native.js";
import {
  assertPlanIntact,
  checkBinding,
  checkFunds,
  checkSequence,
  checkWindow,
  dryRun,
  DEPLOY_STEPS,
  deployTxs,
  type DemoBuild,
  type DemoDeps,
  DemoError,
  type DemoPlan,
  type DemoRecord,
  inputsOf,
  LABEL,
  parseDemoRecord,
  type PlannedDemoTx,
  RECORD_SCHEMA,
} from "./plan.js";

export interface DemoSigner {
  address: Address;
  /** Returns the signed raw transaction. */
  sign(tx: TransactionSerializableEIP1559): Promise<Hex>;
}
export interface Broadcaster {
  /** Hands the raw transaction to the endpoint exactly once and returns the hash it reports. */
  sendRaw(raw: Hex): Promise<Hex>;
}

/**
 * Hands a raw transaction to one endpoint with exactly ONE request: no retry (viem's default transport retries, which
 * could resend), no redirect, a deadline. Anything but a hash is an error, so the caller reports "unknown".
 */
export function httpBroadcaster(rpcUrl: string, timeoutMs = 60_000): Broadcaster {
  const url = requireHttps(rpcUrl);
  const f = boundedFetch(timeoutMs);
  return {
    sendRaw: async (raw) => {
      const res = await f(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "eth_sendRawTransaction",
          params: [raw],
        }),
        redirect: "error",
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = (await res.json()) as { result?: unknown; error?: { message?: unknown } };
      if (typeof body.result !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(body.result)) {
        throw new Error(
          // long enough to keep a window refusal whole, which is classified later (LV-08)
          String(body.error?.message ?? "no transaction hash in the answer").slice(0, 600),
        );
      }
      return body.result as Hex;
    },
  };
}

export interface Journal {
  write(entry: Record<string, unknown>): void;
  close(): void;
}

/** Append-only, flushed to disk before every send; refuses an existing file so a run is never silently repeated. */
export function fileJournal(path: string): Journal {
  const fd = openSync(path, "wx");
  return {
    write: (entry) => {
      writeSync(fd, `${JSON.stringify(entry)}\n`);
      fsyncSync(fd);
    },
    close: () => closeSync(fd),
  };
}

/**
 * After a send, the complete result goes to the (fsynced) journal BEFORE the result file is written, so a failure to
 * write the file never loses evidence of transactions that were sent (review DR-06).
 */
export function saveResult(
  journal: Journal,
  path: string,
  result: unknown,
  writeFile: (path: string, value: unknown) => void,
): void {
  let journaled = true;
  try {
    journal.write({ event: "result", result });
  } catch {
    journaled = false;
  }
  try {
    writeFile(path, result);
  } catch (e) {
    const where = journaled
      ? 'it is in the journal as the "result" entry'
      : "nor could it be journaled: rebuild it from the journal's hashes and the explorer";
    throw new Error(
      `the result could not be written to ${path} (${e instanceof Error ? e.message.slice(0, 120) : "error"}); ${where}. Transactions WERE sent: do NOT resend`,
      { cause: e },
    );
  }
  if (!journaled) {
    throw new Error(`the result was written to ${path}, but the journal could not record it`);
  }
}

export interface ExecuteOptions {
  receiptTimeoutMs?: number;
  pollMs?: number;
}

const ABI = parseAbi([
  "function totalDeposits() view returns (uint256)",
  "function owner() view returns (address)",
]);
const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

/** The signed bytes must be exactly the planned transaction, signed by the deployer. */
export async function verifySigned(raw: Hex, t: PlannedDemoTx, plan: DemoPlan): Promise<Hex> {
  const refuse = (why: string): never => {
    throw new DemoError("not-sent", `${t.step}: the signer returned ${why}; nothing was sent`);
  };
  let p: ReturnType<typeof parseTransaction>;
  try {
    p = parseTransaction(raw);
  } catch {
    return refuse("bytes that are not a transaction");
  }
  if (p.type !== "eip1559") refuse("another transaction type");
  const tx = p as ReturnType<typeof parseTransaction> & TransactionSerializableEIP1559;
  const to = tx.to ?? null;
  const mismatches: string[] = [];
  if (tx.chainId !== 9800) mismatches.push("chainId");
  if (BigInt(tx.nonce ?? 0) !== BigInt(t.nonce)) mismatches.push("nonce");
  if ((to === null) !== (t.to === null) || (to !== null && !same(to, t.to!))) mismatches.push("to");
  if ((tx.data ?? "0x").toLowerCase() !== t.data.toLowerCase()) mismatches.push("data");
  if ((tx.value ?? 0n) !== BigInt(t.value)) mismatches.push("value");
  if (tx.gas !== BigInt(t.gas)) mismatches.push("gas");
  if (tx.maxFeePerGas !== BigInt(plan.maxFeePerGas)) mismatches.push("maxFeePerGas");
  if ((tx.maxPriorityFeePerGas ?? 0n) !== BigInt(plan.maxPriorityFeePerGas)) {
    mismatches.push("maxPriorityFeePerGas");
  }
  if ((tx.accessList ?? []).length !== 0) mismatches.push("accessList");
  if (mismatches.length) refuse(`a different transaction (${mismatches.join(", ")})`);
  const signer = await recoverTransactionAddress({ serializedTransaction: raw as never });
  if (!same(signer, plan.deployer)) refuse("a signature of another account");
  return keccak256(raw);
}

export async function sendOnce(
  deps: DemoDeps,
  signer: DemoSigner,
  broadcaster: Broadcaster,
  plan: DemoPlan,
  t: PlannedDemoTx,
  journal: Journal,
  options: ExecuteOptions,
  expectStatus: 0n | 1n = 1n,
): Promise<{ hash: Hex; blockNumber: bigint; status: bigint }> {
  const raw = await signer.sign({
    type: "eip1559",
    chainId: 9800,
    nonce: Number(t.nonce),
    ...(t.to === null ? {} : { to: t.to }),
    data: t.data,
    value: BigInt(t.value),
    gas: BigInt(t.gas),
    maxFeePerGas: BigInt(plan.maxFeePerGas),
    maxPriorityFeePerGas: BigInt(plan.maxPriorityFeePerGas),
  });
  const hash = await verifySigned(raw, t, plan);
  journal.write({ step: t.step, event: "sending", hash, nonce: t.nonce }); // before the hand-over
  const unknown = (why: string): DemoError =>
    new DemoError(
      "outcome-unknown",
      `${t.step}: ${why}. Do NOT resend: look up ${hash} and the account nonce from the explorer first`,
      hash,
    );
  let reported: Hex;
  try {
    reported = await broadcaster.sendRaw(raw);
  } catch (e) {
    journal.write({ step: t.step, event: "unknown", hash });
    throw unknown(
      `the endpoint did not accept it clearly (${e instanceof Error ? e.message.slice(0, 120) : "error"})`,
    );
  }
  if (typeof reported !== "string" || !same(reported, hash)) {
    journal.write({ step: t.step, event: "unknown", hash });
    throw unknown("the endpoint answered about another transaction");
  }
  const deadline = Date.now() + (options.receiptTimeoutMs ?? 90_000);
  for (;;) {
    try {
      const receipt = await deps.reader.receipt(hash);
      if (!same(receipt.transactionHash, hash)) throw unknown("a receipt of another transaction");
      if (receipt.status !== 0n && receipt.status !== 1n)
        throw unknown("an unknown receipt status");
      if (expectStatus === 1n && receipt.status !== 1n) {
        journal.write({ step: t.step, event: "failed", hash });
        throw new DemoError("failed-on-chain", `${t.step}: ${hash} reverted; stop`, hash);
      }
      const block = await deps.reader.block(receipt.blockNumber);
      const tx = await deps.reader.tx(hash); // authenticated: fields hash to `hash` and recover the sender
      if (!same(block.hash, receipt.blockHash) || !same(tx.blockHash, block.hash)) {
        throw unknown("the transaction is not in the canonical block");
      }
      if (receipt.blockNumber < BigInt(plan.planBlock.number))
        throw unknown("mined before the plan's block");
      if (!same(tx.from, plan.deployer) || tx.input !== t.data.toLowerCase()) {
        throw unknown("the mined transaction differs from the signed one");
      }
      if (t.expectedAddress !== undefined) {
        if (receipt.contractAddress === null || !same(receipt.contractAddress, t.expectedAddress)) {
          throw unknown("it created another address");
        }
      }
      journal.write({
        step: t.step,
        event: "mined",
        hash,
        block: receipt.blockNumber.toString(),
        status: receipt.status.toString(),
      });
      return { hash, blockNumber: receipt.blockNumber, status: receipt.status };
    } catch (e) {
      if (e instanceof DemoError) throw e;
      if (Date.now() >= deadline) {
        journal.write({ step: t.step, event: "unknown", hash });
        throw unknown("no readable receipt within the time limit");
      }
      await new Promise((done) => setTimeout(done, options.pollMs ?? 1000));
    }
  }
}

function runtimeFor(b: DemoBuild, step: (typeof DEPLOY_STEPS)[number]) {
  return step === "malicious" ? b.malicious : b.build[step];
}

export async function prechecks(
  deps: DemoDeps,
  b: DemoBuild,
  plan: DemoPlan,
  remaining: PlannedDemoTx[],
): Promise<void> {
  await checkBinding(deps, b, plan);
  await checkSequence(deps, plan.deployer, BigInt(remaining[0]!.nonce));
  await checkWindow(deps, plan.deployer, remaining, BigInt(plan.maxFeePerGas), plan.window.targets);
  await checkFunds(deps, inputsOf(plan), remaining);
}

export async function executeDeploy(
  deps: DemoDeps,
  b: DemoBuild,
  plan: DemoPlan,
  signer: DemoSigner,
  broadcaster: Broadcaster,
  journal: Journal,
  options: ExecuteOptions = {},
): Promise<DemoRecord> {
  assertPlanIntact(b, plan);
  if (plan.phase !== "deploy") throw new DemoError("not-sent", "not a deployment plan");
  if (!same(signer.address, plan.deployer)) {
    throw new DemoError("not-sent", "the signer is not the planned deployer");
  }
  const created = {} as DemoRecord["creations"];
  let k = 0;
  try {
    for (; k < plan.txs.length; k++) {
      await deployStep(deps, b, plan, signer, broadcaster, journal, options, k, created);
    }
  } catch (e) {
    const err =
      e instanceof DemoError
        ? e
        : new DemoError(
            "outcome-unknown",
            `${plan.txs[k]!.step}: ${e instanceof Error ? e.message.slice(0, 200) : "unknown"}. Do NOT resend`,
          );
    if (k === 0 && err.state === "not-sent") throw err; // nothing was handed to any endpoint
    // review DR-07: what was created is written down, never only implied by the journal's lines
    const partial: PartialDeployment = {
      label: LABEL,
      k2Gated: false,
      result: "stopped",
      deployer: plan.deployer,
      stoppedAt: plan.txs[k]!.step,
      verified: { ...created },
      ...(err.txHash === undefined
        ? {}
        : { unverified: { step: plan.txs[k]!.step, txHash: err.txHash } }),
      error: err.message.slice(0, 300),
    };
    journal.write({ event: "partial-record", partial });
    throw new DeployStopped(err, partial);
  }
  const record: DemoRecord = {
    schema: RECORD_SCHEMA,
    label: LABEL,
    k2Gated: false,
    deployer: plan.deployer,
    guardian: plan.guardian,
    guardianKeyHash: plan.guardianKeyHash,
    creations: created,
    proxyAdmin: getAddress(getContractAddress({ from: created.proxy.address, nonce: 1n })),
  };
  journal.write({ event: "deployed", record });
  return record;
}

/** A deployment that stopped after something was handed over: NOT a demonstration record, never resumable. */
export interface PartialDeployment {
  label: typeof LABEL;
  k2Gated: false;
  result: "stopped";
  deployer: Address;
  stoppedAt: string;
  /** Creations mined and compared with the pinned build. */
  verified: Partial<DemoRecord["creations"]>;
  /** The step whose transaction was handed over but not verified. */
  unverified?: { step: string; txHash: Hex };
  error: string;
}

export class DeployStopped extends DemoError {
  constructor(
    cause: DemoError,
    readonly partial: PartialDeployment,
  ) {
    super(cause.state, cause.message, cause.txHash);
  }
}

async function deployStep(
  deps: DemoDeps,
  b: DemoBuild,
  plan: DemoPlan,
  signer: DemoSigner,
  broadcaster: Broadcaster,
  journal: Journal,
  options: ExecuteOptions,
  k: number,
  created: DemoRecord["creations"],
): Promise<void> {
  const t = plan.txs[k]!;
  await prechecks(deps, b, plan, plan.txs.slice(k)).catch((e: unknown) => {
    if (k === 0) throw e;
    journal.write({ step: t.step, event: "stopped" });
    throw new DemoError(
      "not-sent",
      `stopped before ${t.step}; ${k} earlier step(s) WERE sent (see the journal): ${e instanceof Error ? e.message.slice(0, 200) : "unknown"}`,
    );
  });
  const { hash, blockNumber } = await sendOnce(
    deps,
    signer,
    broadcaster,
    plan,
    t,
    journal,
    options,
  );
  const step = t.step as (typeof DEPLOY_STEPS)[number];
  const code = await deps.reader.code(t.expectedAddress!, blockNumber).catch(() => {
    throw new DemoError(
      "outcome-unknown",
      `${step}: ${hash} was mined but its code could not be read. Do NOT resend`,
      hash,
    );
  });
  if (!maskedRuntimeEqual(code, runtimeFor(b, step))) {
    throw new DemoError(
      "failed-on-chain",
      `${step}: the code on chain differs from the pinned build`,
      hash,
    );
  }
  created[step] = { address: getAddress(t.expectedAddress!), txHash: hash };
  journal.write({ step, event: "verified", address: created[step].address });
}

/**
 * The record must describe the demonstration stack as it really is on chain before the ProxyAdmin is handed over:
 * creations by the planned deployer with exactly the derived input, no value held, and ARM-1…ARM-8b.
 */
export async function checkProvenance(
  deps: DemoDeps,
  b: DemoBuild,
  record: DemoRecord,
  plan: DemoPlan,
): Promise<void> {
  parseDemoRecord(record);
  const deployed = record.creations;
  const first = (await deps.reader.tx(deployed.v1.txHash)).nonce;
  const inputs = inputsOf(plan);
  if (
    !same(record.deployer, plan.deployer) ||
    !same(record.guardian, plan.guardian) ||
    !same(record.guardianKeyHash, plan.guardianKeyHash)
  ) {
    throw new DemoError("not-sent", "the record and the plan name different accounts");
  }
  for (const t of deployTxs(b, inputs, first)) {
    const step = t.step as (typeof DEPLOY_STEPS)[number];
    const tx = await deps.reader.tx(deployed[step].txHash);
    const receipt = await deps.reader.receipt(deployed[step].txHash);
    if (
      !same(tx.from, plan.deployer) ||
      tx.to !== null ||
      tx.input !== t.data.toLowerCase() ||
      receipt.status !== 1n ||
      receipt.contractAddress === null ||
      !same(receipt.contractAddress, deployed[step].address) ||
      !same(deployed[step].address, t.expectedAddress!)
    ) {
      throw new DemoError(
        "not-sent",
        `${step}: the record does not match its creation transaction`,
      );
    }
  }
  // the on-chain mark of a disposable stack: a real deployment cannot carry it (the K2 plan refuses it)
  const head = await deps.reader.block();
  const owner = await deps.reader.call(
    deployed.proxy.address,
    deployed.proxy.address,
    encodeFunctionData({ abi: ABI, functionName: "owner" }),
    head.number,
  );
  if (
    owner.reverted ||
    !same(
      decodeFunctionResult({ abi: ABI, functionName: "owner", data: owner.data }) as string,
      DEMO_MARKER_OWNER,
    )
  ) {
    throw new DemoError("not-sent", "the vault does not carry the demonstration marker: refusing");
  }
}

/** The demonstration vault holds nothing at `block`: no recorded deposit and no balance (INV-20 scope). */
export async function valueFree(deps: DemoDeps, proxy: Address, block: bigint): Promise<boolean> {
  const total = await deps.reader.call(
    proxy,
    proxy,
    encodeFunctionData({ abi: ABI, functionName: "totalDeposits" }),
    block,
  );
  return (
    !total.reverted &&
    decodeFunctionResult({ abi: ABI, functionName: "totalDeposits", data: total.data }) === 0n &&
    (await deps.reader.balance(proxy, block)) === 0n
  );
}

/**
 * Before arming: provenance, no value held, preflight and ARM-1…ARM-8b.
 */
export async function checkDemoStack(
  deps: DemoDeps,
  b: DemoBuild,
  record: DemoRecord,
  plan: DemoPlan,
): Promise<{ arming: ArmingPlan; before: ArmingRecord }> {
  await checkProvenance(deps, b, record, plan);
  const deployed = record.creations;
  const head = await deps.reader.block();
  if (!(await valueFree(deps, deployed.proxy.address, head.number))) {
    throw new DemoError(
      "not-sent",
      "the vault holds value: this is not a disposable demonstration stack",
    );
  }
  const scan = preflight(await deps.reader.code(deployed.v1.address, head.number));
  if (!scan.passed) throw new DemoError("not-sent", `preflight: ${scan.findings.join("; ")}`);
  const arming: ArmingPlan = {
    lock: deployed.lock.address,
    guardian: plan.guardian,
    guardianKeyHash: plan.guardianKeyHash,
    proxy: deployed.proxy.address,
    proxyAdmin: record.proxyAdmin,
    deployer: plan.deployer,
    vaultOwner: DEMO_MARKER_OWNER,
    implementation: deployed.v1.address,
    implementation_runtime: b.build.v1.runtime,
    version: "1",
    initializedVersion: 1n,
    preflight: { passed: true, reference: `demo preflight of code ${scan.codeKeccak256}` },
  };
  const before = await checkBeforeTransfer(deps.reader, arming, b.build, head.number);
  return { arming, before };
}

/** Everything a send of this plan would check, without signing or sending: for arming, the arming checks too. */
export async function dryRunPlan(deps: DemoDeps, b: DemoBuild, plan: DemoPlan) {
  const report = await dryRun(deps, b, plan);
  if (plan.phase === "lv08") await checkProvenance(deps, b, parseDemoRecord(plan.record), plan);
  if (plan.phase !== "arm") return report;
  const { before } = await checkDemoStack(deps, b, parseDemoRecord(plan.record), plan).catch(
    (e: unknown) => {
      throw e instanceof ArmingError ? new DemoError("not-sent", e.message) : e;
    },
  );
  return { ...report, armingChecks: before.checks.map((c) => c.check) };
}

/** Hands the DEMONSTRATION proxy's ProxyAdmin to the demonstration lock, after ARM-1…ARM-8b; then ARM-10/11. */
export async function executeArm(
  deps: DemoDeps,
  b: DemoBuild,
  plan: DemoPlan,
  signer: DemoSigner,
  broadcaster: Broadcaster,
  journal: Journal,
  options: ExecuteOptions = {},
): Promise<{ before: ArmingRecord; after: ArmingRecord; txHash: Hex }> {
  assertPlanIntact(b, plan);
  if (plan.phase !== "arm") throw new DemoError("not-sent", "not an arming plan");
  if (!same(signer.address, plan.deployer)) {
    throw new DemoError("not-sent", "the signer is not the planned deployer");
  }
  const record = parseDemoRecord(plan.record);
  const { arming, before } = await checkDemoStack(deps, b, record, plan).catch((e: unknown) => {
    throw e instanceof ArmingError ? new DemoError("not-sent", e.message) : e;
  });
  journal.write({ event: "arm-checks-passed", block: before.block });
  await prechecks(deps, b, plan, plan.txs);
  // review DR-05: "holds no value when armed" is re-checked at the latest block before the transfer ...
  const proxy = record.creations.proxy.address;
  if (!(await valueFree(deps, proxy, (await deps.reader.block()).number))) {
    throw new DemoError("not-sent", "the vault received value before arming: refusing");
  }
  const { hash, blockNumber } = await sendOnce(
    deps,
    signer,
    broadcaster,
    plan,
    plan.txs[0]!,
    journal,
    options,
  );
  // ... and at the arming block itself; it cannot be undone, so a deposit there marks the stack unusable
  const emptyWhenArmed = await valueFree(deps, proxy, blockNumber).catch(() => false);
  if (!emptyWhenArmed) {
    journal.write({ event: "armed-with-value", hash });
    throw new DemoError(
      "failed-on-chain",
      `the ProxyAdmin was transferred (${hash}) but the vault was not shown empty at that block: do not use this stack as a disposable demonstration`,
      hash,
    );
  }
  // from here the transfer has happened: a failed check is NOT "nothing sent" and cannot be undone
  const after = await checkAfterTransfer(deps.reader, arming, b.build, before).catch(
    (e: unknown) => {
      journal.write({ event: "post-arm-check-failed", hash });
      throw new DemoError(
        "failed-on-chain",
        `the ProxyAdmin was transferred (${hash}) but a check after it failed: ${e instanceof Error ? e.message.slice(0, 200) : "unknown"}`,
        hash,
      );
    },
  );
  journal.write({ event: "armed", hash, block: after.block });
  return { before, after, txHash: hash };
}
