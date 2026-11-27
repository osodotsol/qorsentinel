// Read-only evidence access for the K2 gates. Every RPC endpoint is untrusted (T-31): the gate reads everything
// through `crossChecked`, which asks two independent sources and fails closed on any difference or omission.
// Nothing here can sign or send.
import {
  keccak256,
  recoverTransactionAddress,
  serializeTransaction,
  type Address,
  type Hex,
  type TransactionSerializable,
} from "viem";
import { type ArmingReader, rpcArmingReader } from "../arming.js";
import { boundedFetch } from "../window/native.js";
import { K2Error } from "./error.js";

/** diana limits `eth_getLogs` to a distance of 10,000 blocks (SOURCES E-13). */
const LOG_SPAN = 10_000n;
const MAX_LOG_CHUNKS = 20n;
/** The two heads may differ by at most this many blocks (about 13 s on diana); more could hide recent blocks. */
export const MAX_SOURCE_LAG_BLOCKS = 10n;

export interface Block {
  number: bigint;
  timestamp: bigint;
  hash: Hex;
}
export interface Tx {
  hash: Hex;
  from: Address;
  to: Address | null;
  input: Hex;
  nonce: bigint;
  blockNumber: bigint;
  blockHash: Hex;
}
export interface Log {
  address: Address;
  topics: Hex[];
  data: Hex;
  blockNumber: bigint;
  transactionHash: Hex;
}
export interface Receipt {
  transactionHash: Hex;
  status: bigint;
  contractAddress: Address | null;
  blockNumber: bigint;
  blockHash: Hex;
  logs: Log[];
}

export interface EvidenceReader extends ArmingReader {
  /** The endpoint this reader talks to; required for the independence rule. */
  readonly endpoint?: string;
  /** The latest block, or the block with that number. */
  block(number?: bigint): Promise<Block>;
  tx(hash: Hex): Promise<Tx>;
  receipt(hash: Hex): Promise<Receipt>;
  /** All logs of `address` in [from, to]. */
  logs(address: Address, from: bigint, to: bigint): Promise<Log[]>;
  balance(address: Address, block: bigint): Promise<bigint>;
}

type Json = Record<string, unknown>;

function obj(name: string, v: unknown): Json {
  if (typeof v !== "object" || v === null || Array.isArray(v)) {
    throw new K2Error("K2-X", `${name}: missing from the endpoint's answer`);
  }
  return v as Json;
}
function hexOf(name: string, v: unknown, bytes?: number): Hex {
  const re =
    bytes === undefined ? /^0x([0-9a-fA-F]{2})*$/ : new RegExp(`^0x[0-9a-fA-F]{${2 * bytes}}$`);
  if (typeof v !== "string" || !re.test(v))
    throw new K2Error("K2-X", `${name}: missing or malformed`);
  return v.toLowerCase() as Hex;
}
function quantity(name: string, v: unknown): bigint {
  if (typeof v !== "string" || !/^0x[0-9a-fA-F]{1,64}$/.test(v)) {
    throw new K2Error("K2-X", `${name}: missing or malformed quantity`);
  }
  return BigInt(v);
}
const addr = (name: string, v: unknown): Address => hexOf(name, v, 20) as Address;

function parseLog(v: unknown): Log {
  const l = obj("log", v);
  if (l["removed"] === true) throw new K2Error("K2-X", "a log is marked removed");
  if (!Array.isArray(l["topics"])) throw new K2Error("K2-X", "log topics missing");
  return {
    address: addr("log.address", l["address"]),
    topics: (l["topics"] as unknown[]).map((t) => hexOf("log.topic", t, 32)),
    data: hexOf("log.data", l["data"]),
    blockNumber: quantity("log.blockNumber", l["blockNumber"]),
    transactionHash: hexOf("log.transactionHash", l["transactionHash"], 32),
  };
}

