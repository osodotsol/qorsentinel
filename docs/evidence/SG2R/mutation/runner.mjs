// Shared verdicts for every mutation runner (SG2-M03). A mutant is KILLED only when the child process ran, failed,
// and named at least one failing test. Everything else that is not a clean, complete pass is BROKEN, TIMEOUT or
// INVALID, never a kill, and makes the runner exit non-zero, so an infrastructure fault cannot look like a result.
//
//   SURVIVED  the full suite ran and passed with the mutant applied, reproducing the baseline's total, passed and
//             skipped counts (SG2R R-M03: a pass that skipped or lost tests is not a survival)
//   KILLED    the suite ran to its final summary and at least one NAMED test failed for a reason other than a
//             time-out. The baseline (same command, unmutated code) must pass first, so a failure that appears only
//             with the mutant is attributed to it; the tests are deterministic (fixed fuzz seed, local fixtures).
//   INVALID   the mutant does not apply (pattern not found exactly once) or does not compile: not viable
//   TIMEOUT   the child exceeded its time limit, or only test time-outs failed
//   BROKEN    anything else: missing binary, signal, output limit, failure without a named test, a named failure
//             without the final summary (the run did not complete), a pass whose counts differ from the baseline,
//             or a pass with no test summary at all
import cp from "node:child_process";
import fs from "node:fs";

export const VERDICTS = ["KILLED", "SURVIVED", "INVALID", "TIMEOUT", "BROKEN"];

/** Child time limit; MUTATION_TIMEOUT_MS may only shorten it (used by the runner self-test). */
export function timeoutMs(defaultMs) {
  const raw = process.env.MUTATION_TIMEOUT_MS;
  if (raw === undefined || !/^[1-9][0-9]{0,9}$/.test(raw)) return defaultMs;
  return Math.min(Number(raw), defaultMs);
}

export function runChild(cmd, args, limitMs) {
  const started = Date.now();
  const r = cp.spawnSync(cmd, args, {
    encoding: "utf8",
    maxBuffer: 1 << 28,
    timeout: limitMs,
    killSignal: "SIGKILL",
  });
  return { ...r, seconds: Math.round((Date.now() - started) / 1000), out: `${r.stdout ?? ""}${r.stderr ?? ""}` };
}

/** Process-level faults that make the output meaningless, whatever it says. */
function processFault(r) {
  if (r.error?.code === "ETIMEDOUT") return ["TIMEOUT", "time limit exceeded"];
  if (r.error?.code === "ENOENT") return ["BROKEN", `binary not found (${r.error.path})`];
  if (r.error?.code === "ENOBUFS") return ["BROKEN", "output limit exceeded"];
  if (r.error) return ["BROKEN", `spawn error ${r.error.code ?? r.error.message}`];
  if (r.signal) return ["BROKEN", `killed by ${r.signal}`];
  if (r.status === null) return ["BROKEN", "no exit status"];
  return undefined;
}

/** Counts from forge's final summary line, or undefined if there is none. */
export function forgeSummary(text) {
  const m = [...text.matchAll(/(\d+) tests passed, (\d+) failed, (\d+) skipped \((\d+) total tests\)/g)].at(-1);
  return m ? { passed: Number(m[1]), failed: Number(m[2]), skipped: Number(m[3]), total: Number(m[4]) } : undefined;
}

export function forgeFailures(text) {
  return [...new Set([...text.matchAll(/^\[FAIL[^\n]*?\]\s+((?:test|invariant)\w*)/gm)].map((m) => m[1]))];
}

/** Failure reasons that mean "ran out of time", not "detected the mutant": fail closed (TIMEOUT, never KILLED). */
const TIMEOUT_REASON = /\btim(?:e|ed)[ -]?out\b/i;
function forgeTimedOutOnly(text) {
  const reasons = [...text.matchAll(/^\[FAIL(?::\s*([^\n]*?))?\]\s+(?:test|invariant)\w*/gm)].map((m) => m[1] ?? "");
  return reasons.length > 0 && reasons.every((reason) => TIMEOUT_REASON.test(reason));
}

