// FX-2: genuine ML-DSA-87 fixtures (docs/TESTING_STRATEGY.md §2).
//   npm run fixtures      (needs `forge build` first: the demo runtimes come from contracts/out)
// Test keys are generated fresh IN MEMORY, never registered on chain, never written, and zeroed after signing. The
// output holds public keys, messages, signatures and the verdict the SDK returned for each exact triple.
// The result is not reproducible (new keys each time); tools/test/fixtures.test.ts re-verifies the committed file.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { generatePqcKeypair, pqcSign, pqcVerify } from "@qorechain/sdk";
import { encodeFunctionData, hexToBytes, keccak256, parseAbi, parseEther, type Hex } from "viem";
import {
  type UpgradeApproval,
  toHexBytes,
  upgradeData,
  upgradeMessage,
} from "../src/approval-message.js";

const HERE = dirname(fileURLToPath(import.meta.url));
export const CONTRACTS = resolve(HERE, "../../contracts");
export const FIXTURE_PATH = resolve(CONTRACTS, "test/vectors/sigs/upgrade-v1.json");
export const FIXTURE_SCHEMA = "qorsentinel.fx2/v1";

/** Fixed addresses (FX-3): the Foundry test places the contracts exactly here. */
export const ADDRESSES = {
  lock: "0x1000000000000000000000000000000000000001",
  proxy: "0x1000000000000000000000000000000000000002",
  implementationV1: "0x1000000000000000000000000000000000000003",
  implementationV2: "0x1000000000000000000000000000000000000004",
  guardian: "0x100000000000000000000000000000000000000a",
  deployer: "0x100000000000000000000000000000000000000d",
} as const;
export const NOW = 1_795_000_000n;
export const DEADLINE = NOW + 3600n;

export function initV2Calldata(cap: bigint): Hex {
  return encodeFunctionData({
    abi: parseAbi(["function initializeV2(uint256 cap)"]),
    functionName: "initializeV2",
    args: [cap],
  });
}

export function runtimeOf(contract: string): Hex {
  const path = resolve(CONTRACTS, `out/${contract}.sol/${contract}.json`);
  const artifact = JSON.parse(readFileSync(path, "utf8")) as { deployedBytecode: { object: Hex } };
  return artifact.deployedBytecode.object;
}

export interface Triple {
  publicKey: Hex;
  message: Hex;
  signature: Hex;
  valid: boolean;
}

function hex(b: Uint8Array): Hex {
  return toHexBytes(b) as Hex;
}

function flip(b: Uint8Array, index: number, mask = 0x01): Uint8Array {
  const out = Uint8Array.from(b);
  out[index] = (out[index] ?? 0) ^ mask;
  return out;
}