/**
 * K2-R9: a transaction is believed only if its fields re-serialise to bytes whose keccak is its hash and whose
 * signature recovers its sender. The endpoint then cannot alter what was sent (input, nonce, value, recipient),
 * whoever it is. Types 0, 1 and 2 only; anything else fails closed.
 */
export async function authenticateTransaction(t: Json): Promise<{ hash: Hex; from: Address }> {
  const hash = hexOf("tx.hash", t["hash"], 32);
  const from = addr("tx.from", t["from"]);
  const type = quantity("tx.type", t["type"] ?? "0x0");
  const to = t["to"] === null || t["to"] === undefined ? undefined : addr("tx.to", t["to"]);
  const common = {
    nonce: Number(quantity("tx.nonce", t["nonce"])),
    gas: quantity("tx.gas", t["gas"]),
    value: quantity("tx.value", t["value"]),
    data: hexOf("tx.input", t["input"]),
    ...(to === undefined ? {} : { to }),
  };
  const accessList = (): TransactionSerializable["accessList"] => {
    if (!Array.isArray(t["accessList"])) throw new K2Error("K2-X", "tx.accessList missing");
    return (t["accessList"] as unknown[]).map((e) => {
      const x = obj("tx.accessList entry", e);
      if (!Array.isArray(x["storageKeys"])) throw new K2Error("K2-X", "tx.accessList keys missing");
      return {
        address: addr("tx.accessList.address", x["address"]),
        storageKeys: (x["storageKeys"] as unknown[]).map((k) => hexOf("tx.accessList.key", k, 32)),
      };
    });
  };
  // r and s are JSON-RPC quantities: leading zeros are stripped, so they are padded back to 32 bytes
  const word = (name: string, v: unknown): Hex =>
    `0x${quantity(name, v).toString(16).padStart(64, "0")}` as Hex;
  const r = word("tx.r", t["r"]);
  const s = word("tx.s", t["s"]);
  let tx: TransactionSerializable;
  let signature: { r: Hex; s: Hex; yParity: number } | { r: Hex; s: Hex; v: bigint };
  if (type === 0n) {
    const v = quantity("tx.v", t["v"]);
    const chainId = v >= 35n ? Number((v - 35n) / 2n) : undefined;
    tx = {
      ...common,
      type: "legacy",
      gasPrice: quantity("tx.gasPrice", t["gasPrice"]),
      ...(chainId === undefined ? {} : { chainId }),
    };
    signature = { r, s, v };
  } else if (type === 1n || type === 2n) {
    const chainId = Number(quantity("tx.chainId", t["chainId"]));
    const yParity = Number(quantity("tx.yParity", t["yParity"] ?? t["v"]));
    tx =
      type === 1n
        ? {
            ...common,
            type: "eip2930",
            chainId,
            gasPrice: quantity("tx.gasPrice", t["gasPrice"]),
            accessList: accessList(),
          }
        : {
            ...common,
            type: "eip1559",
            chainId,
            maxFeePerGas: quantity("tx.maxFeePerGas", t["maxFeePerGas"]),
            maxPriorityFeePerGas: quantity("tx.maxPriorityFeePerGas", t["maxPriorityFeePerGas"]),
            accessList: accessList(),
          };
    signature = { r, s, yParity };
  } else {
    throw new K2Error("K2-X", `transaction type ${type} is not supported`);
  }
  let raw: Hex;
  let signer: Address;
  try {
    raw = serializeTransaction(tx, signature as never);
    signer = await recoverTransactionAddress({ serializedTransaction: raw as never });
  } catch {
    throw new K2Error("K2-X", `transaction ${hash}: its fields do not form a signed transaction`);
  }
  if (keccak256(raw) !== hash) {
    throw new K2Error(
      "K2-X",
      `transaction ${hash}: its fields do not hash to it (altered by the endpoint)`,
    );
  }
  if (signer.toLowerCase() !== from) {
    throw new K2Error("K2-X", `transaction ${hash}: its signature does not recover its sender`);
  }
  return { hash, from };
}

