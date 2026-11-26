// Generates the FX-1 golden vectors for the UpgradeLock v1 approval message.
//   npm run vectors          -> writes contracts/test/vectors/approval-v1.json and approval-v1-random.json
// Deterministic: re-running must produce byte-identical files (checked by tools/test/approval-message.test.ts).
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { keccak256, toBytes, toHex } from "viem";
import {
  type UpgradeApproval,
  QORESIGN_PREFIX,
  toHexBytes,
  upgradeData,
  upgradeMessage,
} from "../src/approval-message.js";

const UINT256_MAX = (1n << 256n) - 1n;
const ZERO20 = "0x" + "00".repeat(20);
const ZERO32 = "0x" + "00".repeat(32);
const FF20 = "0x" + "ff".repeat(20);
const FF32 = "0x" + "ff".repeat(32);
const EMPTY_CALLDATA_HASH = keccak256("0x");
// initializeV2(uint256) selector ‖ uint256(42)
const INIT_V2_CALLDATA =
  keccak256(toBytes("initializeV2(uint256)")).slice(0, 10) + 42n.toString(16).padStart(64, "0");

export interface Vector {
  name: string;
  evmChainId: string;
  lock: string;
  proxy: string;
  implementation: string;
  implementationCodehash: string;
  calldataHash: string;
  nonce: string;
  deadline: string;
  dataHex: string;
  messageHex: string;
  messageKeccak256: string;
}

function vector(name: string, a: UpgradeApproval): Vector {
  const message = upgradeMessage(a);
  return {
    name,
    evmChainId: a.evmChainId.toString(),
    lock: a.lock.toLowerCase(),
    proxy: a.proxy.toLowerCase(),
    implementation: a.implementation.toLowerCase(),
    implementationCodehash: a.implementationCodehash.toLowerCase(),
    calldataHash: a.calldataHash.toLowerCase(),
    nonce: a.nonce.toString(),
    deadline: a.deadline.toString(),
    dataHex: toHexBytes(upgradeData(a)),
    messageHex: toHexBytes(message),
    messageKeccak256: keccak256(message),
  };
}

const base: UpgradeApproval = {
  evmChainId: 9800n,
  lock: "0x1111111111111111111111111111111111111111",
  proxy: "0x2222222222222222222222222222222222222222",
  implementation: "0x3333333333333333333333333333333333333333",
  implementationCodehash: keccak256(toBytes("QorSentinel golden vector: DemoVaultV2 runtime")),
  calldataHash: EMPTY_CALLDATA_HASH,
  nonce: 0n,
  deadline: 1795700000n,
};

export function fixedVectors(): Vector[] {
  return [
    vector("basic-empty-calldata", base),
    vector("init-calldata-nonce-1", {
      ...base,
      calldataHash: keccak256(INIT_V2_CALLDATA as `0x${string}`),
      nonce: 1n,
      deadline: 1795703600n,
    }),
    vector("max-values", {
      evmChainId: UINT256_MAX,
      lock: FF20,
      proxy: FF20,
      implementation: FF20,
      implementationCodehash: FF32,
      calldataHash: FF32,
      nonce: UINT256_MAX,
      deadline: UINT256_MAX,
    }),
    vector("zero-values", {
      evmChainId: 0n,
      lock: ZERO20,
      proxy: ZERO20,
      implementation: ZERO20,
      implementationCodehash: ZERO32,
      calldataHash: ZERO32,
      nonce: 0n,
      deadline: 0n,
    }),
    vector("leading-zeros-and-mixed-case-input", {
      ...base,
      lock: "0x000000000000000000000000000000000000000A",
      proxy: "0x00000000000000000000000000000000000000ff",
      implementation: "0xAbCdEf0123456789aBcDeF0123456789ABCDEF01",
      implementationCodehash: "0x0000000000000000000000000000000000000000000000000000000000000001",
      nonce: 9n,
      deadline: 10n,
    }),
    vector("other-chain-id-9801", { ...base, evmChainId: 9801n }),
    vector("decimal-width-boundaries", { ...base, nonce: 10n ** 18n, deadline: 1n << 64n }),
  ];
}

/** Deterministic pseudo-random vectors for TC-E03 (keccak-based counter, not cryptographic randomness). */
export function randomVectors(count: number): Vector[] {
  let counter = 0n;
  const next = (): bigint => BigInt(keccak256(toHex(`qorsentinel-fx1-${counter++}`)));
  const uintOfRandomWidth = (): bigint => {
    const bits = next() % 257n; // 0..256 bits: covers every decimal width
    return bits === 0n ? 0n : next() & ((1n << bits) - 1n);
  };
  const hexOf = (bytes: number): string =>
    "0x" + (next() & ((1n << BigInt(bytes * 8)) - 1n)).toString(16).padStart(bytes * 2, "0");
  const out: Vector[] = [];
  for (let i = 0; i < count; i++) {
    out.push(
      vector(`random-${i}`, {
        evmChainId: i % 4 === 0 ? 9800n : uintOfRandomWidth(),
        lock: hexOf(20),
        proxy: hexOf(20),
        implementation: hexOf(20),
        implementationCodehash: hexOf(32),
        calldataHash: hexOf(32),
        nonce: uintOfRandomWidth(),
        deadline: uintOfRandomWidth(),
      }),
    );
  }
  return out;
}

export function vectorFiles(): { fixed: string; random: string } {
  const header = {
    spec: "QorSentinel UpgradeLock v1 approval (docs/ARCHITECTURE.md section 6)",
    prefix: QORESIGN_PREFIX,
  };
  return {
    fixed: JSON.stringify({ ...header, vectors: fixedVectors() }, null, 2) + "\n",
    random: JSON.stringify({ ...header, vectors: randomVectors(200) }, null, 2) + "\n",
  };
}

export const VECTOR_DIR = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../contracts/test/vectors",
);

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const files = vectorFiles();
  mkdirSync(VECTOR_DIR, { recursive: true });
  writeFileSync(resolve(VECTOR_DIR, "approval-v1.json"), files.fixed);
  writeFileSync(resolve(VECTOR_DIR, "approval-v1-random.json"), files.random);
  console.log(`wrote ${VECTOR_DIR}/approval-v1.json and approval-v1-random.json`);
}
