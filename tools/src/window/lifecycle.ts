// Open and close a scoped EVM window. Planning is separate from broadcasting: `planOpen` is read-only and needs no
// key; only `broadcastOpen` / `broadcastClose` send anything, and each sends AT MOST ONE transaction.
//
// Nonce rule (Phase 0C, G0C-12): the Native sequence IS the EVM nonce, and every window message advances it. So the
// sequence is read immediately before signing, must equal the pending EVM nonce (otherwise something is in flight),
// and is checked to have advanced by exactly one afterwards. A broadcast whose outcome is unknown is NEVER resent.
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

/** The outcome of a broadcast could not be determined. Read the chain before doing anything else. */
export class UnknownOutcomeError extends WindowError {
  override name = "UnknownOutcomeError";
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
  let result;
  try {
    result = await wire.signer.signAndBroadcast(wire.transport, {
      chainId: NETWORK.cosmosChainId,
      accountNumber: info.accountNumber,
      sequence: info.sequence,
      fee: NATIVE_FEE,
      messages: [message],
    });
  } catch (e) {
    const text = e instanceof Error ? e.message.slice(0, 400) : "unknown error";
    // Refused when the node first checked it (for example a stale sequence): it was never put in a block.
    if (e instanceof BroadcastTxError) {
      throw new WindowError(
        `refused before execution (code ${e.code}); nothing was applied: ${text}`,
      );
    }
    // A delivery failure carries a transaction hash: the chain saw it and rejected it.
    if (typeof e === "object" && e !== null && "transactionHash" in e) {
      throw new WindowError(`the chain rejected the transaction: ${text}`);
    }
    throw new UnknownOutcomeError(
      `broadcast outcome unknown (${text}). Do NOT resend: read the window status and the account sequence first`,
    );
  }
  if (result.code !== 0) {
    throw new WindowError(`the chain rejected the transaction (code ${result.code})`);
  }
  return { hash: result.transactionHash, height: result.height };
}

async function settle(
  readers: Readers,
  who: Accounts,
  before: bigint,
  done: (w: EvmWindow) => boolean,
  pollMs: number,
): Promise<{ window: EvmWindow; nextNonce: bigint }> {
  const expected = before + 1n;
  for (let attempt = 0; ; attempt++) {
    const window = await readers.native.window(who.cosmos);
    const { sequence } = await readers.native.account(who.cosmos);
    const pending = await readers.evm.pendingNonce(who.evm);
    if (sequence === expected && pending === expected && done(window)) {
      return { window, nextNonce: expected };
    }
    if (sequence > expected || pending > expected) {
      throw new WindowError(
        `nonce advanced further than expected (sequence ${sequence}, pending ${pending}): another transaction was sent from this account`,
      );
    }
    if (attempt >= 20) {
      throw new WindowError(
        `read-back did not match after the transaction (sequence ${sequence}, pending ${pending}, window ${windowState(window)}). Check the window and close it if its scope is wrong`,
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
  const settled = await settle(readers, plan.sender, info.sequence, matches, wire.pollMs ?? 1500);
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
    info.sequence,
    (w) => !w.found || !w.live,
    wire.pollMs ?? 1500,
  );
  return { ...sent, ...settled };
}
