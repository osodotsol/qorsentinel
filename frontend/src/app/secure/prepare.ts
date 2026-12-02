// Prepare an UNSIGNED upgrade-approval request for the existing protected Demo Vault (read-only).
//
// Reuses the canonical v1 builder from tools/src/approval-message.ts (the same file the approve CLI uses) and ports the
// read-only checks of tools/src/approve.ts `prepareApproval`, minus signing, key files and the SDK. Nothing here can
// sign, send or hold a key. Every failure, mismatch or unavailable read FAILS CLOSED: no request is produced.
//
// Trust: the RPC is untrusted. The page shows what it read; the guardian must verify the code hash, the counter and the
// exact instructions independently before signing (the approve CLI refuses on any difference).
import {
  decodeFunctionResult,
  encodeFunctionData,
  getAddress,
  isAddress,
  isHex,
  keccak256,
  parseAbi,
  toFunctionSelector,
  type Address,
  type Hex,
} from "viem";
import {
  QORESIGN_PREFIX,
  toHexBytes,
  upgradeDataText,
  upgradeMessage,
  type UpgradeApproval,
} from "../../../../tools/src/approval-message.js";

export const REQUEST_SCHEMA = "qorsentinel.upgrade-request/v1";
export const DIANA_EVM_CHAIN_ID = 9800n;
/** Same limits as the approve CLI (tools/src/approve.ts). */
export const MAX_TTL_SECONDS = 7n * 24n * 3600n;
export const MAX_CLOCK_SKEW_SECONDS = 120n;
export const MAX_CALLDATA_BYTES = 16_384;
export const MAX_DESCRIPTION_CHARS = 280;
export const PUBLIC_RPC = "https://evm-testnet.qore.host";
const IMPL_SLOT = "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc" as const; // EIP-1967

export const LOCK_ABI = parseAbi([
  "function guardian() view returns (address)",
  "function guardianKeyHash() view returns (bytes32)",
  "function proxy() view returns (address)",
  "function proxyAdmin() view returns (address)",
  "function expectedChainId() view returns (uint256)",
  "function nonce() view returns (uint256)",
  "function status() view returns (bool adminOwnedByLock, bool precompileLive, bool keyRegistered, uint8 algorithmId, bool keyProven, uint256 keyLength, bool keyMatchesPin, uint256 currentNonce)",
  "function approvalMessage(address implementation, bytes data, uint256 nonce_, uint256 deadline) view returns (bytes)",
]);
const OWNER_ABI = parseAbi(["function owner() view returns (address)"]);
const INIT_V2_SELECTOR = toFunctionSelector("initializeV2(uint256)");

/** Read-only chain access (an eth_call/eth_getCode/eth_getStorageAt/eth_getBlock subset). */
export interface Reader {
  chainId(): Promise<bigint>;
  call(to: Address, data: Hex): Promise<Hex>;
  code(address: Address): Promise<Hex>;
  storage(address: Address, slot: Hex): Promise<Hex>;
  latestTimestamp(): Promise<bigint>;
  latestBlock(): Promise<bigint>;
}

/** The one protected contract this tool prepares requests for (from the committed demonstration evidence). */
export interface Target {
  lock: string;
  proxy: string;
  proxyAdmin: string;
  guardian: string;
  guardianKeyHash: string;
}

export interface RequestInput {
  implementation: string;
  /** Upgrade instructions: "" or "0x" for none. */
  calldata: string;
  /** Informational only; never part of the signed text. */
  description: string;
  /** Expiry as an explicit unix timestamp in seconds (UTC), or null if not set. */
  deadline: bigint | null;
}

export type FieldName = "implementation" | "calldata" | "description" | "deadline";
export type FieldErrors = Partial<Record<FieldName, string>>;

export interface CleanInput {
  implementation: Address;
  calldata: Hex;
  description: string;
  deadline: bigint;
}

