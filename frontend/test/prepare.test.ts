// Targeted tests for the Secure Updates request preparation (mocked chain, T1). Run from tools/ (its tsx):
//   cd tools && npx tsx --test ../frontend/test/prepare.test.ts
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { decodeFunctionData, encodeFunctionResult, keccak256, parseAbi, toHex, type Address, type Hex } from "viem";
import {
  LOCK_ABI,
  MAX_CALLDATA_BYTES,
  approveCommand,
  buildRequestFile,
  describeInstructions,
  prepareRequest,
  validateInputs,
  type Reader,
  type Target,
} from "../src/app/secure/prepare.js";
import { exportAllowed, preparedOf } from "../src/app/secure/gate.js";
import { parse } from "../src/lib/route.js";
import { CORE_IDS, EXTRA_IDS, LAB } from "../src/app/labWording.js";
import { upgradeMessage } from "../../tools/src/approval-message.js";

const LOCK = "0xAd95975E775A5a14Fc068762DE27Cb7e93235D3f" as Address;
const PROXY = "0xe7876D48e8cE79Ab4063fc0A1F57a8C2EC279C29" as Address;
const ADMIN = "0xC391f3DCD2f4a64328B148F65Ba5aE9b7069e4e3" as Address;
const GUARDIAN = "0x9E2BCF6f82F65CaCe4A68B5EabF764dC154B989e" as Address;
const KEYHASH = ("0x221d7e8f" + "11".repeat(28)) as Hex;
const IMPL = "0x77aabe4991e5eb31138BB9e1f0C0070666752cAe" as Address;
const CURRENT = "0xFa3Ff4Ff8972580F33604521b7dE7a4e46fE11Bc" as Address;
const target: Target = { lock: LOCK, proxy: PROXY, proxyAdmin: ADMIN, guardian: GUARDIAN, guardianKeyHash: KEYHASH };
const IMPL_CODE = ("0x6080604052" + "ab".repeat(40)) as Hex;
const NOW = 1_800_000_000n;
const DEADLINE = NOW + 3600n;
const ownerAbi = parseAbi(["function owner() view returns (address)"]);

/** Independent re-statement of ARCHITECTURE §6 (does not use the shared builder). */
function specMessage(o: { chain: bigint; lock: string; proxy: string; impl: string; hash: string; cdHash: string; nonce: bigint; deadline: bigint }): string {
  return (
    "qorechain-msg-v1|qorechain-diana|QorSentinel UpgradeLock v1\naction: upgrade\n" +
    [
      `evm-chain-id: ${o.chain}`,
      `lock: ${o.lock.toLowerCase()}`,
      `proxy: ${o.proxy.toLowerCase()}`,
      `implementation: ${o.impl.toLowerCase()}`,
      `implementation-codehash: ${o.hash}`,
      `calldata-keccak256: ${o.cdHash}`,
      `nonce: ${o.nonce}`,
      `deadline: ${o.deadline}`,
    ].join("\n")
  );
}

interface Knobs {
  chainId?: bigint;
  nonce?: bigint;
  lockProxy?: Address;
  adminOwner?: Address;
  healthy?: boolean;
  implCode?: Hex;
  tamper?: (hex: Hex) => Hex;
  failWith?: "approvalMessage" | "status" | "chain-rpc" | "empty-approval";
  chainTime?: bigint;
  currentSlot?: Hex;
}

function mock(k: Knobs = {}): Reader {
  const nonce = k.nonce ?? 1n;
  return {
    chainId: async () => {
      if (k.failWith === "chain-rpc") throw new Error("fetch failed");
      return k.chainId ?? 9800n;
    },
    latestTimestamp: async () => k.chainTime ?? NOW,
    latestBlock: async () => 11_100_000n,
    code: async (a) => (a.toLowerCase() === LOCK.toLowerCase() ? "0x6001" : a.toLowerCase() === IMPL.toLowerCase() ? (k.implCode ?? IMPL_CODE) : "0x"),
    storage: async () => k.currentSlot ?? (("0x" + "00".repeat(12) + CURRENT.slice(2).toLowerCase()) as Hex),
    call: async (to, data) => {
      if (to.toLowerCase() === ADMIN.toLowerCase()) {
        return encodeFunctionResult({ abi: ownerAbi, functionName: "owner", result: k.adminOwner ?? LOCK });
      }
      const { functionName, args } = decodeFunctionData({ abi: LOCK_ABI, data });
      const r = (result: unknown) => encodeFunctionResult({ abi: LOCK_ABI, functionName, result } as never);
      switch (functionName) {
        case "expectedChainId": return r(9800n);
        case "proxy": return r(k.lockProxy ?? PROXY);
        case "proxyAdmin": return r(ADMIN);
        case "guardian": return r(GUARDIAN);
        case "guardianKeyHash": return r(KEYHASH);
        case "nonce": return r(nonce);
        case "status":
          if (k.failWith === "status") return "0x";
          return r([true, k.healthy ?? true, true, 1, true, 2592n, true, nonce]);
        case "approvalMessage": {
          if (k.failWith === "empty-approval") return "0x";
          const [impl, cd, n, dl] = args as [Address, Hex, bigint, bigint];
          const text = specMessage({ chain: 9800n, lock: LOCK, proxy: PROXY, impl, hash: keccak256(k.implCode ?? IMPL_CODE), cdHash: keccak256(cd), nonce: n, deadline: dl });
          let hex = toHex(new TextEncoder().encode(text));
          if (k.failWith === "approvalMessage") hex = (hex.slice(0, -2) + "00") as Hex;
          if (k.tamper) hex = k.tamper(hex);
          return r(hex);
        }
        default: throw new Error(`unexpected call ${functionName}`);
      }
    },
  };
}

