// Read-only browser reader for diana (eth_call, eth_getCode, eth_getStorageAt, latest block). No keys, no sending.
import { createPublicClient, http, type Address, type Hex } from "viem";
import { RPC } from "../../data/chain";
import type { Reader } from "./prepare";

export function browserReader(): Reader {
  const client = createPublicClient({ transport: http(RPC, { timeout: 10_000, retryCount: 1 }) });
  return {
    chainId: async () => BigInt(await client.getChainId()),
    call: async (to: Address, data: Hex) => (await client.call({ to, data })).data ?? "0x",
    code: async (address: Address) => (await client.getCode({ address })) ?? "0x",
    storage: async (address: Address, slot: Hex) => (await client.getStorageAt({ address, slot })) ?? "0x",
    latestTimestamp: async () => (await client.getBlock()).timestamp,
    latestBlock: async () => (await client.getBlock()).number,
  };
}
