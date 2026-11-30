// Read-only live reads from diana (EVM chain 9800) with viem. No keys, no signing, no transactions.
// Every value is treated as untrusted display data: the chain enforces, this page only shows.
import { createPublicClient, formatEther, http, parseAbi, getAddress, type Address } from "viem";
import { evidence } from "./evidence";

export const RPC = "https://evm-testnet.qore.host";
export const EXPLORER = "https://explore.qore.network";
const IMPL_SLOT = "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc" as const; // EIP-1967
const PQC_KEY_STATUS = "0x0000000000000000000000000000000000000a02" as const;
/** First block to scan for UpgradeExecuted (a little before the recorded scenarios). */
const LOGS_FROM = 11_033_000n;

const lockAbi = parseAbi([
  "function status() view returns (bool adminOwnedByLock, bool precompileLive, bool keyRegistered, uint8 algorithmId, bool keyProven, uint256 keyLength, bool keyMatchesPin, uint256 currentNonce)",
  "function nonce() view returns (uint256)",
  "function guardian() view returns (address)",
  "function proxy() view returns (address)",
  "function proxyAdmin() view returns (address)",
  "function guardianKeyHash() view returns (bytes32)",
  "event UpgradeExecuted(uint256 indexed nonce, address indexed implementation, bytes32 codehash, bytes32 dataHash, address submitter)",
]);
const vaultAbi = parseAbi([
  "function version() view returns (string)",
  "function totalDeposits() view returns (uint256)",
  "function depositCap() view returns (uint256)",
]);
const ownableAbi = parseAbi(["function owner() view returns (address)"]);
const pqcAbi = parseAbi([
  "function pqcKeyStatus(address account) view returns (bool registered, uint8 algorithmId, bytes pubkey, bool possessionProven)",
]);

const client = createPublicClient({
  transport: http(RPC, { timeout: 10_000, retryCount: 1 }),
});

export interface UpgradeEvent {
  block: string;
  nonce: string;
  implementation: string;
  txHash: string;
}

export interface Snapshot {
  fetchedAt: number; // ms
  block: string;
  blockTime: number; // unix seconds
  chainId: number;
  version: string;
  implementation: string;
  isV2Recorded: boolean;
  proxyAdminOwner: string;
  lock: {
    adminOwnedByLock: boolean;
    precompileLive: boolean;
    keyRegistered: boolean;
    algorithmId: number;
    keyProven: boolean;
    keyLength: string;
    keyMatchesPin: boolean;
    nonce: string;
  };
  guardian: { registered: boolean; algorithmId: number; keyLength: number; possessionProven: boolean };
  addressesMatchEvidence: boolean;
  vault: { balanceQor: string; totalDepositsQor: string; depositCapQor: string | null };
  upgrades: UpgradeEvent[] | null; // null: history could not be read
  /** "active" only if every check passes; any anomaly is "degraded" (fail closed). */
  protection: "active" | "degraded";
  problems: string[];
}

const eq = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

