// Self-test of the mutation runners (SG2-M03): they are tested, not only their regular expressions.
//   node runner-selftest.mjs <repo> <run.sh>        (run.sh selftest calls this)
//
// 1. Each runner (curated, survivors, H6, tools) runs in a disposable copy against FAKE `forge` / `npx` binaries
//    whose behaviour is scripted: a clean pass, a named assertion failure, exit 23 with no output (the SG-2
//    reproduction), exit 0 without a summary, a pass with fewer tests than the baseline, a named failure without the
//    final summary, a pass that skipped a test, a failure that is a time-out (SG2R R-M03), a compiler error, death by
//    signal, a hang past the time limit, and a missing binary. Only the named assertion failure may be KILLED; every
//    fault must be BROKEN / TIMEOUT / INVALID and make the runner exit non-zero. Sources must be restored byte for byte.
// 2. run.sh's scratch-path guard refuses the repository, its parents and children, system and home directories, and
//    non-empty unmarked directories, without deleting anything.
import assert from "node:assert/strict";
import cp from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const [REPO, RUN_SH] = process.argv.slice(2);
if (!REPO || !RUN_SH) throw new Error("usage: node runner-selftest.mjs <repo> <run.sh>");
const HERE = path.dirname(new URL(import.meta.url).pathname);
const root = fs.mkdtempSync(path.join(os.tmpdir(), "qs-runner-selftest-"));
let checks = 0;

const hashTree = (dir) => {
  const h = createHash("sha256");
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else h.update(p).update(fs.readFileSync(p));
    }
  };
  walk(dir);
  return h.digest("hex");
};

// ---- fake binaries: first call (the baseline) passes; later calls follow FAKE_MODE
const bin = path.join(root, "bin");
fs.mkdirSync(bin);
const fake = (name, pass, assertion, fewer, more) =>
  fs.writeFileSync(
    path.join(bin, name),
    `#!/bin/sh
c="$FAKE_DIR/count"; n=$(cat "$c" 2>/dev/null || echo 0); echo $((n+1)) > "$c"
if [ "$n" -lt "\${FAKE_BASELINES:-1}" ] || [ "$FAKE_MODE" = pass ]; then printf '%b\\n' '${pass}'; exit 0; fi
case "$FAKE_MODE" in
  assert) printf '%b\\n' '${assertion}'; exit 1 ;;
  exit23) exit 23 ;;
  silent0) exit 0 ;;
  fewer) printf '%b\\n' '${fewer}'; exit 0 ;;
  nosummary) printf '%b\\n' '${more.nosummary}'; exit 1 ;;
  skipped) printf '%b\\n' '${more.skipped}'; exit 0 ;;
  timeoutfail) printf '%b\\n' '${more.timeoutfail}'; exit 1 ;;
  compile) printf 'Compiler run failed:\\nError (2314): Expected ";" but got identifier\\n'; exit 1 ;;
  signal) kill -9 $$ ;;
  timeout) sleep 30 ;;
esac
exit 99
`,
    { mode: 0o755 },
  );
