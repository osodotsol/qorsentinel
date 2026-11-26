#!/usr/bin/env node
// INV-15 / CI-6 / TC-I04: storage-layout compatibility check for upgrades.
//   node script/check-storage-layout.mjs                     # default pairs (run from contracts/)
//   node script/check-storage-layout.mjs <old> <new> ...     # contract names (src/demo or any path:Name)
//   node script/check-storage-layout.mjs --layouts old.json new.json   # compare two saved layouts (used by tests)
// Rule: every variable of the OLD layout must appear in the NEW layout with the same label, slot, offset and type;
// new variables may only be appended after the last old slot. Exits non-zero on any violation.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const DEFAULT_PAIRS = [
  ["src/demo/DemoVaultV1.sol:DemoVaultV1", "src/demo/DemoVaultV2.sol:DemoVaultV2"],
  ["src/demo/DemoVaultV1.sol:DemoVaultV1", "src/demo/MaliciousV2.sol:MaliciousV2"],
];

function layoutOf(contract) {
  const out = execFileSync("forge", ["inspect", contract, "storageLayout", "--json"], { encoding: "utf8" });
  return JSON.parse(out);
}

/** @returns {string[]} violations (empty when compatible) */
export function compare(oldLayout, newLayout) {
  const problems = [];
  const norm = (l) =>
    l.storage.map((v) => ({
      label: v.label,
      slot: BigInt(v.slot),
      offset: Number(v.offset),
      type: v.type,
      bytes: BigInt(l.types[v.type]?.numberOfBytes ?? -1),
    }));
  const o = norm(oldLayout);
  const n = norm(newLayout);
  for (const v of o) {
    const m = n.find((x) => x.label === v.label);
    if (!m) {
      problems.push(`removed variable ${v.label}`);
      continue;
    }
    if (m.slot !== v.slot || m.offset !== v.offset) problems.push(`${v.label} moved: slot ${v.slot}+${v.offset} -> ${m.slot}+${m.offset}`);
    if (m.type !== v.type || m.bytes !== v.bytes) problems.push(`${v.label} type changed: ${v.type} -> ${m.type}`);
  }
  // ERC-7201 namespaced variables (e.g. OpenZeppelin Initializable) live at hashed slots >= 2^64 and cannot collide
  // with the sequential layout; they are still compared above, but only sequential slots take part in "appended".
  const SEQUENTIAL_LIMIT = 1n << 64n;
  const seq = (x) => x.slot < SEQUENTIAL_LIMIT;
  const lastOld = o.filter(seq).reduce((a, v) => (v.slot > a ? v.slot : a), -1n);
  for (const v of n) {
    if (seq(v) && !o.some((x) => x.label === v.label) && v.slot <= lastOld) {
      problems.push(`new variable ${v.label} is not appended (slot ${v.slot} <= last old slot ${lastOld})`);
    }
  }
  return problems;
}

function main(argv) {
  let pairs = DEFAULT_PAIRS;
  let loaded;
  if (argv[0] === "--layouts") {
    loaded = [[JSON.parse(readFileSync(argv[1], "utf8")), JSON.parse(readFileSync(argv[2], "utf8")), `${argv[1]} -> ${argv[2]}`]];
  } else {
    if (argv.length) {
      if (argv.length % 2) throw new Error("expected pairs of contracts");
      pairs = [];
      for (let i = 0; i < argv.length; i += 2) pairs.push([argv[i], argv[i + 1]]);
    }
    loaded = pairs.map(([a, b]) => [layoutOf(a), layoutOf(b), `${a} -> ${b}`]);
  }
  let failed = false;
  for (const [a, b, name] of loaded) {
    const problems = compare(a, b);
    if (problems.length) {
      failed = true;
      console.error(`FAIL ${name}`);
      for (const p of problems) console.error(`  - ${p}`);
    } else {
      console.log(`ok   ${name} (${a.storage.length} -> ${b.storage.length} variables)`);
    }
  }
  process.exit(failed ? 1 : 0);
}

if (import.meta.url === `file://${process.argv[1]}`) main(process.argv.slice(2));