export function validateInputs(input: RequestInput, nowSec: bigint): { ok: true; value: CleanInput } | { ok: false; errors: FieldErrors } {
  const errors: FieldErrors = {};

  const impl = input.implementation.trim();
  if (impl === "") errors.implementation = "Enter the address of the new software.";
  else if (!isAddress(impl)) errors.implementation = "This is not a valid address. Use 0x followed by 40 hex characters; mixed-case addresses must have a correct checksum.";

  let calldata: Hex = "0x";
  const raw = input.calldata.trim();
  if (raw !== "" && raw !== "0x") {
    if (!isHex(raw, { strict: true }) || raw.length % 2 !== 0) {
      errors.calldata = "Instructions must be 0x followed by whole bytes of hex (an even number of characters), or left empty.";
    } else if ((raw.length - 2) / 2 > MAX_CALLDATA_BYTES) {
      errors.calldata = `Instructions are limited to ${MAX_CALLDATA_BYTES} bytes.`;
    } else {
      calldata = raw.toLowerCase() as Hex;
    }
  }

  const description = input.description.trim();
  if (description.length > MAX_DESCRIPTION_CHARS) errors.description = `Keep the description to ${MAX_DESCRIPTION_CHARS} characters or fewer.`;
  // eslint-disable-next-line no-control-regex
  else if (/[\u0000-\u001f\u007f]/.test(description)) errors.description = "The description must be a single line of plain text.";

  if (input.deadline === null) errors.deadline = "Set an explicit expiry time.";
  else if (input.deadline <= nowSec) errors.deadline = "The expiry is not in the future.";
  else if (input.deadline - nowSec > MAX_TTL_SECONDS) errors.deadline = "The expiry is more than 7 days ahead, which the approval tool refuses.";

  if (Object.keys(errors).length > 0 || input.deadline === null) return { ok: false, errors };
  return { ok: true, value: { implementation: getAddress(impl), calldata, description, deadline: input.deadline } };
}

export interface Check {
  id: string;
  label: string;
  ok: boolean;
  detail: string;
}

export interface Prepared {
  fields: UpgradeApproval;
  calldata: Hex;
  description: string;
  currentImplementation: Address | null;
  guardian: Address;
  guardianKeyHash: Hex;
  text: string;
  messageHex: Hex;
  messageBytes: number;
  checkedBlock: bigint;
  chainNow: bigint;
  warnings: string[];
  checks: Check[];
}

export type Outcome = { ok: true; prepared: Prepared } | { ok: false; checks: Check[]; error: string };

const eq = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

class Stop extends Error {}

async function lockView<T>(reader: Reader, lock: Address, functionName: "guardian" | "guardianKeyHash" | "proxy" | "proxyAdmin" | "expectedChainId" | "nonce"): Promise<T> {
  const raw = await reader.call(lock, encodeFunctionData({ abi: LOCK_ABI, functionName }));
  if (raw === "0x") throw new Stop(`lock.${functionName}() returned no data`);
  return decodeFunctionResult({ abi: LOCK_ABI, functionName, data: raw }) as T;
}

/**
 * Run every check and, only if all pass, build the canonical message and require it to equal the lock's own
 * `approvalMessage()` byte for byte. Returns the failing checks otherwise. Never throws for chain problems.
 */
