// H3: TL-01 (CLI builder), TL-04 (qoresign cross-check), FX-1 freshness, canonical-form and injectivity checks.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";
import { RESERVED_PQ_DOMAINS, messagePqSignBytes } from "@qorechain/qoresign";
import { keccak256 } from "viem";
import {
  type UpgradeApproval,
  QORESIGN_PREFIX,
  UPGRADE_HEADER,
  toHexBytes,
  upgradeData,
  upgradeDataText,
  upgradeMessage,
} from "../src/approval-message.js";
import { type Vector, VECTOR_DIR, vectorFiles } from "../scripts/gen-approval-vectors.js";

const fixedFile = JSON.parse(readFileSync(resolve(VECTOR_DIR, "approval-v1.json"), "utf8")) as {
  vectors: Vector[];
};
const randomFile = JSON.parse(
  readFileSync(resolve(VECTOR_DIR, "approval-v1-random.json"), "utf8"),
) as { vectors: Vector[] };
const all: Vector[] = [...fixedFile.vectors, ...randomFile.vectors];

function approvalOf(v: Vector): UpgradeApproval {
  return {
    evmChainId: BigInt(v.evmChainId),
    lock: v.lock,
    proxy: v.proxy,
    implementation: v.implementation,
    implementationCodehash: v.implementationCodehash,
    calldataHash: v.calldataHash,
    nonce: BigInt(v.nonce),
    deadline: BigInt(v.deadline),
  };
}

const LABELS = [
  "evm-chain-id",
  "lock",
  "proxy",
  "implementation",
  "implementation-codehash",
  "calldata-keccak256",
  "nonce",
  "deadline",
] as const;

/** Independent parser: proves the text determines every field (injectivity), and enforces the canonical form. */
function parseData(text: string): UpgradeApproval {
  const lines = text.split("\n");
  assert.equal(lines.length, 10, "exactly 10 lines");
  assert.equal(lines[0], "QorSentinel UpgradeLock v1");
  assert.equal(lines[1], "action: upgrade");
  const values: string[] = [];
  LABELS.forEach((label, i) => {
    const line = lines[i + 2] ?? "";
    const prefix = `${label}: `;
    assert.ok(line.startsWith(prefix), `line ${i + 2} label ${label}`);
    values.push(line.slice(prefix.length));
  });
  const [chain, lock, proxy, impl, codehash, dataHash, nonce, deadline] = values as [
    string,
    string,
    string,
    string,
    string,
    string,
    string,
    string,
  ];
  for (const d of [chain, nonce, deadline])
    assert.match(d, /^(0|[1-9][0-9]*)$/, "canonical decimal");
  for (const a of [lock, proxy, impl]) assert.match(a, /^0x[0-9a-f]{40}$/, "lowercase 20-byte hex");
  for (const h of [codehash, dataHash])
    assert.match(h, /^0x[0-9a-f]{64}$/, "lowercase 32-byte hex");
  return {
    evmChainId: BigInt(chain),
    lock,
    proxy,
    implementation: impl,
    implementationCodehash: codehash,
    calldataHash: dataHash,
    nonce: BigInt(nonce),
    deadline: BigInt(deadline),
  };
}

test("TL-01: hand-written expected text for the basic vector (independent of both builders)", () => {
  const v = fixedFile.vectors[0]!;
  assert.equal(v.name, "basic-empty-calldata");
  const expected =
    "QorSentinel UpgradeLock v1\n" +
    "action: upgrade\n" +
    "evm-chain-id: 9800\n" +
    "lock: 0x1111111111111111111111111111111111111111\n" +
    "proxy: 0x2222222222222222222222222222222222222222\n" +
    "implementation: 0x3333333333333333333333333333333333333333\n" +
    `implementation-codehash: ${v.implementationCodehash}\n` +
    "calldata-keccak256: 0xc5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470\n" +
    "nonce: 0\n" +
    "deadline: 1795700000";
  assert.equal(upgradeDataText(approvalOf(v)), expected);
  assert.equal(v.dataHex, toHexBytes(new TextEncoder().encode(expected)));
  assert.equal(
    v.messageHex,
    toHexBytes(new TextEncoder().encode("qorechain-msg-v1|qorechain-diana|" + expected)),
  );
});

test("FX-1: committed vector files are exactly what the generator produces (no drift)", () => {
  const files = vectorFiles();
  assert.equal(readFileSync(resolve(VECTOR_DIR, "approval-v1.json"), "utf8"), files.fixed);
  assert.equal(readFileSync(resolve(VECTOR_DIR, "approval-v1-random.json"), "utf8"), files.random);
  assert.equal(fixedFile.vectors.length, 7);
  assert.equal(randomFile.vectors.length, 200);
});

test("TL-01: builder reproduces every vector (data, message, message keccak)", () => {
  for (const v of all) {
    const a = approvalOf(v);
    assert.equal(toHexBytes(upgradeData(a)), v.dataHex, v.name);
    assert.equal(toHexBytes(upgradeMessage(a)), v.messageHex, v.name);
    assert.equal(keccak256(upgradeMessage(a)), v.messageKeccak256, v.name);
  }
});

