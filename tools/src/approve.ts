// Core of the `approve` CLI (FR-23). Two separate steps, so that the secret key is only loaded after the guardian has
// seen and confirmed exactly what will be signed:
//   prepareApproval  - read-only chain access, builds and cross-checks the message; no key involved
//   signApproval     - checks the key is the pinned guardian key, signs, self-verifies
//
// Trust: the RPC is untrusted. The guardian states the lock, proxy, implementation, its code hash AND the nonce they
// intend (K1-F03); time comes from this machine's clock, and an RPC whose block time disagrees is refused (K1-F02).
// The message is built locally from those values and must equal the lock's own approvalMessage() byte for byte. The
// bytes signed are the locally built ones.
import { pqcSign, pqcVerify } from "@qorechain/sdk";
import {
  decodeFunctionResult,
  encodeFunctionData,
  getAddress,
  hexToBytes,
  isAddress,
  isHex,
  keccak256,
  parseAbi,
  type Address,
  type Hex,
} from "viem";
import {
  type UpgradeApproval,
  toHexBytes,
  upgradeDataText,
  upgradeMessage,
} from "./approval-message.js";
import { type ChainReader, DIANA_EVM_CHAIN_ID } from "./chain.js";
import { type GuardianKey } from "./keyfile.js";

export const APPROVAL_SCHEMA = "qorsentinel.upgrade-approval/v1";
/** Longest approval lifetime the CLI will sign. Short-lived approvals limit late use (INV-04). */
export const MAX_TTL_SECONDS = 7n * 24n * 3600n;
/** Largest accepted difference between the RPC's latest block time and this machine's clock. */
export const MAX_CLOCK_SKEW_SECONDS = 120n;

/** Unix seconds from this machine, the time source that does not depend on the RPC. */
export function systemClock(): bigint {
  return BigInt(Math.floor(Date.now() / 1000));
}

export const LOCK_ABI = parseAbi([
  "function guardian() view returns (address)",
  "function guardianKeyHash() view returns (bytes32)",
  "function proxy() view returns (address)",
  "function expectedChainId() view returns (uint256)",
  "function nonce() view returns (uint256)",
  "function approvalMessage(address implementation, bytes data, uint256 nonce_, uint256 deadline) view returns (bytes)",
]);

export class ApprovalError extends Error {
  override name = "ApprovalError";
}

export interface ApprovalRequest {
  lock: string;
  /** The proxy the guardian intends to upgrade (from the deployment record, not from the chain). */
  proxy: string;
  implementation: string;
  /** Initialiser calldata; "0x" for none. */
  calldata: string;
  /** Lifetime in seconds from this machine's clock, or an absolute unix deadline. Exactly one. */
  ttlSeconds?: bigint;
  deadline?: bigint;
  /**
   * Required: the code hash of the reviewed implementation, computed by the guardian from their own build, never read
   * from the RPC. Signing is refused unless the chain's code hashes to exactly this.
   */
  expectedCodehash: string;
  /**
   * Required: the lock nonce the guardian intends to approve, from their own record of executed upgrades (0 for the
   * first), never from the RPC used for signing. Signing is refused unless the lock reports exactly this.
   */
  expectedNonce: bigint;
}

export interface PreparedApproval {
  fields: UpgradeApproval;
  calldata: Hex;
  guardian: Address;
  guardianKeyHash: Hex;
  message: Uint8Array;
  text: string;
}

export interface SignedApproval {
  schema: typeof APPROVAL_SCHEMA;
  evmChainId: string;
  lock: Address;
  proxy: Address;
  implementation: Address;
  implementationCodehash: Hex;
  calldata: Hex;
  calldataHash: Hex;
  nonce: string;
  deadline: string;
  guardian: Address;
  guardianKeyHash: Hex;
  message: Hex;
  signature: Hex;
}

