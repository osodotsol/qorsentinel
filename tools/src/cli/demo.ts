// Demonstration-stack sender, DRY RUN ONLY. It reads, derives and checks; it never opens a key file, signs or sends.
// There is no --broadcast and no --key-file option: both are refused. Live sending needs the owner's approval.
//   npm run demo -- budget --phase deploy|arm [--max-fee-gwei 150]
//   npm run demo -- plan --phase deploy --deployer 0x.. --guardian 0x.. --fingerprint f.json --rpc U --rest U --out plan.json
//   npm run demo -- plan --phase arm --record demo-record.json (…same) --out arm-plan.json
//   npm run demo -- check --plan plan.json --rpc U --rest U --out report.json
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { getAddress, getContractAddress, type Hex } from "viem";
import { loadBuild, loadPins } from "../k2/artifacts.js";
import { tierOf } from "../k2/evidence.js";
import { rpcEvidenceReader } from "../k2/reader.js";
import { parseFingerprint } from "../fingerprint.js";
import { boundGlobalFetch, evmReader, readTimeoutMs, restReader } from "../window/native.js";
import {
  armTxs,
  type DemoBuild,
  type DemoDeps,
  DemoError,
  type DemoPlan,
  type DemoRecord,
  deployTxs,
  LABEL,
  makePlan,
  parseDemoRecord,
  type Phase,
  windowNeed,
} from "../demo/plan.js";
import { loadDemoBuild } from "../demo/build.js";
import { dryRunPlan } from "../demo/execute.js";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const GWEI = 1_000_000_000n;
const PLACEHOLDER = getAddress("0x1000000000000000000000000000000000000001");

const need = (values: Record<string, unknown>, name: string): string => {
  const v = values[name];
  if (typeof v !== "string" || v === "") throw new DemoError("not-sent", `--${name} is required`);
  return v;
};
const json = (path: string): unknown => JSON.parse(readFileSync(path, "utf8")) as unknown;

function loadAll(): DemoBuild {
  return loadDemoBuild(REPO, loadBuild(REPO), loadPins(REPO));
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  if (argv.some((a) => /^--(broadcast|key-file|private-key|send)(=|$)/.test(a))) {
    throw new DemoError(
      "not-sent",
      "live sending is not enabled: this command only plans and checks",
    );
  }
  const [command, ...rest] = argv;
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
      plan: { type: "string" },
      rpc: { type: "string" },
      rest: { type: "string" },
      out: { type: "string" },
      "max-fee-gwei": { type: "string", default: "150" },
      "priority-fee-gwei": { type: "string", default: "13" },
    },
  });
  const maxFeePerGas = BigInt(values["max-fee-gwei"]!) * GWEI;
  const maxPriorityFeePerGas = BigInt(values["priority-fee-gwei"]!) * GWEI;
  const phase = (): Phase => {
    const p = need(values, "phase");
    if (p !== "deploy" && p !== "arm") throw new DemoError("not-sent", "--phase is deploy or arm");
    return p;
  };

  if (command === "budget") {
    const b = loadAll();
    const inputs = {
      deployer: PLACEHOLDER,
      guardian: getAddress("0x2000000000000000000000000000000000000002"),
      guardianKeyHash: `0x${"11".repeat(32)}` as Hex,
      maxFeePerGas,
      maxPriorityFeePerGas,
    };
    const txs =
      phase() === "deploy"
        ? deployTxs(b, inputs, 0n)
        : armTxs(
            {
              creations: { proxy: { address: PLACEHOLDER }, lock: { address: PLACEHOLDER } },
              proxyAdmin: getContractAddress({ from: PLACEHOLDER, nonce: 1n }),
            } as unknown as DemoRecord,
            0n,
          );
    const w = windowNeed(txs, maxFeePerGas);
    console.log(
      `${LABEL}\n${phase()}: ${txs.length} transaction(s), window budget ${w.valueUqor} uqor, ${w.txs} slot(s)`,
    );
    for (const [i, t] of txs.entries())
      console.log(`  ${t.step}: gas limit ${t.gas}, ${w.perTxUqor[i]} uqor`);
    return;
  }

  const deps = (): DemoDeps => ({
    reader: rpcEvidenceReader(need(values, "rpc")),
    evm: evmReader(need(values, "rpc")),
    native: restReader(need(values, "rest"), readTimeoutMs()),
    clock: () => BigInt(Math.floor(Date.now() / 1000)),
  });
  const context = () => ({
    tier: tierOf(need(values, "rpc")),
    label: LABEL,
    commit: execFileSync("git", ["-C", REPO, "rev-parse", "HEAD"], { encoding: "utf8" }).trim(),
    utc: new Date().toISOString(),
  });
  const write = (path: string, value: unknown): void =>
    writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`, { flag: "wx" });

  if (command === "plan") {
    const fingerprint = parseFingerprint(readFileSync(need(values, "fingerprint"), "utf8"));
    const guardian = getAddress(need(values, "guardian"));
    if (getAddress(fingerprint.guardianEvm) !== guardian) {
      throw new DemoError("not-sent", "the fingerprint file is for another guardian");
    }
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
      phase(),
      values.record === undefined ? undefined : parseDemoRecord(json(values.record)),
    );
    write(need(values, "out"), plan);
    console.log(
      `plan written; expires at unix ${plan.notAfter}. Window needed: ${plan.window.txs} tx(s), ${plan.window.valueUqor} uqor, targets [${plan.window.targets.join(",")}]. Nothing was sent.`,
    );
    return;
  }

  if (command === "check") {
    const plan = json(need(values, "plan")) as DemoPlan;
    try {
      const report = await dryRunPlan(deps(), loadAll(), plan);
      write(need(values, "out"), { ...context(), result: "ready", ...report });
      console.log(`dry run ready; nothing was sent. Report: ${values.out}`);
    } catch (e) {
      const message = e instanceof Error ? e.message.slice(0, 500) : "unknown failure";
      write(need(values, "out"), { ...context(), result: "not-ready", message, sent: false });
      throw e;
    }
    return;
  }
  throw new DemoError("not-sent", "usage: demo budget | plan | check");
}

boundGlobalFetch(readTimeoutMs());
main().catch((e: unknown) => {
  console.error(`error: ${e instanceof Error ? e.message.split("\n")[0] : "unknown failure"}`);
  process.exitCode = 1;
});
