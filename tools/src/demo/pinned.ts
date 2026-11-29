// Faster reading of one block-pinned snapshot: independent reads run in parallel (bounded), and a read that is asked
// for twice within the snapshot is made once. Every check still runs, in its own order, on the answers.
// Only reads that name a block or a transaction hash are shared; "latest" reads (head, block number) are not.
import type { Hex } from "viem";
import type { EvidenceReader } from "../k2/reader.js";

/** At most this many reads in flight at once. */
export const READ_CONCURRENCY = 6;

/** Runs `tasks` with at most `limit` in flight; resolves when all have settled. Failures are left to the readers. */
export async function settleAll(
  tasks: readonly (() => Promise<unknown>)[],
  limit = READ_CONCURRENCY,
): Promise<void> {
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < tasks.length) {
      const task = tasks[next++]!;
      await task().catch(() => undefined);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, tasks.length) }, worker));
}

export interface PinnedReads {
  /** The same reader; repeated reads of the same pinned value are answered once. */
  reader: EvidenceReader;
  /** Number of reads actually made by this snapshot. */
  made(): number;
}

/** A per-snapshot memo. A failed read stays failed for the snapshot (it was already retried below). */
export function pinnedReads(r: EvidenceReader): PinnedReads {
  const memo = new Map<string, Promise<unknown>>();
  let count = 0;
  const once =
    <A extends unknown[], R>(name: string, read: (...a: A) => Promise<R>) =>
    (...args: A): Promise<R> => {
      const key = `${name}:${JSON.stringify(args, (_k, v: unknown) =>
        typeof v === "bigint" ? `${v}n` : typeof v === "string" ? v.toLowerCase() : v,
      )}`;
      let p = memo.get(key) as Promise<R> | undefined;
      if (p === undefined) {
        count++;
        p = read(...args);
        p.catch(() => undefined); // awaited by whoever needs it; never an unhandled rejection
        memo.set(key, p);
      }
      return p;
    };
  const reader: EvidenceReader = {
    ...r,
    chainId: once("chainId", () => r.chainId()),
    block: (n?: bigint) =>
      n === undefined ? r.block() : once("block", (m: bigint) => r.block(m))(n),
    call: once("call", (...a: Parameters<EvidenceReader["call"]>) => r.call(...a)),
    code: once("code", (...a: Parameters<EvidenceReader["code"]>) => r.code(...a)),
    storageAt: once("storageAt", (...a: Parameters<EvidenceReader["storageAt"]>) =>
      r.storageAt(...a),
    ),
    balance: once("balance", (...a: Parameters<EvidenceReader["balance"]>) => r.balance(...a)),
    tx: once("tx", (h: Hex) => r.tx(h)),
    receipt: once("receipt", (h: Hex) => r.receipt(h)),
  };
  return { reader, made: () => count };
}