export async function prepareRequest(
  reader: Reader,
  target: Target,
  input: CleanInput,
  clock: () => bigint = () => BigInt(Math.floor(Date.now() / 1000)),
): Promise<Outcome> {
  const checks: Check[] = [];
  const add = (id: string, label: string, ok: boolean, detail: string) => {
    checks.push({ id, label, ok, detail });
    if (!ok) throw new Stop(detail);
  };
  const warnings: string[] = [];
  try {
    const lock = getAddress(target.lock);
    const proxy = getAddress(target.proxy);
    const proxyAdmin = getAddress(target.proxyAdmin);

    const chainId = await reader.chainId();
    add("chain", "Network", chainId === DIANA_EVM_CHAIN_ID, chainId === DIANA_EVM_CHAIN_ID ? "Diana testnet (chain 9800)" : `The endpoint reports chain ${chainId}; only Diana testnet (9800) is supported.`);

    const lockCode = await reader.code(lock);
    add("lock-code", "Lock is deployed", lockCode !== "0x", lockCode !== "0x" ? "Contract code found at the lock address." : "No contract code at the lock address.");

    const lockChain = await lockView<bigint>(reader, lock, "expectedChainId");
    add("lock-chain", "Lock is made for this network", lockChain === DIANA_EVM_CHAIN_ID, lockChain === DIANA_EVM_CHAIN_ID ? "The lock only accepts chain 9800." : `The lock was deployed for chain ${lockChain}.`);

    const [lProxy, lAdmin, lGuardian, lKeyHash] = [
      getAddress(await lockView<Address>(reader, lock, "proxy")),
      getAddress(await lockView<Address>(reader, lock, "proxyAdmin")),
      getAddress(await lockView<Address>(reader, lock, "guardian")),
      await lockView<Hex>(reader, lock, "guardianKeyHash"),
    ];
    const bound = eq(lProxy, proxy) && eq(lAdmin, proxyAdmin) && eq(lGuardian, target.guardian) && eq(lKeyHash, target.guardianKeyHash);
    add("lock-config", "Lock is bound to the Vault Contract", bound, bound ? "Vault, upgrade admin, guardian and guardian key hash all match the recorded stack." : "The lock's vault, admin, guardian or key hash differs from the recorded demonstration stack.");

    const ownerRaw = await reader.call(proxyAdmin, encodeFunctionData({ abi: OWNER_ABI, functionName: "owner" }));
    const owner = ownerRaw === "0x" ? "" : getAddress(decodeFunctionResult({ abi: OWNER_ABI, functionName: "owner", data: ownerRaw }));
    add("admin-owner", "Only the lock can upgrade the vault", owner !== "" && eq(owner, lock), owner !== "" && eq(owner, lock) ? "The upgrade admin is owned by the lock." : "The upgrade admin is not owned by the lock.");

    const statusRaw = await reader.call(lock, encodeFunctionData({ abi: LOCK_ABI, functionName: "status" }));
    if (statusRaw === "0x") throw new Stop("lock.status() returned no data");
    const [adminOwned, precompileLive, keyRegistered, algorithmId, keyProven, keyLength, keyMatchesPin] = decodeFunctionResult({ abi: LOCK_ABI, functionName: "status", data: statusRaw });
    const healthy = adminOwned && precompileLive && keyRegistered && algorithmId === 1 && keyProven && keyLength === 2592n && keyMatchesPin;
    add("lock-status", "Lock health (verifier and guardian key)", healthy, healthy ? "Verifier responds; guardian key registered, proven, ML-DSA-87, 2,592 bytes, equal to the pin." : "The lock's own health check did not pass.");

    const nonce = await lockView<bigint>(reader, lock, "nonce");
    checks.push({ id: "nonce", label: "Approval counter", ok: true, detail: `The lock expects approval number ${nonce}. The guardian must confirm this against their own record.` });

    const implCode = await reader.code(input.implementation);
    add("impl-code", "New software is deployed", implCode !== "0x", implCode !== "0x" ? `Contract code found (${(implCode.length - 2) / 2} bytes).` : "No contract code at the new software address.");
    const clash = [lock, proxy, proxyAdmin].some((a) => eq(a, input.implementation));
    add("impl-distinct", "New software is a separate contract", !clash, clash ? "The new software cannot be the vault, its admin or the lock." : "It is not the vault, its admin or the lock.");
    const implementationCodehash = keccak256(implCode);
    checks.push({ id: "impl-hash", label: "New software code hash", ok: true, detail: `${implementationCodehash} (computed here from the deployed code).` });

    let currentImplementation: Address | null = null;
    const slot = await reader.storage(proxy, IMPL_SLOT);
    if (/^0x[0-9a-fA-F]{64}$/.test(slot)) currentImplementation = getAddress(`0x${slot.slice(-40)}`);
    else warnings.push("The vault's current software could not be read.");
    if (currentImplementation && eq(currentImplementation, input.implementation)) warnings.push("The new software is already installed. This request would reinstall the same code.");

    const chainNow = await reader.latestTimestamp();
    const now = clock();
    const skew = chainNow > now ? chainNow - now : now - chainNow;
    add("clock", "Clock agrees with the network", skew <= MAX_CLOCK_SKEW_SECONDS, skew <= MAX_CLOCK_SKEW_SECONDS ? `Within ${skew} s.` : `Network time and this computer differ by ${skew} s (limit ${MAX_CLOCK_SKEW_SECONDS}). Fix the clock and try again.`);
    const expiryOk = input.deadline > now && input.deadline > chainNow && input.deadline - now <= MAX_TTL_SECONDS;
    add("expiry", "Expiry is valid", expiryOk, expiryOk ? `${new Date(Number(input.deadline) * 1000).toISOString()} (UTC).` : "The expiry must be in the future and at most 7 days ahead.");
    if (input.deadline - now < 900n) warnings.push("The expiry is under 15 minutes away, which may not leave the guardian enough time.");

    const fields: UpgradeApproval = {
      evmChainId: chainId,
      lock,
      proxy,
      implementation: input.implementation,
      implementationCodehash,
      calldataHash: keccak256(input.calldata),
      nonce,
      deadline: input.deadline,
    };
    const message = upgradeMessage(fields);
    const localHex = toHexBytes(message);

    const raw = await reader.call(lock, encodeFunctionData({ abi: LOCK_ABI, functionName: "approvalMessage", args: [input.implementation, input.calldata, nonce, input.deadline] }));
    if (raw === "0x") throw new Stop("lock.approvalMessage() returned no data");
    const onChain = decodeFunctionResult({ abi: LOCK_ABI, functionName: "approvalMessage", data: raw });
    const same = onChain.toLowerCase() === localHex;
    add("message", "Message equals the lock's own message", same, same ? `Byte for byte identical (${message.length} bytes).` : "The lock's approvalMessage() differs from the message built here. Nothing was produced.");

    const checkedBlock = await reader.latestBlock();
    return {
      ok: true,
      prepared: {
        fields,
        calldata: input.calldata,
        description: input.description,
        currentImplementation,
        guardian: lGuardian,
        guardianKeyHash: lKeyHash,
        text: upgradeDataText(fields),
        messageHex: localHex as Hex,
        messageBytes: message.length,
        checkedBlock,
        chainNow,
        warnings,
        checks,
      },
    };
  } catch (e) {
    const error = e instanceof Stop ? e.message : "Verification was not possible: a network read failed or returned unexpected data.";
    const last = checks[checks.length - 1];
    if (!last || last.ok) checks.push({ id: "read", label: "Network reads", ok: false, detail: error });
    return { ok: false, checks, error };
  }
}

