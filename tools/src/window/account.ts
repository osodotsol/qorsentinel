// Loads the account that opens and closes EVM windows (the deployer or relayer). Unlike the guardian's approval key,
// opening a window is a hybrid-signed Native-lane transaction, so this needs BOTH the classical key and the PQC
// recovery code. Same file rules as keyfile.ts: outside the repository, owner-only, diana only, fixed errors.
//
// The guardian account is refused (INV-19c: it is not the deployer, relayer or administrator of anything else).
import { unifiedAccountFromSeed, type UnifiedAccount } from "@qorechain/sdk";
import { getAddress, type Address } from "viem";
import { KeyFileError, type LoadOptions, readKeyRecord } from "../keyfile.js";

export interface RelayerAccount {
  readonly cosmosAddress: string;
  readonly evmAddress: Address;
  /** Secret. Pass only to the SDK signer; never log, serialise or copy. */
  readonly account: UnifiedAccount;
  /** Zeroes the PQC secret key. The classical key is a JavaScript string and cannot be zeroed. */
  destroy(): void;
}

export function loadRelayerAccount(path: string, opts: LoadOptions = {}): RelayerAccount {
  const record = readKeyRecord(path, opts);
  const role = record["role"];
  if (typeof role === "string" && role.toLowerCase().includes("guardian")) {
    throw new KeyFileError("refusing the guardian's key file: the guardian must not open windows");
  }
  const classical = record["privateKey"];
  const code = record["pqcRecoveryCode"];
  const cosmos = record["cosmos"];
  if (typeof classical !== "string" || typeof code !== "string" || typeof cosmos !== "string") {
    throw new KeyFileError("key file must contain privateKey, pqcRecoveryCode and cosmos");
  }

  let account: UnifiedAccount;
  try {
    if (!/^0x[0-9a-fA-F]{64}$/.test(classical)) throw new Error("shape");
    const seed = Uint8Array.from(Buffer.from(classical.slice(2), "hex"));
    try {
      account = unifiedAccountFromSeed(seed, { recoveryCode: code });
    } finally {
      seed.fill(0);
    }
  } catch {
    throw new KeyFileError("could not derive the account (bad private key or recovery code)");
  }
  if (account.cosmos !== cosmos) {
    account.pqc.secretKey.fill(0);
    throw new KeyFileError("derived address differs from the key file");
  }

  return {
    cosmosAddress: account.cosmos,
    evmAddress: getAddress(account.evm),
    account,
    destroy: () => {
      account.pqc.secretKey.fill(0);
    },
  };
}