export function rpcEvidenceReader(rpcUrl: string, timeoutMs = 60_000): EvidenceReader {
  const base = rpcArmingReader(rpcUrl, timeoutMs); // also enforces https (or localhost)
  const f = boundedFetch(timeoutMs);
  let id = 0;
  const rpc = async (method: string, params: unknown[]): Promise<unknown> => {
    const res = await f(rpcUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }),
      redirect: "error", // K2-R6
    });
    if (!res.ok) throw new K2Error("K2-X", `${method}: HTTP ${res.status}`);
    const body = (await res.json()) as { result?: unknown; error?: unknown };
    if (body.error !== undefined || body.result === undefined || body.result === null) {
      throw new K2Error("K2-X", `${method}: no result (missing evidence)`);
    }
    return body.result;
  };
  const tag = (n: bigint): string => `0x${n.toString(16)}`;
  return {
    ...base,
    endpoint: rpcUrl,
    block: async (number) => {
      const tagOrLatest = number === undefined ? "latest" : tag(number);
      const b = obj("block", await rpc("eth_getBlockByNumber", [tagOrLatest, false]));
      return {
        number: quantity("block.number", b["number"]),
        timestamp: quantity("block.timestamp", b["timestamp"]),
        hash: hexOf("block.hash", b["hash"], 32),
      };
    },
    tx: async (hash) => {
      const t = obj("transaction", await rpc("eth_getTransactionByHash", [hash]));
      await authenticateTransaction(t);
      const to = t["to"];
      return {
        hash: hexOf("tx.hash", t["hash"], 32),
        from: addr("tx.from", t["from"]),
        to: to === null ? null : addr("tx.to", to),
        input: hexOf("tx.input", t["input"]),
        nonce: quantity("tx.nonce", t["nonce"]),
        blockNumber: quantity("tx.blockNumber", t["blockNumber"]),
        blockHash: hexOf("tx.blockHash", t["blockHash"], 32),
      };
    },
    receipt: async (hash) => {
      const r = obj("receipt", await rpc("eth_getTransactionReceipt", [hash]));
      const created = r["contractAddress"];
      if (!Array.isArray(r["logs"])) throw new K2Error("K2-X", "receipt logs missing");
      return {
        transactionHash: hexOf("receipt.transactionHash", r["transactionHash"], 32),
        status: quantity("receipt.status", r["status"]),
        contractAddress:
          created === null || created === undefined ? null : addr("receipt.contract", created),
        blockNumber: quantity("receipt.blockNumber", r["blockNumber"]),
        blockHash: hexOf("receipt.blockHash", r["blockHash"], 32),
        logs: (r["logs"] as unknown[]).map(parseLog),
      };
    },
    logs: async (address, from, to) => {
      if (to < from) throw new K2Error("K2-X", "empty log range");
      if ((to - from) / LOG_SPAN >= MAX_LOG_CHUNKS) {
        throw new K2Error("K2-F", "the deployment is too old to scan its logs: redeploy");
      }
      const out: Log[] = [];
      for (let start = from; start <= to; start += LOG_SPAN) {
        const end = start + LOG_SPAN - 1n < to ? start + LOG_SPAN - 1n : to;
        const result = await rpc("eth_getLogs", [
          { address, fromBlock: tag(start), toBlock: tag(end) },
        ]);
        if (!Array.isArray(result)) throw new K2Error("K2-X", "eth_getLogs: not a list");
        out.push(...result.map(parseLog));
      }
      return out;
    },
    balance: async (address, block) =>
      quantity("balance", await rpc("eth_getBalance", [address, tag(block)])),
  };
}

const canonical = (v: unknown): string =>
  JSON.stringify(v, (_k, x: unknown) =>
    typeof x === "bigint" ? `${x}n` : typeof x === "string" ? x.toLowerCase() : x,
  );