fake(
  "forge",
  "Ran 2 test suites in 1.00s: 10 tests passed, 0 failed, 0 skipped (10 total tests)",
  "[FAIL: assertion failed] test_Something() (gas: 1)\\nRan 2 test suites: 9 tests passed, 1 failed, 0 skipped (10 total tests)",
  "Ran 1 test suites in 1.00s: 5 tests passed, 0 failed, 0 skipped (5 total tests)",
  // SG2R R-M03: a named failure with no final summary; a pass that skipped a test; a failure that is a time-out
  {
    nosummary: "[FAIL: assertion failed] test_Something() (gas: 1)",
    skipped: "Ran 2 test suites in 1.00s: 9 tests passed, 0 failed, 1 skipped (10 total tests)",
    timeoutfail: "[FAIL: test timed out] test_Something()\\nRan 2 test suites: 9 tests passed, 1 failed, 0 skipped (10 total tests)",
  },
);
fake(
  "npx",
  "TAP version 13\\nok 1 - a\\n# tests 3\\n# pass 3\\n# fail 0",
  "TAP version 13\\nnot ok 1 - refuses a bad thing\\n  ---\\n  error: expected\\n  ...\\n# tests 3\\n# fail 1",
  "TAP version 13\\nok 1 - a\\n# tests 2\\n# pass 2\\n# fail 0",
  {
    nosummary: "TAP version 13\\nnot ok 1 - refuses a bad thing\\n  ---\\n  error: expected\\n  ...",
    skipped: "TAP version 13\\nok 1 - a\\n# tests 3\\n# pass 2\\n# fail 0\\n# skipped 1",
    timeoutfail:
      "TAP version 13\\nnot ok 1 - waits forever\\n  ---\\n  failureType: testTimeoutFailure\\n  ...\\n# tests 3\\n# fail 1",
  },
);
// PATH entries hold only `node` (never the real npx or forge next to it), so a fake or missing binary is what it says
const nodeDir = path.join(root, "node-only");
fs.mkdirSync(nodeDir);
fs.symlinkSync(process.execPath, path.join(nodeDir, "node"));

// ---- disposable copies holding the files the runners mutate
const work = path.join(root, "work");
for (const [from, to] of [
  ["contracts/src", "contracts/src"],
  ["tools/src", "tools/src"],
]) {
  fs.cpSync(path.join(REPO, from), path.join(work, to), { recursive: true });
}
for (const dir of ["contracts", "tools"]) {
  for (const f of fs.readdirSync(HERE).filter((x) => x.endsWith(".mjs") && x !== "runner-selftest.mjs")) {
    fs.copyFileSync(path.join(HERE, f), path.join(work, dir, f));
  }
}

// [directory, arguments, number of baseline calls the runner makes before any mutant]
const RUNNERS = {
  curated: ["contracts", ["contracts-curated.mjs", "0", "1"], 1],
  survivors: ["contracts", ["contracts-survivors.mjs", "run"], 1],
  h6: ["contracts", ["contracts-h6-invariants.mjs"], 2],
  tools: ["tools", ["tools-mutants.mjs", "signing", "^I-01 "], 1],
};
// mode -> [verdict expected on every mutant line, runner exit code]
const MODES = {
  pass: ["SURVIVED", 0],
  assert: ["KILLED", 0],
  exit23: ["BROKEN", 1],
  silent0: ["BROKEN", 1],
  fewer: ["BROKEN", 1],
  nosummary: ["BROKEN", 1],
  skipped: ["BROKEN", 1],
  timeoutfail: ["TIMEOUT", 1],
  compile: ["INVALID", 1],
  signal: ["BROKEN", 1],
  timeout: ["TIMEOUT", 1],
};

for (const [runner, [dir, args, baselines]] of Object.entries(RUNNERS)) {
  const cwd = path.join(work, dir);
  const before = hashTree(path.join(cwd, "src"));
  for (const [mode, [verdict, exit]] of Object.entries(MODES)) {
    if (runner === "tools" && (mode === "fewer" || mode === "compile")) continue; // forge-only shapes
    const fakeDir = fs.mkdtempSync(path.join(root, "state-"));
    const r = cp.spawnSync(process.execPath, args, {
      cwd,
      encoding: "utf8",
      env: {
        PATH: `${bin}:${nodeDir}:/usr/bin:/bin`,
        FAKE_MODE: mode,
        FAKE_DIR: fakeDir,
        FAKE_BASELINES: String(baselines),
        MUTATION_TIMEOUT_MS: "1500",
      },
      timeout: 600_000,
    });
    const lines = r.stdout.split("\n").filter((l) => / \| /.test(l) && !l.startsWith("BASELINE"));
    assert.ok(lines.length > 0, `${runner}/${mode}: no mutant line\n${r.stdout}${r.stderr}`);
    for (const l of lines) {
      const got = l.split(" | ")[1].split(" ")[0];
      // H6 runs two suites per mutant; its combined verdict follows the same rules
      assert.equal(got, verdict, `${runner}/${mode}: ${l}`);
    }
    assert.equal(r.status, exit, `${runner}/${mode}: exit ${r.status}\n${r.stdout}`);
    if (verdict !== "KILLED") assert.doesNotMatch(r.stdout, /\| KILLED/, `${runner}/${mode} reported a kill`);
    assert.equal(hashTree(path.join(cwd, "src")), before, `${runner}/${mode}: sources restored`);
    checks++;
  }
  // a missing binary: the baseline cannot run, so nothing may be reported, and the runner fails
  const r = cp.spawnSync(process.execPath, args, {
    cwd,
    encoding: "utf8",
    env: { PATH: nodeDir, MUTATION_TIMEOUT_MS: "1500" },
    timeout: 600_000,
  });
  assert.notEqual(r.status, 0, `${runner}/missing binary must fail`);
  assert.match(r.stdout, /BASELINE .*BROKEN binary not found/, `${runner}/missing binary`);
  assert.doesNotMatch(r.stdout, /\| (KILLED|SURVIVED)/);
  assert.equal(hashTree(path.join(cwd, "src")), before);
  checks++;
}