export async function readSnapshot(): Promise<Snapshot> {
  const s = evidence.stack;
  const lock = s.lock as Address;
  const proxy = s.proxy as Address;
  const [
    chainId,
    head,
    status,
    nonce,
    lockGuardian,
    lockProxy,
    lockAdmin,
    keyHash,
    version,
    implRaw,
    adminOwner,
    pqc,
    balance,
    deposits,
    cap,
  ] = await Promise.all([
    client.getChainId(),
    client.getBlock(),
    client.readContract({ address: lock, abi: lockAbi, functionName: "status" }),
    client.readContract({ address: lock, abi: lockAbi, functionName: "nonce" }),
    client.readContract({ address: lock, abi: lockAbi, functionName: "guardian" }),
    client.readContract({ address: lock, abi: lockAbi, functionName: "proxy" }),
    client.readContract({ address: lock, abi: lockAbi, functionName: "proxyAdmin" }),
    client.readContract({ address: lock, abi: lockAbi, functionName: "guardianKeyHash" }),
    client.readContract({ address: proxy, abi: vaultAbi, functionName: "version" }),
    client.getStorageAt({ address: proxy, slot: IMPL_SLOT }),
    client.readContract({ address: s.proxyAdmin as Address, abi: ownableAbi, functionName: "owner" }),
    client.readContract({ address: PQC_KEY_STATUS, abi: pqcAbi, functionName: "pqcKeyStatus", args: [s.guardian as Address] }),
    client.getBalance({ address: proxy }),
    client.readContract({ address: proxy, abi: vaultAbi, functionName: "totalDeposits" }),
    client.readContract({ address: proxy, abi: vaultAbi, functionName: "depositCap" }).catch(() => null), // V1 has none
  ]);

  const implementation = implRaw ? getAddress(`0x${implRaw.slice(-40)}`) : "";
  const [adminOwnedByLock, precompileLive, keyRegistered, algorithmId, keyProven, keyLength, keyMatchesPin, curNonce] = status;
  const [gReg, gAlg, gPub, gPop] = pqc;
  const pubLen = (gPub.length - 2) / 2;

  const addressesMatchEvidence =
    eq(lockGuardian, s.guardian) && eq(lockProxy, s.proxy) && eq(lockAdmin, s.proxyAdmin) && eq(keyHash, s.guardianKeyHash);

  const problems: string[] = [];
  if (chainId !== 9800) problems.push(`Unexpected chain id ${chainId}`);
  if (!addressesMatchEvidence) problems.push("Lock configuration differs from the recorded demonstration stack");
  if (!adminOwnedByLock || !eq(adminOwner, s.lock)) problems.push("The upgrade admin is not owned by the lock");
  if (!precompileLive) problems.push("The verification precompile did not respond as expected");
  if (!(keyRegistered && keyProven && algorithmId === 1 && keyLength === 2592n && keyMatchesPin))
    problems.push("The guardian key checks did not all pass");
  if (!(gReg && gPop && gAlg === 1 && pubLen === 2592)) problems.push("The key registry does not report the expected guardian key");
  if (curNonce !== nonce) problems.push("Lock counter reads disagree");

  let upgrades: UpgradeEvent[] | null = null;
  try {
    const latest = head.number;
    const found: UpgradeEvent[] = [];
    for (let from = LOGS_FROM; from <= latest; from += 10_000n) {
      const to = from + 9_999n > latest ? latest : from + 9_999n;
      const logs = await client.getContractEvents({ address: lock, abi: lockAbi, eventName: "UpgradeExecuted", fromBlock: from, toBlock: to });
      for (const l of logs)
        found.push({
          block: l.blockNumber.toString(),
          nonce: l.args.nonce!.toString(),
          implementation: l.args.implementation!,
          txHash: l.transactionHash,
        });
    }
    upgrades = found;
  } catch {
    upgrades = null;
  }

  return {
    fetchedAt: Date.now(),
    block: head.number.toString(),
    blockTime: Number(head.timestamp),
    chainId,
    version,
    implementation,
    isV2Recorded: eq(implementation, s.implementations.v2),
    proxyAdminOwner: adminOwner,
    lock: {
      adminOwnedByLock,
      precompileLive,
      keyRegistered,
      algorithmId,
      keyProven,
      keyLength: keyLength.toString(),
      keyMatchesPin,
      nonce: nonce.toString(),
    },
    guardian: { registered: gReg, algorithmId: gAlg, keyLength: pubLen, possessionProven: gPop },
    addressesMatchEvidence,
    vault: {
      balanceQor: formatEther(balance),
      totalDepositsQor: formatEther(deposits),
      depositCapQor: cap === null ? null : formatEther(cap as bigint),
    },
    upgrades,
    protection: problems.length === 0 ? "active" : "degraded",
    problems,
  };
}
