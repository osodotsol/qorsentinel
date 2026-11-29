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
  ADMIN_SLOT,
  ArmingError,
  type ArmingPlan,
  type ArmingRecord,
  checkAfterTransfer,
  checkBeforeTransfer,
  IMPLEMENTATION_SLOT,
  INITIALIZABLE_SLOT,
  maskedRuntimeEqual,
} from "../arming.js";
import { PQC_KEY_STATUS_ADDRESS } from "../chain.js";
import type { Block, EvidenceReader } from "../k2/reader.js";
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
import { classifyRejection } from "../window/rejection.js";
import { pinnedReads, settleAll } from "./pinned.js";
import { describeCause, msg, ours, SafeError, safeError, SafeText, scrubbed } from "./safe.js";

export interface DemoSigner {
  address: Address;
  /** Returns the signed raw transaction. */
  sign(tx: TransactionSerializableEIP1559): Promise<Hex>;
}
export interface Broadcaster {
  /** Scheme, host and port of the endpoint, for the log of a failed request. */
  readonly endpoint?: string;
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
    endpoint: new URL(url).origin,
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
      writeSync(fd, `${JSON.stringify(entry, scrubbed)}\n`);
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
      ? msg`it is in the journal as the "result" entry`
      : msg`nor could it be journaled: rebuild it from the journal's hashes and the explorer`;
    throw new SafeError(
      msg`the result could not be written to the --out file (${describeCause(e)}); ${where}. Transactions WERE sent: do NOT resend`,
      { cause: e },
    );
  }
  if (!journaled) {
    throw new SafeError(
      msg`the result was written to the --out file, but the journal could not record it`,
    );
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
  const refuse = (why: SafeText): never => {
    throw new DemoError("not-sent", msg`${t.step}: the signer returned ${why}; nothing was sent`);
  };
  let p: ReturnType<typeof parseTransaction>;
  try {
    p = parseTransaction(raw);
  } catch {
    return refuse(msg`bytes that are not a transaction`);
  }
  if (p.type !== "eip1559") refuse(msg`another transaction type`);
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
  if (mismatches.length) refuse(msg`a different transaction (${mismatches})`);
  const signer = await recoverTransactionAddress({ serializedTransaction: raw as never });
  if (!same(signer, plan.deployer)) refuse(msg`a signature of another account`);
  return keccak256(raw);
}

/** Pre-send checks older than this are not acted on: slow or retried reads must not stretch their meaning. */
export const MAX_CHECK_AGE_SECONDS = 60n;

/** A failure of anything that happens before a hand-over: it is certain that this step sent nothing. */
export async function beforeHandOver<T>(what: SafeText, run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (e) {
    if (e instanceof DemoError) throw e;
    throw new DemoError(
      "not-sent",
      msg`${what} failed before anything was handed over: ${safeError(e)}`,
    );
  }
}

/** Checks before any hand-over whose reads are not retried past the plan's expiry. */
export async function openingCheck<T>(
  deps: DemoDeps,
  plan: DemoPlan,
  what: SafeText,
  run: () => Promise<T>,
): Promise<T> {
  deps.limitReads?.(BigInt(plan.notAfter));
  try {
    return await beforeHandOver(what, run);
  } finally {
    deps.limitReads?.(undefined);
  }
}

/** Expiry of the plan and age of the checks, against this machine's clock. */
export function assertStillFresh(
  deps: DemoDeps,
  plan: DemoPlan,
  checkedAt: bigint,
  before: "signing" | "the hand-over" = "signing",
): void {
  const now = deps.clock();
  if (now > BigInt(plan.notAfter)) {
    throw new DemoError("not-sent", msg`the plan expired before ${before}: plan again`);
  }
  if (now - checkedAt > MAX_CHECK_AGE_SECONDS) {
    throw new DemoError(
      "not-sent",
      msg`the pre-send checks are ${now - checkedAt} s old (limit ${MAX_CHECK_AGE_SECONDS} s) before ${before}: nothing handed over`,
    );
  }
}

/**
 * The last thing before every broadcast: signing and the journal write take time too. Synchronous, so nothing can
 * run between it and the hand-over. The journalled hash is marked as never handed over.
 */
