// Canonical UpgradeLock v1 approval builder (docs/ARCHITECTURE.md §6, INV-12).
// Written independently from contracts/src/libraries/ApprovalMessage.sol: both must agree byte for byte
// (golden vectors FX-1, TC-E01/E03, TL-01). No hashing happens here: ML-DSA-87 signs the message bytes.

/** QoreSign v1 envelope prefix for diana (cosmos chain id `qorechain-diana`). */
export const QORESIGN_PREFIX = "qorechain-msg-v1|qorechain-diana|";
/** Product header and action line. */
export const UPGRADE_HEADER = "QorSentinel UpgradeLock v1\naction: upgrade\n";

const UINT256_MAX = (1n << 256n) - 1n;

/** All fields bound into an upgrade approval. Hex inputs may be any case; output is lowercase. */
export interface UpgradeApproval {
  evmChainId: bigint;
  lock: string;
  proxy: string;
  implementation: string;
  implementationCodehash: string;
  calldataHash: string;
  nonce: bigint;
  deadline: bigint;
}

function hexField(name: string, value: string, bytes: number): string {
  const re = new RegExp(`^0x[0-9a-fA-F]{${bytes * 2}}$`);
  if (!re.test(value)) throw new Error(`${name}: expected 0x + ${bytes * 2} hex digits`);
  return value.toLowerCase();
}

function uintField(name: string, value: bigint): string {
  if (typeof value !== "bigint" || value < 0n || value > UINT256_MAX) {
    throw new Error(`${name}: expected a uint256 bigint`);
  }
  return value.toString(10); // canonical: no sign, no leading zeros, "0" for zero
}

/** The canonical v1 `data` text. */
export function upgradeDataText(a: UpgradeApproval): string {
  const lines = [
    "QorSentinel UpgradeLock v1",
    "action: upgrade",
    `evm-chain-id: ${uintField("evmChainId", a.evmChainId)}`,
    `lock: ${hexField("lock", a.lock, 20)}`,
    `proxy: ${hexField("proxy", a.proxy, 20)}`,
    `implementation: ${hexField("implementation", a.implementation, 20)}`,
    `implementation-codehash: ${hexField("implementationCodehash", a.implementationCodehash, 32)}`,
    `calldata-keccak256: ${hexField("calldataHash", a.calldataHash, 32)}`,
    `nonce: ${uintField("nonce", a.nonce)}`,
    `deadline: ${uintField("deadline", a.deadline)}`,
  ];
  return lines.join("\n");
}

/** UTF-8 bytes of the `data` text (pure ASCII by construction). */
export function upgradeData(a: UpgradeApproval): Uint8Array {
  return new TextEncoder().encode(upgradeDataText(a));
}

/** The exact bytes the guardian signs: prefix ‖ data. */
export function upgradeMessage(a: UpgradeApproval): Uint8Array {
  return new TextEncoder().encode(QORESIGN_PREFIX + upgradeDataText(a));
}

/** Lowercase 0x-hex of bytes. */
export function toHexBytes(b: Uint8Array): string {
  let s = "0x";
  for (const x of b) s += x.toString(16).padStart(2, "0");
  return s;
}
