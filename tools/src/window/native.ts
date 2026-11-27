// Read-only Native-lane (Cosmos REST) and EVM reads needed around a window transaction. No keys here.
import { fetchEvmWindow, type EvmWindow } from "@qorechain/sdk";
import { createPublicClient, http, type Address, type Hex } from "viem";

export const NETWORK = {
  cosmosChainId: "qorechain-diana",
  evmChainId: 9800n,
  rest: "https://api-testnet.qore.host",
  rpc: "https://rpc-testnet.qore.host",
  evmRpc: "https://evm-testnet.qore.host",
} as const;

export interface AccountInfo {
  accountNumber: bigint;
  sequence: bigint;
}

export interface NativeReader {
  /** The Cosmos chain id the REST node reports. */
  network(): Promise<string>;
  account(address: string): Promise<AccountInfo>;
  window(address: string): Promise<EvmWindow>;
  balanceUqor(address: string): Promise<bigint>;
}

export interface EvmReader {
  chainId(): Promise<bigint>;
  pendingNonce(address: Address): Promise<bigint>;
  code(address: Address): Promise<Hex>;
  gasPrice(): Promise<bigint>;
}

export function requireHttps(url: string): string {
  const u = new URL(url);
  const local = u.hostname === "127.0.0.1" || u.hostname === "localhost";
  if (u.protocol !== "https:" && !local) {
    throw new Error("endpoint must be https (plain http is accepted only for localhost)");
  }
  return url.replace(/\/+$/, "");
}

/** Every read is bounded: a stalled endpoint must fail the command, never hang it (SG-2 residual). */
export const READ_TIMEOUT_MS = 60_000;

/**
 * The read deadline for a command-line process: `QORSENTINEL_READ_TIMEOUT_MS` may only SHORTEN the default (tests
 * use it); anything else, including a longer value, gives the default.
 */
export function readTimeoutMs(env: NodeJS.ProcessEnv = process.env): number {
  const raw = env["QORSENTINEL_READ_TIMEOUT_MS"];
  if (raw === undefined || !/^[1-9][0-9]{0,9}$/.test(raw)) return READ_TIMEOUT_MS;
  return Math.min(Number(raw), READ_TIMEOUT_MS);
}

/**
 * The caller's cancellation, as plain `fetch` would honour it (an explicit `init.signal`, else the Request's own),
 * combined with the deadline. Passing only the deadline in `init` would silently replace a Request's signal (SG2R R-L02).
 */
function withDeadline(
  input: Parameters<typeof fetch>[0],
  init: RequestInit | undefined,
  timeoutMs: number,
): AbortSignal {
  const deadline = AbortSignal.timeout(timeoutMs);
  // WebIDL: an undefined member is absent; null explicitly means "no signal".
  const caller =
    init?.signal !== undefined ? init.signal : input instanceof Request ? input.signal : undefined;
  return caller ? AbortSignal.any([caller, deadline]) : deadline;
}

/**
 * `fetch` with a hard deadline, keeping any caller-supplied abort signal. Used for every SDK call that accepts an
 * injectable `fetch`, so the SDK's own requests are bounded too.
 */
export function boundedFetch(timeoutMs: number = READ_TIMEOUT_MS): typeof fetch {
  if (!Number.isInteger(timeoutMs) || timeoutMs <= 0)
    throw new Error("timeout must be a positive integer");
  return (input, init) => {
    return fetch(input, { ...init, signal: withDeadline(input, init, timeoutMs) });
  };
}

/**
 * Bounds every `fetch` in this process. For libraries that call the global `fetch` and accept no timeout, such as
 * the CometBFT client behind `StargateClient` (it sets no deadline when none is configured). Command-line use only.
 */
export function boundGlobalFetch(timeoutMs: number = READ_TIMEOUT_MS): void {
  const original = globalThis.fetch;
  const bounded = (input: Parameters<typeof fetch>[0], init?: RequestInit): Promise<Response> => {
    return original(input, { ...init, signal: withDeadline(input, init, timeoutMs) });
  };
  globalThis.fetch = bounded as typeof fetch;
}

async function getJson(url: string, timeoutMs: number): Promise<{ status: number; body: unknown }> {
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) return { status: res.status, body: undefined };
  return { status: res.status, body: await res.json() };
}

function uint(name: string, value: unknown): bigint {
  if (typeof value === "string" && /^[0-9]+$/.test(value)) return BigInt(value);
  throw new Error(`REST response has no valid ${name}`);
}

export function restReader(restUrl: string, timeoutMs: number = READ_TIMEOUT_MS): NativeReader {
  const base = requireHttps(restUrl);
  const getJson_ = (url: string) => getJson(url, timeoutMs);
  const sdkFetch = boundedFetch(timeoutMs);
  return {
    network: async () => {
      const { body } = await getJson_(`${base}/cosmos/base/tendermint/v1beta1/node_info`);
      const id = (body as { default_node_info?: { network?: unknown } } | undefined)
        ?.default_node_info?.network;
      if (typeof id !== "string") throw new Error("REST node did not report its chain id");
      return id;
    },
    account: async (address) => {
      const { status, body } = await getJson_(`${base}/cosmos/auth/v1beta1/accounts/${address}`);
      if (status === 404) throw new Error("account does not exist on chain (not funded)");
      const account = (body as { account?: Record<string, unknown> } | undefined)?.account;
      if (account === undefined) throw new Error(`account query failed (HTTP ${status})`);
      const inner = (account["base_account"] as Record<string, unknown> | undefined) ?? account;
      return {
        accountNumber: uint("account_number", inner["account_number"]),
        // proto3 JSON may omit a zero sequence
        sequence: uint("sequence", inner["sequence"] ?? "0"),
      };
    },
    window: (address) => fetchEvmWindow({ rest: base, address, fetch: sdkFetch }),
    balanceUqor: async (address) => {
      const { body } = await getJson_(
        `${base}/cosmos/bank/v1beta1/balances/${address}/by_denom?denom=uqor`,
      );
      return uint(
        "balance",
        (body as { balance?: { amount?: unknown } } | undefined)?.balance?.amount,
      );
    },
  };
}

export function evmReader(rpcUrl: string): EvmReader {
  const client = createPublicClient({
    transport: http(requireHttps(rpcUrl), { timeout: 60_000 }),
  });
  return {
    chainId: async () => BigInt(await client.getChainId()),
    pendingNonce: async (address) =>
      BigInt(await client.getTransactionCount({ address, blockTag: "pending" })),
    code: async (address) => (await client.getCode({ address })) ?? "0x",
    gasPrice: () => client.getGasPrice(),
  };
}