const LOCAL = new Set(["127.0.0.1", "localhost", "[::1]"]);

/** The provider a URL belongs to: its registrable domain (the last two labels), or the literal IP. */
function providerOf(url: string): { local: boolean; key: string } {
  const host = new URL(url).hostname.toLowerCase().replace(/\.+$/, "");
  if (LOCAL.has(host)) return { local: true, key: host };
  if (/^[0-9.]+$/.test(host) || host.startsWith("[")) return { local: false, key: host };
  return { local: false, key: host.split(".").slice(-2).join(".") };
}

/**
 * K2-R1: why two endpoints are NOT acceptable as independent, or undefined. Refused: the same URL, and two remote
 * endpoints under the same registrable domain (one provider under two names). This is a necessary condition only:
 * two domains can still lead to one backend, which no client-side check can rule out (see ARCHITECTURE §5.3).
 * A local endpoint (a self-run node, or a test node) is not compared with a remote one.
 */
export function independenceProblem(a: string, b: string): string | undefined {
  if (new URL(a).href === new URL(b).href) return "the same endpoint twice";
  const [x, y] = [providerOf(a), providerOf(b)];
  if (x.local || y.local) return undefined;
  if (x.key === y.key) return `same provider domain (${x.key})`;
  return undefined;
}

/**
 * Every answer must be identical from both sources. `blockNumber` and the latest `block` give the LOWER head, so
 * that both can serve every read at that height.
 */
export function crossChecked(primary: EvidenceReader, second: EvidenceReader): EvidenceReader {
  if (primary === second) throw new K2Error("K2-X", "the second source is the first one");
  if (typeof primary.endpoint !== "string" || typeof second.endpoint !== "string") {
    throw new K2Error(
      "K2-X",
      "a source does not name its endpoint: independence cannot be checked",
    );
  }
  const problem = independenceProblem(primary.endpoint, second.endpoint);
  if (problem !== undefined) {
    throw new K2Error("K2-X", `the two sources are not independent: ${problem}`);
  }
  const heads = async (): Promise<bigint> => {
    const [a, b] = await Promise.all([primary.blockNumber(), second.blockNumber()]);
    const gap = a > b ? a - b : b - a;
    if (gap > MAX_SOURCE_LAG_BLOCKS) {
      throw new K2Error(
        "K2-F",
        `the two sources' heads are ${gap} blocks apart (limit ${MAX_SOURCE_LAG_BLOCKS})`,
      );
    }
    return a < b ? a : b;
  };
  const both = async <T>(what: string, read: (r: EvidenceReader) => Promise<T>): Promise<T> => {
    const [a, b] = await Promise.all([read(primary), read(second)]);
    if (canonical(a) !== canonical(b)) {
      throw new K2Error("K2-X", `the two sources disagree about ${what}`);
    }
    return a;
  };
  return {
    endpoint: `${primary.endpoint} + ${second.endpoint}`,
    chainId: () => both("the chain id", (r) => r.chainId()),
    blockNumber: heads,
    block: async (number) => {
      const at = number ?? (await heads());
      return both(`block ${at}`, (r) => r.block(at));
    },
    call: (from, to, data, block) =>
      both(`eth_call to ${to}`, (r) => r.call(from, to, data, block)),
    storageAt: (a, slot, block) => both(`storage of ${a}`, (r) => r.storageAt(a, slot, block)),
    code: (a, block) => both(`code of ${a}`, (r) => r.code(a, block)),
    balance: (a, block) => both(`balance of ${a}`, (r) => r.balance(a, block)),
    tx: (hash) => both(`transaction ${hash}`, (r) => r.tx(hash)),
    receipt: (hash) => both(`receipt ${hash}`, (r) => r.receipt(hash)),
    logs: (a, from, to) => both(`logs of ${a}`, (r) => r.logs(a, from, to)),
  };
}
