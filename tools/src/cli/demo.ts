// Demonstration-stack tool (ADR-22). `budget`, `plan`, `check` and `evidence` never open a key file or send.
// `send` is the ONLY path that signs and broadcasts: it needs --broadcast, a key file outside the repository, a clean
// working tree and a typed confirmation bound to the plan, on an interactive terminal. Every funded run also needs
// the owner's approval. It acts only on a disposable demonstration stack; it is not the K2 gate.
//   npm run demo -- budget [--max-fee-gwei 150]
//   npm run demo -- plan --phase deploy|arm|scenarios|lv08 --deployer 0x.. --guardian 0x.. --fingerprint f.json
//                        [--record r.json] [--approval a.json] --rpc U --rest U --out plan.json
//   npm run demo -- check --plan plan.json --rpc U --rest U --out report.json
//   npm run demo -- send --plan plan.json --rpc U --rest U --journal j.jsonl --out result.json --key-file K --broadcast
//   npm run demo -- evidence --record r.json [--arm a.json] [--scenarios s.json] [--lv08 l.json] --out e.json
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { getAddress, getContractAddress, type Hex } from "viem";
import type { SignedApproval } from "../approve.js";
import { loadBuild, loadPins } from "../k2/artifacts.js";
import { originOf, tierOf } from "../k2/evidence.js";
import { rpcEvidenceReader } from "../k2/reader.js";
import { parseFingerprint } from "../fingerprint.js";
import { boundGlobalFetch, evmReader, readTimeoutMs, restReader } from "../window/native.js";
import { loadDemoBuild } from "../demo/build.js";
import {
  DeployStopped,
  dryRunPlan,
  executeArm,
  executeDeploy,
  fileJournal,
  httpBroadcaster,
  saveResult,
} from "../demo/execute.js";
import { approvalGate, loadDemoSigner, planDigest } from "../demo/live.js";
import {
  approvedCap,
  armTxs,
  assertPlanIntact,
  type DemoBuild,
  type DemoDeps,
  DemoError,
  type DemoPlan,
  type DemoRecord,
  DEPOSIT_WEI,
  deployTxs,
  GAS_LIMITS,
  LABEL,
  lv08Txs,
  makePlan,
  parseDemoRecord,
  type Phase,
  type PlannedDemoTx,
  SCENARIO_STEPS,
  windowNeed,
} from "../demo/plan.js";
import {
  buildEvidence,
  dryRunScenarios,
  executeLv08,
  executeScenarios,
  rpcScenarioIo,
  RUN_SCHEMA,
  type RunMeta,
} from "../demo/scenarios.js";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const GWEI = 1_000_000_000n;
const PLACEHOLDER = getAddress("0x1000000000000000000000000000000000000001");
const PHASES: Phase[] = ["deploy", "arm", "scenarios", "lv08"];

