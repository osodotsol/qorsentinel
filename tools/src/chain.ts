// Read-only chain access for the CLI. Nothing here can sign or send a transaction.
// The RPC endpoint is untrusted (T-31): callers compare what it returns with values they already know.
import { createPublicClient, http, type Address, type Hex } from "viem";

export const DIANA_EVM_CHAIN_ID = 9800n;
export const PQC_VERIFY_ADDRESS: Address = "0x0000000000000000000000000000000000000a01";
export const PQC_KEY_STATUS_ADDRESS: Address = "0x0000000000000000000000000000000000000a02";

export interface ChainReader {
  chainId(): Promise<bigint>;
  /** eth_call at the latest block; returns "0x" for an empty return. */
  call(to: Address, data: Hex): Promise<Hex>;
  code(address: Address): Promise<Hex>;
  latestTimestamp(): Promise<bigint>;
}

export function rpcReader(rpcUrl: string): ChainReader {
  const url = new URL(rpcUrl);
  const local = url.hostname === "127.0.0.1" || url.hostname === "localhost";
  if (url.protocol !== "https:" && !local) {
    throw new Error("RPC URL must be https (plain http is accepted only for localhost)");
  }
  const client = createPublicClient({ transport: http(rpcUrl, { timeout: 60_000 }) });
  return {
    chainId: async () => BigInt(await client.getChainId()),
    call: async (to, data) => (await client.call({ to, data })).data ?? "0x",
    code: async (address) => (await client.getCode({ address })) ?? "0x",
    latestTimestamp: async () => (await client.getBlock()).timestamp,
  };
}
