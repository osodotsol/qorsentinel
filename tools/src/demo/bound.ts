// State reads of the arming snapshot, bound to one block by its HASH (EIP-1898), not by its number (review round 4).
//
// A read by number answers from whatever block is at that height when the read arrives. If the height switches from
// A to B and back (A→B→A) while the checks run, reads by number can see B's state although the block before and after
// is A. Bound to A's hash, every read sees A's state or fails. The snapshot is then accepted only if A is still the
// canonical block at that height after the checks (execute.ts).
//
// Every read asks `requireCanonical: true`. That is not relied on: whether diana enforces it could not be shown
// (2026-11-29 probe), so the sender checks canonicality itself. What is relied on, and checked for every snapshot, is
// that the node honours the hash at all: a read at a hash no chain has must be refused. A node that answers it ignores
// the hash (and would answer from its head), so nothing is sent. There is no fallback to reads by number.
//
// Read-only. Nothing here can sign or send.
import { keccak256, toHex, type Address, type Hex } from "viem";
import type { CallResult } from "../arming.js";
import { boundedFetch } from "../window/native.js";
import { msg, SafeError } from "./safe.js";

export interface BlockRef {
  number: bigint;
  hash: Hex;
}

/** State reads at one block, named by its hash. */
export interface HashReads {
  call(from: Address, to: Address, data: Hex): Promise<CallResult>;
  storageAt(address: Address, slot: Hex): Promise<Hex>;
  code(address: Address): Promise<Hex>;
  balance(address: Address): Promise<bigint>;
  /** True if the node refuses a read at a block hash no chain has; false if it answers it (hash ignored). */
  unknownHashRefused(): Promise<boolean>;
}

/** The node answered a hash-bound read with an error, or with something malformed. Never retried. */
export class HashReadError extends SafeError {
  override name = "HashReadError";
}

/** A block hash that no chain has: keccak256 of a fixed label. */
export const UNKNOWN_BLOCK_HASH: Hex = keccak256(
  toHex("qorsentinel: a block hash that no chain has"),
);

const HEX = /^0x[0-9a-fA-F]*$/;
const QUANTITY = /^0x[0-9a-fA-F]{1,64}$/;

/** A JSON-RPC revert: code 3 (geth) or the "execution reverted" answer (diana, 2026-11-29 probe). */
function isRevert(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const e = error as { code?: unknown; message?: unknown };
  return e.code === 3 || (typeof e.message === "string" && /^execution reverted\b/.test(e.message));
}

export function rpcHashReads(rpcUrl: string, timeoutMs = 60_000): (at: BlockRef) => HashReads {
  const url = new URL(rpcUrl);
  const local = url.hostname === "127.0.0.1" || url.hostname === "localhost";
  if (url.protocol !== "https:" && !local) throw new Error("RPC URL must be https");
  const f = boundedFetch(timeoutMs);
  let id = 0;
  const rpc = async (
    method: string,
    params: unknown[],
  ): Promise<{ result?: unknown; error?: unknown }> => {
    const res = await f(rpcUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }),
      redirect: "error",
    });
    // transport failures and gateway answers propagate as they are, so that retry.ts can classify them
    if (!res.ok) throw new Error(`${method}: HTTP ${res.status}`);
    return (await res.json()) as { result?: unknown; error?: unknown };
  };
  const refused = (method: string): never => {
    throw new HashReadError(
      msg`${method} at the snapshot's block hash was refused or malformed: nothing sent`,
    );
  };
  return (at) => {
    if (!/^0x[0-9a-fA-F]{64}$/.test(at.hash)) throw new HashReadError(msg`not a block hash`);
    const block = { blockHash: at.hash, requireCanonical: true };
    const hexAt = async (method: string, params: unknown[]): Promise<Hex> => {
      const { result, error } = await rpc(method, [...params, block]);
      if (error !== undefined || typeof result !== "string" || !HEX.test(result)) refused(method);
      return result as Hex;
    };
    return {
      storageAt: (address, slot) => hexAt("eth_getStorageAt", [address, slot]),
      code: (address) => hexAt("eth_getCode", [address]),
      balance: async (address) => {
        const { result, error } = await rpc("eth_getBalance", [address, block]);
        if (error !== undefined || typeof result !== "string" || !QUANTITY.test(result)) {
          refused("eth_getBalance");
        }
        return BigInt(result as string);
      },
      call: async (from, to, data) => {
        const { result, error } = await rpc("eth_call", [{ from, to, data }, block]);
        if (error === undefined) {
          if (typeof result !== "string" || !HEX.test(result)) refused("eth_call");
          return { reverted: false, data: result as Hex };
        }
        // only a revert is an answer; any other error (an unknown or non-canonical block) is a failed read
        if (!isRevert(error)) refused("eth_call");
        const raw = (error as { data?: unknown }).data;
        return {
          reverted: true,
          data: typeof raw === "string" && HEX.test(raw) ? (raw as Hex) : undefined,
        };
      },
      unknownHashRefused: async () => {
        const { result, error } = await rpc("eth_getBalance", [
          "0x0000000000000000000000000000000000000000",
          { blockHash: UNKNOWN_BLOCK_HASH, requireCanonical: true },
        ]);
        return error !== undefined && result === undefined;
      },
    };
  };
}