const clean = (calldata: Hex = "0x") => ({ implementation: IMPL, calldata, description: "Raise the deposit cap", deadline: DEADLINE });

// ---------- message equivalence ----------
test("shared builder reproduces every golden vector (the Foundry-checked file)", () => {
  const v = JSON.parse(readFileSync(new URL("../../contracts/test/vectors/approval-v1.json", import.meta.url), "utf8")) as { vectors: Record<string, string>[] };
  assert.ok(v.vectors.length >= 7);
  for (const x of v.vectors) {
    const m = upgradeMessage({ evmChainId: BigInt(x.evmChainId!), lock: x.lock!, proxy: x.proxy!, implementation: x.implementation!, implementationCodehash: x.implementationCodehash!, calldataHash: x.calldataHash!, nonce: BigInt(x.nonce!), deadline: BigInt(x.deadline!) });
    assert.equal(toHex(m), x.messageHex, x.name);
  }
});

test("prepared message equals an independent spec rendering and the lock's own message", async () => {
  const out = await prepareRequest(mock(), target, clean(), () => NOW);
  assert.ok(out.ok);
  if (!out.ok) return;
  const spec = specMessage({ chain: 9800n, lock: LOCK, proxy: PROXY, impl: IMPL, hash: keccak256(IMPL_CODE), cdHash: keccak256("0x"), nonce: 1n, deadline: DEADLINE });
  assert.equal(out.prepared.messageHex, toHex(new TextEncoder().encode(spec)));
  assert.equal(out.prepared.messageBytes, spec.length);
  assert.ok(out.prepared.checks.every((c) => c.ok));
  assert.equal(out.prepared.checks.at(-1)?.id, "message");
});

test("one changed byte in the lock's message fails closed with no prepared output", async () => {
  const out = await prepareRequest(mock({ failWith: "approvalMessage" }), target, clean(), () => NOW);
  assert.equal(out.ok, false);
  assert.ok(!out.ok && out.checks.some((c) => c.id === "message" && !c.ok));
});

test("empty approvalMessage, empty status, an RPC failure and a wrong chain all fail closed", async () => {
  for (const k of [{ failWith: "empty-approval" }, { failWith: "status" }, { failWith: "chain-rpc" }, { chainId: 1n }] as Knobs[]) {
    const out = await prepareRequest(mock(k), target, clean(), () => NOW);
    assert.equal(out.ok, false, String(Object.keys(k)));
    assert.ok(!out.ok && out.checks.some((c) => !c.ok));
  }
});

test("lock bound to another proxy, unowned admin, unhealthy verifier, empty implementation: all refused", async () => {
  const bad: Knobs[] = [
    { lockProxy: "0x1111111111111111111111111111111111111111" },
    { adminOwner: "0x2222222222222222222222222222222222222222" },
    { healthy: false },
    { implCode: "0x" },
  ];
  for (const k of bad) assert.equal((await prepareRequest(mock(k), target, clean(), () => NOW)).ok, false, String(Object.keys(k)));
});

test("the implementation cannot be the lock, the vault or its admin", async () => {
  for (const a of [LOCK, PROXY, ADMIN]) {
    const out = await prepareRequest(mock(), target, { ...clean(), implementation: a }, () => NOW);
    assert.equal(out.ok, false);
  }
});