/** Why a pass's counts differ from the baseline (forgeBaseline's summary, or a bare total), or undefined. */
function countsDiffer(summary, baseline) {
  if (baseline === undefined) return undefined;
  const b = typeof baseline === "number" ? { total: baseline } : baseline;
  for (const k of ["total", "passed", "skipped"]) {
    if (b[k] !== undefined && summary[k] !== b[k]) return `${k} ${summary[k]}, baseline ${b[k]}`;
  }
  return undefined;
}

/**
 * Verdict for a forge run. `baseline` is forgeBaseline's summary of the same command on unmutated code.
 * @returns {{verdict: string, detail: string, failed: string[]}}
 */
export function forgeVerdict(r, baseline) {
  const fault = processFault(r);
  if (fault) return { verdict: fault[0], detail: fault[1], failed: [] };
  const text = r.out;
  if (/Compiler run failed|Compiler error|^Error \(\d+\)/m.test(text)) {
    return { verdict: "INVALID", detail: `does not compile: ${(text.match(/Error[^\n]*/) ?? [""])[0].slice(0, 100)}`, failed: [] };
  }
  const summary = forgeSummary(text);
  const failed = forgeFailures(text);
  if (r.status === 0) {
    if (!summary) return { verdict: "BROKEN", detail: "exit 0 without a test summary", failed };
    if (summary.failed !== 0 || failed.length) return { verdict: "BROKEN", detail: "exit 0 with failures reported", failed };
    const differs = countsDiffer(summary, baseline);
    if (differs) return { verdict: "BROKEN", detail: `pass with different counts: ${differs}`, failed };
    if (summary.passed === 0) return { verdict: "BROKEN", detail: "no test passed", failed };
    return { verdict: "SURVIVED", detail: `${summary.passed} passed, ${summary.skipped} skipped`, failed };
  }
  if (failed.length > 0) {
    if (!summary || summary.failed === 0) {
      return { verdict: "BROKEN", detail: "named failure without a final summary", failed };
    }
    if (forgeTimedOutOnly(text)) return { verdict: "TIMEOUT", detail: "only time-out failures", failed: [] };
    const counts = `[${summary.passed} passed, ${summary.failed} failed, ${summary.skipped} skipped]`;
    return { verdict: "KILLED", detail: `by ${failed.length} test(s) ${counts}: ${failed.slice(0, 3).join(", ")}`, failed };
  }
  return { verdict: "BROKEN", detail: `exit ${r.status} without a named failing test`, failed };
}

