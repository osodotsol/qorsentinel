// Deployment orchestration D2…D4r (DEPLOYMENT §3), up to but NOT including the transfer of the real ProxyAdmin.
// The sender is injected: this module holds no key. The local-node test supplies anvil's unlocked account. A live
// diana sender (deployer key file, scoped window) is deliberately not part of this module and is not built.
// The only ownership transfer sent here is that of the THROWAWAY twin's ProxyAdmin to the twin lock (D4r).
import {
  concatHex,
  decodeFunctionResult,
  encodeFunctionData,
  getAddress,
  getContractAddress,
  parseAbi,
  type Address,
  type Hex,
} from "viem";
import { ADMIN_SLOT, IMPLEMENTATION_SLOT, INITIALIZABLE_SLOT } from "../arming.js";
import { checkApprovalRecord, type SignedApproval } from "../approve.js";
import { DIANA_EVM_CHAIN_ID } from "../chain.js";
import { assertContractsPinned, type PinnedBuild, type Pins } from "./artifacts.js";
import { K2Error } from "./error.js";
import {
  lockConstructorArgs,
  proxyConstructorArgs,
  proxyInitData,
  rehearsalCalldata,
} from "./gate.js";
import type { EvidenceReader } from "./reader.js";
import {
  type Creation,
  type K2Plan,
  type K2Record,
  parsePlan,
  RECORD_SCHEMA,
  type TwinV1Snapshot,
} from "./record.js";

const ABI = parseAbi([
  "function transferOwnership(address newOwner)",
  "function executeUpgrade(address implementation, bytes data, uint256 deadline, bytes mldsaSignature)",
  "function nonce() view returns (uint256)",
  "function owner() view returns (address)",
  "function version() view returns (string)",
  "function totalDeposits() view returns (uint256)",
]);

export interface Sender {
  address: Address;
  /** Sends one transaction (`to` absent: contract creation) and returns its hash. */
  send(tx: { to?: Address; data: Hex }): Promise<Hex>;
  /** Resolves once the transaction is mined. */
  wait(hash: Hex): Promise<void>;
}

async function requireDiana(reader: EvidenceReader): Promise<void> {
  if ((await reader.chainId()) !== DIANA_EVM_CHAIN_ID) {
    throw new K2Error("K2-3", "the endpoint is not on chain 9800: nothing was sent");
  }
}

export type DeployedStack = Pick<K2Record, "creations" | "proxyAdmin" | "twinProxyAdmin">;

/** Called after every mined step, so that a partial deployment is on record. */
export type Journal = (step: string, detail: Record<string, string>) => void;

async function mined(
  sender: Sender,
  reader: EvidenceReader,
  tx: { to?: Address; data: Hex },
  step: string,
  journal: Journal,
): Promise<{ hash: Hex; created: Address | null }> {
  const hash = await sender.send(tx);
  journal(step, { submitted: hash }); // before waiting: the hash survives a timeout
  await sender.wait(hash);
  const receipt = await reader.receipt(hash);
  if (receipt.status !== 1n) throw new K2Error("K2-3", `${step}: transaction ${hash} failed`);
  journal(step, { mined: hash, block: receipt.blockNumber.toString() });
  return { hash, created: receipt.contractAddress };
}

export async function deployStack(
  sender: Sender,
  reader: EvidenceReader,
  planInput: unknown,
  guardianKeyHash: Hex,
  build: PinnedBuild,
  pins: Pins,
  journal: Journal = () => {},
): Promise<DeployedStack> {
  const plan: K2Plan = parsePlan(planInput);
  // before ANY transaction: the endpoint is diana, and the bytecode is the reviewed, pinned build
  await requireDiana(reader);
  assertContractsPinned(build, pins);
  if (sender.address.toLowerCase() !== plan.deployer.toLowerCase()) {
    throw new K2Error("K2-3", "the sender is not the planned deployer");
  }
  const create = async (step: string, data: Hex): Promise<Creation> => {
    const { hash, created } = await mined(sender, reader, { data }, step, journal);
    if (created === null) throw new K2Error("K2-3", `${step}: no contract was created`);
    journal(step, { address: created });
    return { address: getAddress(created), txHash: hash };
  };
  const init = proxyInitData(plan.vaultOwner);
  const v1 = await create("v1", build.v1.creation);
  const v2 = await create("v2", build.v2.creation);
  const proxyData = concatHex([
    build.proxy.creation,
    proxyConstructorArgs(v1.address, plan.deployer, init),
  ]);
  const adminOf = (proxy: Address): Address =>
    getAddress(getContractAddress({ from: proxy, nonce: 1n }));
  const proxy = await create("proxy", proxyData);
  const proxyAdmin = adminOf(proxy.address);
  const lockData = (p: Address, admin: Address): Hex =>
    concatHex([build.lock.creation, lockConstructorArgs(plan.guardian, guardianKeyHash, p, admin)]);
  const lock = await create("lock", lockData(proxy.address, proxyAdmin));
  const twinProxy = await create("twinProxy", proxyData);
  const twinProxyAdmin = adminOf(twinProxy.address);
  const twinLock = await create("twinLock", lockData(twinProxy.address, twinProxyAdmin));
  if (twinProxyAdmin.toLowerCase() === proxyAdmin.toLowerCase()) {
    throw new K2Error("K2-3", "the twin shares the real ProxyAdmin");
  }
  // D4r: arm the throwaway twin. Never the real ProxyAdmin.
  await mined(
    sender,
    reader,
    {
      to: twinProxyAdmin,
      data: encodeFunctionData({
        abi: ABI,
        functionName: "transferOwnership",
        args: [twinLock.address],
      }),
    },
    "armTwin",
    journal,
  );
  return { creations: { v1, v2, proxy, lock, twinProxy, twinLock }, proxyAdmin, twinProxyAdmin };
}