test("clock skew above 120 s refuses; an expired or too-distant deadline refuses", async () => {
  assert.equal((await prepareRequest(mock({ chainTime: NOW + 500n }), target, { ...clean(), deadline: NOW + 4000n }, () => NOW)).ok, false);
  assert.equal((await prepareRequest(mock(), target, { ...clean(), deadline: NOW }, () => NOW)).ok, false);
  assert.equal((await prepareRequest(mock(), target, { ...clean(), deadline: NOW + 8n * 24n * 3600n }, () => NOW)).ok, false);
});

test("same software already installed is a warning, not a block", async () => {
  const slot = ("0x" + "00".repeat(12) + IMPL.slice(2).toLowerCase()) as Hex;
  const out = await prepareRequest(mock({ currentSlot: slot }), target, clean(), () => NOW);
  assert.ok(out.ok && out.prepared.warnings.some((w) => w.includes("already installed")));
});

// ---------- input validation ----------
test("input validation", () => {
  const ok = { implementation: IMPL, calldata: "", description: "", deadline: DEADLINE };
  assert.ok(validateInputs(ok, NOW).ok);
  const bad = (patch: Partial<typeof ok>) => validateInputs({ ...ok, ...patch }, NOW);
  assert.equal(bad({ implementation: "" }).ok, false);
  assert.equal(bad({ implementation: "0x123" }).ok, false);
  assert.equal(bad({ implementation: "0xe7876D48e8cE79Ab4063fc0A1F57a8C2EC279C28" }).ok, false, "bad checksum");
  assert.equal(bad({ implementation: IMPL.toLowerCase() }).ok, true, "all-lowercase is accepted");
  assert.equal(bad({ calldata: "0xabc" }).ok, false, "odd length");
  assert.equal(bad({ calldata: "0xzz" }).ok, false);
  assert.equal(bad({ calldata: "abcd" }).ok, false, "missing 0x");
  assert.equal(bad({ calldata: "0x" + "00".repeat(MAX_CALLDATA_BYTES + 1) }).ok, false);
  assert.equal(bad({ description: "x".repeat(281) }).ok, false);
  assert.equal(bad({ description: "line1\nline2" }).ok, false);
  assert.equal(bad({ deadline: null }).ok, false);
  assert.equal(bad({ deadline: NOW }).ok, false);
  assert.equal(bad({ deadline: NOW + 8n * 86400n }).ok, false);
  const v = bad({ calldata: "0xABCD" });
  assert.ok(v.ok && v.value.calldata === "0xabcd");
});

