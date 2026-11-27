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
 * What is known about a transaction after a failure.
 *  not-sent                 nothing was handed to the endpoint
 *  refused-before-execution the node refused it at its first check; nothing was applied
 *  rejected-by-chain        it was put in a block and failed
 *  outcome-unknown          it was handed over and there is no definite answer
 *  applied-unconfirmed      the chain reported success, but reading the result back failed or did not match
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
    /** Present whenever the bytes were handed to the endpoint. */
    readonly txHash: string | undefined,
    message: string,
  ) {
    super(message);
  }
}

/** The outcome of a broadcast could not be determined. Read the chain before doing anything else. */
export class UnknownOutcomeError extends BroadcastError {
  override name = "UnknownOutcomeError";
  constructor(txHash: string, message: string) {
    super("outcome-unknown", txHash, message);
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

async function send(
  wire: Wire,
  info: { accountNumber: bigint; sequence: bigint },
  message: ReturnType<typeof closeEvmWindowMsg>,
): Promise<{ hash: string; height: number | undefined }> {
  let hash: string | undefined;
  // Observe the bytes on their way out. At most one hand-over per call, whatever the signer does.
  const transport: Transport = {
    broadcastTx: async (bytes, timeoutMs, pollIntervalMs) => {
      if (hash !== undefined) throw new Error("refusing to hand over a second transaction");
      hash = txHashOf(bytes);
      try {
        wire.onSubmit?.(hash);
      } catch {
        // reporting must never stop or duplicate the broadcast
      }
      return wire.transport.broadcastTx(bytes, timeoutMs, pollIntervalMs);
    },
  };

  let result;
  try {
    result = await wire.signer.signAndBroadcast(transport, {
      chainId: NETWORK.cosmosChainId,
      accountNumber: info.accountNumber,
      sequence: info.sequence,
      fee: NATIVE_FEE,
      messages: [message],
    });
  } catch (e) {
    const text = e instanceof Error ? e.message.slice(0, 400) : "unknown error";
    if (hash === undefined) {
      throw new BroadcastError("not-sent", undefined, `nothing was sent: ${text}`);
    }
    // Refused when the node first checked it (for example a stale sequence): it was never put in a block.
    if (e instanceof BroadcastTxError) {
      throw new BroadcastError(
        "refused-before-execution",
        hash,
        `tx ${hash} was refused before execution (code ${e.code}); nothing was applied: ${text}`,
      );
    }
    // A delivery failure carries a transaction hash: the chain saw it and rejected it.
    if (typeof e === "object" && e !== null && "transactionHash" in e) {
      throw new BroadcastError("rejected-by-chain", hash, `the chain rejected tx ${hash}: ${text}`);
    }
    throw new UnknownOutcomeError(
      hash,
      `tx ${hash} was handed to the endpoint and its outcome is unknown (${text}). Do NOT resend: look up the hash and read the window status and account sequence first`,
    );
  }
  if (hash === undefined) {
    throw new BroadcastError("not-sent", undefined, "the signer returned without sending anything");
  }
  if (result.code !== 0) {
    throw new BroadcastError(
      "rejected-by-chain",
      hash,
      `the chain rejected tx ${hash} (code ${result.code})`,
    );
  }
  if (result.transactionHash.toUpperCase() !== hash) {
    throw new BroadcastError(
      "applied-unconfirmed",
      hash,
      `the endpoint reported hash ${result.transactionHash} for tx ${hash}. Do NOT resend: check both`,
    );
  }
  return { hash, height: result.height };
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