/** The TAP summary counts, or undefined without a "# tests" line. */
export function nodeSummary(out) {
  if (!/^# tests \d+$/m.test(out)) return undefined;
  const n = (k) => Number((out.match(new RegExp(`^# ${k} (\\d+)$`, "m")) ?? [])[1] ?? 0);
  return { tests: n("tests"), pass: n("pass"), fail: n("fail"), skipped: n("skipped"), todo: n("todo") };
}

/**
 * Verdict for a `node --test` run with the TAP reporter. With `baseline` (the baseline run's `summary`), a survival
 * must reproduce its test, skipped and todo counts (SG2R R-M03).
 */
export function nodeVerdict(r, baseline) {
  const fault = processFault(r);
  if (fault) return { verdict: fault[0], detail: fault[1], failed: [] };
  const out = r.out;
  // Leaf failures only: suites that fail because a child failed carry "subtestsFailed".
  const failed = [...out.matchAll(/^ *not ok \d+ - (.*)\n *---\n([\s\S]*?)\n *\.\.\.$/gm)]
    .filter(([, title, body]) => !body.includes("subtestsFailed") && !/\.(test|e2e)\.ts$/.test(title))
    .map(([, title, body]) => ({ title, timedOut: /testTimeoutFailure|cancelledByParent/.test(body) }));
  const asserted = failed.filter((f) => !f.timedOut);
  const summary = nodeSummary(out);
  const tests = summary?.tests ?? NaN;
  if (r.status === 0) {
    if (!(tests > 0)) return { verdict: "BROKEN", detail: "exit 0 without a test count", failed: [] };
    if (failed.length) return { verdict: "BROKEN", detail: "exit 0 with failures reported", failed: [] };
    for (const k of baseline ? ["tests", "skipped", "todo"] : []) {
      if (summary[k] !== baseline[k]) {
        const detail = `pass with different counts: ${k} ${summary[k]}, baseline ${baseline[k]}`;
        return { verdict: "BROKEN", detail, failed: [], summary };
      }
    }
    return { verdict: "SURVIVED", detail: `${tests} tests`, failed: [], summary };
  }
  if (asserted.length > 0 && !summary) {
    return { verdict: "BROKEN", detail: "named failure without a final summary", failed: [] };
  }
  if (asserted.length > 0) {
    const hung = failed.length - asserted.length;
    return {
      verdict: "KILLED",
      detail: `by ${asserted.length} test(s), first: ${asserted[0].title}${hung ? ` (${hung} timed out)` : ""}`,
      failed: asserted.map((f) => f.title),
    };
  }
  if (failed.length > 0) return { verdict: "TIMEOUT", detail: "only test time-outs failed", failed: [] };
  return { verdict: "BROKEN", detail: `exit ${r.status} without a named failing test`, failed: [] };
}

/**
 * Applies source edits for the duration of `fn` and ALWAYS restores the originals: on return, on throw, and on
 * SIGINT/SIGTERM. Verifies the restore byte for byte.
 */
export function withSources(files, fn) {
  const originals = new Map(files.map((f) => [f, fs.readFileSync(f)]));
  const restore = () => {
    for (const [f, b] of originals) fs.writeFileSync(f, b);
  };
  const onSignal = (sig) => {
    restore();
    process.exit(sig === "SIGINT" ? 130 : 143);
  };
  process.once("SIGINT", onSignal);
  process.once("SIGTERM", onSignal);
  try {
    return fn((f) => originals.get(f).toString("utf8"), restore);
  } finally {
    restore();
    process.off("SIGINT", onSignal);
    process.off("SIGTERM", onSignal);
    for (const [f, b] of originals) {
      if (!fs.readFileSync(f).equals(b)) throw new Error(`source ${f} was not restored`);
    }
  }
}

/** Applies a [from, to] edit that must match exactly once. Returns the new text or an error string. */
export function applyOnce(src, from, to) {
  const count = typeof from === "string" ? src.split(from).length - 1 : (src.match(new RegExp(from, "g")) ?? []).length;
  if (count !== 1) return { error: `pattern matched ${count} times` };
  return { out: typeof from === "string" ? src.replace(from, () => to) : src.replace(from, to) };
}

export class Tally {
  constructor() {
    this.counts = Object.fromEntries(VERDICTS.map((v) => [v, 0]));
  }
  record(name, { verdict, detail }, seconds) {
    this.counts[verdict]++;
    console.log(`${name} | ${verdict}${detail ? ` ${detail}` : ""}${seconds !== undefined ? ` [${seconds}s]` : ""}`);
  }
  /** Prints the totals and sets a failing exit code if any run was not a clean KILLED/SURVIVED. */
  finish(label = "TOTAL", { controls = false } = {}) {
    const c = this.counts;
    const total = Object.values(c).reduce((a, b) => a + b, 0);
    console.log(
      `${label} ${total}: killed ${c.KILLED}, survived ${c.SURVIVED}, invalid ${c.INVALID}, timeout ${c.TIMEOUT}, broken ${c.BROKEN}`,
    );
    const incomplete = c.INVALID + c.TIMEOUT + c.BROKEN;
    if (incomplete > 0 && !controls) {
      console.log(`INCOMPLETE: ${incomplete} run(s) were not a clean kill or survival; this result is not evidence`);
      process.exitCode = 1;
    }
    return c;
  }
}

/** Runs the baseline (unmutated) command; it must pass cleanly or nothing is meaningful. */
export function forgeBaseline(args, limitMs) {
  const r = runChild("forge", args, limitMs);
  const v = forgeVerdict(r, undefined);
  if (v.verdict !== "SURVIVED") {
    console.log(`BASELINE ${args.join(" ")} | ${v.verdict} ${v.detail}`);
    console.log("INCOMPLETE: the baseline did not pass; no mutant was run");
    process.exit(1);
  }
  const summary = forgeSummary(r.out);
  const skipped = summary.skipped ? `, ${summary.skipped} skipped` : "";
  console.log(`BASELINE ${args.join(" ")} | ${summary.total} tests passed${skipped}`);
  return summary; // every later pass must reproduce these counts
}