function generate(): string {
  const runtimeV1 = runtimeOf("DemoVaultV1");
  const runtimeV2 = runtimeOf("DemoVaultV2");
  const initCalldata = initV2Calldata(parseEther("100"));

  const base: UpgradeApproval = {
    evmChainId: 9800n,
    lock: ADDRESSES.lock,
    proxy: ADDRESSES.proxy,
    implementation: ADDRESSES.implementationV2,
    implementationCodehash: keccak256(runtimeV2),
    calldataHash: keccak256(initCalldata),
    nonce: 0n,
    deadline: DEADLINE,
  };
  const rollback: UpgradeApproval = {
    ...base,
    implementation: ADDRESSES.implementationV1,
    implementationCodehash: keccak256(runtimeV1),
    calldataHash: keccak256("0x"),
    nonce: 1n,
  };
  const msgUpgrade = upgradeMessage(base);
  const msgRollback = upgradeMessage(rollback);

  const guardian = generatePqcKeypair();
  const attacker = generatePqcKeypair();
  const secrets = [guardian.secretKey, attacker.secretKey];
  let text: string;
  try {
    const sigUpgrade = pqcSign(guardian.secretKey, msgUpgrade, { hedged: true });
    const sigUpgradeDet = pqcSign(guardian.secretKey, msgUpgrade);
    const sigRollback = pqcSign(guardian.secretKey, msgRollback, { hedged: true });
    const sigAttacker = pqcSign(attacker.secretKey, msgUpgrade, { hedged: true });
    // Domain separation: genuine signatures over the un-prefixed text and over a wrong-chain envelope.
    const rawData = upgradeData(base);
    const sigRaw = pqcSign(guardian.secretKey, rawData, { hedged: true });
    const wrongChain = new TextEncoder().encode(
      "qorechain-msg-v1|qorechain-vladi|" + new TextDecoder().decode(rawData),
    );
    const sigWrongChain = pqcSign(guardian.secretKey, wrongChain, { hedged: true });

    const triples: Record<string, Triple> = {};
    const add = (
      name: string,
      publicKey: Uint8Array,
      message: Uint8Array,
      signature: Uint8Array,
      expected: boolean,
    ): void => {
      const valid = pqcVerify(publicKey, message, signature);
      if (valid !== expected)
        throw new Error(`fixture ${name}: SDK verdict ${valid}, expected ${expected}`);
      triples[name] = {
        publicKey: hex(publicKey),
        message: hex(message),
        signature: hex(signature),
        valid,
      };
    };
    const pk = guardian.publicKey;

    // positives
    add("upgrade", pk, msgUpgrade, sigUpgrade, true);
    add("upgradeDeterministic", pk, msgUpgrade, sigUpgradeDet, true);
    add("rollback", pk, msgRollback, sigRollback, true);
    add("attackerUnderAttackerKey", attacker.publicKey, msgUpgrade, sigAttacker, true);
    add("rawBytesUnderRawMessage", pk, rawData, sigRaw, true);
    // wrong key (TC-N02)
    add("attackerSignatureUnderGuardianKey", pk, msgUpgrade, sigAttacker, false);
    add("guardianSignatureUnderAttackerKey", attacker.publicKey, msgUpgrade, sigUpgrade, false);
    // tampered signature (TC-N10): commitment hash, response vector, hint encoding
    add("sigFlipFirstByte", pk, msgUpgrade, flip(sigUpgrade, 0), false);
    add("sigFlipResponse", pk, msgUpgrade, flip(sigUpgrade, 2000), false);
    add("sigFlipLastByte", pk, msgUpgrade, flip(sigUpgrade, 4626, 0x80), false);
    // tampered key
    add("keyFlipFirstByte", flip(pk, 0), msgUpgrade, sigUpgrade, false);
    add("keyFlipLastByte", flip(pk, 2591), msgUpgrade, sigUpgrade, false);
    // tampered message: the genuine signature against every other approval the lock could rebuild
    add("messageBitFlip", pk, flip(msgUpgrade, msgUpgrade.length - 1), sigUpgrade, false);
    const other = (changes: Partial<UpgradeApproval>): Uint8Array =>
      upgradeMessage({ ...base, ...changes });
    add(
      "otherImplementation",
      pk,
      other({
        implementation: ADDRESSES.implementationV1,
        implementationCodehash: keccak256(runtimeV1),
      }),
      sigUpgrade,
      false,
    );
    add(
      "otherCalldata",
      pk,
      other({ calldataHash: keccak256(initV2Calldata(parseEther("100") + 1n)) }),
      sigUpgrade,
      false,
    );
    add("otherNonce", pk, other({ nonce: 1n }), sigUpgrade, false);
    add("otherDeadline", pk, other({ deadline: DEADLINE + 1n }), sigUpgrade, false);
    add("rawSignatureUnderEnvelope", pk, msgUpgrade, sigRaw, false);
    add("wrongChainEnvelope", pk, msgUpgrade, sigWrongChain, false);

    text =
      JSON.stringify(
        {
          schema: FIXTURE_SCHEMA,
          notice: "TEST-ONLY ML-DSA-87 keys, generated in memory and discarded. Public data only.",
          signer: "@qorechain/sdk pqcSign / pqcVerify",
          addresses: ADDRESSES,
          now: NOW.toString(),
          deadline: DEADLINE.toString(),
          initV2Calldata: initCalldata,
          runtime: { v1: runtimeV1, v2: runtimeV2 },
          guardianPublicKey: hex(pk),
          attackerPublicKey: hex(attacker.publicKey),
          tripleNames: Object.keys(triples),
          triples,
        },
        null,
        1,
      ) + "\n";

    // Defence in depth: refuse to write if any secret-only part of a secret key appears in the output.
    // (Bytes 0..32 of an ML-DSA secret key are the public seed rho; 32..64 and the vectors after tr are secret.)
    for (const sk of secrets) {
      for (const [from, to] of [
        [32, 64],
        [128, 160],
        [4800, 4832],
      ] as const) {
        if (text.includes(hex(sk.slice(from, to)).slice(2))) {
          throw new Error("secret key material found in the fixture output; nothing written");
        }
      }
    }
  } finally {
    for (const sk of secrets) sk.fill(0);
  }
  return text;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const text = generate();
  mkdirSync(dirname(FIXTURE_PATH), { recursive: true });
  writeFileSync(FIXTURE_PATH, text);
  const parsed = JSON.parse(text) as { triples: Record<string, Triple> };
  const all = Object.values(parsed.triples);
  console.log(
    `wrote ${FIXTURE_PATH}: ${all.length} triples (${all.filter((t) => t.valid).length} valid, ` +
      `${all.filter((t) => !t.valid).length} invalid), ${hexToBytes(parsed.triples["upgrade"]!.message).length}-byte upgrade message`,
  );
}
