#!/usr/bin/env node
// Self-test of the layout checker: it must accept the real pairs and REJECT each kind of unsafe change.
// (A checker that never fails proves nothing: mutation-style tests of the CI gate itself.)
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { compare } from "./check-storage-layout.mjs";

const lay = (c) => JSON.parse(execFileSync("forge", ["inspect", c, "storageLayout", "--json"], { encoding: "utf8" }));
const v1 = lay("src/demo/DemoVaultV1.sol:DemoVaultV1");
const v2 = lay("src/demo/DemoVaultV2.sol:DemoVaultV2");
const mal = lay("src/demo/MaliciousV2.sol:MaliciousV2");
const clone = (x) => JSON.parse(JSON.stringify(x));

assert.deepEqual(compare(v1, v2), [], "V1 -> V2 must be compatible");
assert.deepEqual(compare(v1, mal), [], "V1 -> MaliciousV2 must be compatible");
assert.deepEqual(compare(v1, v1), [], "identity");
assert.ok(v2.storage.length === v1.storage.length + 1, "V2 appends exactly one variable");
assert.deepEqual(
  v1.storage.filter((v) => BigInt(v.slot) < 1n << 64n).map((v) => [v.label, v.slot]),
  [["owner", "0"], ["totalDeposits", "1"], ["balanceOf", "2"]],
);
assert.ok(v1.storage.some((v) => v.label.startsWith("openzeppelin.storage.Initializable")), "namespaced Initializable is listed");

const expectFail = (name, layout, re) => {
  const p = compare(v1, layout);
  assert.ok(p.length > 0 && p.some((x) => re.test(x)), `${name} must be rejected, got ${JSON.stringify(p)}`);
};
let m = clone(v2); m.storage.find((v) => v.label === "owner").slot = "5"; expectFail("moved variable", m, /moved/);
m = clone(v2); m.storage = m.storage.filter((v) => v.label !== "totalDeposits"); expectFail("removed variable", m, /removed/);
m = clone(v2); m.storage.find((v) => v.label === "totalDeposits").type = "t_uint128"; m.types.t_uint128 = { numberOfBytes: "16" }; expectFail("changed type", m, /type changed/);
m = clone(v2); m.storage.find((v) => v.label === "depositCap").slot = "1"; expectFail("inserted before old slots", m, /moved|not appended|new variable/);
m = clone(v2); m.storage.find((v) => v.label === "depositCap").slot = "0"; expectFail("new variable in an old slot", m, /not appended/);
m = clone(v2); m.storage.find((v) => v.label === "owner").offset = 12; expectFail("changed offset", m, /moved/);
m = clone(v2); m.storage = m.storage.filter((v) => !v.label.startsWith("openzeppelin.storage.Initializable")); expectFail("dropped Initializable namespace", m, /removed/);
m = clone(v2); m.storage.find((v) => v.label.startsWith("openzeppelin.storage.Initializable")).slot = "123"; expectFail("moved Initializable namespace", m, /moved/);

// ---- SG2-M02: real solc layouts with nested types (contracts/test/layout/LayoutProbes.sol)
const probe = (name) => lay(`test/layout/LayoutProbes.sol:${name}`);
const accepted = [
  ["LayoutMapStructOld", "LayoutMapStructOld"],
  ["LayoutMapStructOld", "LayoutMapStructRenamedAppended"],
  ["LayoutNamespaceOld", "LayoutNamespaceAppended"],
  ["LayoutArrayOld", "LayoutArrayOld"],
];
const rejected = [
  ["LayoutMapStructOld", "LayoutMapStructSwapped", /settings type changed: value\.members\[0\]\.label/],
  ["LayoutNestedOld", "LayoutNestedSigned", /limits type changed: value\.value\.label/],
  ["LayoutNestedOld", "LayoutNestedKey", /limits type changed: value\.key/],
  ["LayoutArrayOld", "LayoutArrayReordered", /entries type changed: base\.members\[0\]/],
  ["LayoutArrayOld", "LayoutArrayGrown", /entries type changed: base\.(bytes|members)/],
  ["LayoutFixedOld", "LayoutFixedLonger", /fixedValues type changed: (bytes|length)/],
  ["LayoutNamespaceOld", "LayoutNamespaceSwapped", /authority moved/],
  ["LayoutNamespaceOld", "LayoutNamespaceNested", /credit type changed: value\.label/],
  ["LayoutNamespaceOld", "LayoutNamespaceInserted", /moved|overlaps/],
  // SG2R R-M02: refused even when unchanged, because the layout cannot show member order or the underlying type
  ["LayoutEnumOld", "LayoutEnumReordered", /mode: its type contains enum Mode, .*manual review required/],
  ["LayoutEnumOld", "LayoutEnumOld", /mode: its type contains enum Mode, .*manual review required/],
  ["LayoutUdvtOld", "LayoutUdvtSigned", /amount: its type contains user-defined value type Amount, .*manual review/],
  ["LayoutUdvtOld", "LayoutUdvtOld", /amount: its type contains user-defined value type Amount, .*manual review/],
  ["LayoutEnumNested", "LayoutEnumNested", /modes: its type contains enum Mode, .*manual review required/],
];
for (const [a, b] of accepted) assert.deepEqual(compare(probe(a), probe(b)), [], `${a} -> ${b} must be accepted`);
for (const [a, b, re] of rejected) {
  const p = compare(probe(a), probe(b));
  assert.ok(p.some((x) => re.test(x)), `${a} -> ${b} must be rejected (${re}), got ${JSON.stringify(p)}`);
}
// the reviewer's control: both layouts share the same compiler type id string, so an id comparison cannot see it
const swapOld = probe("LayoutMapStructOld");
const swapNew = probe("LayoutMapStructSwapped");
assert.equal(swapOld.storage[0].type.replace(/\d+_storage/, ""), swapNew.storage[0].type.replace(/\d+_storage/, ""));

// same probes through the command line the CI gate uses: exit 1 for every rejected pair, 0 for accepted ones
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { tmpdir } from "node:os";
const dir = mkdtempSync(join(tmpdir(), "qs-layout-"));
try {
  const cli = (a, b) => {
    writeFileSync(join(dir, "a.json"), JSON.stringify(probe(a)));
    writeFileSync(join(dir, "b.json"), JSON.stringify(probe(b)));
    return spawnSync(process.execPath, ["script/check-storage-layout.mjs", "--layouts", join(dir, "a.json"), join(dir, "b.json")]).status;
  };
  for (const [a, b] of accepted) assert.equal(cli(a, b), 0, `${a} -> ${b} exit code`);
  for (const [a, b] of rejected) assert.equal(cli(a, b), 1, `${a} -> ${b} exit code`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}

// unknown or missing type information fails closed
m = clone(v2); delete m.types[m.storage.find((v) => v.label === "balanceOf").type]; expectFail("missing type entry", m, /type changed/);
assert.deepEqual(compare({}, v1), ["layout has no storage list"]);

const total = { accepted: 3 + accepted.length, rejected: 8 + rejected.length + 2 };
console.log(`layout checker self-test: ${total.accepted} accepted, ${total.rejected} rejected as expected (CLI exit codes checked)`);
