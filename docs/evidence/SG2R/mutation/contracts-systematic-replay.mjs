// Replays the systematic survivors recorded in a forge mutation cache against the CURRENT test suite (SG2R resume).
//
//   node contracts-systematic-replay.mjs <cache-dir>     (run by run.sh in a throwaway copy of contracts/, cwd)
//
// Used when a `forge test --mutate` campaign was interrupted after some files had finished: forge writes one
// `<…>_<Contract>_<…>.results` file per completed source file. Every "Alive" record of each results file is applied
// byte-exactly at its recorded span and the whole forge suite is run with the shared strict verdicts (runner.mjs).
// A record is applied only if the span still holds the expression the cache says was mutated; otherwise it is
// INVALID and the runner exits non-zero. "Dead" and "Invalid" records are counted and not rerun: a mutant killed by
// some test stays killed when tests are only added (the caller must establish that; see the SG2R README).
import fs from "node:fs";
import path from "node:path";
import { forgeBaseline, forgeVerdict, runChild, Tally, timeoutMs, withSources } from "./runner.mjs";

const dir = process.argv[2];
if (!dir) throw new Error("usage: node contracts-systematic-replay.mjs <forge-mutation-cache-dir>");

/** Replacement text for the span, and the expression the span must hold before mutation (undefined = not checked). */
function replacement(m) {
  const k = Object.keys(m.mutation)[0];
  const v = m.mutation[k];
  if (k === "BinaryOpExpr") return { to: v.mutated_expr, opChanged: true };
  if (k === "Assignment" && v.Literal?.Number !== undefined) return { to: v.Literal.Number };
  throw new Error(`unsupported mutation kind ${JSON.stringify(m.mutation)}`);
}

const files = fs.readdirSync(dir).filter((f) => f.endsWith(".results")).sort();
if (files.length === 0) throw new Error(`no .results files in ${dir}`);
const jobs = [];
const counts = {};
for (const f of files) {
  const r = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
  if (r.results.length !== r.mutant_count) throw new Error(`${f}: ${r.results.length} results for ${r.mutant_count} mutants (incomplete file)`);
  for (const [m, s] of r.results) {
    const key = `${m.path} ${typeof s === "string" ? s : JSON.stringify(s)}`;
    counts[key] = (counts[key] ?? 0) + 1;
    if (s === "Alive") jobs.push(m);
  }
}
for (const [k, n] of Object.entries(counts).sort()) console.log(`CACHE ${k}: ${n}`);

const limit = timeoutMs(400_000);
const baseline = forgeBaseline(["test", "--fuzz-seed", "1"], limit);
const tally = new Tally();
const sources = [...new Set(jobs.map((m) => m.path))];
withSources(sources, (original, restore) => {
  for (const m of jobs) {
    const name = `${m.path}:${m.line_number}`;
    let to;
    try {
      ({ to } = replacement(m));
    } catch (e) {
      tally.record(name, { verdict: "INVALID", detail: e.message });
      continue;
    }
    const buf = Buffer.from(original(m.path), "utf8");
    const from = buf.subarray(m.span.lo, m.span.hi).toString("utf8");
    // The span must lie on the recorded line and inside its text, and the mutant must differ from it.
    const lineNo = buf.subarray(0, m.span.lo).toString("utf8").split("\n").length;
    if (lineNo !== m.line_number || !m.source_line.includes(from.split("\n")[0]) || from === to) {
      tally.record(`${name} \`${from}\` → \`${to}\``, { verdict: "INVALID", detail: "span does not match the cache record" });
      continue;
    }
    restore();
    fs.writeFileSync(m.path, Buffer.concat([buf.subarray(0, m.span.lo), Buffer.from(to, "utf8"), buf.subarray(m.span.hi)]));
    const r = runChild("forge", ["test", "--fuzz-seed", "1"], limit);
    restore();
    tally.record(`${name} \`${from.replace(/\s+/g, " ")}\` → \`${to.replace(/\s+/g, " ")}\``, forgeVerdict(r, baseline), r.seconds);
  }
});
tally.finish();
