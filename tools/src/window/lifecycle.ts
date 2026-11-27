// Open and close a scoped EVM window. Planning is separate from broadcasting: `planOpen` is read-only and needs no
// key; only `broadcastOpen` / `broadcastClose` send anything, and each sends AT MOST ONE transaction.
//
// Broadcast state (K1-F01): the transaction hash is computed from the signed bytes as they are handed to the endpoint,
// so every failure after that point reports the hash and what is known, however the failure happens. Nothing that fails
// after submission ever looks like "nothing was sent".
//
// Nonce rule (Phase 0C, G0C-12): the Native sequence IS the EVM nonce, and every window message advances it. So the
// sequence is read immediately before signing, must equal the pending EVM nonce (otherwise something is in flight),
// and is checked to have advanced by exactly one afterwards. A broadcast whose outcome is unknown is NEVER resent.
import { createHash } from "node:crypto";
import { BroadcastTxError } from "@cosmjs/stargate";
import {
  closeEvmWindowMsg,
  openEvmWindowMsg,
  type EvmWindow,
  type EthNativeSigner,
} from "@qorechain/sdk";
import { type Address } from "viem";
import { type EvmReader, NETWORK, type NativeReader } from "./native.js";
import { type CheckedScope } from "./policy.js";
import { sameTargets, windowState } from "./state.js";

/** Native-lane fee used in Phase 0C; the observed gas use was 170k to 297k. */
export const NATIVE_FEE = { amount: [{ denom: "uqor", amount: "100000" }], gas: "800000" };
const FEE_UQOR = 100_000n;

export class WindowError extends Error {
  override name = "WindowError";
}

/**
 * What is known about a transaction after a failure. Every state except `not-sent` rests on what the endpoint said,
 * and the endpoint is untrusted (T-31): it is believed only when it answers about exactly our hash (SG2-M01).
 *  not-sent                 nothing was handed to the endpoint
 *  refused-before-execution the endpoint SAYS it refused the transaction at its first check (CheckTx)
 *  rejected-by-chain        the endpoint reported a failed execution for exactly our hash
 *  outcome-unknown          it was handed over and there is no trustworthy answer (none, or about another hash)
 *  applied-unconfirmed      the chain reported success for our hash, but reading the result back failed or did not match
 */
export type BroadcastState =
  | "not-sent"
  | "refused-before-execution"
  | "rejected-by-chain"
  | "outcome-unknown"
  | "applied-unconfirmed";

export class BroadcastError extends WindowError {
  override name = "BroadcastError";
  constructor(
    readonly state: BroadcastState,
    /** Present whenever the bytes were handed to the endpoint: SHA-256 of exactly those bytes, computed locally. */
    readonly txHash: string | undefined,
    message: string,
    /** The hash the endpoint answered with, when it differs from `txHash` (never trusted). */
    readonly responseHash?: string,
  ) {
    super(message);
  }
}

/** The outcome of a broadcast could not be determined. Read the chain before doing anything else. */
export class UnknownOutcomeError extends BroadcastError {
  override name = "UnknownOutcomeError";
  constructor(txHash: string, message: string, responseHash?: string) {
    super("outcome-unknown", txHash, message, responseHash);
  }
}

/** A CometBFT transaction hash: SHA-256 of the raw bytes, upper-case hex (verified against diana, SOURCES E-28). */
export function txHashOf(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex").toUpperCase();
}

export interface Accounts {
  cosmos: string;
  evm: Address;
}

export interface Readers {
  native: NativeReader;
  evm: EvmReader;
}

export interface OpenPlan {
  sender: Accounts;
  scope: CheckedScope;
  accountNumber: bigint;
  sequence: bigint;
  previous: EvmWindow;
  balanceUqor: bigint;
  warnings: string[];
}

export async function assertTestnet(readers: Readers): Promise<void> {
  const network = await readers.native.network();
  if (network !== NETWORK.cosmosChainId) {
    throw new WindowError(`REST node is on "${network}"; only ${NETWORK.cosmosChainId} is allowed`);
  }
  const evmChain = await readers.evm.chainId();
  if (evmChain !== NETWORK.evmChainId) {
    throw new WindowError(`EVM RPC is on chain ${evmChain}; only ${NETWORK.evmChainId} is allowed`);
  }
}

