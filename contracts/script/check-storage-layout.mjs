#!/usr/bin/env node
// INV-15 / CI-6 / TC-I04: storage-layout compatibility check for upgrades.
//   node script/check-storage-layout.mjs                     # default pairs (run from contracts/)
//   node script/check-storage-layout.mjs <old> <new> ...     # contract names (src/demo or any path:Name)
//   node script/check-storage-layout.mjs --layouts old.json new.json   # compare two saved layouts (used by tests)
//
// Rule (strict, SG2-M02): every variable of the OLD layout must appear in the NEW layout with the same label, slot
// and offset, and a STRUCTURALLY identical type: encoding, size, and recursively every mapping key and value, array
// base and length, and every struct member's label, slot, offset and type. Compiler type IDs are never compared:
// they are not a structural fingerprint across builds. A new variable must not overlap any old variable's bytes, and
// a new sequential variable must come after the last old sequential slot. Exits non-zero on any violation.
//
// Enums and user-defined value types FAIL CLOSED (SG2R R-M02): solc's layout gives only their name and size, not the
// member order or the underlying type, so an existing variable whose type contains one is always reported for manual
// review, even if unchanged.
//
// Deliberately conservative: some safe changes (for example appending a member to a struct used only as a mapping
// value) are reported too. Such a change needs a written review instead of this gate.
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

/** Type labels without contract qualifiers ("enum C.E" -> "enum E"), so the same type in another contract matches. */
const unqualified = (label) => String(label).replace(/\b[A-Za-z_$][\w$]*\./g, "");

/**
 * The structure of a type, independent of compiler IDs. Fails closed: an unknown type id yields a shape that never
 * equals anything else. Recursion through a struct that contains itself (via a mapping or array) is cut at the
 * repeated id.
 */
export function typeShape(types, id, seen = new Set()) {
  const t = types?.[id];
  if (t === undefined) return { missingType: String(id), nonce: Math.random() };
  if (seen.has(id)) return { recursive: unqualified(t.label) };
  // the layout does not describe what these mean (member order, underlying type): never "identical"
  if (String(id).startsWith("t_enum("))
    return { unverifiable: "enum", label: unqualified(t.label).replace(/^enum /, "") };
  if (String(id).startsWith("t_userDefinedValueType("))
    return { unverifiable: "user-defined value type", label: unqualified(t.label) };
  const inner = new Set(seen).add(id);
  const shape = { encoding: t.encoding, bytes: String(t.numberOfBytes) };
  if (t.key !== undefined) shape.key = typeShape(types, t.key, inner);
  if (t.value !== undefined) shape.value = typeShape(types, t.value, inner);
  if (t.base !== undefined) {
    shape.base = typeShape(types, t.base, inner);
    shape.length = (String(t.label).match(/\[(\d*)\]$/) ?? [null, "?"])[1]; // "" = dynamic
  }
  if (Array.isArray(t.members)) {
    shape.members = t.members.map((m) => ({
      label: m.label,
      slot: String(m.slot),
      offset: Number(m.offset),
      type: typeShape(types, m.type, inner),
    }));
  } else if (t.key === undefined && t.base === undefined) {
    shape.label = unqualified(t.label); // elementary: uint128 vs int128, address vs contract, enum names
  }
  return shape;
}

/** The first enum or user-defined value type anywhere in a shape, or undefined. */
export function unverifiable(shape) {
  if (typeof shape !== "object" || shape === null) return undefined;
  if (typeof shape.unverifiable === "string") return `${shape.unverifiable} ${shape.label}`;
  for (const v of Object.values(shape)) {
    const u = unverifiable(v);
    if (u) return u;
  }
  return undefined;
}

/** The first difference between two shapes, as a readable path, or undefined if they are identical. */
export function shapeDiff(a, b, path = "") {
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) {
    return a === b ? undefined : `${path || "type"}: ${JSON.stringify(a)} -> ${JSON.stringify(b)}`;
  }
  if (Array.isArray(a) !== Array.isArray(b)) return `${path}: kind changed`;
  if (Array.isArray(a)) {
    if (a.length !== b.length) return `${path}: ${a.length} -> ${b.length} members`;
    for (let i = 0; i < a.length; i++) {
      const d = shapeDiff(a[i], b[i], `${path}[${i}]`);
      if (d) return d;
    }
    return undefined;
  }
  const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])].sort();
  for (const k of keys) {
    if (!(k in a) || !(k in b)) return `${path ? path + "." : ""}${k}: ${k in a ? "removed" : "added"}`;
    const d = shapeDiff(a[k], b[k], `${path ? path + "." : ""}${k}`);
    if (d) return d;
  }
  return undefined;
}

/** @returns {string[]} violations (empty when compatible) */
export function compare(oldLayout, newLayout) {
  const problems = [];
  const norm = (l) =>
    (l?.storage ?? []).map((v) => ({
      label: v.label,
      slot: BigInt(v.slot),
      offset: Number(v.offset),
      bytes: BigInt(l.types?.[v.type]?.numberOfBytes ?? -1),
      shape: typeShape(l.types, v.type),
    }));
  if (!Array.isArray(oldLayout?.storage) || !Array.isArray(newLayout?.storage)) return ["layout has no storage list"];
  const o = norm(oldLayout);
  const n = norm(newLayout);
  for (const v of o) {
    const m = n.find((x) => x.label === v.label);
    if (!m) {
      problems.push(`removed variable ${v.label}`);
      continue;
    }
    const u = unverifiable(v.shape) ?? unverifiable(m.shape);
    if (u) problems.push(`${v.label}: its type contains ${u}, which the storage layout cannot verify; manual review required`);
    if (m.slot !== v.slot || m.offset !== v.offset) problems.push(`${v.label} moved: slot ${v.slot}+${v.offset} -> ${m.slot}+${m.offset}`);
    const d = u ? undefined : shapeDiff(v.shape, m.shape);
    if (d) problems.push(`${v.label} type changed: ${d}`);
  }
  // A new variable must not share any byte with an old one (covers namespaced storage, where "appended" has no order).
  const span = (x) => {
    const start = x.slot * 32n + BigInt(x.offset);
    return [start, start + (x.bytes > 0n ? x.bytes : 32n)];
  };
  const added = n.filter((v) => !o.some((x) => x.label === v.label));
  for (const v of added) {
    const [s, e] = span(v);
    for (const x of o) {
      const [xs, xe] = span(x);
      if (s < xe && xs < e) problems.push(`new variable ${v.label} overlaps ${x.label}`);
    }
  }
  // ERC-7201 namespaced variables (e.g. OpenZeppelin Initializable) live at hashed slots >= 2^64 and cannot collide
  // with the sequential layout; only sequential slots take part in "appended".
  const SEQUENTIAL_LIMIT = 1n << 64n;
  const seq = (x) => x.slot < SEQUENTIAL_LIMIT;
  const lastOld = o.filter(seq).reduce((a, v) => (v.slot > a ? v.slot : a), -1n);
  for (const v of added) {
    if (seq(v) && v.slot <= lastOld) {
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
