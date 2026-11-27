// TL-02 (approve self-verifies; refuses on mismatch) and the approve half of TL-03 (no secret output). T2: genuine
// ML-DSA-87 signing and verification with the SDK; the chain is a fake.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { pqcVerify } from "@qorechain/sdk";
import { getAddress, hexToBytes, keccak256 } from "viem";
import {
  type ApprovalRequest,
  MAX_CLOCK_SKEW_SECONDS,
  MAX_TTL_SECONDS,
  prepareApproval,
  signApproval,
  type SignedApproval,
  verifySignedApproval,
} from "../src/approve.js";
import { loadGuardianKey } from "../src/keyfile.js";
import {
  type FakeChain,
  fakeChain,
  fakeReader,
  makeTestKey,
  runCli,
  secretStrings,
  startRpc,
  type TestKey,
} from "./helpers.js";

let key: TestKey;
let other: TestKey;
before(() => {
  key = makeTestKey();
  other = makeTestKey();
});
after(() => {
  key.cleanup();
  other.cleanup();
});

function request(c: FakeChain, overrides: Partial<ApprovalRequest> = {}): ApprovalRequest {
  return {
    lock: c.lock,
    proxy: c.proxy,
    implementation: c.implementation,
    calldata: "0x",
    ttlSeconds: 3600n,
    expectedCodehash: keccak256(c.implementationCode),
    expectedNonce: c.nonce,
    ...overrides,
  };
}

/** Prepares with the guardian's clock equal to the fake chain's block time. */
function prepare(c: FakeChain, overrides: Partial<ApprovalRequest> = {}) {
  return prepareApproval(fakeReader(c), request(c, overrides), () => c.now);
}

async function refuses(
  c: FakeChain,
  overrides: Partial<ApprovalRequest>,
  pattern: RegExp,
): Promise<void> {
  await assert.rejects(prepare(c, overrides), pattern);
}

describe("approve: preparation", () => {
  test("builds the canonical message from the stated inputs and the chain's nonce", async () => {
    const c = fakeChain(key, { nonce: 7n });
    const p = await prepare(c, { calldata: "0x1234" });
    assert.equal(p.fields.nonce, 7n);
    assert.equal(p.fields.deadline, c.now + 3600n);
    assert.equal(p.fields.calldataHash, keccak256("0x1234"));
    assert.equal(p.fields.implementationCodehash, keccak256(c.implementationCode));
    assert.ok(
      p.text.startsWith("QorSentinel UpgradeLock v1\naction: upgrade\nevm-chain-id: 9800\n"),
    );
    assert.equal(new TextDecoder().decode(p.message), "qorechain-msg-v1|qorechain-diana|" + p.text);
  });

  test("TL-02: refuses when the lock's approvalMessage differs from the inputs", async () => {
    await refuses(fakeChain(key, { tamperMessage: true }), {}, /refusing to sign/);
  });

  test("refuses wrong chain, wrong proxy, missing code, bad inputs and bad deadlines", async () => {
    const c = fakeChain(key);
    await refuses(fakeChain(key, { chainId: 9801n }), {}, /only diana testnet/);
    await refuses(c, { proxy: "0x2000000000000000000000000000000000000002" }, /bound to proxy/);
    await refuses(
      c,
      { implementation: "0x2000000000000000000000000000000000000009" },
      /no contract code/,
    );
    await refuses(c, { lock: "0x2000000000000000000000000000000000000009" }, /no contract code/);
    // mixed case with a wrong checksum
    await refuses(c, { implementation: "0xAbCdEf0123456789abcdef0123456789ABCDEF01" }, /checksum/);
    await refuses(c, { calldata: "0x123" }, /calldata/);
    await refuses(c, { calldata: "1234" }, /calldata/);
    await refuses(c, { expectedCodehash: keccak256("0x00") }, /differs from the expected/);
    // mandatory: absent or malformed values are refused
    await refuses(c, { expectedCodehash: undefined as unknown as string }, /code hash is required/);
    await refuses(c, { expectedCodehash: "" }, /code hash is required/);
    await refuses(c, { expectedCodehash: "0x1234" }, /code hash is required/);
    // upper case hex is the same hash
    const upper = ("0x" + keccak256(c.implementationCode).slice(2).toUpperCase()) as `0x${string}`;
    await assert.doesNotReject(
      prepareApproval(fakeReader(c), request(c, { expectedCodehash: upper })),
    );
    await refuses(c, { deadline: c.now + 10n }, /exactly one/);
    const noTtl: ApprovalRequest = {
      lock: c.lock,
      proxy: c.proxy,
      implementation: c.implementation,
      calldata: "0x",
      expectedCodehash: keccak256(c.implementationCode),
      expectedNonce: c.nonce,
    };
    await assert.rejects(prepareApproval(fakeReader(c), noTtl), /exactly one/);
    await assert.rejects(
      prepareApproval(fakeReader(c), { ...noTtl, deadline: c.now }),
      /not in the future/,
    );
    await refuses(c, { ttlSeconds: MAX_TTL_SECONDS + 1n }, /seconds ahead/);
  });
});