async function readNonce(
  readers: Readers,
  who: Accounts,
): Promise<{ accountNumber: bigint; sequence: bigint }> {
  const info = await readers.native.account(who.cosmos);
  const pending = await readers.evm.pendingNonce(who.evm);
  if (pending !== info.sequence) {
    throw new WindowError(
      `pending EVM nonce ${pending} differs from the account sequence ${info.sequence}: a transaction is in flight; wait and retry`,
    );
  }
  return info;
}

export async function planOpen(
  readers: Readers,
  sender: Accounts,
  scope: CheckedScope,
  options: { replace: boolean },
): Promise<OpenPlan> {
  await assertTestnet(readers);
  for (const target of scope.targets) {
    // a listed recipient without code is almost always a typo; value sent there would be lost
    if ((await readers.evm.code(target)) === "0x") {
      throw new WindowError(`target ${target} has no contract code`);
    }
  }
  const previous = await readers.native.window(sender.cosmos);
  if (windowState(previous) === "live" && !options.replace) {
    throw new WindowError(
      "a live window is already open; opening replaces it at once (pass --replace if intended)",
    );
  }
  const { accountNumber, sequence } = await readNonce(readers, sender);
  const balanceUqor = await readers.native.balanceUqor(sender.cosmos);
  if (balanceUqor < FEE_UQOR) {
    throw new WindowError(`balance ${balanceUqor} uqor cannot pay the ${FEE_UQOR} uqor fee`);
  }
  const warnings: string[] = [];
  if (balanceUqor < FEE_UQOR + scope.maxValueUqor) {
    warnings.push("balance is below the fee plus the window budget");
  }
  if (scope.unscoped) {
    warnings.push(
      "UNSCOPED window: any recipient and contract creation. Close it right after deploying",
    );
  }
  return { sender, scope, accountNumber, sequence, previous, balanceUqor, warnings };
}

export function openMessage(plan: OpenPlan): ReturnType<typeof openEvmWindowMsg> {
  return openEvmWindowMsg({
    sender: plan.sender.cosmos,
    blocks: plan.scope.blocks,
    maxTxs: plan.scope.maxTxs,
    maxValue: plan.scope.maxValueUqor,
    nativeOnly: false,
    allowedTargets: plan.scope.targets,
  });
}

export type Signer = Pick<EthNativeSigner, "address" | "signAndBroadcast">;
export type Transport = Parameters<EthNativeSigner["signAndBroadcast"]>[0];
type DeliverResponse = Awaited<ReturnType<Transport["broadcastTx"]>>;

export interface Wire {
  signer: Signer;
  transport: Transport;
  /** The chain id the endpoint behind `transport` reports. Checked before anything is signed. */
  endpointNetwork: () => Promise<string>;
  /** Called with the transaction hash just before the bytes are handed to the endpoint. */
  onSubmit?: (txHash: string) => void;
  /** Delay between polls while the chain's reads catch up. */
  pollMs?: number;
}

/**
 * The endpoint that receives a transaction must be diana too, not only the one we read from. Fails closed: an
 * unreadable or unexpected answer means nothing is signed or sent.
 */
export async function assertEndpoint(endpointNetwork: () => Promise<string>): Promise<void> {
  let network: unknown;
  try {
    network = await endpointNetwork();
  } catch {
    throw new WindowError(
      "cannot read the chain id of the broadcast endpoint; nothing was signed or sent",
    );
  }
  if (network !== NETWORK.cosmosChainId) {
    throw new WindowError(
      `broadcast endpoint is not ${NETWORK.cosmosChainId}; nothing was signed or sent`,
    );
  }
}

export interface TxResult {
  hash: string;
  height: number | undefined;
  /** The EVM nonce to use for the next transaction. */
  nextNonce: bigint;
  window: EvmWindow;
}

/** A printable form of an endpoint-supplied hash: never echo arbitrary text into reports. */
function describeHash(value: unknown): string {
  if (typeof value !== "string") return "none";
  return /^[0-9A-Za-z]{1,128}$/.test(value) ? value : "malformed";
}

const HASH = /^[0-9A-F]{64}$/;

