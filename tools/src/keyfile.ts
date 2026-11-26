// Loads a guardian's ML-DSA-87 key from a key file kept OUTSIDE the repository (INV-16, INV-19).
//
// Rules this module enforces:
//  - only the PQC recovery code and the public address are used; the classical private key in the file is never read
//    into any variable of ours;
//  - error messages are fixed strings. They never include file content, because JSON.parse and decoder errors can
//    quote their input, which here is secret;
//  - the secret key bytes are zeroed by destroy(). JavaScript strings (the recovery code) cannot be zeroed: this is
//    a stated limitation, so run signing on a trusted machine and keep the process short-lived.
import { readFileSync, realpathSync, statSync } from "node:fs";
import { dirname, relative, resolve, isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";
import { ML_DSA_87_PUBLIC_KEY_LENGTH, pqcKeyFromRecoveryCode, qorToEvm } from "@qorechain/sdk";
import { getAddress, keccak256, type Address, type Hex } from "viem";

export const NETWORK_ID = "qorechain-diana";

/** The repository root: key files inside it are refused. */
export const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

export class KeyFileError extends Error {
  override name = "KeyFileError";
}

export interface GuardianKey {
  readonly cosmosAddress: string;
  readonly evmAddress: Address;
  readonly publicKey: Uint8Array;
  readonly publicKeyHash: Hex;
  /** Secret. Pass only to the signer; never log, serialise or copy. */
  readonly secretKey: Uint8Array;
  /** Zeroes the secret key. */
  destroy(): void;
}

export interface LoadOptions {
  /** Directory the key file must not be inside. Defaults to the repository root. */
  forbiddenRoot?: string;
}

function isInside(root: string, file: string): boolean {
  const rel = relative(root, file);
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
}

function checkLocation(path: string, forbiddenRoot: string): string {
  let real: string;
  let root: string;
  try {
    real = realpathSync(path);
    root = realpathSync(forbiddenRoot);
  } catch {
    throw new KeyFileError("key file not found");
  }
  if (isInside(root, real)) {
    throw new KeyFileError("refusing a key file inside the repository; keep keys outside it");
  }
  const st = statSync(real);
  if (!st.isFile()) throw new KeyFileError("key file path is not a regular file");
  // POSIX permission check; Windows ACLs are not visible through mode bits.
  if (process.platform !== "win32" && (st.mode & 0o077) !== 0) {
    throw new KeyFileError("key file is readable or writable by group or others; run chmod 600");
  }
  return real;
}

/**
 * Reads a key file after the location, permission and network checks. The returned record holds secrets: callers take
 * the fields they need and must not log, serialise or copy it.
 */
export function readKeyRecord(path: string, opts: LoadOptions = {}): Record<string, unknown> {
  const real = checkLocation(path, opts.forbiddenRoot ?? REPO_ROOT);

  let record: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(readFileSync(real, "utf8"));
    if (typeof parsed !== "object" || parsed === null) throw new Error("shape");
    record = parsed as Record<string, unknown>;
  } catch {
    throw new KeyFileError("key file is not a readable JSON object");
  }

  if (record["network"] !== NETWORK_ID) {
    throw new KeyFileError(`key file network must be "${NETWORK_ID}" (testnet only)`);
  }
  return record;
}

export function loadGuardianKey(path: string, opts: LoadOptions = {}): GuardianKey {
  const record = readKeyRecord(path, opts);

  const code = record["pqcRecoveryCode"];
  const cosmos = record["cosmos"];
  if (typeof code !== "string" || typeof cosmos !== "string") {
    throw new KeyFileError("key file must contain string fields pqcRecoveryCode and cosmos");
  }

  let evmAddress: Address;
  let secretKey: Uint8Array;
  let publicKey: Uint8Array;
  try {
    evmAddress = getAddress(qorToEvm(cosmos));
    const pair = pqcKeyFromRecoveryCode(code, cosmos);
    secretKey = pair.secretKey;
    publicKey = pair.publicKey;
  } catch {
    throw new KeyFileError("could not derive the ML-DSA-87 key (bad recovery code or address)");
  }

  const declared = record["evm"];
  if (typeof declared === "string" && declared.toLowerCase() !== evmAddress.toLowerCase()) {
    secretKey.fill(0);
    throw new KeyFileError("key file evm address does not match its qor1 address");
  }
  if (publicKey.length !== ML_DSA_87_PUBLIC_KEY_LENGTH) {
    secretKey.fill(0);
    throw new KeyFileError("derived public key has the wrong length");
  }

  return {
    cosmosAddress: cosmos,
    evmAddress,
    publicKey,
    publicKeyHash: keccak256(publicKey),
    secretKey,
    destroy: () => {
      secretKey.fill(0);
    },
  };
}