/** K2-4: the twin's state, recorded before the rehearsal is submitted. */
export async function snapshotTwinV1(
  reader: EvidenceReader,
  stack: DeployedStack,
): Promise<TwinV1Snapshot> {
  const block = await reader.blockNumber();
  const proxy = stack.creations.twinProxy.address;
  const lock = stack.creations.twinLock.address;
  const view = async (
    to: Address,
    functionName: "nonce" | "owner" | "version" | "totalDeposits",
  ) => {
    const data = encodeFunctionData({ abi: ABI, functionName });
    const res = await reader.call(to, to, data, block);
    if (res.reverted || res.data === "0x")
      throw new K2Error("K2-4", `${functionName}(): no answer`);
    return decodeFunctionResult({ abi: ABI, functionName, data: res.data });
  };
  const slot = async (s: Hex): Promise<bigint> => BigInt(await reader.storageAt(proxy, s, block));
  const impl = await slot(IMPLEMENTATION_SLOT);
  if ((await slot(ADMIN_SLOT)) !== BigInt(stack.twinProxyAdmin)) {
    throw new K2Error("K2-4", "the twin proxy's admin slot is not its own ProxyAdmin");
  }
  const snapshot: TwinV1Snapshot = {
    block: block.toString(),
    nonce: String(await view(lock, "nonce")),
    version: String(await view(proxy, "version")),
    initializedVersion: String(await slot(INITIALIZABLE_SLOT)),
    implementation: `0x${impl.toString(16).padStart(40, "0")}`,
    owner: (await view(proxy, "owner")) as Address,
    totalDeposits: String(await view(proxy, "totalDeposits")),
    balance: String(await reader.balance(proxy, block)),
  };
  if (snapshot.nonce !== "0" || snapshot.version !== "1") {
    throw new K2Error("K2-4", "the twin is not in its initial V1 state: do not rehearse on it");
  }
  return snapshot;
}

/**
 * Submits the guardian-signed rehearsal approval to the TWIN lock, after checking that the record is genuine and is
 * exactly the planned V1->V2 upgrade of the twin. The guardian signs out of band (`npm run approve`).
 */
export async function submitRehearsal(
  sender: Sender,
  reader: EvidenceReader,
  planInput: unknown,
  stack: DeployedStack,
  approval: SignedApproval,
  publicKey: Uint8Array,
  journal: Journal = () => {},
): Promise<Hex> {
  const plan = parsePlan(planInput);
  await requireDiana(reader);
  const problem = checkApprovalRecord(approval, publicKey);
  if (problem !== undefined)
    throw new K2Error("K2-5", `the signed approval is invalid: ${problem}`);
  const calldata = rehearsalCalldata(BigInt(plan.depositCap));
  const lower = (s: string): string => s.toLowerCase();
  if (
    lower(approval.lock) !== lower(stack.creations.twinLock.address) ||
    lower(approval.proxy) !== lower(stack.creations.twinProxy.address) ||
    lower(approval.implementation) !== lower(stack.creations.v2.address) ||
    lower(approval.calldata) !== lower(calldata) ||
    approval.nonce !== "0"
  ) {
    throw new K2Error("K2-5", "the approval is not the planned V1->V2 upgrade of the twin");
  }
  const data = encodeFunctionData({
    abi: ABI,
    functionName: "executeUpgrade",
    args: [stack.creations.v2.address, calldata, BigInt(approval.deadline), approval.signature],
  });
  const { hash } = await mined(
    sender,
    reader,
    { to: stack.creations.twinLock.address, data },
    "rehearsal",
    journal,
  );
  return hash;
}

export function buildRecord(
  stack: DeployedStack,
  twinV1: TwinV1Snapshot,
  approval: SignedApproval,
  rehearsalTxHash: Hex,
): K2Record {
  return { schema: RECORD_SCHEMA, ...stack, twinV1, approval, rehearsalTxHash };
}