async function send(
  wire: Wire,
  info: { accountNumber: bigint; sequence: bigint },
  message: ReturnType<typeof closeEvmWindowMsg>,
): Promise<{ hash: string; height: number | undefined }> {
  let hash: string | undefined;
  let secondHandOver = false;
  // What the endpoint itself answered, captured here so that classification never depends on how the signer or the
  // SDK re-packages it (the SDK copies the endpoint's hash into its errors, whatever that hash is).
  let reply: { answered: DeliverResponse } | { threw: unknown } | undefined;
  // Observe the bytes on their way out. At most one hand-over per call, whatever the signer does.
  const transport: Transport = {
    broadcastTx: async (bytes, timeoutMs, pollIntervalMs) => {
      if (hash !== undefined) {
        secondHandOver = true;
        throw new Error("refusing to hand over a second transaction");
      }
      hash = txHashOf(bytes);
      try {
        wire.onSubmit?.(hash);
      } catch {
        // reporting must never stop or duplicate the broadcast
      }
      try {
        const answered = await wire.transport.broadcastTx(bytes, timeoutMs, pollIntervalMs);
        reply = { answered };
        return answered;
      } catch (e) {
        reply = { threw: e };
        throw e;
      }
    },
  };

  let result: DeliverResponse | undefined;
  let signerError: unknown;
  let signerFailed = false;
  try {
    result = await wire.signer.signAndBroadcast(transport, {
      chainId: NETWORK.cosmosChainId,
      accountNumber: info.accountNumber,
      sequence: info.sequence,
      fee: NATIVE_FEE,
      messages: [message],
    });
  } catch (e) {
    signerFailed = true;
    signerError = e;
  }
  const text = (e: unknown): string =>
    e instanceof Error ? e.message.slice(0, 400) : "unknown error";

  if (hash === undefined) {
    throw new BroadcastError(
      "not-sent",
      undefined,
      signerFailed
        ? `nothing was sent: ${text(signerError)}`
        : "the signer returned without sending anything",
    );
  }
  const unknown = (why: string, responseHash?: string): UnknownOutcomeError =>
    new UnknownOutcomeError(
      hash!,
      `tx ${hash} was handed to the endpoint and its outcome is unknown (${why}). Do NOT resend: look up this hash and read the window status and account sequence from an independent source first`,
      responseHash,
    );

  if (secondHandOver)
    throw unknown("the signer tried to hand over a second transaction, which was refused");
  if (reply === undefined) throw unknown("the endpoint never answered");
  if ("threw" in reply) {
    const e = reply.threw;
    // The endpoint SAYS it refused the transaction at its first check. That is a claim, not proof (T-31).
    if (e instanceof BroadcastTxError) {
      throw new BroadcastError(
        "refused-before-execution",
        hash,
        `the endpoint reported that it refused tx ${hash} at its first check (code ${e.code}): ${text(e)}. This is the endpoint's claim: before planning again, confirm from an independent source that the account sequence is still ${info.sequence} and no window changed`,
      );
    }
    throw unknown(text(e));
  }

  const answered = reply.answered as unknown;
  // The endpoint is untrusted (T-31): after the hand-over, an answer we cannot read is "unknown", never a crash
  // (which the command line would report as exit 1, "nothing applied") (SG2R R-M01).
  if (typeof answered !== "object" || answered === null)
    throw unknown("the endpoint gave no readable answer");
  const { transactionHash: reported, code, height } = answered as Partial<Record<string, unknown>>;
  // Only an answer about exactly our bytes says anything about them (SG2-M01).
  if (
    typeof reported !== "string" ||
    !HASH.test(reported.toUpperCase()) ||
    reported.toUpperCase() !== hash
  ) {
    throw unknown(
      `the endpoint answered with hash ${describeHash(reported)}, not ${hash}`,
      describeHash(reported),
    );
  }
  // A DeliverTx answer (pinned Stargate type) has a non-negative integer code and the positive height of the block
  // that included the transaction. Anything else says nothing reliable about our bytes.
  if (typeof code !== "number" || !Number.isSafeInteger(code) || code < 0)
    throw unknown("the endpoint answered without a valid result code");
  if (typeof height !== "number" || !Number.isSafeInteger(height) || height <= 0)
    throw unknown("the endpoint answered without a valid block height");
  if (code !== 0) {
    // Still the endpoint's report about exactly our hash, not independent proof (DEPLOYMENT §3a, exit 1).
    throw new BroadcastError(
      "rejected-by-chain",
      hash,
      `the chain rejected tx ${hash} at height ${height} (code ${code}${signerFailed ? `: ${text(signerError)}` : ""})`,
    );
  }
  // The endpoint reported success for our hash; anything else the signer does is unexpected.
  if (signerFailed)
    throw unknown(`the signer failed after a successful answer: ${text(signerError)}`);
  if (result !== reply.answered)
    throw unknown("the signer returned a result the endpoint did not give");
  return { hash, height };
}

