// K2 command line: READ-ONLY. It never opens a key file, signs or sends anything; it never sends the ownership
// transfer. There is deliberately no --lock option (TC-D04): the lock address comes from the deployment record.
//   npm run k2 -- pins [--write]
//   npm run k2 -- preflight --rpc <url> --address <implementation>
//   npm run k2 -- gate --plan p.json --record r.json --fingerprint f.json --rpc <url> --second-rpc <url> --out e.json
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { getAddress, type Hex } from "viem";
import { DIANA_EVM_CHAIN_ID } from "../chain.js";
import { parseFingerprint } from "../fingerprint.js";
import {
  assertPinned,
  fixturePath,
  loadBuild,
  loadPins,
  pinPath,
  pinsOf,
} from "../k2/artifacts.js";
import { K2Error } from "../k2/error.js";
import { originOf, type RunContext, tierOf, writeFailed, writePassed } from "../k2/evidence.js";
import { assertDianaChain, prepareTransfer, runK2Gate } from "../k2/gate.js";
import { preflight } from "../k2/preflight.js";
import { crossChecked, independenceProblem, rpcEvidenceReader } from "../k2/reader.js";
import { parsePlan } from "../k2/record.js";
import { boundGlobalFetch, readTimeoutMs } from "../window/native.js";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

function required(values: Record<string, unknown>, name: string): string {
  const v = values[name];
  if (typeof v !== "string" || v === "") throw new K2Error("K2-X", `--${name} is required`);
  return v;
}
const json = (path: string): unknown => {
  try {
    return JSON.parse(readFileSync(path, "utf8")) as unknown;
  } catch {
    throw new K2Error("K2-X", "an input file is missing or is not JSON");
  }
};

async function main(): Promise<void> {
  const [command, ...rest] = process.argv.slice(2);
  const options = {
    write: { type: "boolean" },
    rpc: { type: "string" },
    "second-rpc": { type: "string" },
    address: { type: "string" },
    plan: { type: "string" },
    record: { type: "string" },
    fingerprint: { type: "string" },
    out: { type: "string" },
  } as const;
  // strict: an unknown option (such as --lock) is an error
  const { values } = parseArgs({ args: rest, options, strict: true, allowPositionals: false });
  const probeText = (): string => readFileSync(fixturePath(REPO), "utf8");

  if (command === "pins") {
    const build = loadBuild(REPO);
    if (values.write) {
      writeFileSync(pinPath(REPO), `${JSON.stringify(pinsOf(build, probeText()), null, 2)}\n`);
      console.log(`wrote ${pinPath(REPO)}: review it with the commit it describes`);
    } else {
      assertPinned(build, probeText(), loadPins(REPO));
      console.log("the local build matches the pins");
    }
    return;
  }

  if (command === "preflight") {
    const reader = rpcEvidenceReader(required(values, "rpc"));
    if ((await reader.chainId()) !== DIANA_EVM_CHAIN_ID) {
      throw new K2Error("K2-X", "the node is not chain 9800");
    }
    const block = await reader.blockNumber();
    const address = getAddress(required(values, "address"));
    const result = preflight(await reader.code(address, block));
    console.log(JSON.stringify({ address, block: block.toString(), ...result }, null, 2));
    if (!result.passed) process.exitCode = 2;
    return;
  }

  if (command === "gate") {
    const rpc = required(values, "rpc");
    const second = required(values, "second-rpc");
    const dependent = independenceProblem(rpc, second);
    if (dependent !== undefined) {
      throw new K2Error("K2-X", `--second-rpc must be an independent endpoint: ${dependent}`);
    }
    const out = required(values, "out");
    const plan = parsePlan(json(required(values, "plan")));
    const fingerprint = parseFingerprint(readFileSync(required(values, "fingerprint"), "utf8"));
    if (getAddress(fingerprint.guardianEvm) !== plan.guardian) {
      throw new K2Error("K2-X", "the fingerprint file is for another guardian");
    }
    const context: RunContext = {
      tier: tierOf(rpc, second),
      commit: execFileSync("git", ["-C", REPO, "rev-parse", "HEAD"], { encoding: "utf8" }).trim(),
      sources: [originOf(rpc), originOf(second)],
      utc: new Date().toISOString(),
    };
    const dirty = execFileSync("git", ["-C", REPO, "status", "--porcelain"], { encoding: "utf8" });
    if (dirty.trim() !== "") throw new K2Error("K2-X", "the working tree is not clean (PR-5)");
    const primary = rpcEvidenceReader(rpc);
    const secondary = rpcEvidenceReader(second);
    let result;
    try {
      // a live (T3) record must come from diana itself, not from any chain that calls itself 9800
      if (context.tier === "T3") await assertDianaChain(crossChecked(primary, secondary));
      result = await runK2Gate(
        { primary, second: secondary },
        {
          plan,
          record: json(required(values, "record")),
          guardianKeyHash: fingerprint.publicKeyKeccak256 as Hex,
          build: loadBuild(REPO),
          pins: loadPins(REPO),
          probeText: probeText(),
        },
      );
    } catch (e) {
      writeFailed(out, context, e);
      throw e;
    }
    // outside the try: the passing evidence exists, and a later failure must not be masked by rewriting it
    const digest = writePassed(out, context, result.evidence);
    console.log(
      `K2 gate PASSED at block ${result.evidence.gateBlock}; evidence ${out} (${digest})`,
    );
    const transfer = await prepareTransfer(result);
    console.log("The transfer was NOT sent. Unsigned call for the owner's decision (D5):");
    console.log(JSON.stringify(transfer, null, 2));
    console.log("It is stale after 5 minutes: run the gate again rather than reusing it.");
    return;
  }
  throw new K2Error("K2-X", "usage: k2 pins [--write] | preflight | gate");
}

boundGlobalFetch(readTimeoutMs());
main().catch((e: unknown) => {
  console.error(`error: ${e instanceof Error ? e.message.split("\n")[0] : "unknown failure"}`);
  process.exitCode = 1;
});