export function assertFreshForHandOver(
  deps: DemoDeps,
  plan: DemoPlan,
  checkedAt: bigint,
  journal: Journal,
  step: string,
  hash: Hex,
): void {
  try {
    assertStillFresh(deps, plan, checkedAt, "the hand-over");
  } catch (e) {
    try {
      journal.write({ step, event: "not-handed-over", hash });
    } catch {
      // the refusal itself must reach the caller
    }
    throw e;
  }
}

/** One signing attempt. The signer's own error text is never repeated: it holds the key. */
export async function signOnce(
  signer: DemoSigner,
  step: string,
  tx: TransactionSerializableEIP1559,
): Promise<Hex> {
  try {
    return await signer.sign(tx);
  } catch {
    throw new DemoError(
      "not-sent",
      msg`${step}: the signer failed; nothing was sent for this step`,
    );
  }
}

export async function sendOnce(
  deps: DemoDeps,
  signer: DemoSigner,
  broadcaster: Broadcaster,
  plan: DemoPlan,
  t: PlannedDemoTx,
  journal: Journal,
  options: ExecuteOptions,
  checkedAt: bigint,
  expectStatus: 0n | 1n = 1n,
): Promise<{ hash: Hex; blockNumber: bigint; status: bigint }> {
  // signed once, handed over once: neither is ever retried
  const { raw, hash } = await beforeHandOver(msg`${t.step}: signing`, async () => {
    assertStillFresh(deps, plan, checkedAt);
    const signed = await signOnce(signer, t.step, {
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
    const computed = await verifySigned(signed, t, plan);
    // before the hand-over
    journal.write({ step: t.step, event: "sending", hash: computed, nonce: t.nonce });
    return { raw: signed, hash: computed };
  });
  const unknown = (why: SafeText): DemoError =>
    new DemoError(
      "outcome-unknown",
      msg`${t.step}: ${why}. Do NOT resend: look up ${ours(hash)} and the account nonce from the explorer first`,
      hash,
    );
  let reported: Hex;
  assertFreshForHandOver(deps, plan, checkedAt, journal, t.step, hash);
  try {
    reported = await broadcaster.sendRaw(raw);
  } catch (e) {
    journal.write({
      step: t.step,
      event: "unknown",
      hash,
      method: "eth_sendRawTransaction",
      endpoint: broadcaster.endpoint ?? "the --rpc endpoint",
      cause: describeCause(e).text,
    });
    // the endpoint's own words are never repeated: only a recognised window refusal is named
    const kind = classifyRejection(e).kind;
    const window = kind === "not-a-window-rejection" ? msg`` : msg`window refusal: ${kind}; `;
    throw unknown(msg`the endpoint did not accept it clearly (${window}${describeCause(e)})`);
  }
  if (typeof reported !== "string" || !same(reported, hash)) {
    journal.write({ step: t.step, event: "unknown", hash });
    throw unknown(msg`the endpoint answered about another transaction`);
  }
  const deadline = Date.now() + (options.receiptTimeoutMs ?? 90_000);
  for (;;) {
    try {
      const receipt = await deps.reader.receipt(hash);
      if (!same(receipt.transactionHash, hash))
        throw unknown(msg`a receipt of another transaction`);
      if (receipt.status !== 0n && receipt.status !== 1n)
        throw unknown(msg`an unknown receipt status`);
      if (expectStatus === 1n && receipt.status !== 1n) {
        journal.write({ step: t.step, event: "failed", hash });
        throw new DemoError("failed-on-chain", msg`${t.step}: ${ours(hash)} reverted; stop`, hash);
      }
      const block = await deps.reader.block(receipt.blockNumber);
      const tx = await deps.reader.tx(hash); // authenticated: fields hash to `hash` and recover the sender
      if (!same(block.hash, receipt.blockHash) || !same(tx.blockHash, block.hash)) {
        throw unknown(msg`the transaction is not in the canonical block`);
      }
      if (receipt.blockNumber < BigInt(plan.planBlock.number))
        throw unknown(msg`mined before the plan's block`);
      if (!same(tx.from, plan.deployer) || tx.input !== t.data.toLowerCase()) {
        throw unknown(msg`the mined transaction differs from the signed one`);
      }
      if (t.expectedAddress !== undefined) {
        if (receipt.contractAddress === null || !same(receipt.contractAddress, t.expectedAddress)) {
          throw unknown(msg`it created another address`);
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
        throw unknown(msg`no readable receipt within the time limit`);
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
): Promise<bigint> {
  const startedAt = deps.clock();
  deps.limitReads?.(BigInt(plan.notAfter));
  try {
    await beforeHandOver(msg`a pre-send check`, async () => {
      await checkBinding(deps, b, plan);
      await checkSequence(deps, plan.deployer, BigInt(remaining[0]!.nonce));
      await checkWindow(
        deps,
        plan.deployer,
        remaining,
        BigInt(plan.maxFeePerGas),
        plan.window.targets,
      );
      await checkFunds(deps, inputsOf(plan), remaining);
    });
  } finally {
    // reads after a hand-over reconcile what happened: the plan's expiry must not shorten them
    deps.limitReads?.(undefined);
  }
  return startedAt;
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
  if (plan.phase !== "deploy") throw new DemoError("not-sent", msg`not a deployment plan`);
  if (!same(signer.address, plan.deployer)) {
    throw new DemoError("not-sent", msg`the signer is not the planned deployer`);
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
            msg`${plan.txs[k]!.step}: ${safeError(e)}. Do NOT resend`,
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
      error: safeError(err).text,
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
    super(cause.state, cause.safe, cause.txHash);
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
  // a stop before this step's hand-over: this step sent nothing, whatever earlier steps did
  const stopped = (e: unknown): never => {
    if (!(e instanceof DemoError) || e.state !== "not-sent") throw e;
    const why = safeError(e);
    journal.write({ step: t.step, event: "stopped", state: "not-sent", error: why.text });
    if (k === 0) throw e;
    throw new DemoError(
      "not-sent",
      msg`stopped before ${t.step}; ${k} earlier step(s) WERE sent (see the journal): ${why}`,
    );
  };
  const checkedAt = await prechecks(deps, b, plan, plan.txs.slice(k)).catch(stopped);
  const { hash, blockNumber } = await sendOnce(
    deps,
    signer,
    broadcaster,
    plan,
    t,
    journal,
    options,
    checkedAt,
  ).catch(stopped);
  const step = t.step as (typeof DEPLOY_STEPS)[number];
  const code = await deps.reader.code(t.expectedAddress!, blockNumber).catch(() => {
    throw new DemoError(
      "outcome-unknown",
      msg`${step}: ${ours(hash)} was mined but its code could not be read. Do NOT resend`,
      hash,
    );
  });
  if (!maskedRuntimeEqual(code, runtimeFor(b, step))) {
    throw new DemoError(
      "failed-on-chain",
      msg`${step}: the code on chain differs from the pinned build`,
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
  /** The snapshot's head, when the caller pins one; otherwise the latest block. */
  at?: { number: bigint },
): Promise<void> {
  parseDemoRecord(record);
  const deployed = record.creations;
  // the ten reads are independent: made once each, in parallel, then checked in order (a failed read fails its check)
  const r = pinnedReads(deps.reader).reader;
  deps = { ...deps, reader: r };
  await settleAll(
    DEPLOY_STEPS.flatMap((step) => [
      () => r.tx(deployed[step].txHash),
      () => r.receipt(deployed[step].txHash),
    ]),
  );
  const first = (await deps.reader.tx(deployed.v1.txHash)).nonce;
  const inputs = inputsOf(plan);
  if (
    !same(record.deployer, plan.deployer) ||
    !same(record.guardian, plan.guardian) ||
    !same(record.guardianKeyHash, plan.guardianKeyHash)
  ) {
    throw new DemoError("not-sent", msg`the record and the plan name different accounts`);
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
        msg`${step}: the record does not match its creation transaction`,
      );
    }
  }
  // the on-chain mark of a disposable stack: a real deployment cannot carry it (the K2 plan refuses it)
  const head = at ?? (await deps.reader.block());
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
    throw new DemoError(
      "not-sent",
      msg`the vault does not carry the demonstration marker: refusing`,
    );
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
 * A reader whose state reads at `head` are bound to its hash (EIP-1898). A state read at any other block fails: the
 * snapshot has one block. `support` fails unless the node refuses a read at an unknown hash, which shows it honours
 * the hash rather than answering from its head. There is no fallback to reads by number.
 */
export function hashBound(
  deps: DemoDeps,
  head: Block,
): { reader: EvidenceReader; support: Promise<void> } {
  if (deps.atHash === undefined) {
    throw new DemoError(
      "not-sent",
      msg`no block-hash reads (EIP-1898) are configured: the arming checks cannot be bound to one block, nothing sent`,
    );
  }
  const at = deps.atHash({ number: head.number, hash: head.hash });
  const here = (block: bigint): void => {
    if (block !== head.number) {
      throw new DemoError(
        "not-sent",
        msg`an arming read at block ${block}, not the snapshot's ${head.number}: nothing sent`,
      );
    }
  };
  const support = at.unknownHashRefused().then((refused) => {
    if (!refused) {
      throw new DemoError(
        "not-sent",
        msg`the --rpc endpoint answers a read at an unknown block hash: it does not honour block hashes (EIP-1898), so the arming checks cannot be bound to one block. Nothing sent`,
      );
    }
  });
  support.catch(() => undefined); // awaited by the caller
  return {
    support,
    reader: {
      ...deps.reader,
      call: async (from, to, data, block) => {
        here(block);
        return at.call(from, to, data);
      },
      storageAt: async (address, slot, block) => {
        here(block);
        return at.storageAt(address, slot);
      },
      code: async (address, block) => {
        here(block);
        return at.code(address);
      },
      balance: async (address, block) => {
        here(block);
        return at.balance(address);
      },
    },
  };
}

/**
 * Before arming: provenance, no value held, preflight and ARM-1…ARM-8b, every state read bound to one block's hash.
 */
export async function checkDemoStack(
  deps: DemoDeps,
  b: DemoBuild,
  record: DemoRecord,
  plan: DemoPlan,
  options: { parallel?: boolean } = {},
): Promise<{ arming: ArmingPlan; before: ArmingRecord }> {
  const deployed = record.creations;
  const head = await deps.reader.block();
  // one snapshot: every state read below is bound to this block's hash (review round 4), so it is made once and may
  // run early
  const { reader: bound, support } = hashBound(deps, head);
  const shared = options.parallel === false ? undefined : pinnedReads(bound);
  const d: DemoDeps = { ...deps, reader: shared ? shared.reader : bound };
  await Promise.all([
    support,
    shared
      ? settleAll(armingReads(record, plan, head.number).map((f) => () => f(d.reader)))
      : undefined,
  ]);
  await checkProvenance(d, b, record, plan, head);
  if (!(await valueFree(d, deployed.proxy.address, head.number))) {
    throw new DemoError(
      "not-sent",
      msg`the vault holds value: this is not a disposable demonstration stack`,
    );
  }
  const scan = preflight(await d.reader.code(deployed.v1.address, head.number));
  if (!scan.passed) throw new DemoError("not-sent", msg`the preflight scan of V1 failed`);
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
  const before = await checkBeforeTransfer(d.reader, arming, b.build, head.number);
  // the snapshot's block is still the canonical one at that height: the hash-bound answers are the canonical state
  if (!same((await deps.reader.block(head.number)).hash, head.hash)) {
    throw new DemoError(
      "not-sent",
      msg`the arming checks' block is no longer canonical: plan again`,
    );
  }
  return { arming, before };
}

const VIEW_ABI = parseAbi([
  "function guardian() view returns (address)",
  "function guardianKeyHash() view returns (bytes32)",
  "function proxy() view returns (address)",
  "function proxyAdmin() view returns (address)",
  "function expectedChainId() view returns (uint256)",
  "function status() view returns (bool, bool, bool, uint8, bool, uint256, bool, uint256)",
  "function owner() view returns (address)",
  "function UPGRADE_INTERFACE_VERSION() view returns (string)",
  "function version() view returns (string)",
  "function totalDeposits() view returns (uint256)",
  "function pqcKeyStatus(address account) view returns (bool, uint8, bytes, bool)",
]);

/**
 * The reads the provenance, value and arming checks (arming.ts) make at `block`, so that they can be made in parallel
 * beforehand. Only a speed-up: a read missing here is still made, in order, by its check.
 */
export function armingReads(record: DemoRecord, plan: DemoPlan, block: bigint) {
  const c = record.creations;
  const [lock, proxy, admin, v1] = [
    c.lock.address,
    c.proxy.address,
    record.proxyAdmin,
    c.v1.address,
  ];
  const view =
    (to: Address, functionName: string, args: unknown[] = []) =>
    (r: EvidenceReader) =>
      r.call(to, to, encodeFunctionData({ abi: VIEW_ABI, functionName, args } as never), block);
  return [
    (r: EvidenceReader) => r.chainId(),
    ...["expectedChainId", "guardian", "guardianKeyHash", "proxy", "proxyAdmin", "status"].map(
      (f) => view(lock, f),
    ),
    view(admin, "owner"),
    view(admin, "UPGRADE_INTERFACE_VERSION"),
    view(proxy, "version"),
    view(proxy, "owner"),
    view(proxy, "totalDeposits"),
    view(PQC_KEY_STATUS_ADDRESS, "pqcKeyStatus", [plan.guardian]),
    ...[lock, proxy, admin, v1].map((a) => (r: EvidenceReader) => r.code(a, block)),
    ...[ADMIN_SLOT, IMPLEMENTATION_SLOT, INITIALIZABLE_SLOT].map(
      (slot) => (r: EvidenceReader) => r.storageAt(proxy, slot, block),
    ),
    (r: EvidenceReader) => r.storageAt(v1, INITIALIZABLE_SLOT, block),
    (r: EvidenceReader) => r.balance(proxy, block),
  ];
}

/** Everything a send of this plan would check, without signing or sending: for arming, the arming checks too. */
export async function dryRunPlan(deps: DemoDeps, b: DemoBuild, plan: DemoPlan) {
  const report = await dryRun(deps, b, plan);
  if (plan.phase === "lv08") await checkProvenance(deps, b, parseDemoRecord(plan.record), plan);
  if (plan.phase !== "arm") return report;
  const { before } = await checkDemoStack(deps, b, parseDemoRecord(plan.record), plan).catch(
    (e: unknown) => {
      throw e instanceof ArmingError ? new DemoError("not-sent", safeError(e)) : e;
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
  if (plan.phase !== "arm") throw new DemoError("not-sent", msg`not an arming plan`);
  if (!same(signer.address, plan.deployer)) {
    throw new DemoError("not-sent", msg`the signer is not the planned deployer`);
  }
  const record = parseDemoRecord(plan.record);
  // the age of "the checks" starts at the FIRST arming check, not at the later per-send checks
  const armCheckedFrom = deps.clock();
  const armingCheck = async <T>(what: SafeText, run: () => Promise<T>): Promise<T> => {
    deps.limitReads?.(BigInt(plan.notAfter));
    try {
      return await beforeHandOver(what, run);
    } finally {
      deps.limitReads?.(undefined);
    }
  };
  const { arming, before } = await armingCheck(msg`an arming check`, () =>
    checkDemoStack(deps, b, record, plan).catch((e: unknown) => {
      throw e instanceof ArmingError ? new DemoError("not-sent", safeError(e)) : e;
    }),
  );
  journal.write({ event: "arm-checks-passed", block: before.block });
  await prechecks(deps, b, plan, plan.txs);
  // review DR-05: "holds no value when armed" is re-checked at the latest block before the transfer ...
  const proxy = record.creations.proxy.address;
  await armingCheck(msg`the value check`, async () => {
    if (!(await valueFree(deps, proxy, (await deps.reader.block()).number))) {
      throw new DemoError("not-sent", msg`the vault received value before arming: refusing`);
    }
  });
  const { hash, blockNumber } = await sendOnce(
    deps,
    signer,
    broadcaster,
    plan,
    plan.txs[0]!,
    journal,
    options,
    armCheckedFrom,
  );
  // ... and at the arming block itself; it cannot be undone, so a deposit there marks the stack unusable
  const emptyWhenArmed = await valueFree(deps, proxy, blockNumber).catch(() => false);
  if (!emptyWhenArmed) {
    journal.write({ event: "armed-with-value", hash });
    throw new DemoError(
      "failed-on-chain",
      msg`the ProxyAdmin was transferred (${ours(hash)}) but the vault was not shown empty at that block: do not use this stack as a disposable demonstration`,
      hash,
    );
  }
  // from here the transfer has happened: a failed check is NOT "nothing sent" and cannot be undone
  const after = await checkAfterTransfer(deps.reader, arming, b.build, before).catch(
    (e: unknown) => {
      journal.write({ event: "post-arm-check-failed", hash });
      throw new DemoError(
        "failed-on-chain",
        msg`the ProxyAdmin was transferred (${ours(hash)}) but a check after it failed: ${safeError(e)}`,
        hash,
      );
    },
  );
  journal.write({ event: "armed", hash, block: after.block });
  return { before, after, txHash: hash };
}