/**
 * Confirms a successful broadcast by reading the chain. Reads are retried (they are harmless to repeat); every failure
 * carries the hash and says that the transaction was applied.
 */
async function settle(
  readers: Readers,
  who: Accounts,
  sent: { hash: string },
  before: bigint,
  done: (w: EvmWindow) => boolean,
  pollMs: number,
): Promise<{ window: EvmWindow; nextNonce: bigint }> {
  const expected = before + 1n;
  const unconfirmed = (why: string): BroadcastError =>
    new BroadcastError(
      "applied-unconfirmed",
      sent.hash,
      `tx ${sent.hash} was SENT and the chain reported success, but ${why}. Do NOT resend: check the window status and the account sequence, and close the window if its scope is wrong`,
    );
  for (let attempt = 0; ; attempt++) {
    let seen: { window: EvmWindow; sequence: bigint; pending: bigint } | undefined;
    let readError = "";
    try {
      const window = await readers.native.window(who.cosmos);
      const { sequence } = await readers.native.account(who.cosmos);
      const pending = await readers.evm.pendingNonce(who.evm);
      seen = { window, sequence, pending };
    } catch (e) {
      readError = e instanceof Error ? e.message.slice(0, 200) : "read failed";
    }
    if (seen !== undefined) {
      const { window, sequence, pending } = seen;
      if (sequence === expected && pending === expected && done(window)) {
        return { window, nextNonce: expected };
      }
      if (sequence > expected || pending > expected) {
        throw unconfirmed(
          `the nonce advanced further than expected (sequence ${sequence}, pending ${pending}): another transaction was sent from this account`,
        );
      }
    }
    if (attempt >= 20) {
      throw unconfirmed(
        seen === undefined
          ? `reading it back failed (${readError})`
          : `the read-back did not match (sequence ${seen.sequence}, pending ${seen.pending}, window ${windowState(seen.window)})`,
      );
    }
    await new Promise((ok) => setTimeout(ok, pollMs));
  }
}

export async function broadcastOpen(
  readers: Readers,
  wire: Wire,
  plan: OpenPlan,
): Promise<TxResult> {
  if (wire.signer.address !== plan.sender.cosmos) {
    throw new WindowError("the signing key is not the planned sender");
  }
  // re-read immediately before signing: time has passed since the plan was shown
  await assertEndpoint(wire.endpointNetwork);
  await assertTestnet(readers);
  const info = await readNonce(readers, plan.sender);
  if (info.sequence !== plan.sequence) {
    throw new WindowError("the account sequence changed since the plan was made; plan again");
  }
  const sent = await send(wire, info, openMessage(plan));
  const matches = (w: EvmWindow): boolean =>
    w.found &&
    w.live &&
    !w.nativeOnly &&
    w.maxTxs === plan.scope.maxTxs &&
    w.maxValue === plan.scope.maxValueUqor &&
    w.expiryHeight - w.openedHeight === plan.scope.blocks &&
    sameTargets(w.allowedTargets, plan.scope.targets);
  const pollMs = wire.pollMs ?? 1500;
  const settled = await settle(readers, plan.sender, sent, info.sequence, matches, pollMs);
  return { ...sent, ...settled };
}

/** Returns `undefined` (and sends nothing) when there is no window to close. */
export async function broadcastClose(
  readers: Readers,
  wire: Wire,
  sender: Accounts,
): Promise<TxResult | undefined> {
  if (wire.signer.address !== sender.cosmos) {
    throw new WindowError("the signing key is not the named account");
  }
  await assertEndpoint(wire.endpointNetwork);
  await assertTestnet(readers);
  if (!(await readers.native.window(sender.cosmos)).found) return undefined;
  const info = await readNonce(readers, sender);
  const sent = await send(wire, info, closeEvmWindowMsg(sender.cosmos));
  const settled = await settle(
    readers,
    sender,
    sent,
    info.sequence,
    (w) => !w.found || !w.live,
    wire.pollMs ?? 1500,
  );
  return { ...sent, ...settled };
}
