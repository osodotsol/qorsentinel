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
  APPROVAL_SCHEMA,
  checkApprovalRecord,
  type SignedApproval,
  verifyMessageSignature,
  verifySignedApproval,
} from "../src/approve.js";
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

// SG2-L02 regression (T2, key-free): a record is valid only if every SIGNED field rebuilds the signed bytes and the
// supplied key matches guardianKeyHash. `guardian` is unauthenticated display metadata (SG2R R-L01, pinned below).
test("SG2-L02: a record built from the public FX-2 triple passes; changing any signed field or the key hash fails", () => {
  const t = f.triples["upgrade"]!;
  const lines = new TextDecoder()
    .decode(hexToBytes(t.message))
    .slice("qorechain-msg-v1|qorechain-diana|".length)
    .split("\n");
  const field = (label: string): string => {
    const line = lines.find((l) => l.startsWith(`${label}: `));
    assert.ok(line, label);
    return line.slice(label.length + 2);
  };
  assert.equal(keccak256(f.initV2Calldata), field("calldata-keccak256"));
  const record: SignedApproval = {
    schema: APPROVAL_SCHEMA,
    evmChainId: field("evm-chain-id"),
    lock: field("lock") as Hex,
    proxy: field("proxy") as Hex,
    implementation: field("implementation") as Hex,
    implementationCodehash: field("implementation-codehash") as Hex,
    calldata: f.initV2Calldata,
    calldataHash: field("calldata-keccak256") as Hex,
    nonce: field("nonce"),
    deadline: field("deadline"),
    guardian: "0x1000000000000000000000000000000000000009",
    guardianKeyHash: keccak256(t.publicKey),
    message: t.message,
    signature: t.signature,
  };
  const pk = hexToBytes(t.publicKey);
  assert.equal(checkApprovalRecord(record, pk), undefined, "the genuine record passes");
  assert.ok(verifySignedApproval(record, pk));

  // The reviewer's case: valid bytes, misleading displayed fields.
  const shown: [keyof SignedApproval, string, RegExp][] = [
    ["implementation", "0xffffffffffffffffffffffffffffffffffffffff", /message does not match/],
    ["nonce", "999999", /message does not match/],
    ["deadline", "1795003601", /message does not match/],
    ["lock", "0x1000000000000000000000000000000000000003", /message does not match/],
    ["proxy", "0x1000000000000000000000000000000000000003", /message does not match/],
    ["implementationCodehash", `0x${"11".repeat(32)}`, /message does not match/],
    ["calldataHash", `0x${"11".repeat(32)}`, /calldataHash does not match/],
    ["calldata", "0x", /calldataHash does not match/],
    ["evmChainId", "9801", /not diana/],
    ["guardianKeyHash", `0x${"11".repeat(32)}`, /public key does not match/],
    ["schema", "qorsentinel.upgrade-approval/v2", /unknown schema/],
    ["nonce", "00", /canonical uint256/],
    ["lock", "0x123", /not an address/],
    ["signature", "0x00", /not 4627 bytes/],
    ["message", "0xzz", /not hex bytes/],
  ];
  for (const [name, value, reason] of shown) {
    const changed = { ...record, [name]: value };
    assert.match(checkApprovalRecord(changed, pk) ?? "passed", reason, `${name}=${value}`);
    assert.equal(verifySignedApproval(changed, pk), false, `${name}=${value}`);
    // the signature itself still verifies over the message: only the record check catches this
    if (name !== "message" && name !== "signature") {
      assert.ok(
        verifyMessageSignature(hexToBytes(changed.message), hexToBytes(changed.signature), pk),
      );
    }
  }
  // the rival key and a flipped signature are rejected
  assert.match(
    checkApprovalRecord(record, hexToBytes(f.attackerPublicKey)) ?? "",
    /public key does not match/,
  );
  const sig = hexToBytes(t.signature);
  sig[7] = (sig[7] ?? 0) ^ 1;
  assert.match(
    checkApprovalRecord({ ...record, signature: toHexBytes(sig) as Hex }, pk) ?? "",
    /signature does not verify/,
  );
  // SG2R R-L01: `guardian` is NOT authenticated offline. It is not in the signed message, and the supplied key is
  // checked against guardianKeyHash, not against any address. A different valid guardian address passes. This pins
  // the documented limitation, so no caller or UI can claim the check covers it; the binding is checked on chain
  // (pqcKeyStatus(guardian) and the lock's pinned key hash) and with the fingerprint tool.
  assert.equal(
    checkApprovalRecord({ ...record, guardian: "0x2000000000000000000000000000000000000002" }, pk),
    undefined,
    "guardian is display metadata only",
  );
  assert.match(
    checkApprovalRecord({ ...record, guardian: "0x123" }, pk) ?? "",
    /guardian is not an address/,
  );
  // missing, extra or non-string fields
  const missing: Partial<SignedApproval> = { ...record };
  delete missing.guardian;
  assert.match(checkApprovalRecord(missing, pk) ?? "", /unexpected or missing/);
  assert.match(checkApprovalRecord({ ...record, extra: "1" }, pk) ?? "", /unexpected or missing/);
  assert.match(checkApprovalRecord({ ...record, nonce: 0 }, pk) ?? "", /not a string/);
  assert.match(checkApprovalRecord(null, pk) ?? "", /not an object/);
  assert.match(checkApprovalRecord(record, pk.slice(1)) ?? "", /not 2592 bytes/);
});