const need = (values: Record<string, unknown>, name: string): string => {
  const v = values[name];
  if (typeof v !== "string" || v === "") throw new DemoError("not-sent", `--${name} is required`);
  return v;
};
const json = (path: string): unknown => JSON.parse(readFileSync(path, "utf8")) as unknown;
const write = (path: string, value: unknown): void =>
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`, { flag: "wx" });
const git = (...args: string[]): string =>
  execFileSync("git", ["-C", REPO, ...args], { encoding: "utf8" });
const loadAll = (): DemoBuild => loadDemoBuild(REPO, loadBuild(REPO), loadPins(REPO));

/** Window budget of every phase, without any network. */
function budget(maxFeePerGas: bigint): void {
  const b = loadAll();
  const inputs = {
    deployer: PLACEHOLDER,
    guardian: getAddress("0x2000000000000000000000000000000000000002"),
    guardianKeyHash: `0x${"11".repeat(32)}` as Hex,
    maxFeePerGas,
    maxPriorityFeePerGas: 0n,
  };
  const record = {
    creations: { proxy: { address: PLACEHOLDER }, lock: { address: PLACEHOLDER } },
    proxyAdmin: getContractAddress({ from: PLACEHOLDER, nonce: 1n }),
  } as unknown as DemoRecord;
  const operations: PlannedDemoTx[] = SCENARIO_STEPS.map((step) => ({
    step,
    nonce: "0",
    to: PLACEHOLDER,
    data: "0x",
    value: step === "deposit" ? DEPOSIT_WEI.toString() : "0",
    gas: GAS_LIMITS[step].toString(),
  }));
  console.log(LABEL);
  const line = (phase: string, txs: PlannedDemoTx[], window: string): void => {
    const w = windowNeed(txs, maxFeePerGas);
    console.log(
      `${phase}: ${txs.length} transaction(s), window budget ${w.valueUqor} uqor; ${window}`,
    );
    for (const [i, t] of txs.entries()) {
      const value = t.value === "0" ? "" : `, value ${t.value} wei`;
      console.log(`  ${t.step}: gas limit ${t.gas}${value}, ${w.perTxUqor[i]} uqor`);
    }
  };
  line("deploy", deployTxs(b, inputs, 0n), "unscoped window (contract creation)");
  line("arm", armTxs(record, 0n), "window scoped to the demo ProxyAdmin");
  line("scenarios", operations, "window scoped to the lock, the ProxyAdmin and the proxy");
  line("lv08", lv08Txs(0n), "window scoped to the lock only (the transfer must be refused)");
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  if (argv.some((a) => /^--(private-key|send|yes)(=|$)/.test(a))) {
    throw new DemoError(
      "not-sent",
      "unsupported option: there is no key argument and no automatic yes",
    );
  }
  const [command, ...rest] = argv;
  if (command !== "send" && rest.some((a) => /^--(broadcast|key-file)(=|$)/.test(a))) {
    throw new DemoError("not-sent", "only the send command can broadcast");
  }
  const { values } = parseArgs({
    args: rest,
    strict: true,
    allowPositionals: false,
    options: {
      phase: { type: "string" },
      deployer: { type: "string" },
      guardian: { type: "string" },
      fingerprint: { type: "string" },
      record: { type: "string" },
      approval: { type: "string" },
      plan: { type: "string" },
      rpc: { type: "string" },
      rest: { type: "string" },
      out: { type: "string" },
      journal: { type: "string" },
      arm: { type: "string" },
      scenarios: { type: "string" },
      lv08: { type: "string" },
      "key-file": { type: "string" },
      broadcast: { type: "boolean" },
      "max-fee-gwei": { type: "string", default: "150" },
      "priority-fee-gwei": { type: "string", default: "13" },
    },
  });
  const maxFeePerGas = BigInt(values["max-fee-gwei"]!) * GWEI;
  const maxPriorityFeePerGas = BigInt(values["priority-fee-gwei"]!) * GWEI;
  const deps = (): DemoDeps => ({
    reader: rpcEvidenceReader(need(values, "rpc")),
    evm: evmReader(need(values, "rpc")),
    native: restReader(need(values, "rest"), readTimeoutMs()),
    clock: () => BigInt(Math.floor(Date.now() / 1000)),
    ...rpcScenarioIo(need(values, "rpc")),
  });
  const context = () => ({
    tier: tierOf(need(values, "rpc")),
    commit: git("rev-parse", "HEAD").trim(),
    utc: new Date().toISOString(),
  });

  if (command === "budget") return budget(maxFeePerGas);

  if (command === "plan") {
    const phase = need(values, "phase") as Phase;
    if (!PHASES.includes(phase)) {
      throw new DemoError("not-sent", `--phase is one of ${PHASES.join(", ")}`);
    }
    const fingerprint = parseFingerprint(readFileSync(need(values, "fingerprint"), "utf8"));
    const guardian = getAddress(need(values, "guardian"));
    if (getAddress(fingerprint.guardianEvm) !== guardian) {
      throw new DemoError("not-sent", "the fingerprint file is for another guardian");
    }
    const approval =
      phase === "scenarios" ? (json(need(values, "approval")) as SignedApproval) : undefined;
    const plan = await makePlan(
      deps(),
      loadAll(),
      {
        deployer: getAddress(need(values, "deployer")),
        guardian,
        guardianKeyHash: fingerprint.publicKeyKeccak256 as Hex,
        maxFeePerGas,
        maxPriorityFeePerGas,
      },
      phase,
      phase === "deploy" ? undefined : parseDemoRecord(json(need(values, "record"))),
      approval,
    );
    write(need(values, "out"), plan);
    const cap = approval ? ` Approved deposit cap: ${approvedCap(approval)} wei.` : "";
    console.log(
      `plan written; expires at unix ${plan.notAfter}. Window needed: ${plan.window.txs} tx(s), ${plan.window.valueUqor} uqor, targets [${plan.window.targets.join(",")}]. Nothing was sent.${cap}`,
    );
    return;
  }

  if (command === "check") {
    const plan = json(need(values, "plan")) as DemoPlan;
    try {
      const report =
        plan.phase === "scenarios"
          ? await dryRunScenarios(deps(), loadAll(), plan)
          : await dryRunPlan(deps(), loadAll(), plan);
      write(need(values, "out"), { ...context(), result: "ready", ...report });
      console.log(`dry run ready; nothing was sent. Report: ${values.out}`);
    } catch (e) {
      const message = e instanceof Error ? e.message.slice(0, 500) : "unknown failure";
      write(need(values, "out"), {
        ...context(),
        label: LABEL,
        result: "not-ready",
        message,
        sent: false,
      });
      throw e;
    }
    return;
  }

  if (command === "send") {
    const plan = json(need(values, "plan")) as DemoPlan;
    const keyFile = need(values, "key-file");
    const out = need(values, "out");
    const journalPath = need(values, "journal");
    // refuse before anything is sent: a result that cannot be written afterwards would be lost
    if (existsSync(out) || existsSync(journalPath) || !existsSync(dirname(resolve(out)))) {
      throw new DemoError("not-sent", "--out and --journal must be new files in existing folders");
    }
    const rpc = need(values, "rpc");
    const d = deps();
    const b = loadAll();
    assertPlanIntact(b, plan); // the figures shown in the confirmation are the derived ones
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    try {
      await approvalGate(plan, {
        broadcast: values.broadcast === true,
        isTTY: process.stdin.isTTY === true,
        ask: (q) => rl.question(q),
        dirty: () => git("status", "--porcelain"),
      });
    } finally {
      rl.close();
    }
    // the key file is opened only after every gate; the chain checks run again before each transaction
    // everything the result's metadata needs is read BEFORE anything is sent (review DR-06)
    const started = context();
    const lock =
      plan.phase === "deploy" ? undefined : parseDemoRecord(plan.record).creations.lock.address;
    const signer = loadDemoSigner(keyFile, plan.deployer);
    const broadcaster = httpBroadcaster(rpc);
    const journal = fileJournal(journalPath);
    const meta = (phase: RunMeta["phase"]): RunMeta => ({
      schema: RUN_SCHEMA,
      phase,
      ...started,
      source: originOf(rpc),
      lock: lock!,
      planDigest: planDigest(plan),
    });
    const save = (result: unknown): void => saveResult(journal, out, result, write);
    try {
      if (plan.phase === "deploy") {
        try {
          save(await executeDeploy(d, b, plan, signer, broadcaster, journal));
        } catch (e) {
          if (e instanceof DeployStopped) save(e.partial); // review DR-07
          throw e;
        }
        console.log("deployed; the demonstration record was written");
      } else if (plan.phase === "arm") {
        const r = await executeArm(d, b, plan, signer, broadcaster, journal);
        save({
          meta: meta("arm"),
          result: {
            txHash: r.txHash,
            checksBefore: r.before.checks.map((c) => c.check),
            checksAfter: r.after.checks.map((c) => c.check),
          },
        });
        console.log("armed");
      } else if (plan.phase === "scenarios") {
        const run = await executeScenarios(d, b, plan, signer, broadcaster, journal);
        save({ meta: meta("scenarios"), result: run });
        if (run.result !== "passed") process.exitCode = 1;
        console.log(`scenarios: ${run.result}${run.error ? ` (${run.error})` : ""}`);
      } else {
        const r = await executeLv08(d, b, plan, signer, broadcaster, journal);
        save({ meta: meta("lv08"), result: r });
        if (!r.matches) process.exitCode = 1;
        console.log(`LV-08: ${r.actual.outcome}`);
      }
    } finally {
      journal.close();
    }
    return;
  }

  if (command === "evidence") {
    const part = (name: "arm" | "scenarios" | "lv08") =>
      values[name] === undefined ? {} : { [name]: json(values[name]) };
    const evidence = buildEvidence({
      utc: new Date().toISOString(),
      record: parseDemoRecord(json(need(values, "record"))),
      ...part("arm"),
      ...part("scenarios"),
      ...part("lv08"),
    });
    write(need(values, "out"), evidence);
    const s = evidence.summary;
    console.log(
      `evidence written: ${s.result} (${s.matched}/${s.total} matched; not run: ${s.notRun.join(", ") || "none"})`,
    );
    return;
  }
  throw new DemoError("not-sent", "usage: demo budget | plan | check | send | evidence");
}

boundGlobalFetch(readTimeoutMs());
main().catch((e: unknown) => {
  console.error(`error: ${e instanceof Error ? e.message.split("\n")[0] : "unknown failure"}`);
  process.exitCode = 1;
});