function address(name: string, value: string): Address {
  // viem rejects a mixed-case address with a wrong EIP-55 checksum.
  if (!isAddress(value))
    throw new ApprovalError(`${name}: not a valid address (check the checksum)`);
  return getAddress(value);
}

type LockView = "guardian" | "guardianKeyHash" | "proxy" | "expectedChainId" | "nonce";

async function view<T>(reader: ChainReader, lock: Address, functionName: LockView): Promise<T> {
  const data = encodeFunctionData({ abi: LOCK_ABI, functionName });
  const raw = await reader.call(lock, data);
  if (raw === "0x") throw new ApprovalError(`lock.${functionName}() returned no data`);
  return decodeFunctionResult({ abi: LOCK_ABI, functionName, data: raw }) as T;
}

export async function prepareApproval(
  reader: ChainReader,
  request: ApprovalRequest,
  clock: () => bigint = systemClock,
): Promise<PreparedApproval> {
  const lock = address("lock", request.lock);
  const proxy = address("proxy", request.proxy);
  const implementation = address("implementation", request.implementation);
  const calldata = request.calldata;
  if (!isHex(calldata, { strict: true }) || calldata.length % 2 !== 0) {
    throw new ApprovalError("calldata: expected 0x followed by whole bytes of hex");
  }

  const chainId = await reader.chainId();
  if (chainId !== DIANA_EVM_CHAIN_ID) {
    throw new ApprovalError(`RPC is on chain ${chainId}; only diana testnet (9800) is supported`);
  }
  if ((await reader.code(lock)) === "0x") throw new ApprovalError("lock: no contract code");

  if ((await view<bigint>(reader, lock, "expectedChainId")) !== DIANA_EVM_CHAIN_ID) {
    throw new ApprovalError("lock was deployed for a different chain id");
  }
  const boundProxy = getAddress(await view<Address>(reader, lock, "proxy"));
  if (boundProxy !== proxy) {
    throw new ApprovalError(`lock is bound to proxy ${boundProxy}, not the proxy you named`);
  }
  const guardian = getAddress(await view<Address>(reader, lock, "guardian"));
  const guardianKeyHash = await view<Hex>(reader, lock, "guardianKeyHash");
  const expectedNonce: unknown = request.expectedNonce;
  if (typeof expectedNonce !== "bigint" || expectedNonce < 0n) {
    throw new ApprovalError("expected nonce is required: the whole number you intend to approve");
  }
  const nonce = await view<bigint>(reader, lock, "nonce");
  if (nonce !== expectedNonce) {
    throw new ApprovalError(
      `the lock reports nonce ${nonce} but you expected ${expectedNonce}; refusing to sign`,
    );
  }

  // fail on a missing or malformed value even if a caller bypasses the type system
  const expected: unknown = request.expectedCodehash;
  if (typeof expected !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(expected)) {
    throw new ApprovalError("expected code hash is required: 0x followed by 64 hex digits");
  }

  const code = await reader.code(implementation);
  if (code === "0x") throw new ApprovalError("implementation: no contract code");
  const implementationCodehash = keccak256(code);
  if (expected.toLowerCase() !== implementationCodehash) {
    throw new ApprovalError(
      `implementation code hash ${implementationCodehash} differs from the expected one`,
    );
  }

  // Time: this machine's clock decides. The chain evaluates the deadline against block time, so the two must agree.
  const chainNow = await reader.latestTimestamp();
  const now = clock();
  const skew = chainNow > now ? chainNow - now : now - chainNow;
  if (skew > MAX_CLOCK_SKEW_SECONDS) {
    throw new ApprovalError(
      `the RPC's block time differs from this machine's clock by ${skew} seconds (limit ${MAX_CLOCK_SKEW_SECONDS}); check your clock and the RPC`,
    );
  }
  if ((request.ttlSeconds === undefined) === (request.deadline === undefined)) {
    throw new ApprovalError("give exactly one of a lifetime (ttl) or an absolute deadline");
  }
  const deadline = request.deadline ?? now + (request.ttlSeconds ?? 0n);
  if (deadline <= now || deadline <= chainNow) {
    throw new ApprovalError("deadline is not in the future");
  }
  if (deadline - now > MAX_TTL_SECONDS) {
    throw new ApprovalError(`deadline is more than ${MAX_TTL_SECONDS} seconds ahead`);
  }

  const fields: UpgradeApproval = {
    evmChainId: chainId,
    lock,
    proxy,
    implementation,
    implementationCodehash,
    calldataHash: keccak256(calldata),
    nonce,
    deadline,
  };
  const message = upgradeMessage(fields);

  // The lock's own view of the same approval must be byte-identical (INV-12).
  const data = encodeFunctionData({
    abi: LOCK_ABI,
    functionName: "approvalMessage",
    args: [implementation, calldata, nonce, deadline],
  });
  const raw = await reader.call(lock, data);
  if (raw === "0x") throw new ApprovalError("lock.approvalMessage() returned no data");
  const onChain = decodeFunctionResult({
    abi: LOCK_ABI,
    functionName: "approvalMessage",
    data: raw,
  });
  if (onChain.toLowerCase() !== toHexBytes(message)) {
    throw new ApprovalError(
      "the lock's approvalMessage() differs from the message built from your inputs; refusing to sign",
    );
  }

  return {
    fields,
    calldata,
    guardian,
    guardianKeyHash,
    message,
    text: upgradeDataText(fields),
  };
}