// the SG-2 reproduction exactly: a forge that ALWAYS exits 23 (also for the baseline) yields no kill and exit 1
for (const [runner, [dir, args]] of Object.entries(RUNNERS)) {
  if (runner === "tools") continue;
  const fakeDir = fs.mkdtempSync(path.join(root, "state-"));
  fs.writeFileSync(path.join(fakeDir, "count"), "1"); // skip the passing baseline
  const r = cp.spawnSync(process.execPath, args, {
    cwd: path.join(work, dir),
    encoding: "utf8",
    env: { PATH: `${bin}:${nodeDir}:/usr/bin:/bin`, FAKE_MODE: "exit23", FAKE_DIR: fakeDir },
    timeout: 600_000,
  });
  assert.equal(r.status, 1, `${runner}: dummy forge exit 23`);
  assert.doesNotMatch(r.stdout, /KILLED/, `${runner}: dummy forge exit 23 produced a kill`);
  checks++;
}

// ---- run.sh scratch-path guard
const guard = (work_) =>
  cp.spawnSync("bash", [RUN_SH, "guard"], { encoding: "utf8", env: { ...process.env, MUTATION_WORK: work_ } });
const canary = (dir) => {
  const f = path.join(dir, `canary-${process.pid}`);
  fs.writeFileSync(f, "keep");
  return f;
};
const repoCanary = canary(path.join(REPO, "docs"));
try {
  const unmarked = fs.mkdtempSync(path.join(root, "unmarked-"));
  const unmarkedCanary = canary(unmarked);
  const aFile = path.join(root, "a-file");
  fs.writeFileSync(aFile, "x");
  for (const bad of [
    REPO,
    path.join(REPO, "contracts"),
    path.join(REPO, "docs", "evidence"),
    path.dirname(REPO),
    "/",
    "/tmp",
    "/mnt",
    "/mnt/c",
    "/mnt/c/Users",
    os.homedir(),
    "/home",
    unmarked,
    aFile,
    "",
  ]) {
    const r = guard(bad);
    assert.equal(r.status, 2, `guard must refuse ${JSON.stringify(bad)}: ${r.stdout}${r.stderr}`);
    assert.match(r.stderr, /refusing|empty|not a directory/, bad);
    checks++;
  }
  assert.ok(fs.existsSync(repoCanary) && fs.existsSync(unmarkedCanary) && fs.existsSync(aFile), "nothing deleted");
  const fresh = path.join(root, "fresh", "work");
  assert.equal(guard(fresh).status, 0, "a fresh path is accepted");
  assert.ok(fs.existsSync(path.join(fresh, ".qorsentinel-mutation-work")), "and marked");
  fs.writeFileSync(path.join(fresh, "left-over"), "x");
  assert.equal(guard(fresh).status, 0, "a marked workspace may be reused");
  checks += 2;
} finally {
  fs.rmSync(repoCanary, { force: true });
  fs.rmSync(root, { recursive: true, force: true });
}
console.log(`runner self-test: ${checks} checks passed`);
