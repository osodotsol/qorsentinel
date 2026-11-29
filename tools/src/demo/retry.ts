// Bounded retries for the demonstration sender's READ-ONLY requests. A read has no effect on chain, so repeating it is
// safe; signing and broadcasting are separate objects (DemoSigner, Broadcaster) that this module never sees.
// Only connection-level failures and gateway answers are retried. An answer from the node (an RPC error, missing or
// malformed data, a refusal, a redirect, a certificate problem) is never retried: every check still decides on it.
import type { DemoDeps } from "./plan.js";
import {
  chainOf,
  describeCause,
  endpointLabel,
  httpStatus,
  msg,
  ReadError,
  type SafeText,
} from "./safe.js";

export { describeCause, ReadError } from "./safe.js";

/** Waits before the second and third attempt: at most three attempts per read. */
export const RETRY_DELAYS_MS: readonly number[] = [500, 1500];
/** No new attempt starts later than this after the first one started. */
export const RETRY_BUDGET_MS = 30_000;

const TRANSIENT_CODES = new Set([
  "EAI_AGAIN",
  "ECONNREFUSED",
  "ECONNRESET",
  "EHOSTUNREACH",
  "ENETDOWN",
  "ENETUNREACH",
  "ENOTFOUND",
  "EPIPE",
  "ETIMEDOUT",
  "UND_ERR_BODY_TIMEOUT",
  "UND_ERR_CONNECT_TIMEOUT",
  "UND_ERR_HEADERS_TIMEOUT",
  "UND_ERR_SOCKET",
]);
const TRANSIENT_HTTP = new Set([429, 502, 503, 504]);

const text = (v: unknown): string => (typeof v === "string" ? v : "");

/** Whether repeating the same read could help. Anything not recognised is NOT retried. */
export function isTransient(e: unknown): boolean {
  const links = chainOf(e);
  if (links.some((l) => /redirect/i.test(text(l.message)))) return false;
  const status = httpStatus(links);
  if (status !== undefined) return TRANSIENT_HTTP.has(status);
  // DOMException carries a numeric code; only the string codes of Node and undici say what failed
  const codes = links.map((l) => text(l.code)).filter((c) => c !== "");
  if (codes.length > 0) return codes.every((c) => TRANSIENT_CODES.has(c));
  return links.some(
    (l) =>
      l.name === "TimeoutError" ||
      l.name === "AbortError" ||
      (l.name === "TypeError" && /^(fetch failed|terminated)$/.test(text(l.message))),
  );
}

export interface ReadFailure {
  event: "read-retry" | "read-failed";
  method: string;
  /** A known diana host (scheme, host, port), or only the endpoint's role (endpointLabel in safe.ts). */
  endpoint: string;
  attempt: number;
  cause: string;
  /** Why no further attempt is made (read-failed only). */
  reason?: "not-transient" | "attempts-exhausted" | "time-budget" | "plan-expiry";
}

export interface RetryOptions {
  rpc: string;
  rest: string;
  log: (entry: ReadFailure) => void;
  delaysMs?: readonly number[];
  budgetMs?: number;
  sleep?: (ms: number) => Promise<void>;
  nowMs?: () => number;
}