export function signApproval(prepared: PreparedApproval, key: GuardianKey): SignedApproval {
  if (key.evmAddress !== prepared.guardian) {
    throw new ApprovalError(
      `key belongs to ${key.evmAddress}, but the guardian is ${prepared.guardian}`,
    );
  }
  if (key.publicKeyHash !== prepared.guardianKeyHash.toLowerCase()) {
    throw new ApprovalError("key does not match the lock's pinned guardian key hash");
  }
  // Hedged (randomised) signing: FIPS 204's recommended variant; the chain accepts it (Phase 0C G0C-08).
  const signature = pqcSign(key.secretKey, prepared.message, { hedged: true });
  if (!pqcVerify(key.publicKey, prepared.message, signature)) {
    throw new ApprovalError("self-verification of the new signature failed");
  }
  const f = prepared.fields;
  return {
    schema: APPROVAL_SCHEMA,
    evmChainId: f.evmChainId.toString(),
    lock: f.lock as Address,
    proxy: f.proxy as Address,
    implementation: f.implementation as Address,
    implementationCodehash: f.implementationCodehash as Hex,
    calldata: prepared.calldata,
    calldataHash: f.calldataHash as Hex,
    nonce: f.nonce.toString(),
    deadline: f.deadline.toString(),
    guardian: prepared.guardian,
    guardianKeyHash: prepared.guardianKeyHash,
    message: toHexBytes(prepared.message) as Hex,
    signature: toHexBytes(signature) as Hex,
  };
}

const RECORD_FIELDS = [
  "schema",
  "evmChainId",
  "lock",
  "proxy",
  "implementation",
  "implementationCodehash",
  "calldata",
  "calldataHash",
  "nonce",
  "deadline",
  "guardian",
  "guardianKeyHash",
  "message",
  "signature",
] as const;
const DECIMAL = /^(0|[1-9][0-9]*)$/;
const UINT256_MAX = (1n << 256n) - 1n;
const ML_DSA_87_PUBLIC_KEY_BYTES = 2592;
const ML_DSA_87_SIGNATURE_BYTES = 4627;