test("TL-04: official @qorechain/qoresign envelope equals our message for every vector", () => {
  for (const v of all) {
    const data = upgradeData(approvalOf(v));
    assert.equal(toHexBytes(messagePqSignBytes("qorechain-diana", data)), v.messageHex, v.name);
  }
});

test("canonical form: ASCII only, 9 LFs, no trailing LF, one space after each colon, parse-back round trip", () => {
  for (const v of all) {
    const text = upgradeDataText(approvalOf(v));
    assert.match(text, /^[\x20-\x7e\n]+$/, "printable ASCII + LF only");
    assert.equal((text.match(/\n/g) ?? []).length, 9);
    assert.ok(!text.endsWith("\n"), "no trailing LF");
    assert.ok(!/ {2}|: \S* \S|\t|\r/.test(text), "no extra spaces, tabs or CR");
    assert.deepEqual(parseData(text), {
      ...approvalOf(v),
      lock: v.lock.toLowerCase(),
      proxy: v.proxy.toLowerCase(),
      implementation: v.implementation.toLowerCase(),
      implementationCodehash: v.implementationCodehash.toLowerCase(),
      calldataHash: v.calldataHash.toLowerCase(),
    });
  }
});

test("domain separation: prefix, product header, reserved QoreSign domains, size limit", () => {
  for (const v of all) {
    const data = upgradeDataText(approvalOf(v));
    const message = QORESIGN_PREFIX + data;
    assert.ok(message.startsWith("qorechain-msg-v1|qorechain-diana|" + UPGRADE_HEADER));
    // The data itself never starts with any reserved QoreChain PQ domain (so it cannot be re-wrapped as another payload).
    for (const d of RESERVED_PQ_DOMAINS)
      assert.ok(!data.startsWith(d), `data starts with reserved ${d}`);
    // The signed bytes start with the message domain only, never with another protocol's domain, and vice versa.
    for (const d of RESERVED_PQ_DOMAINS.filter((x) => x !== "qorechain-msg-v1|")) {
      assert.ok(!message.startsWith(d), `message starts with another domain ${d}`);
      assert.ok(!d.startsWith(QORESIGN_PREFIX), `another domain ${d} starts with our prefix`);
    }
    // QoreX signArbitrary accepts 1..4096 bytes of data (S-02).
    const len = new TextEncoder().encode(data).length;
    assert.ok(len >= 1 && len <= 4096, `data length ${len}`);
  }
});

test("every bound field changes the signed bytes (mutation sensitivity of inputs)", () => {
  const a = approvalOf(fixedFile.vectors[1]!);
  const ref = toHexBytes(upgradeMessage(a));
  const flipHex = (h: string): string => h.slice(0, -1) + (h.endsWith("0") ? "1" : "0");
  const variants: Array<[string, UpgradeApproval]> = [
    ["evmChainId", { ...a, evmChainId: a.evmChainId + 1n }],
    ["lock", { ...a, lock: flipHex(a.lock) }],
    ["proxy", { ...a, proxy: flipHex(a.proxy) }],
    ["implementation", { ...a, implementation: flipHex(a.implementation) }],
    ["implementationCodehash", { ...a, implementationCodehash: flipHex(a.implementationCodehash) }],
    ["calldataHash", { ...a, calldataHash: flipHex(a.calldataHash) }],
    ["nonce", { ...a, nonce: a.nonce + 1n }],
    ["deadline", { ...a, deadline: a.deadline + 1n }],
  ];
  for (const [name, b] of variants) assert.notEqual(toHexBytes(upgradeMessage(b)), ref, name);
  // Swapping two address fields also changes the bytes (fields are positional and labelled).
  assert.notEqual(toHexBytes(upgradeMessage({ ...a, lock: a.proxy, proxy: a.lock })), ref);
});

test("mixed-case hex input is normalised to lowercase (same bytes)", () => {
  const v = fixedFile.vectors[4]!;
  const upper: UpgradeApproval = {
    ...approvalOf(v),
    lock: v.lock.toUpperCase().replace("0X", "0x"),
    implementation: "0xAbCdEf0123456789aBcDeF0123456789ABCDEF01",
  };
  assert.equal(toHexBytes(upgradeMessage(upper)), v.messageHex);
});

test("invalid inputs are rejected, never silently encoded", () => {
  const a = approvalOf(fixedFile.vectors[0]!);
  const bad: Array<Partial<UpgradeApproval>> = [
    { lock: "0x1234" },
    { lock: "1111111111111111111111111111111111111111" },
    { proxy: "0x" + "g".repeat(40) },
    { implementation: "0x" + "11".repeat(21) },
    { implementationCodehash: "0x" + "00".repeat(31) },
    { calldataHash: "0x" + "00".repeat(33) },
    { nonce: -1n },
    { deadline: 1n << 256n },
    { evmChainId: -9800n },
  ];
  for (const patch of bad)
    assert.throws(
      () => upgradeMessage({ ...a, ...patch }),
      JSON.stringify(patch, (_k, x) => (typeof x === "bigint" ? x.toString() : x)),
    );
});
