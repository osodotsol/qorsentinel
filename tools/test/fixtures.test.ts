// FX-2 integrity (T2): every committed triple re-verifies under the SDK with the recorded verdict, and the signed
// messages are exactly what the TypeScript builder produces for the stated approval.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { messagePqSignBytes } from "@qorechain/qoresign";
import { pqcVerify } from "@qorechain/sdk";
import { hexToBytes, keccak256, parseEther, type Hex } from "viem";
import { toHexBytes, upgradeData, upgradeMessage } from "../src/approval-message.js";
import {
  ADDRESSES,
  DEADLINE,
  FIXTURE_PATH,
  FIXTURE_SCHEMA,
  initV2Calldata,
  type Triple,
} from "../fixtures/gen.js";

interface Fixture {
  schema: string;
  addresses: typeof ADDRESSES;
  deadline: string;
  initV2Calldata: Hex;
  runtime: { v1: Hex; v2: Hex };
  guardianPublicKey: Hex;
  attackerPublicKey: Hex;
  tripleNames: string[];
  triples: Record<string, Triple>;
}

const text = readFileSync(FIXTURE_PATH, "utf8");
const f = JSON.parse(text) as Fixture;

const EXPECTED_VALID = [
  "upgrade",
  "upgradeDeterministic",
  "rollback",
  "attackerUnderAttackerKey",
  "rawBytesUnderRawMessage",
];

test("fixture: shape, addresses and the set of expected verdicts", () => {
  assert.equal(f.schema, FIXTURE_SCHEMA);
  assert.deepEqual(f.addresses, ADDRESSES);
  assert.equal(f.deadline, DEADLINE.toString());
  assert.equal(f.initV2Calldata, initV2Calldata(parseEther("100")));
  assert.deepEqual(Object.keys(f.triples), f.tripleNames);
  assert.equal(f.tripleNames.length, 19);
  assert.deepEqual(
    f.tripleNames.filter((n) => f.triples[n]!.valid),
    EXPECTED_VALID,
  );
});

test("fixture: the SDK returns the recorded verdict for every triple", () => {
  for (const name of f.tripleNames) {
    const t = f.triples[name]!;
    const verdict = pqcVerify(
      hexToBytes(t.publicKey),
      hexToBytes(t.message),
      hexToBytes(t.signature),
    );
    assert.equal(verdict, t.valid, name);
  }
});

test("fixture: signed messages equal the TypeScript builder and the qoresign envelope", () => {
  const approval = {
    evmChainId: 9800n,
    lock: f.addresses.lock,
    proxy: f.addresses.proxy,
    implementation: f.addresses.implementationV2,
    implementationCodehash: keccak256(f.runtime.v2),
    calldataHash: keccak256(f.initV2Calldata),
    nonce: 0n,
    deadline: DEADLINE,
  };
  assert.equal(f.triples["upgrade"]!.message, toHexBytes(upgradeMessage(approval)));
  assert.equal(
    f.triples["upgrade"]!.message,
    toHexBytes(messagePqSignBytes("qorechain-diana", upgradeData(approval))),
  );
  const rollback = {
    ...approval,
    implementation: f.addresses.implementationV1,
    implementationCodehash: keccak256(f.runtime.v1),
    calldataHash: keccak256("0x"),
    nonce: 1n,
  };
  assert.equal(f.triples["rollback"]!.message, toHexBytes(upgradeMessage(rollback)));
});

test("fixture: tampered variants differ from the genuine triple in exactly the intended part", () => {
  const good = f.triples["upgrade"]!;
  for (const name of ["sigFlipFirstByte", "sigFlipResponse", "sigFlipLastByte"]) {
    const t = f.triples[name]!;
    assert.equal(t.publicKey, good.publicKey, name);
    assert.equal(t.message, good.message, name);
    const a = hexToBytes(t.signature);
    const b = hexToBytes(good.signature);
    assert.equal(a.filter((x, i) => x !== b[i]).length, 1, `${name}: one byte differs`);
  }
  for (const name of [
    "otherImplementation",
    "otherCalldata",
    "otherNonce",
    "otherDeadline",
    "messageBitFlip",
  ]) {
    const t = f.triples[name]!;
    assert.equal(t.signature, good.signature, name);
    assert.equal(t.publicKey, good.publicKey, name);
    assert.notEqual(t.message, good.message, name);
  }
});

test("fixture: only public fields are present", () => {
  assert.deepEqual(Object.keys(f).sort(), [
    "addresses",
    "attackerPublicKey",
    "deadline",
    "guardianPublicKey",
    "initV2Calldata",
    "notice",
    "now",
    "runtime",
    "schema",
    "signer",
    "tripleNames",
    "triples",
  ]);
  for (const name of f.tripleNames) {
    assert.deepEqual(Object.keys(f.triples[name]!).sort(), [
      "message",
      "publicKey",
      "signature",
      "valid",
    ]);
  }
  // no 4896-byte secret key anywhere
  assert.ok(!new RegExp("0x[0-9a-f]{9792}(?![0-9a-f])").test(text));
});