/**
 * Validates a signed approval record (SG2-L02), not just its signature: every field is checked for form; the
 * message is REBUILT from the signed fields (chain id, lock, proxy, implementation, code hash, calldata hash, nonce,
 * deadline) and must equal the signed bytes; the calldata hash and the public key hash must match; only then is the
 * signature verified with the SDK. Returns the first problem, or undefined when the record is consistent and
 * correctly signed under `publicKey`.
 *
 * NOT authenticated (SG2R R-L01): `guardian` is display metadata. It is not signed and is not bound to `publicKey`
 * offline, so a record naming any other valid address passes. Offline this proves "signed by the holder of the key
 * whose hash is guardianKeyHash", never "signed by this guardian account". The account binding is on chain
 * (`pqcKeyStatus(guardian)` and the lock's pinned key hash): use the fingerprint tool and the lock's own views, and
 * never present `guardian` from a record as verified.
 */
export function checkApprovalRecord(record: unknown, publicKey: Uint8Array): string | undefined {
  if (typeof record !== "object" || record === null || Array.isArray(record))
    return "not an object";
  const r = record as Record<string, unknown>;
  const keys = Object.keys(r).sort();
  if (keys.join() !== [...RECORD_FIELDS].sort().join()) return "unexpected or missing fields";
  for (const f of RECORD_FIELDS) if (typeof r[f] !== "string") return `${f} is not a string`;
  const v = r as unknown as SignedApproval;
  if (v.schema !== APPROVAL_SCHEMA) return "unknown schema";
  for (const f of ["evmChainId", "nonce", "deadline"] as const) {
    if (!DECIMAL.test(v[f]) || BigInt(v[f]) > UINT256_MAX) return `${f} is not a canonical uint256`;
  }
  if (BigInt(v.evmChainId) !== DIANA_EVM_CHAIN_ID) return "evmChainId is not diana";
  for (const f of ["lock", "proxy", "implementation", "guardian"] as const) {
    if (!isAddress(v[f], { strict: false })) return `${f} is not an address`;
  }
  for (const f of ["implementationCodehash", "calldataHash", "guardianKeyHash"] as const) {
    if (!/^0x[0-9a-fA-F]{64}$/.test(v[f])) return `${f} is not 32 bytes of hex`;
  }
  for (const f of ["calldata", "message", "signature"] as const) {
    if (!isHex(v[f], { strict: true }) || v[f].length % 2 !== 0) return `${f} is not hex bytes`;
  }
  if (keccak256(v.calldata).toLowerCase() !== v.calldataHash.toLowerCase()) {
    return "calldataHash does not match calldata";
  }
  if (publicKey.length !== ML_DSA_87_PUBLIC_KEY_BYTES) return "public key is not 2592 bytes";
  if (keccak256(publicKey).toLowerCase() !== v.guardianKeyHash.toLowerCase()) {
    return "public key does not match guardianKeyHash";
  }
  const signature = hexToBytes(v.signature);
  if (signature.length !== ML_DSA_87_SIGNATURE_BYTES) return "signature is not 4627 bytes";
  const rebuilt = upgradeMessage({
    evmChainId: BigInt(v.evmChainId),
    lock: v.lock,
    proxy: v.proxy,
    implementation: v.implementation,
    implementationCodehash: v.implementationCodehash,
    calldataHash: v.calldataHash,
    nonce: BigInt(v.nonce),
    deadline: BigInt(v.deadline),
  });
  if (toHexBytes(rebuilt) !== v.message.toLowerCase()) {
    return "message does not match the displayed fields";
  }
  if (!pqcVerify(publicKey, rebuilt, signature)) return "signature does not verify";
  return undefined;
}

/** True only if the record is consistent and correctly signed (see `checkApprovalRecord`; `guardian` is NOT verified). */
export function verifySignedApproval(record: SignedApproval, publicKey: Uint8Array): boolean {
  return checkApprovalRecord(record, publicKey) === undefined;
}

/**
 * Verifies only a (message, signature) pair under a public key. It says NOTHING about any record fields shown next
 * to the message; never use it to validate a record.
 */
export function verifyMessageSignature(
  message: Uint8Array,
  signature: Uint8Array,
  publicKey: Uint8Array,
): boolean {
  return pqcVerify(publicKey, message, signature);
}
