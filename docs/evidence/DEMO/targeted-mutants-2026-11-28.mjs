// Targeted mutant run for review 2026-11-28 round 2, in a THROWAWAY copy (argv[2] = copy's tools dir).
// Definitions are copied verbatim from docs/evidence/SG2R/mutation/tools-mutants.mjs. Each mutant runs the stack
// set-up tests (PRE) plus its target tests; KILLED needs a named "not ok" on a target test.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const dir = process.argv[2];
if (!dir || !dir.includes("qs-mutwork")) throw new Error("refusing: not a throwaway copy");
const DP = "src/demo/plan.ts", DX = "src/demo/execute.ts", DS = "src/demo/scenarios.ts";
const PRE = ["the full deployment runs once", "arming transfers only the demonstration ProxyAdmin"];
const M = [
  ["S-19 funded vault accepted", DX, "  if (!(await valueFree(deps, deployed.proxy.address, head.number))) {", "  if (false) {", ["arming refuses a wrong record, a funded vault"]],
  ["S-41 plan block time unchecked (DR-01)", DP, "  if (planned.timestamp !== BigInt(plan.planBlock.timestamp)) {", "  if (false) {", ["an expired plan is refused"]],
  ["S-42 record ProxyAdmin not derived (DR-02)", DP, "  if (typeof r!.proxyAdmin !== \"string\" || !same(r!.proxyAdmin, admin)) {", "  if (false) {", ["scenario planning refuses a foreign approval"]],
  ["S-43 final-state failure discards the run (DR-03)", DS, "    return {\n      ...run,\n      result: \"failed\",\n      error: `LV-09: the final state", "    throw e;\n    return {\n      ...run,\n      result: \"failed\",\n      error: `LV-09: the final state", ["a final state that cannot be read"]],
  ["S-44 value before the transfer unchecked (DR-05)", DX, "  if (!(await valueFree(deps, proxy, (await deps.reader.block()).number))) {", "  if (false) {", ["value arriving after the arming checks"]],
  ["S-45 value at the arming block unchecked (DR-05)", DX, "  if (!emptyWhenArmed) {", "  if (false) {", ["value arriving after the arming checks"]],
  ["S-46 result not journaled before the file (DR-06)", DX, "    journal.write({ event: \"result\", result });\n", "    void 0;\n", ["a result that cannot be written"]],
  ["S-47 stopped deployment leaves no partial record (DR-07)", DX, "    journal.write({ event: \"partial-record\", partial });\n    throw new DeployStopped(err, partial);", "    throw err;", ["a run that stops midway", "a deployment stopped by an unclear hand-over"]],
];
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const run = (targets) => {
  const pattern = [...PRE, ...targets].map(esc).join("|");
  const r = spawnSync("npx", ["--no-install", "tsx", "--test", "--test-reporter=tap", `--test-name-pattern=${pattern}`, "test/e2e/demo.e2e.ts"], { cwd: dir, encoding: "utf8", timeout: 900_000, maxBuffer: 64 << 20 });
  const out = `${r.stdout}${r.stderr}`;
  const failed = [...out.matchAll(/^\s*not ok \d+ - (.+)$/gm)].map((m) => m[1].trim()).filter((n) => !n.startsWith("test/") && n !== "demonstration-stack sender");
  const pass = Number(/^# pass (\d+)/m.exec(out)?.[1] ?? -1);
  return { status: r.status, signal: r.signal, failed, pass };
};
const all = [...new Set(M.flatMap((m) => m[4]))];
const t0 = Date.now();
const base = run(all);
console.log(`BASELINE | exit ${base.status} pass ${base.pass} failed [${base.failed.join("; ")}] [${Math.round((Date.now() - t0) / 1000)}s]`);
if (base.status !== 0 || base.failed.length) { console.log("INCOMPLETE: baseline did not pass"); process.exit(1); }
let killed = 0, other = 0;
for (const [name, file, from, to, targets] of M) {
  const p = path.join(dir, file);
  const src = fs.readFileSync(p, "utf8");
  const n = src.split(from).length - 1;
  if (n !== 1) { console.log(`${name} | INVALID pattern matched ${n} times`); other++; continue; }
  const t = Date.now();
  fs.writeFileSync(p, src.replace(from, to));
  let r;
  try { r = run(targets); } finally { fs.writeFileSync(p, src); }
  const hit = r.failed.filter((f) => targets.some((x) => f.startsWith(x)));
  const verdict = r.status !== 0 && hit.length ? "KILLED" : r.status === 0 && !r.failed.length ? "SURVIVED" : "BROKEN";
  if (verdict === "KILLED") killed++; else other++;
  console.log(`${name} | ${verdict} by [${(hit.length ? hit : r.failed).join("; ")}] [${Math.round((Date.now() - t) / 1000)}s]`);
}
console.log(`TOTAL ${M.length}: killed ${killed}, other ${other}`);
