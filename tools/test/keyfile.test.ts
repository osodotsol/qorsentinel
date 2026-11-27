// Key-file handling and the fingerprint tool (FR-29, TC-G05 offline half, TL-03).
import assert from "node:assert/strict";
import { chmodSync, existsSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { keccak256 } from "viem";
import {
  assertRegistryMatches,
  type Fingerprint,
  fingerprintOf,
  parseFingerprint,
} from "../src/fingerprint.js";
import { KeyFileError, loadGuardianKey } from "../src/keyfile.js";
import {
  fakeChain,
  fakeReader,
  keyStatusReturn,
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

const hex = (b: Uint8Array): `0x${string}` => `0x${Buffer.from(b).toString("hex")}`;

function assertNoSecrets(k: TestKey, text: string): void {
  for (const s of secretStrings(k)) assert.ok(!text.includes(s), "output contains secret material");
}

/** The loader must fail with a KeyFileError whose message and stack carry no secret. */
const FIXED_MESSAGES = new Set([
  "key file is not a readable JSON object",
  "could not derive the ML-DSA-87 key (bad recovery code or address)",
  `key file network must be "qorechain-diana" (testnet only)`,
  "key file evm address does not match its qor1 address",
  "key file must contain string fields pqcRecoveryCode and cosmos",
  "key file not found",
  "key file path is not a regular file",
  "key file is readable or writable by group or others; run chmod 600",
  "refusing a key file inside the repository; keep keys outside it",
]);

function assertSafeFailure(
  k: TestKey,
  path: string,
  pattern: RegExp,
  forbiddenRoot?: string,
): void {
  try {
    loadGuardianKey(path, forbiddenRoot === undefined ? {} : { forbiddenRoot });
    assert.fail("expected the key file to be refused");
  } catch (e) {
    assert.ok(e instanceof KeyFileError, `unexpected error type: ${String(e)}`);
    assert.match(e.message, pattern);
    assert.ok(
      FIXED_MESSAGES.has(e.message),
      `not a fixed message (could quote input): ${e.message.length} chars`,
    );
    assert.equal(e.cause, undefined, "no wrapped cause");
    assertNoSecrets(k, `${e.message}\n${e.stack ?? ""}\n${String(e.cause ?? "")}`);
  }
}

describe("key file", () => {
  test("derives the same public key the account was created with", () => {
    const k = loadGuardianKey(key.path);
    assert.deepEqual(Buffer.from(k.publicKey), Buffer.from(key.publicKey));
    assert.equal(k.publicKeyHash, keccak256(key.publicKey));
    assert.equal(k.evmAddress, key.evm);
    k.destroy();
  });

  test("refuses, without echoing secrets: malformed JSON, bad code, wrong network, wrong address", () => {
    const write = (name: string, text: string): string => {
      const p = join(key.dir, name);
      writeFileSync(p, text, { mode: 0o600 });
      return p;
    };
    const good = readFileSync(key.path, "utf8");
    // JSON.parse errors quote their input; the loader must not pass them on
    assertSafeFailure(
      key,
      write("truncated.json", good.slice(0, good.indexOf('"cosmos"'))),
      /JSON/,
    );
    assertSafeFailure(key, write("bare.json", key.code), /JSON/);
    // an unquoted value: the parser's own message would quote the start of the recovery code
    assertSafeFailure(key, write("unquoted.json", `{"pqcRecoveryCode": ${key.code}}`), /JSON/);
    const record = JSON.parse(good) as Record<string, string>;
    const variant = (name: string, changes: Record<string, unknown>): string =>
      write(name, JSON.stringify({ ...record, ...changes }));
    const typo = key.code.slice(0, -1) + (key.code.endsWith("0") ? "1" : "0");
    assertSafeFailure(key, variant("typo.json", { pqcRecoveryCode: typo }), /could not derive/);
    assertSafeFailure(
      key,
      variant("short.json", { pqcRecoveryCode: key.code.slice(0, 30) }),
      /could not derive/,
    );
    assertSafeFailure(key, variant("addr.json", { cosmos: "qor1invalid" }), /could not derive/);
    assertSafeFailure(key, variant("net.json", { network: "qorechain-vladi" }), /testnet only/);
    assertSafeFailure(key, variant("evm.json", { evm: other.evm }), /does not match/);
    assertSafeFailure(key, variant("type.json", { pqcRecoveryCode: 5 }), /string fields/);
    assertSafeFailure(key, join(key.dir, "absent.json"), /not found/);
    assertSafeFailure(key, key.dir, /not a regular file|group or others/);
  });

  test("refuses a key file inside the forbidden root, also through a symlink", () => {
    assertSafeFailure(key, key.path, /inside the repository/, key.dir);
    if (process.platform !== "win32") {
      const link = join(other.dir, "link.json");
      symlinkSync(key.path, link);
      assertSafeFailure(key, link, /inside the repository/, key.dir);
    }
  });

  test(
    "refuses a group- or world-readable key file",
    { skip: process.platform === "win32" },
    () => {
      const p = join(key.dir, "loose.json");
      writeFileSync(p, readFileSync(key.path, "utf8"));
      chmodSync(p, 0o644);
      assertSafeFailure(key, p, /group or others/);
    },
  );
});

describe("fingerprint", () => {
  const status = (
    k: TestKey,
    over: Partial<{ r: boolean; a: number; p: boolean; pk: `0x${string}` }> = {},
  ) => keyStatusReturn(over.r ?? true, over.a ?? 1, over.pk ?? hex(k.publicKey), over.p ?? true);

  function fp(k: TestKey): Fingerprint {
    const loaded = loadGuardianKey(k.path);
    const f = fingerprintOf(loaded, "2026-01-01T00:00:00.000Z");
    loaded.destroy();
    return f;
  }

  test("contains exactly the allow-listed public fields", () => {
    const f = fp(key);
    assert.deepEqual(Object.keys(f).sort(), [
      "algorithm",
      "algorithmId",
      "createdUtc",
      "guardianCosmos",
      "guardianEvm",
      "network",
      "publicKeyBytes",
      "publicKeyKeccak256",
      "schema",
    ]);
    assert.equal(f.publicKeyKeccak256, keccak256(key.publicKey));
    assertNoSecrets(key, JSON.stringify(f));
    assert.deepEqual(parseFingerprint(JSON.stringify(f)), f);
    assert.throws(() => parseFingerprint(JSON.stringify({ ...f, publicKeyKeccak256: "0x12" })), {
      message: "not a valid guardian fingerprint file",
    });
    assert.throws(() => parseFingerprint(JSON.stringify({ ...f, network: "qorechain-vladi" })), {
      message: "not a valid guardian fingerprint file",
    });
  });

  test("TC-G05: registry match passes; every mismatch or bad status aborts", async () => {
    const f = fp(key);
    const check = (raw: `0x${string}`) =>
      assertRegistryMatches(fakeReader(fakeChain(key, { keyStatusRaw: raw })), f);
    await check(status(key));
    await assert.rejects(check(status(other)), /FINGERPRINT MISMATCH/);
    await assert.rejects(check(status(key, { r: false })), /no registered/);
    await assert.rejects(check(status(key, { a: 2 })), /not ML-DSA-87/);
    await assert.rejects(check(status(key, { p: false })), /proof of possession/);
    await assert.rejects(check(status(key, { pk: "0x1234" })), /wrong length/);
    await assert.rejects(check("0x"), /no data/);
    await assert.rejects(check(`${status(key)}${"00".repeat(32)}`), /non-canonical/);
    // a wrong fingerprint file against a correct registry also aborts
    const wrong = { ...f, publicKeyKeccak256: keccak256(other.publicKey) };
    await assert.rejects(
      assertRegistryMatches(fakeReader(fakeChain(key, { keyStatusRaw: status(key) })), wrong),
      /FINGERPRINT MISMATCH/,
    );
  });

  test("TL-03: the command writes and prints public data only; --verify matches and aborts", async () => {
    const out = join(key.dir, "fingerprint.json");
    const r = await runCli("fingerprint", ["--key-file", key.path, "--out", out]);
    assert.equal(r.code, 0, r.stderr);
    assert.equal(readFileSync(out, "utf8"), r.stdout);
    assert.equal(parseFingerprint(r.stdout).publicKeyKeccak256, keccak256(key.publicKey));
    assertNoSecrets(key, r.stdout + r.stderr);

    const again = await runCli("fingerprint", ["--key-file", key.path, "--out", out]);
    assert.notEqual(again.code, 0, "never overwrites");
    assert.equal(again.stdout, "");

    const rpc = await startRpc(fakeChain(key, { keyStatusRaw: status(key) }));
    const bad = await startRpc(fakeChain(key, { keyStatusRaw: status(other) }));
    try {
      const ok = await runCli("fingerprint", ["--verify", out, "--rpc", rpc.url]);
      assert.equal(ok.code, 0, ok.stderr);
      assert.match(ok.stdout, /^MATCH/);
      const mismatch = await runCli("fingerprint", ["--verify", out, "--rpc", bad.url]);
      assert.notEqual(mismatch.code, 0);
      assert.match(mismatch.stderr, /FINGERPRINT MISMATCH/);
      const mixed = await runCli("fingerprint", [
        "--verify",
        out,
        "--rpc",
        rpc.url,
        "--key-file",
        key.path,
      ]);
      assert.notEqual(mixed.code, 0, "verification takes no key file");
    } finally {
      await rpc.close();
      await bad.close();
    }
  });

  test("TL-03: --verify given a key file or a damaged file reveals nothing", async () => {
    const damaged = join(key.dir, "damaged.json");
    writeFileSync(damaged, `{"pqcRecoveryCode": ${key.code}}`, { mode: 0o600 });
    for (const file of [damaged, key.path]) {
      const r = await runCli("fingerprint", ["--verify", file, "--rpc", "http://127.0.0.1:1"]);
      assert.notEqual(r.code, 0);
      assert.equal(r.stdout, "");
      assert.ok(!r.stderr.includes("QRC1"), "no fragment of the recovery code");
      assert.equal(r.stderr.trim(), "error: not a valid guardian fingerprint file");
      assertNoSecrets(key, r.stderr);
    }
    assert.throws(() => parseFingerprint(`{"a": ${key.code}}`), {
      message: "not a valid guardian fingerprint file",
    });
  });

  test("TL-03: a broken key file produces no secret output from the command", async () => {
    const p = join(key.dir, "broken.json");
    writeFileSync(p, readFileSync(key.path, "utf8").slice(0, -20), { mode: 0o600 });
    const out = join(key.dir, "broken-fp.json");
    const r = await runCli("fingerprint", ["--key-file", p, "--out", out]);
    assert.notEqual(r.code, 0);
    assert.equal(existsSync(out), false);
    assertNoSecrets(key, r.stdout + r.stderr);
    assert.equal(r.stderr.trim(), "error: key file is not a readable JSON object");
    assert.equal(r.stdout, "");
  });
});