/** What the upgrade instructions do, in plain words. Informational: the signed field is the calldata hash. */
export function describeInstructions(calldata: Hex): string {
  if (calldata === "0x") return "None (the software is replaced and no setup call runs).";
  const bytes = (calldata.length - 2) / 2;
  if (calldata.slice(0, 10) === INIT_V2_SELECTOR && bytes === 36) {
    return `Run initializeV2 with a deposit cap of ${BigInt(`0x${calldata.slice(10)}`).toString()} wei.`;
  }
  return `A custom setup call of ${bytes} bytes (function ${calldata.slice(0, 10)}). Decode it yourself before approving.`;
}

/** The approve CLI command (tools/package.json `approve`). Values come from this page; the guardian must re-check them. */
export function approveCommand(p: Prepared, rpc: string = PUBLIC_RPC): string {
  return [
    "cd tools && npm run approve --",
    `  --rpc ${rpc}`,
    `  --lock ${p.fields.lock}`,
    `  --proxy ${p.fields.proxy}`,
    `  --implementation ${p.fields.implementation}`,
    `  --data ${p.calldata}`,
    `  --deadline ${p.fields.deadline.toString()}`,
    `  --expect-codehash ${p.fields.implementationCodehash}`,
    `  --expect-nonce ${p.fields.nonce.toString()}`,
    "  --key-file <path to your key file, outside the repository>",
    "  --out approval.json",
  ].join(" \\\n");
}

export interface RequestFile {
  schema: typeof REQUEST_SCHEMA;
  status: "unsigned";
  approved: false;
  notice: string;
  createdAt: string;
  network: { name: string; evmChainId: string };
  checkedAtBlock: string;
  description: string;
  descriptionNote: string;
  lock: Address;
  proxy: Address;
  currentImplementation: Address | null;
  implementation: Address;
  implementationCodehash: Hex;
  calldata: Hex;
  calldataHash: Hex;
  nonce: string;
  deadline: string;
  deadlineUtc: string;
  guardian: Address;
  guardianKeyHash: Hex;
  signedText: string;
  messageHex: Hex;
  messageBytes: number;
  messagePrefix: string;
  matchesLockApprovalMessage: true;
  guardianMustVerify: string[];
  approveCommand: string;
}

export const GUARDIAN_CHECKLIST = [
  "The implementation code hash, from your own build of the reviewed source (not from this page or the RPC).",
  "The approval counter (nonce), from your own record of executed upgrades.",
  "The exact upgrade instructions (calldata): decode them and confirm they do what you intend.",
  "The lock, the vault and the expiry.",
];

/** The exportable request. It is never an approval: status "unsigned", approved false, no signature field. */
export function buildRequestFile(p: Prepared, createdAt: Date, rpc: string = PUBLIC_RPC): RequestFile {
  return {
    schema: REQUEST_SCHEMA,
    status: "unsigned",
    approved: false,
    notice: "This is a request for approval. It is NOT an approval: nothing has been signed and the lock will not accept it.",
    createdAt: createdAt.toISOString(),
    network: { name: "qorechain-diana testnet", evmChainId: p.fields.evmChainId.toString() },
    checkedAtBlock: p.checkedBlock.toString(),
    description: p.description,
    descriptionNote: "Informational only. It is not part of the signed text and is ignored by the lock and the approval tool.",
    lock: p.fields.lock as Address,
    proxy: p.fields.proxy as Address,
    currentImplementation: p.currentImplementation,
    implementation: p.fields.implementation as Address,
    implementationCodehash: p.fields.implementationCodehash as Hex,
    calldata: p.calldata,
    calldataHash: p.fields.calldataHash as Hex,
    nonce: p.fields.nonce.toString(),
    deadline: p.fields.deadline.toString(),
    deadlineUtc: new Date(Number(p.fields.deadline) * 1000).toISOString(),
    guardian: p.guardian,
    guardianKeyHash: p.guardianKeyHash,
    signedText: p.text,
    messageHex: p.messageHex,
    messageBytes: p.messageBytes,
    messagePrefix: QORESIGN_PREFIX,
    matchesLockApprovalMessage: true,
    guardianMustVerify: GUARDIAN_CHECKLIST,
    approveCommand: approveCommand(p, rpc),
  };
}
