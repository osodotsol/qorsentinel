// Guardian public-key fingerprint (FR-29, INV-19e). The guardian computes keccak256 of the ML-DSA-87 public key from
// their own key file; the deployer never derives the pin from the chain. This module writes and checks PUBLIC data
// only: the record is built field by field so nothing from the key file can slip into it.
import {
  decodeFunctionResult,
  encodeAbiParameters,
  encodeFunctionData,
  getAddress,
  keccak256,
  parseAbi,
  parseAbiParameters,
  type Address,
  type Hex,
} from "viem";
import { type ChainReader, PQC_KEY_STATUS_ADDRESS } from "./chain.js";
import { type GuardianKey, NETWORK_ID } from "./keyfile.js";

export const FINGERPRINT_SCHEMA = "qorsentinel.guardian-fingerprint/v1";

export interface Fingerprint {
  schema: typeof FINGERPRINT_SCHEMA;
  network: typeof NETWORK_ID;
  algorithm: "ML-DSA-87";
  algorithmId: 1;
  guardianEvm: Address;
  guardianCosmos: string;
  publicKeyBytes: 2592;
  publicKeyKeccak256: Hex;
  createdUtc: string;
}

export function fingerprintOf(key: GuardianKey, createdUtc: string): Fingerprint {
  return {
    schema: FINGERPRINT_SCHEMA,
    network: NETWORK_ID,
    algorithm: "ML-DSA-87",
    algorithmId: 1,
    guardianEvm: key.evmAddress,
    guardianCosmos: key.cosmosAddress,
    publicKeyBytes: 2592,
    publicKeyKeccak256: key.publicKeyHash,
    createdUtc,
  };
}

export function parseFingerprint(text: string): Fingerprint {
  // JSON.parse errors quote their input, and a user may point --verify at the wrong file (even a key file):
  // report a fixed message only.
  let v: Partial<Fingerprint>;
  try {
    v = (JSON.parse(text) ?? {}) as Partial<Fingerprint>;
  } catch {
    throw new Error("not a valid guardian fingerprint file");
  }
  if (
    v.schema !== FINGERPRINT_SCHEMA ||
    v.network !== NETWORK_ID ||
    v.algorithmId !== 1 ||
    v.publicKeyBytes !== 2592 ||
    typeof v.guardianEvm !== "string" ||
    typeof v.publicKeyKeccak256 !== "string" ||
    !/^0x[0-9a-f]{64}$/.test(v.publicKeyKeccak256)
  ) {
    throw new Error("not a valid guardian fingerprint file");
  }
  return v as Fingerprint;
}

const KEY_STATUS_ABI = parseAbi([
  "function pqcKeyStatus(address account) view returns (bool registered, uint8 algorithmId, bytes pubkey, bool possessionProven)",
]);

export interface KeyStatus {
  registered: boolean;
  algorithmId: number;
  publicKey: Hex;
  possessionProven: boolean;
}

/** Reads the registry and accepts only the canonical ABI encoding, as the on-chain decoder does (INV-08). */
export async function readKeyStatus(reader: ChainReader, account: Address): Promise<KeyStatus> {
  const data = encodeFunctionData({
    abi: KEY_STATUS_ABI,
    functionName: "pqcKeyStatus",
    args: [getAddress(account)],
  });
  const raw = await reader.call(PQC_KEY_STATUS_ADDRESS, data);
  if (raw === "0x") throw new Error("pqcKeyStatus returned no data (precompile inactive?)");
  const [registered, algorithmId, publicKey, possessionProven] = decodeFunctionResult({
    abi: KEY_STATUS_ABI,
    functionName: "pqcKeyStatus",
    data: raw,
  });
  const canonical = encodeAbiParameters(parseAbiParameters("bool, uint8, bytes, bool"), [
    registered,
    algorithmId,
    publicKey,
    possessionProven,
  ]);
  if (canonical.toLowerCase() !== raw.toLowerCase()) {
    throw new Error("pqcKeyStatus returned a non-canonical encoding");
  }
  return { registered, algorithmId, publicKey, possessionProven };
}

/**
 * Throws unless the registry holds exactly the fingerprinted key for the fingerprinted account, registered, proven
 * and ML-DSA-87 (TC-G05, ARM-7). A deployment script must call this and abort on any throw.
 */
export async function assertRegistryMatches(reader: ChainReader, fp: Fingerprint): Promise<void> {
  const s = await readKeyStatus(reader, fp.guardianEvm);
  if (!s.registered) throw new Error("guardian has no registered PQC key");
  if (s.algorithmId !== 1)
    throw new Error(`registered algorithm is ${s.algorithmId}, not ML-DSA-87`);
  if (!s.possessionProven) throw new Error("registered key has no proof of possession");
  if ((s.publicKey.length - 2) / 2 !== fp.publicKeyBytes) {
    throw new Error("registered key has the wrong length");
  }
  const actual = keccak256(s.publicKey);
  if (actual !== fp.publicKeyKeccak256) {
    throw new Error(
      `FINGERPRINT MISMATCH: registry ${actual} != fingerprint ${fp.publicKeyKeccak256}`,
    );
  }
}