/** The same dependencies with every read repeated on a transient failure, within the bounds above. */
export function withReadRetries(deps: DemoDeps, options: RetryOptions): DemoDeps {
  const delays = options.delaysMs ?? RETRY_DELAYS_MS;
  const budget = options.budgetMs ?? RETRY_BUDGET_MS;
  const nowMs = options.nowMs ?? Date.now;
  const sleep = options.sleep ?? ((ms) => new Promise<void>((done) => setTimeout(done, ms)));
  const rpc = endpointLabel(options.rpc, "rpc");
  const rest = endpointLabel(options.rest, "rest");
  let notAfter: bigint | undefined;

  const report = (entry: ReadFailure): void => {
    try {
      options.log(entry);
    } catch {
      // logging must never change the outcome of a read
    }
  };

  const wrap =
    <A extends unknown[], R>(method: string, endpoint: SafeText, read: (...a: A) => Promise<R>) =>
    async (...args: A): Promise<R> => {
      const started = nowMs();
      for (let attempt = 1; ; attempt++) {
        try {
          return await read(...args);
        } catch (e) {
          const cause = describeCause(e);
          const delay = delays[attempt - 1];
          const expired = (ms: number): boolean =>
            notAfter !== undefined && deps.clock() + BigInt(Math.ceil(ms / 1000)) > notAfter;
          let reason: ReadFailure["reason"] = !isTransient(e)
            ? "not-transient"
            : delay === undefined
              ? "attempts-exhausted"
              : nowMs() - started + delay > budget
                ? "time-budget"
                : expired(delay)
                  ? "plan-expiry"
                  : undefined;
          const entry = { method, endpoint: endpoint.text, attempt, cause: cause.text };
          if (reason === undefined) {
            report({ event: "read-retry", ...entry });
            await sleep(delay!);
            // the wait can end late (a busy or suspended machine): both limits are checked again on waking
            if (expired(0)) reason = "plan-expiry";
            else if (nowMs() - started > budget) reason = "time-budget";
            else continue;
          }
          // a receipt that is not there yet is the normal answer while waiting, not a failure worth recording
          const pending = method === "eth_getTransactionReceipt" && reason === "not-transient";
          if (!pending) report({ event: "read-failed", ...entry, reason: reason! });
          if (reason === "not-transient") throw e;
          throw new ReadError(
            msg`read failed: ${method} at ${endpoint} (${cause}) after ${attempt} attempt(s), ${reason}`,
            { cause: e },
          );
        }
      }
    };

  const r = deps.reader;
  return {
    ...deps,
    limitReads: (limit) => {
      notAfter = limit;
    },
    reader: {
      ...r,
      chainId: wrap("eth_chainId", rpc, () => r.chainId()),
      blockNumber: wrap("eth_blockNumber", rpc, () => r.blockNumber()),
      block: wrap("eth_getBlockByNumber", rpc, (n?: bigint) => r.block(n)),
      call: wrap("eth_call", rpc, (...a: Parameters<typeof r.call>) => r.call(...a)),
      storageAt: wrap("eth_getStorageAt", rpc, (...a: Parameters<typeof r.storageAt>) =>
        r.storageAt(...a),
      ),
      code: wrap("eth_getCode", rpc, (...a: Parameters<typeof r.code>) => r.code(...a)),
      balance: wrap("eth_getBalance", rpc, (...a: Parameters<typeof r.balance>) => r.balance(...a)),
      tx: wrap("eth_getTransactionByHash", rpc, (...a: Parameters<typeof r.tx>) => r.tx(...a)),
      receipt: wrap("eth_getTransactionReceipt", rpc, (...a: Parameters<typeof r.receipt>) =>
        r.receipt(...a),
      ),
      logs: wrap("eth_getLogs", rpc, (...a: Parameters<typeof r.logs>) => r.logs(...a)),
    },
    evm: {
      pendingNonce: wrap("eth_getTransactionCount", rpc, (a) => deps.evm.pendingNonce(a)),
      gasPrice: wrap("eth_gasPrice", rpc, () => deps.evm.gasPrice()),
    },
    native: {
      network: wrap("GET node_info", rest, () => deps.native.network()),
      account: wrap("GET auth/accounts", rest, (a: string) => deps.native.account(a)),
      window: wrap("GET evm_window", rest, (a: string) => deps.native.window(a)),
      balanceUqor: wrap("GET bank/balances", rest, (a: string) => deps.native.balanceUqor(a)),
    },
    ...(deps.simulate
      ? { simulate: wrap("eth_call (simulation)", rpc, deps.simulate.bind(deps)) }
      : {}),
    ...(deps.atHash
      ? {
          atHash: (at: Parameters<NonNullable<DemoDeps["atHash"]>>[0]) => {
            const h = deps.atHash!(at);
            return {
              call: wrap("eth_call", rpc, (...a: Parameters<typeof h.call>) => h.call(...a)),
              storageAt: wrap("eth_getStorageAt", rpc, (...a: Parameters<typeof h.storageAt>) =>
                h.storageAt(...a),
              ),
              code: wrap("eth_getCode", rpc, (...a: Parameters<typeof h.code>) => h.code(...a)),
              balance: wrap("eth_getBalance", rpc, (...a: Parameters<typeof h.balance>) =>
                h.balance(...a),
              ),
              unknownHashRefused: wrap("eth_getBalance", rpc, () => h.unknownHashRefused()),
            };
          },
        }
      : {}),
    ...(deps.receiptCost
      ? { receiptCost: wrap("receipt cost", rpc, deps.receiptCost.bind(deps)) }
      : {}),
  };
}