describe("K1-F02 regression: time comes from this machine, not the RPC", () => {
  const withClock = (c: FakeChain, local: bigint, overrides: Partial<ApprovalRequest> = {}) =>
    prepareApproval(fakeReader(c), request(c, overrides), () => local);

  test("an RPC far in the future or the past is refused", async () => {
    const c = fakeChain(key);
    const tenYears = 10n * 365n * 24n * 3600n;
    for (const local of [c.now - tenYears, c.now + tenYears]) {
      await assert.rejects(withClock(c, local), /differs from this machine's clock/);
    }
    // also with the default system clock
    const lying = fakeChain(key, { now: c.now + tenYears });
    await assert.rejects(
      prepareApproval(fakeReader(lying), request(lying)),
      /differs from this machine's clock/,
    );
  });

  test("skew boundary, in both directions", async () => {
    const c = fakeChain(key);
    for (const offset of [MAX_CLOCK_SKEW_SECONDS, -MAX_CLOCK_SKEW_SECONDS]) {
      await assert.doesNotReject(withClock(c, c.now + offset));
    }
    for (const offset of [MAX_CLOCK_SKEW_SECONDS + 1n, -MAX_CLOCK_SKEW_SECONDS - 1n]) {
      await assert.rejects(withClock(c, c.now + offset), /differs from this machine's clock/);
    }
  });

  test("the deadline is local time plus the lifetime, and the cap is measured locally", async () => {
    const c = fakeChain(key);
    const local = c.now - 100n; // chain slightly ahead
    const p = await withClock(c, local, { ttlSeconds: 3600n });
    assert.equal(p.fields.deadline, local + 3600n);
    const base = { ttlSeconds: undefined as unknown as bigint };
    delete (base as { ttlSeconds?: bigint }).ttlSeconds;
    const absolute = (deadline: bigint) => {
      const r = request(c, { deadline });
      delete r.ttlSeconds;
      return prepareApproval(fakeReader(c), r, () => local);
    };
    await assert.doesNotReject(absolute(local + MAX_TTL_SECONDS));
    await assert.rejects(absolute(local + MAX_TTL_SECONDS + 1n), /seconds ahead/);
    // in the local future but already past for the chain: it could never execute
    await assert.rejects(absolute(local + 50n), /not in the future/);
  });
});

describe("K1-F03 regression: the guardian states the nonce", () => {
  test("a lock reporting another nonce gets no signature", async () => {
    const c = fakeChain(key, { nonce: 5n });
    await refuses(c, { expectedNonce: 0n }, /reports nonce 5 but you expected 0/);
    await refuses(c, { expectedNonce: 6n }, /reports nonce 5 but you expected 6/);
    const p = await prepare(c, { expectedNonce: 5n });
    assert.equal(p.fields.nonce, 5n);
  });

  test("a missing or malformed expected nonce is refused", async () => {
    const c = fakeChain(key);
    for (const bad of [undefined, -1n, 0, "0", null]) {
      await refuses(c, { expectedNonce: bad as unknown as bigint }, /expected nonce is required/);
    }
  });

  test("command line: --expect-nonce is mandatory and a mismatch never reaches the key", async () => {
    const c = fakeChain(key, { nonce: 3n });
    const rpc = await startRpc(c);
    try {
      const full = [
        "--rpc",
        rpc.url,
        "--lock",
        c.lock,
        "--proxy",
        c.proxy,
        "--implementation",
        c.implementation,
        "--ttl",
        "600",
        "--expect-codehash",
        keccak256(c.implementationCode),
        "--key-file",
        "/nonexistent/key.json",
        "--yes",
      ];
      const missing = await runCli("approve", full);
      assert.notEqual(missing.code, 0);
      assert.match(missing.stderr, /missing --expect-nonce/);
      assert.deepEqual(rpc.methods, [], "refused before any network access");
      const wrong = await runCli("approve", [...full, "--expect-nonce", "0"]);
      assert.notEqual(wrong.code, 0);
      assert.equal(wrong.stdout, "");
      assert.match(wrong.stderr, /reports nonce 3 but you expected 0/);
      assert.ok(!/key file/.test(wrong.stderr), "the key file was never opened");
    } finally {
      await rpc.close();
    }
  });
});

describe("approve: signing", () => {
  test("signs, self-verifies and the record verifies under the SDK; altered bytes do not", async () => {
    const c = fakeChain(key);
    const p = await prepareApproval(fakeReader(c), request(c));
    const k = loadGuardianKey(key.path);
    const record = signApproval(p, k);
    k.destroy();
    assert.ok(
      k.secretKey.every((b) => b === 0),
      "destroy() zeroes the secret key",
    );
    assert.equal((record.signature.length - 2) / 2, 4627);
    assert.equal(record.guardian, getAddress(key.evm));
    assert.ok(verifySignedApproval(record, key.publicKey));

    const message = hexToBytes(record.message);
    const signature = hexToBytes(record.signature);
    const flippedSig = Uint8Array.from(signature);
    flippedSig[10] = (flippedSig[10] ?? 0) ^ 1;
    const flippedMsg = Uint8Array.from(message);
    flippedMsg[0] = (flippedMsg[0] ?? 0) ^ 1;
    assert.equal(pqcVerify(key.publicKey, message, flippedSig), false);
    assert.equal(pqcVerify(key.publicKey, flippedMsg, signature), false);
    assert.equal(pqcVerify(other.publicKey, message, signature), false);
  });

  test("refuses a key that is not the guardian's pinned key", async () => {
    const c = fakeChain(key);
    const p = await prepareApproval(fakeReader(c), request(c));
    const wrong = loadGuardianKey(other.path);
    assert.throws(() => signApproval(p, wrong), /but the guardian is/);
    wrong.destroy();

    const pinnedElsewhere = fakeChain(key, { guardianKeyHash: keccak256(other.publicKey) });
    const p2 = await prepareApproval(fakeReader(pinnedElsewhere), request(pinnedElsewhere));
    const right = loadGuardianKey(key.path);
    assert.throws(() => signApproval(p2, right), /pinned guardian key hash/);
    right.destroy();
  });
});

describe("approve: command line (TL-02, TL-03)", () => {
  const args = (c: FakeChain, url: string, extra: string[] = []): string[] => [
    "--rpc",
    url,
    "--lock",
    c.lock,
    "--proxy",
    c.proxy,
    "--implementation",
    c.implementation,
    "--ttl",
    "600",
    "--expect-codehash",
    keccak256(c.implementationCode),
    "--expect-nonce",
    String(c.nonce),
    "--key-file",
    key.path,
    ...extra,
  ];

  function assertNoSecrets(text: string): void {
    for (const s of secretStrings(key)) {
      assert.ok(!text.includes(s), "output contains secret material");
    }
  }

  test("signs end to end, shows the text, writes only public data, sends only read calls", async () => {
    const c = fakeChain(key);
    const rpc = await startRpc(c);
    try {
      const out = join(key.dir, "approval.json");
      const r = await runCli("approve", args(c, rpc.url, ["--yes", "--out", out]));
      assert.equal(r.code, 0, r.stderr);
      assert.match(r.stderr, /you are about to authorise exactly this/);
      assert.match(r.stderr, /implementation-codehash: 0x[0-9a-f]{64}/);
      const record = JSON.parse(r.stdout) as SignedApproval;
      assert.equal(readFileSync(out, "utf8"), r.stdout);
      assert.ok(verifySignedApproval(record, key.publicKey), "SDK verifies the CLI's signature");
      assertNoSecrets(r.stdout + r.stderr + readFileSync(out, "utf8"));
      assert.deepEqual(
        [...new Set(rpc.methods)].sort(),
        ["eth_call", "eth_chainId", "eth_getBlockByNumber", "eth_getCode"],
        "read-only RPC methods",
      );
    } finally {
      await rpc.close();
    }
  });

  test("signs nothing without confirmation when not on a terminal", async () => {
    const c = fakeChain(key);
    const rpc = await startRpc(c);
    try {
      const r = await runCli("approve", args(c, rpc.url));
      assert.notEqual(r.code, 0);
      assert.equal(r.stdout, "");
      assert.match(r.stderr, /pass --yes/);
      assertNoSecrets(r.stderr);
    } finally {
      await rpc.close();
    }
  });

  test("TL-02: a lock reporting a different message gets no signature", async () => {
    const c = fakeChain(key, { tamperMessage: true });
    const rpc = await startRpc(c);
    try {
      const out = join(key.dir, "never.json");
      const r = await runCli("approve", args(c, rpc.url, ["--yes", "--out", out]));
      assert.notEqual(r.code, 0);
      assert.equal(r.stdout, "");
      assert.match(r.stderr, /refusing to sign/);
      assert.equal(existsSync(out), false);
    } finally {
      await rpc.close();
    }
  });

  test("never overwrites an existing file (including the key file)", async () => {
    const c = fakeChain(key);
    const rpc = await startRpc(c);
    try {
      const before = readFileSync(key.path, "utf8");
      const r = await runCli("approve", args(c, rpc.url, ["--yes", "--out", key.path]));
      assert.notEqual(r.code, 0);
      assert.equal(readFileSync(key.path, "utf8"), before);
      assertNoSecrets(r.stdout + r.stderr);
    } finally {
      await rpc.close();
    }
  });

  test("signs nothing without --expect-codehash", async () => {
    const c = fakeChain(key);
    const rpc = await startRpc(c);
    try {
      const full = args(c, rpc.url, ["--yes"]);
      const at = full.indexOf("--expect-codehash");
      assert.ok(at >= 0);
      const r = await runCli("approve", [...full.slice(0, at), ...full.slice(at + 2)]);
      assert.notEqual(r.code, 0);
      assert.equal(r.stdout, "");
      assert.match(r.stderr, /missing --expect-codehash/);
      assert.deepEqual(rpc.methods, [], "refused before any network access");
    } finally {
      await rpc.close();
    }
  });

  test("refuses unknown options and a plain-http remote RPC", async () => {
    const c = fakeChain(key);
    const unknown = await runCli("approve", args(c, "https://example.invalid", ["--secret", "x"]));
    assert.notEqual(unknown.code, 0);
    const plain = await runCli("approve", args(c, "http://example.invalid", ["--yes"]));
    assert.notEqual(plain.code, 0);
    assert.match(plain.stderr, /must be https/);
  });
});