// ---------- export ----------
test("export is an unsigned request, carries no approval or signature, and the command matches the CLI flags", async () => {
  const out = await prepareRequest(mock(), target, clean(), () => NOW);
  assert.ok(out.ok);
  if (!out.ok) return;
  const file = buildRequestFile(out.prepared, new Date("2026-12-01T10:00:00Z"));
  assert.equal(file.status, "unsigned");
  assert.equal(file.approved, false);
  assert.ok(!("signature" in file));
  const json = JSON.stringify(file);
  assert.ok(!/signature"\s*:/.test(json));
  assert.equal(file.deadline, DEADLINE.toString());
  assert.equal(file.messageHex, out.prepared.messageHex);
  assert.equal(file.description, "Raise the deposit cap");
  // the description is not part of the signed text
  assert.ok(!file.signedText.includes("deposit cap"));
  assert.ok(!file.messageHex.includes(toHex("deposit")));
  const cmd = approveCommand(out.prepared);
  for (const flag of ["--rpc", "--lock", "--proxy", "--implementation", "--data", "--deadline", "--expect-codehash", "--expect-nonce", "--key-file", "--out"]) assert.ok(cmd.includes(flag), flag);
  assert.ok(cmd.includes(`--deadline ${DEADLINE}`) && cmd.includes(`--expect-nonce 1`) && cmd.includes(keccak256(IMPL_CODE)));
  assert.ok(!cmd.includes("--ttl"));
});

test("changing only the description does not change the signed message", async () => {
  const a = await prepareRequest(mock(), target, clean(), () => NOW);
  const b = await prepareRequest(mock(), target, { ...clean(), description: "A completely different note" }, () => NOW);
  assert.ok(a.ok && b.ok);
  if (a.ok && b.ok) assert.equal(a.prepared.messageHex, b.prepared.messageHex);
});

test("instruction description recognises initializeV2 and flags unknown calls", () => {
  const cap = ("0x" + "0".repeat(0)) as string;
  void cap;
  const data = ("0x" + keccak256(toHex("initializeV2(uint256)")).slice(2, 10) + (10n ** 18n).toString(16).padStart(64, "0")) as Hex;
  assert.match(describeInstructions(data), /initializeV2.*1000000000000000000 wei/);
  assert.match(describeInstructions("0x"), /None/);
  assert.match(describeInstructions("0xdeadbeef"), /custom setup call/);
});

// ---------- 2026-12-02 product refinement: UI gates and wording (regression) ----------

test("export gate: no result, a failed result and an expired request never allow export", async () => {
  assert.equal(exportAllowed(preparedOf(null), NOW), false);
  const bad = await prepareRequest(mock({ failWith: "approvalMessage" }), target, clean(), () => NOW);
  assert.equal(preparedOf(bad), null);
  assert.equal(exportAllowed(preparedOf(bad), NOW), false);
  const good = await prepareRequest(mock(), target, clean(), () => NOW);
  const p = preparedOf(good);
  assert.ok(p);
  assert.equal(exportAllowed(p, NOW), true);
  assert.equal(exportAllowed(p, DEADLINE - 1n), true);
  assert.equal(exportAllowed(p, DEADLINE), false, "expiry reached");
  assert.equal(exportAllowed(p, DEADLINE + 60n), false, "expired");
});

test("exported request keeps the exact v1 schema (field set and order)", async () => {
  const out = await prepareRequest(mock(), target, clean(), () => NOW);
  assert.ok(out.ok);
  if (!out.ok) return;
  const file = buildRequestFile(out.prepared, new Date("2026-12-02T10:00:00Z"));
  assert.deepEqual(Object.keys(file), [
    "schema", "status", "approved", "notice", "createdAt", "network", "checkedAtBlock", "description", "descriptionNote", "lock", "proxy",
    "currentImplementation", "implementation", "implementationCodehash", "calldata", "calldataHash", "nonce", "deadline", "deadlineUtc", "guardian",
    "guardianKeyHash", "signedText", "messageHex", "messageBytes", "messagePrefix", "matchesLockApprovalMessage", "guardianMustVerify", "approveCommand",
  ]);
  assert.equal(file.schema, "qorsentinel.upgrade-request/v1");
  assert.equal(file.messageHex, toHex(new TextEncoder().encode(file.messagePrefix + file.signedText)));
});

test("console routes: views, record links, aliases and landing anchors", () => {
  assert.deepEqual(parse("#/app/upgrades/history"), { kind: "app", page: "upgrades", view: "history", item: undefined });
  assert.deepEqual(parse("#/app/upgrades/history/approval"), { kind: "app", page: "upgrades", view: "history", item: "approval" });
  assert.deepEqual(parse("#/app/upgrades/new"), { kind: "app", page: "upgrades", view: "new", item: undefined });
  assert.deepEqual(parse("#/app/evidence/transactions/LV-03"), { kind: "app", page: "evidence", view: "transactions", item: "LV-03" });
  for (const [h, page] of [["#/app/lab", "demo"], ["#/app/authorize", "upgrades"], ["#/app/secure", "upgrades"], ["#/app", "overview"], ["#/app/nope", "overview"]] as const) {
    assert.equal((parse(h) as { page: string }).page, page, h);
  }
  for (const h of ["", "#top", "#how", "#attack-lab"]) assert.deepEqual(parse(h), { kind: "landing" }, h);
});

test("Security Lab covers all nine recorded scenarios once and never credits every rejection to the lock", () => {
  const ev = JSON.parse(readFileSync(new URL("../../docs/evidence/DEMO/demo-evidence-diana-2026-11-30.json", import.meta.url), "utf8")) as {
    scenarios: { id: string; expected: { outcome: string } }[];
  };
  const ids = ev.scenarios.map((x) => x.id);
  const shown = [...CORE_IDS, ...EXTRA_IDS];
  assert.equal(ids.length, 9);
  assert.equal(new Set(shown).size, shown.length, "no duplicates");
  assert.deepEqual([...shown].sort(), [...ids].sort());
  for (const id of ids) assert.ok(LAB[id]?.title && LAB[id]?.why, id);
  const rejected = ev.scenarios.filter((x) => x.expected.outcome !== "success").map((x) => x.id);
  assert.equal(rejected.length, 7);
  const byLock = rejected.filter((id) => LAB[id].layer === "lock").sort();
  assert.deepEqual(byLock, ["LV-03", "LV-04", "LV-05", "LV-06", "LV-07"]);
  assert.equal(LAB["LV-10"].layer, "vault");
  assert.equal(LAB["LV-08"].layer, "network");
  assert.ok(/not the Security Lock/.test(LAB["LV-08"].why) && /not the Security Lock/.test(LAB["LV-10"].why));
});
