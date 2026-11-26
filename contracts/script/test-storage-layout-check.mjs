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
console.log("layout checker self-test: 3 accepted, 8 rejected as expected");
